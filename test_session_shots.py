import asyncio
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
    spec = importlib.util.spec_from_file_location("plugin_main_session", root / "main.py")
    module = importlib.util.module_from_spec(spec)
    sys.path.insert(0, str(root))
    spec.loader.exec_module(module)
    return module


class SessionShotsTest(unittest.TestCase):
    def test_pinned_photo_survives_prune_and_clear_history(self):
        m = load_main()
        p = m.Plugin()
        p._keep_full([("data:session", "aGk=")])
        self.assertTrue(asyncio.run(p.pin_shots("100", ["data:session"])))
        for i in range(30):  # poda das recentes não pode levar a foto da sessão
            p._keep_full([(f"data:{i}", "aGk=")])
        self.assertEqual(asyncio.run(p.shot_full("data:session")), "aGk=")
        p._save_chat(p._chats(), "100", [{"role": "user", "text": "x", "thumb": "data:session"}])
        asyncio.run(p.clear_history("100"))
        self.assertEqual(asyncio.run(p.shot_full("data:session")), "aGk=")

    def test_unpin_deletes_only_that_game_photo(self):
        m = load_main()
        p = m.Plugin()
        for appid, thumb in (("100", "data:a"), ("200", "data:b")):
            p._keep_full([(thumb, "aGk=")])
            asyncio.run(p.pin_shots(appid, [thumb]))
        asyncio.run(p.unpin_shots("100"))  # reiniciar a captura do jogo 100
        self.assertEqual(asyncio.run(p.shot_full("data:a")), "")
        self.assertEqual(asyncio.run(p.shot_full("data:b")), "aGk=")

    def test_repin_replaces_old_session_photo(self):
        m = load_main()
        p = m.Plugin()
        p._keep_full([("data:old", "aGk="), ("data:new", "aGk=")])
        asyncio.run(p.pin_shots("100", ["data:old"]))
        asyncio.run(p.pin_shots("100", ["data:new"]))
        self.assertEqual(asyncio.run(p.shot_full("data:old")), "")
        self.assertEqual(asyncio.run(p.shot_full("data:new")), "aGk=")


if __name__ == "__main__":
    unittest.main()
