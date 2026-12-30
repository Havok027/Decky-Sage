import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from metrics import Metrics  # noqa: E402


def data(fps_values, ft=16.6):
    return list(fps_values), [ft] * len(fps_values)


class FindingsTest(unittest.TestCase):
    def test_stable_has_no_bottleneck(self):
        out = "\n".join(Metrics().findings({"CPU temp C": [70.0] * 40, "GPU load %": [70.0] * 40}, data([60] * 300), 60))
        self.assertIn("No bottleneck found", out)
        self.assertIn("Target 60 fps met", out)

    def test_hot_and_falling_fps(self):
        series = {"CPU temp C": [93.0] * 40, "GPU temp C": [91.0] * 40}
        out = "\n".join(Metrics().findings(series, data([60] * 100 + [50] * 100 + [40] * 100), 60))
        self.assertIn("90-94 C sustained", out)
        self.assertIn("thermal throttling", out)
        self.assertIn("below 90%", out)

    def test_90c_stable_is_acceptable(self):  # exemplo: alvo 60, 90 C e 60 FPS estáveis
        series = {"CPU temp C": [90.0] * 40, "GPU temp C": [88.0] * 40}
        out = "\n".join(Metrics().findings(series, data([60] * 300), 60))
        self.assertIn("acceptable if FPS is stable", out)
        self.assertIn("optional, not required", out)
        self.assertIn("Dominant bottleneck: none found", out)
        self.assertNotIn("thermal", out)

    def test_95c_must_reduce(self):
        series = {"CPU temp C": [96.0] * 40, "GPU temp C": [90.0] * 40}
        out = "\n".join(Metrics().findings(series, data([60] * 300), 60))
        self.assertIn("95 C or more", out)
        self.assertIn("reduce settings or TDP", out)
        self.assertIn("Dominant bottleneck: thermal (95 C or more)", out)

    def test_stutter_and_cpu_bound(self):
        ft = [16.6] * 290 + [80.0] * 10
        series = {"GPU load %": [60.0] * 40, "Busiest CPU core %": [97.0] * 40}
        out = "\n".join(Metrics().findings(series, ([60.0] * 300, ft), 60))
        self.assertIn("Stutter", out)
        self.assertIn("CPU-bound", out)


    def test_dominant_bottleneck_vram_and_gpu(self):
        out = "\n".join(Metrics().findings({"VRAM used %": [95.0] * 40, "GPU load %": [99.0] * 40}, data([60] * 300), 60))
        self.assertIn("Dominant bottleneck: VRAM", out)
        self.assertIn("VRAM nearly full", out)
        out = "\n".join(Metrics().findings({"GPU load %": [99.0] * 40}, data([60] * 300), 60))
        self.assertIn("Dominant bottleneck: GPU", out)
        out = "\n".join(Metrics().findings({"GPU load %": [50.0] * 40}, data([60] * 300), 60))
        self.assertIn("Dominant bottleneck: none found", out)


class VramEffectiveTest(unittest.TestCase):
    """Memória unificada: dedicado de 512 MB + compartilhada grande não é gargalo (foto do Valheim:
    overlay mostrava 3.2 GiB usados, o plugin dizia 98% de 512 MB)."""

    def snap(self, vram_used_mb, vram_total_mb, gtt_used_mb, gtt_total_mb=None):
        gpu = tempfile.mkdtemp()
        files = {"mem_info_vram_used": vram_used_mb, "mem_info_vram_total": vram_total_mb,
                 "mem_info_gtt_used": gtt_used_mb}
        if gtt_total_mb is not None:
            files["mem_info_gtt_total"] = gtt_total_mb
        for name, mb in files.items():
            with open(os.path.join(gpu, name), "w") as fh:
                fh.write(str(int(mb * 1048576)))
        m = Metrics()
        m._gpu = gpu
        return m._once({})

    def test_shared_memory_counts(self):  # 500/512 MB dedicado + 2.7 GB de GTT em 16 GB: ~3.2 de 16.5 GB
        out = self.snap(500, 512, 2700, 16384)
        self.assertAlmostEqual(out["VRAM used MB"], 3200, delta=1)
        self.assertAlmostEqual(out["VRAM total MB"], 16896, delta=1)
        self.assertLess(out["VRAM used %"], 25)
        series = {"VRAM used %": [out["VRAM used %"]] * 40, "GPU load %": [70.0] * 40}
        text = "\n".join(Metrics().findings(series, data([60] * 300), 60))
        self.assertNotIn("VRAM nearly full", text)
        self.assertIn("Dominant bottleneck: none found", text)

    def test_really_full_still_bottleneck(self):  # compartilhada quase cheia de verdade continua gargalo
        out = self.snap(500, 512, 15500, 16384)
        self.assertGreater(out["VRAM used %"], 90)
        series = {"VRAM used %": [out["VRAM used %"]] * 40,
                  "VRAM used MB": [out["VRAM used MB"]] * 40, "VRAM total MB": [out["VRAM total MB"]] * 40}
        text = "\n".join(Metrics().findings(series, data([60] * 300), 60))
        self.assertIn("Dominant bottleneck: VRAM", text)
        self.assertIn("effective, dedicated + shared", text)

    def test_without_gtt_total_falls_back(self):  # sem mem_info_gtt_total: comportamento antigo, sem quebrar
        out = self.snap(256, 512, 2700)
        self.assertAlmostEqual(out["VRAM used %"], 50.0, delta=0.1)
        self.assertAlmostEqual(out["VRAM total MB"], 512, delta=1)


if __name__ == "__main__":
    unittest.main()
