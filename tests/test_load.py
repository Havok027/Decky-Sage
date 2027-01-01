"""Carrega o main.py como o Decky faz: sem a pasta do plugin no sys.path."""
import importlib.util
import logging
import sys
import tempfile
import types
import unittest
from pathlib import Path


def load_main():
    root = Path(__file__).resolve().parents[1]
    decky = types.ModuleType("decky")
    decky.logger = logging.getLogger("test")
    decky.DECKY_PLUGIN_SETTINGS_DIR = decky.DECKY_PLUGIN_RUNTIME_DIR = tempfile.mkdtemp()
    sys.modules["decky"] = decky
    sys.path[:] = [p for p in sys.path if Path(p or ".").resolve() != root]
    spec = importlib.util.spec_from_file_location("plugin_main", root / "main.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class LoadTest(unittest.TestCase):
    def test_backend_loads(self):
        module = load_main()
        self.assertIsNotNone(module.Plugin._recorder)
        self.assertIsNotNone(module.Plugin._shot)

    def test_trim_extra_keeps_correction_log_and_format(self):
        # Reenvio longo: ordem no começo, log cedo, formato no fim, sessão gigante no meio.
        trim = load_main().trim_extra
        extra = ("[Correction retry. previous reply proposed NO change.]\n"
                 "[Settings request. FPS avg 47, 1% low 24. Dominant bottleneck: GPU.]\n"
                 + "Saved session filler. " * 600
                 + '"Ajustar: <parameter>"\n"Se sobrar FPS:" <tip>]')
        self.assertGreater(len(extra), 8000)
        cut = trim(extra)
        self.assertLessEqual(len(cut), 8000)
        self.assertIn("Correction retry", cut)
        self.assertIn("avg 47", cut)
        self.assertIn("Ajustar: <parameter>", cut)
        self.assertIn("Se sobrar FPS", cut)
        self.assertEqual(trim("curto"), "curto")
        self.assertLessEqual(len(trim(extra, 2500)), 2500)
        self.assertIn("Correction retry", trim(extra, 2500))


if __name__ == "__main__":
    unittest.main()
