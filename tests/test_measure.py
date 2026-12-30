import asyncio
import inspect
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


if __name__ == "__main__":
    unittest.main()
