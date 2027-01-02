"""Instalação, ordem e conversão de mensagens."""
import asyncio
import importlib.util
import logging
import sys
import tempfile
import types
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


def load_main():
    decky = types.ModuleType("decky")
    decky.logger = logging.getLogger("test")
    decky.DECKY_PLUGIN_SETTINGS_DIR = decky.DECKY_PLUGIN_RUNTIME_DIR = tempfile.mkdtemp()
    sys.modules["decky"] = decky
    spec = importlib.util.spec_from_file_location("plugin_providers", ROOT / "main.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class ProviderTest(unittest.TestCase):
    def test_install_order_uninstall(self):
        plugin, run = load_main().Plugin(), asyncio.run
        run(plugin.install_provider("groq"))
        run(plugin.move_provider("groq", -1))
        self.assertEqual(run(plugin.get_state())["providers"][0]["id"], "groq")
        run(plugin.uninstall_provider("groq"))
        self.assertEqual(run(plugin.get_state())["provider"], "google")

    def test_claude_removed(self):
        plugin = load_main().Plugin()
        plugin._save(plugin._cfg(), {"provider": "claude", "installed": ["claude"], "claude": {"model": "x"}})
        plugin._drop_claude()
        self.assertEqual(plugin._load(plugin._cfg(), {}), {"provider": "google", "installed": []})

    def test_image_message(self):
        import openai_compat

        out = openai_compat.messages([{"role": "user", "parts": [
            {"text": "isto?"}, {"inlineData": {"mimeType": "image/png", "data": "AA"}}]}], "s")
        self.assertEqual(out[1]["content"][1]["image_url"]["url"], "data:image/png;base64,AA")

    def test_openrouter_order(self):
        load_main()
        import openrouter as o

        live = ["x/novo:free", "google/gemma-4-31b-it:free", "openrouter/free", "nvidia/nemotron-3.5-super-vl:free"]
        self.assertEqual(o.ranked(live), ["nvidia/nemotron-3.5-super-vl:free", "google/gemma-4-31b-it:free", "x/novo:free"])
        o.CACHE.update(at=9e12, ids=live)
        self.assertEqual(o.options()[-1], ("openrouter/free", "auto"))
        self.assertEqual(o.options()[0][1], "best")
        self.assertEqual(o.queue(o.DEFAULT_MODEL)[-1], "openrouter/free")
        self.assertEqual(o.queue("openrouter/free")[0], "openrouter/free")
        self.assertEqual(o.queue("google/gemma-4-31b-it:free")[0], "google/gemma-4-31b-it:free")
        o.CACHE.update(at=0.0, ids=[])

    def test_openrouter_modalities(self):
        load_main()
        import openrouter as o

        o.CACHE.update(at=9e12, ids=["nvidia/nemotron-3.5-super-vl:free", "google/gemma-4-31b-it:free"], text=[])
        text, shot = o.queue(o.DEFAULT_MODEL), o.queue(o.DEFAULT_MODEL, image=True)
        self.assertIn("nvidia/nemotron-3-ultra-550b-a55b:free", text)
        self.assertLess(text.index("z-ai/glm-5.3:free"), text.index("nvidia/nemotron-3-ultra-550b-a55b:free"))  # texto: GLM antes do Ultra
        self.assertIn("z-ai/glm-5.3:free", text)
        for m in o.TEXT:
            self.assertNotIn(m, shot)  # print: só modelos com visão
        self.assertNotEqual(o.queue("z-ai/glm-5.3:free", image=True)[0], "z-ai/glm-5.3:free")  # texto não recebe print
        self.assertEqual(o.queue("z-ai/glm-5.3:free")[0], "z-ai/glm-5.3:free")
        every = [m for m, _ in o.options()] + [m for m, _ in o.MODELS]
        self.assertTrue(all(m.endswith(":free") or m == o.FREE for m in every))  # nada pago
        self.assertIn("nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free", [m for m, _ in o.MODELS])
        self.assertEqual(o.STATIC, ["nvidia/nemotron-3.5-super-vl:free", "google/gemma-4-31b-it:free",
                                    "google/gemma-4-26b-a4b-it:free", "particle-ai/particle-1:free",
                                    "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"])  # ordem com print
        self.assertTrue(o.sees_images("particle-ai/particle-1:free"))
        self.assertTrue(o.sees_images("nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"))
        # modelo salvo de slug morto cai no sucessor, sem quebrar
        self.assertEqual(o.queue("nvidia/nemotron-3-nano-omni:free", image=True)[0],
                         "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free")
        self.assertEqual(o.queue("nvidia/nemotron-3-ultra:free")[0], "nvidia/nemotron-3-ultra-550b-a55b:free")
        self.assertNotIn("nvidia/nemotron-3-ultra:free", o.queue("nvidia/nemotron-3-ultra:free"))
        o.CACHE.update(at=0.0, ids=[], text=[])

    def test_openrouter_free_deepseek_kimi(self):
        load_main()
        import openrouter as o

        data = {"data": [
            {"id": "deepseek/deepseek-v4.1-flash", "architecture": {"input_modalities": ["text", "image"]}},
            {"id": "moonshotai/kimi-k3", "architecture": {"input_modalities": ["text", "image"]}},
            {"id": "tngtech/deepseek-r1t2-chimera:free", "architecture": {"input_modalities": ["text"]}},
            {"id": "moonshotai/kimi-vl:free", "architecture": {"input_modalities": ["text", "image"]}},
            {"id": "x/outro:free", "architecture": {"input_modalities": ["text"]}}]}
        self.assertEqual(o.free_text(data), ["tngtech/deepseek-r1t2-chimera:free"])  # pagos e de outras famílias ficam fora
        self.assertEqual(o.free_vision(data), ["moonshotai/kimi-vl:free"])
        o.CACHE.update(at=9e12, ids=o.free_vision(data), text=o.free_text(data))
        self.assertIn("tngtech/deepseek-r1t2-chimera:free", o.queue(o.DEFAULT_MODEL))
        self.assertNotIn("tngtech/deepseek-r1t2-chimera:free", o.queue(o.DEFAULT_MODEL, image=True))
        o.CACHE.update(at=0.0, ids=[], text=[])

    def test_audio_never_reaches_text_models(self):
        import openai_compat

        out = openai_compat.messages([{"role": "user", "parts": [
            {"text": "oi"}, {"inlineData": {"mimeType": "audio/wav", "data": "AA"}}]}], "s")
        self.assertEqual(out[1]["content"], "oi")

    def test_chain_audio_only_gemini(self):
        main = load_main()
        cfg = {"key": "g", "installed": ["openrouter", "groq"], "openrouter": {"key": "o"}, "groq": {"key": "q"}}
        self.assertEqual({p.id for p, _ in main.chain(cfg, True, False)}, {"google"})
        self.assertEqual({p.id for p, _ in main.chain(cfg, False, True)}, {"google", "openrouter"})

    def test_whisper_fallback(self):
        main = load_main()
        plugin = main.Plugin()
        groq = main.providers.PROVIDERS["groq"].module
        groq.transcribe = lambda key, wav, timeout=30: "como derroto o chefe"
        cfg = {"installed": ["groq"], "groq": {"key": "q"}}
        parts = [{"text": main.AUDIO_Q}, {"inlineData": {"mimeType": "audio/wav", "data": "AA"}}]
        self.assertTrue(asyncio.run(plugin._transcribe(cfg, b"x", parts)))
        self.assertIn("como derroto o chefe", parts[1]["text"])
        self.assertFalse(any("inlineData" in p for p in parts))
        self.assertFalse(asyncio.run(plugin._transcribe({"installed": []}, b"x", [])))  # sem Groq: não transcreve

    def test_transcribe_detail_audio(self):
        # Detalhe extra por voz: transcreve a gravação atual e devolve o texto p/ conferir no campo.
        main = load_main()
        plugin = main.Plugin()
        class Rec:
            pcm = b"x"
            def wav(self): return b"wav"
            async def cancel(self): self.pcm = b""
        plugin._recorder = Rec()
        groq = main.providers.PROVIDERS["groq"].module
        groq.transcribe = lambda key, wav, timeout=30: "manter sombra no alto"
        plugin._load = lambda path, default: {"installed": ["groq"], "groq": {"key": "q"}}
        self.assertEqual(asyncio.run(plugin.transcribe_audio()), "manter sombra no alto")
        self.assertEqual(plugin._recorder.pcm, b"")  # gravação consumida
        self.assertEqual(asyncio.run(plugin.transcribe_audio()), "")  # sem gravação: vazio, sem erro

    def test_orcarouter(self):
        load_main()
        import json
        import orcarouter as r

        data = {"data": {"models": [{"free_alias": "deepseek/deepseek-v4.1-flash-1214-free"}, {"free_alias": "z-ai/glm-5.3-flash-free"},
                                    {"free_alias": "x/novo-free"}, {"free_alias": ""}]}}
        self.assertEqual(r.live(data), ["deepseek/deepseek-v4.1-flash-1214-free", "z-ai/glm-5.3-flash-free", "x/novo-free"])
        r.CACHE.update(at=9e12, ids=r.live(data))
        self.assertEqual(r.queue(r.DEFAULT_MODEL, image=True), ["deepseek/deepseek-v4.1-flash-1214-free"])  # print: só DeepSeek
        self.assertIn("z-ai/glm-5.3-flash-free", r.queue(r.DEFAULT_MODEL))
        self.assertTrue(all(m.endswith("-free") for m, _ in r.options()))  # nada pago
        wait = json.dumps({"error": {"metadata": {"reason": "err_free_rate", "retry_after_seconds": 37}}})
        self.assertEqual(r.dead_until(wait, 100.0), 138.0)
        denied = json.dumps({"error": {"metadata": {"reason": "err_free_access_denied"}}})
        self.assertEqual(r.dead_until(denied, 0.0), 6 * 3600)
        r.CACHE.update(at=0.0, ids=[])

    def test_whisper_model(self):
        load_main()
        import groq

        self.assertEqual(groq.STT_MODEL, "whisper-large-v3-turbo")
        self.assertNotIn(groq.STT_MODEL, [m for m, _ in groq.MODELS])


if __name__ == "__main__":
    unittest.main()
