import asyncio
import inspect
import os
import tempfile
import time
import unittest

from metrics import Metrics


class Measure(unittest.TestCase):
    def test_sample_accepts_timer(self):
        # o main.py chama com timer=True: sem isto a captura do log falha sempre
        self.assertIn("timer", inspect.signature(Metrics.sample).parameters)

    def test_short_capture_runs(self):
        m = Metrics()
        text = asyncio.run(m.sample(1, lambda: False, 60, timer=True))
        self.assertIn("Measured over 1 s", text)

    def test_average_ignores_instant_frames(self):
        ft = [32.0, 0.5] * 500  # framegen: quadros alternados
        text = Metrics._fps_text((Metrics._rates(ft), ft))
        self.assertIn("avg 62,", text)
        self.assertLess(max(Metrics._rates(ft)), 70)


    def test_variance_stutter_and_fg_estimate(self):
        ft = [32.0, 0.5] * 500  # framegen: pares longo/curto
        text = Metrics._fps_text((Metrics._rates(ft), ft))
        self.assertIn("variance", text)
        self.assertIn("stutter peaks", text)
        self.assertIn("frame generation pattern (estimate): base ~31 fps, generated total ~62 fps", text)
        plain = Metrics._fps_text((Metrics._rates([16.6] * 600), [16.6] * 600))
        self.assertNotIn("frame generation pattern", plain)

    def test_timer_creates_folder(self):
        m = Metrics()
        m.home = tempfile.mkdtemp()
        self.assertTrue(m.set_timer("01:00"))
        self.assertEqual(open(m.timer_path()).read(), "01:00")
        self.assertEqual(m.timer_error, "")

    def test_initial_window_discarded(self):
        m = Metrics()
        m.home = tempfile.mkdtemp()
        os.makedirs(m.folder())
        head = "os,cpu,gpu\nlinux,amd,amd\nfps,frametime,elapsed\n"
        bad = "".join(f"5,200,{(i + 1) * 200_000_000}\n" for i in range(10))  # 2 s de loading
        good = "".join(f"60,16.6,{2_000_000_000 + (i + 1) * 16_600_000}\n" for i in range(1200))
        open(os.path.join(m.folder(), "g.csv"), "w").write(head + bad + good)
        out = m._mango(time.time() - 5, 60)
        self.assertIn("avg 60", out)


if __name__ == "__main__":
    unittest.main()
