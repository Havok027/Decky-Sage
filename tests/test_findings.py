import os
import sys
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


if __name__ == "__main__":
    unittest.main()
