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
    spec = importlib.util.spec_from_file_location("plugin_main_chats", root / "main.py")
    module = importlib.util.module_from_spec(spec)
    sys.path.insert(0, str(root))
    spec.loader.exec_module(module)
    return module


class ChatsTest(unittest.TestCase):
    def test_one_chat_per_game_and_clear(self):
        m = load_main()
        p = m.Plugin()
        chats = p._chats()
        p._save_chat(chats, "100", [{"role": "user", "text": "x"}])
        p._save_chat(chats, "200", [{"role": "user", "text": "y"}])
        got = lambda k: asyncio.run(p.get_state(k))["history"]
        self.assertEqual(got("100")[0]["text"], "x")
        self.assertEqual(got("200")[0]["text"], "y")
        asyncio.run(p.clear_history("100"))
        self.assertEqual(got("100"), [])
        self.assertEqual(got("200")[0]["text"], "y")

    def test_clear_keeps_other_chats_photos(self):
        m = load_main()
        p = m.Plugin()
        thumbs = {"100": "data:a", "200": "data:b"}
        for key, thumb in thumbs.items():
            p._keep_full([(thumb, "aGk=")])
            p._save_chat(p._chats(), key, [{"role": "user", "text": "x", "thumb": thumb}])
        asyncio.run(p.clear_history("100"))
        self.assertEqual(asyncio.run(p.shot_full("data:a")), "")
        self.assertEqual(asyncio.run(p.shot_full("data:b")), "aGk=")

    def test_list_chats_recent_first_with_game_names(self):
        m = load_main()
        p = m.Plugin()
        chats = p._chats()
        p._save_chat(chats, "100", [{"role": "user", "text": "a", "game": "Hunt: Showdown"}, {"role": "model", "text": "b"}])
        p._save_chat(chats, "", [{"role": "user", "text": "geral"}])
        p._save_chat(chats, "200", [{"role": "user", "text": "c"}])  # chat antigo, sem nome guardado
        got = asyncio.run(p.list_chats())
        self.assertEqual([c["key"] for c in got], ["200", "100"])  # geral fica de fora; o mais recente vem primeiro
        self.assertEqual(got[1], {"key": "100", "game": "Hunt: Showdown", "n": 1})
        self.assertEqual(got[0]["game"], "")

    def test_prompt_guards_against_invented_names(self):
        m = load_main()
        self.assertIn("misspelled or misheard", m.SYSTEM)
        self.assertIn("Never invent", m.SYSTEM)

    def test_old_list_becomes_general_chat(self):
        m = load_main()
        p = m.Plugin()
        p._save(p._hist(), [{"role": "user", "text": "old"}])
        self.assertEqual(p._chats()[""][0]["text"], "old")

    def test_compact_history_is_short(self):
        m = load_main()
        hist = [{"role": "user" if i % 2 == 0 else "model", "text": "a" * 2000} for i in range(30)]
        hist[-2]["ctx"] = "b" * 5000
        out = m.compact_history(hist)
        self.assertLess(len(out), 5500)
        self.assertIn("Assistant:", out)

    def test_history_size_per_ai(self):
        m = load_main()
        hist = [{"role": "user" if i % 2 == 0 else "model", "text": f"msg{i}"} for i in range(10)]
        self.assertEqual(m.compact_history(hist, n=0), "")
        self.assertEqual(m.compact_history(hist, n=4).count("msg"), 4)
        self.assertIn("msg9", m.compact_history(hist, n=4))
        self.assertNotIn("msg5", m.compact_history(hist, n=4))

    def test_history_default_and_setter(self):
        m = load_main()
        p = m.Plugin()
        run = asyncio.run
        run(p.install_provider("groq"))
        sizes = lambda: {x["id"]: x["history_n"] for x in run(p.get_state())["providers"]}
        self.assertEqual(sizes(), {"google": 4, "openrouter": 4, "groq": 4, "orcarouter": 4})
        run(p.set_history("groq", 2))
        run(p.set_history("google", 99))
        run(p.set_history("openrouter", 1))  # não instalada: ignorada
        self.assertEqual(sizes()["groq"], 2)
        self.assertEqual(sizes()["google"], 8)
        self.assertEqual(sizes()["openrouter"], 4)


if __name__ == "__main__":
    unittest.main()
