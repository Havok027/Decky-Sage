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


if __name__ == "__main__":
    unittest.main()
