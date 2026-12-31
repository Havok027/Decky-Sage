import os
import sys
import tempfile
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from metrics import Metrics  # noqa: E402

HEAD = "os,cpu,gpu\nlinux,amd,amd\nfps,frametime,elapsed\n"


def rows(start: int, n: int) -> str:
    return "".join(f"60,16.6,{(start + i) * 16_000_000}\n" for i in range(n))


class MangoLogTest(unittest.TestCase):
    def test_reset_then_new_rows_are_measured(self):
        home = tempfile.mkdtemp()
        m = Metrics()
        m.home = home
        os.makedirs(m.folder())
        path = os.path.join(m.folder(), "game.csv")
        with open(path, "w") as fh:
            fh.write(HEAD + rows(0, 400))
        self.assertIn("avg 60", m._mango(time.time() - 5, 20))
        size = os.path.getsize(path)
        m.reset_logs()
        self.assertLess(os.path.getsize(path), 200)
        with open(path, "r+b") as fh:  # o jogo continua gravando na posição antiga
            fh.seek(size)
            fh.write(rows(400, 200).replace("60,16.6,", "30,33.3,").encode())
        self.assertIn("avg 30", m._mango(time.time() - 5, 20))

    def test_short_wrapper_script(self):
        m = Metrics()
        m.home = tempfile.mkdtemp()
        st = m.mango_status()
        self.assertTrue(os.access(st["script"], os.X_OK))
        body = open(st["script"]).read()
        self.assertIn("exec mangohud", body)
        self.assertIn("output_folder=" + m.folder(), body)
        self.assertIn("font_size=32", body)  # cronômetro legível durante a medição
        self.assertIn("custom_text=Sage", body)
        # env (caminho MAKO) usa a MESMA config do wrapper, com cronômetro
        self.assertTrue(st["env"].startswith('MANGOHUD_CONFIG="output_folder='))
        for opt in ("autostart_log=1", "legacy_layout=0", "font_size=32", "gpu_stats", "cpu_temp",
                    "ram", "fps", "frametime", "custom_text=Sage", "exec=cat "):
            self.assertIn(opt, st["env"])
            self.assertIn(opt, body)

    def test_long_window_stats(self):
        m = Metrics()
        m.home = tempfile.mkdtemp()
        os.makedirs(m.folder())
        with open(os.path.join(m.folder(), "g.csv"), "w") as fh:
            fh.write(HEAD + rows(0, 1200))
        out = m._mango(time.time() - 5, 600)
        self.assertIn("0.1% low", out)
        self.assertIn("first third", out)

    def test_clear_logs_removes_all(self):
        m = Metrics()
        m.home = tempfile.mkdtemp()
        os.makedirs(m.folder())
        open(os.path.join(m.folder(), "a.csv"), "w").write(HEAD)
        m.clear_logs()
        self.assertFalse(os.listdir(m.folder()))


if __name__ == "__main__":
    unittest.main()
