import asyncio
import base64
import hashlib
import importlib
import json
import os
import shutil
import socket
import ssl
import sys
import time
import urllib.error
import urllib.request
from typing import Any, Dict, List

import decky  # type: ignore

# O Decky carrega o main.py sem incluir a pasta do plugin no sys.path.
PLUGIN_DIR = os.path.dirname(os.path.abspath(__file__))
if PLUGIN_DIR not in sys.path:
    sys.path.insert(0, PLUGIN_DIR)


import providers  # noqa: E402
from ai_http import error_body  # noqa: E402


def optional(module: str, name: str) -> Any:
    """Recurso isolado: se falhar ao carregar, o chat continua funcionando."""
    try:
        return getattr(importlib.import_module(module), name)()
    except Exception as err:  # qualquer falha só desativa o recurso
        decky.logger.error(f"Módulo {module} indisponível: {err}")
        return None

PROTON_TAIL = ("Also recommend the best Proton version for this game (installed or one to install), given the detected one "
               "and its launch flags. If a ProtonDB summary or Steam Deck status is given in the request, use it for the Proton verdict and say it is "
               "community data; otherwise say your Proton advice comes from general knowledge, not live ProtonDB data.")
LANGS = {"pt": "Brazilian Portuguese", "en": "English", "es": "Spanish"}
PERF_TAIL = ("Answer in four short parts, in plain text. 1) Bottleneck: use the plugin's Findings and never contradict them; if they say no bottleneck was found, say so, do not describe stutter or instability that the Findings do not list (min and max FPS alone do not prove it), and offer only optional improvements. "
             "2) Adjustments, ordered by expected effect, each with the reason and the expected result: FPS swings or stutter without heat or load -> cap the FPS at the target or lower "
             "and check the shader cache; hot with FPS falling -> lower TDP or GPU clock, or lower render resolution and upscaling; GPU saturated and below target -> lower render "
             "resolution, use or adjust FSR, lower heavy graphics settings; CPU-bound -> lower object density, shadows and view distance, try another Proton; power limit reached with low clocks -> "
             "raise TDP only if battery and temperature allow; RAM nearly full -> lower texture quality. Also judge the chosen upscaler (FSR, FSR 4 mod) and frame generation against the numbers. "
             "3) ProtonDB: Proton and launch options, as community reports. 4) How to verify: apply one change at a time and analyze again. "
             "ALWAYS state a suggested TDP in watts, inside this device's real TDP range, for the current power state in the Device line; "
             "if it is plugged in, the device may allow a higher TDP, so also give the on-battery value (or the plugged-in one when on battery), as a value to test. "
             "If a metric is missing, say so. Keep it short.")
DEAD: Dict[str, float] = {}  # só na memória: "ia:modelo" -> até quando fica fora da fila (zera ao reiniciar)
SYSTEM = ("You are a concise research assistant on a handheld gaming PC running SteamOS. The exact device is given "
          "in the [Device: ...] line of each message; never assume it is a Steam Deck unless that line says so. "
          "Answer in the user's language, in short plain text without Markdown. Say when you are unsure. "
          "When a game is named, the question is about that game. Names of characters, items, places and mechanics may be "
          "misspelled or misheard (typed or by voice): first match them to the closest real name in that game and say so "
          "(for example: you probably mean X). Never invent characters, places, items or mechanics: if you are not sure the "
          "thing exists in that game, say you are not sure instead of guessing.")
MAX_SHOTS = 4  # prints por mensagem
MAX_CHATS = 30  # chats por jogo guardados; os mais antigos saem primeiro


HIST_DEFAULT, HIST_MAX = 4, 8  # mensagens do chat enviadas a cada IA (ajustável por IA em Configurações)


def hist_n(cfg: Dict[str, Any], prov: Any) -> int:
    """Quantas mensagens anteriores esta IA recebe. 0 = só a pergunta atual."""
    own = cfg if prov.id == providers.DEFAULT else (cfg.get(prov.id) or {})
    try:
        n = int(own.get("hist_n", HIST_DEFAULT))
    except (TypeError, ValueError):
        n = HIST_DEFAULT
    return max(0, min(HIST_MAX, n))


def trim_extra(extra: str, limit: int = 8000) -> str:
    """Corta o contexto sem comer o crítico: guarda o começo (ordem de correção, regras e log da
    medição, que o frontend põe primeiro) e o fim (formato da resposta). Só o meio — histórico da
    sessão — sai. Limite igual ao de antes: não gasta mais tokens, só corta no lugar certo."""
    if len(extra) <= limit:
        return extra
    marker = "\n[...middle of the request trimmed to save tokens; start and end kept...]\n"
    room = limit - len(marker)
    head = room * 2 // 3
    return extra[:head] + marker + extra[-(room - head):]


def compact_history(history: List[Dict[str, Any]], budget: int = 3500, n: int = HIST_MAX) -> str:
    """Resumo único do chat do jogo para a API: poucas linhas curtas e só o último contexto de medições. O chat
    continua inteiro na tela; só o que vai para a IA é enxuto (menos tokens por pergunta)."""
    if n <= 0:
        return ""
    msgs = [m for m in history if m.get("role") != "system" and m.get("text")][-n:]
    ctx = next((m["ctx"] for m in reversed(msgs) if m.get("ctx")), "")
    lines: List[str] = []
    used = 0
    for m in reversed(msgs):
        text = " ".join(str(m["text"]).split())
        if m["role"] == "model":
            line = f"Assistant: {text[:500]}"
        else:
            n = len(m.get("thumbs") or ([m["thumb"]] if m.get("thumb") else []))
            note = f" [{n} screenshot(s) were attached to this message; the images are not resent]" if n else ""
            line = f"User: {text[:300]}{note}"
        if used + len(line) > budget:
            break
        lines.append(line)
        used += len(line)
    if not lines:
        return ""
    out = "[Earlier messages of this game chat, oldest first. Context only; do not repeat them.]\n" + "\n".join(reversed(lines))
    return out + (f"\n[Data sent with the last request that had it: {ctx[:1200]}]" if ctx else "")


def parse_ini(text: str) -> Dict[str, str]:
    out: Dict[str, str] = {}
    for line in text.splitlines():
        name, sep, value = line.strip().partition("=")
        name = name.strip().upper()
        if sep and name in {n for p in providers.PROVIDERS.values() for n in (p.ini_key, p.ini_model) if n}:
            out[name] = value.strip().strip("\"'")
    return out


GEN = {"n": 0}  # cada pergunta nova ou parada invalida a anterior


STYLES = {
    "short": ("[Answer style: SHORT. Be direct and objective, at most 3 short sentences, no preamble.]", 400),
    "long": ("[Answer style: DETAILED. Give a complete explanation with context and step-by-step instructions when useful.]", 2048),
}


TOTAL_TIMEOUT = 90
TEXT_TIMEOUT, IMAGE_TIMEOUT = 30, 45
SKIP = (402, 404, 413, 429, 500, 502, 503, 529)  # salta na hora para o próximo, sem esperar


AUDIO_Q = "Answer what is asked in the attached audio."


def _timed_out(err: BaseException) -> bool:
    reason = getattr(err, "reason", err)
    return isinstance(reason, (TimeoutError, socket.timeout, asyncio.TimeoutError))


def ready(cfg: Dict[str, Any]) -> List[str]:
    """IAs que podem responder, na ordem de fallback."""
    off = cfg.get("disabled", [])
    return [p for p in providers.order(cfg)
            if p not in off and providers.settings(cfg, providers.PROVIDERS[p]).get("key")]


def chain(cfg: Dict[str, Any], audio: bool, image: bool) -> List[tuple]:
    """Fila (IA, modelo). Sem troca automática: só a IA e o modelo selecionados."""
    if not cfg.get("autoswitch", True):
        prov = providers.current(cfg)
        ok = providers.settings(cfg, prov).get("key") and (prov.audio or not audio) and (prov.vision or not image)
        return [(prov, providers.model_of(cfg, prov))] if ok else []
    out = []
    for pid in ready(cfg):
        prov = providers.PROVIDERS[pid]
        if (audio and not prov.audio) or (image and not prov.vision):
            continue
        out += [(prov, m) for m in prov.module.queue(providers.model_of(cfg, prov), image)]
    return out


class Plugin:
    _recorder = optional("audio", "Recorder")
    _shot = optional("media", "Screenshot")
    _device = optional("device", "Device")
    _metrics = optional("metrics", "Metrics")
    _protondb = optional("protondb", "ProtonDB")
    _dev_cache: Dict[str, str] = {}

    async def get_device(self) -> str:
        return await asyncio.to_thread(self._device.name) if self._device else ""


    async def measure(self, seconds: int, target: int = 0, appid: str = "") -> str:
        """Mede o jogo aberto sem chamar a IA. Vazio se cancelado ou sem medidor."""
        if not self._metrics:
            return ""
        self._measure_gen = mine = getattr(self, "_measure_gen", 0) + 1
        block = await self._metrics.sample(max(1, min(int(seconds), 600)), lambda: mine != self._measure_gen, int(target or 0), appid=str(appid or ""))
        return block or ""

    async def measure_fps(self) -> int:
        return int(getattr(self._metrics, "live_fps", 0) or 0)

    async def cancel_measure(self) -> None:
        self._measure_gen = getattr(self, "_measure_gen", 0) + 1  # a medição em curso vê e para o filho

    async def take_shot(self) -> bool:
        return await self._shot.take() if self._shot else False

    async def shot_preview(self) -> str:
        """PNG do print atual em base64; o frontend reduz para miniatura."""
        return await asyncio.to_thread(self._shot.b64) if self._shot else ""

    SHOTS_KEEP = 24  # fotos grandes guardadas em disco (as mais recentes)

    def _shots_dir(self) -> str:
        return os.path.join(decky.DECKY_PLUGIN_RUNTIME_DIR, "shots")

    @staticmethod
    def _shot_name(thumb: str) -> str:
        return hashlib.sha1(thumb.encode()).hexdigest()[:20] + ".jpg"

    def _pinned_path(self) -> str:
        return self._path(decky.DECKY_PLUGIN_RUNTIME_DIR, "session_shots.json")

    def _pinned(self) -> Dict[str, List[str]]:
        """Fotos das configurações guardadas por jogo (sessão de otimização/gargalo): fora da poda."""
        data = self._load(self._pinned_path(), {})
        return data if isinstance(data, dict) else {}

    def _pinned_names(self) -> set:
        return {self._shot_name(t) for thumbs in self._pinned().values() if isinstance(thumbs, list) for t in thumbs if t}

    async def pin_shots(self, appid: str = "", thumbs: Any = None) -> bool:
        """Fixa as fotos da sessão deste jogo; as da sessão anterior dele, se saíram, são apagadas."""
        if not appid:
            return False
        keep = [t for t in (thumbs or []) if isinstance(t, str) and t][:MAX_SHOTS]
        pinned = self._pinned()
        old = pinned.get(appid, [])
        pinned[appid] = keep
        self._save(self._pinned_path(), pinned)
        others = self._pinned_names()
        for thumb in old:
            if thumb not in keep and self._shot_name(thumb) not in others:
                try:
                    os.remove(os.path.join(self._shots_dir(), self._shot_name(thumb)))
                except OSError:
                    pass
        return True

    async def unpin_shots(self, appid: str = "") -> bool:
        """Reiniciar a captura: solta e apaga as fotos guardadas deste jogo (só as dele)."""
        if not appid:
            return False
        pinned = self._pinned()
        old = pinned.pop(appid, [])
        self._save(self._pinned_path(), pinned)
        others = self._pinned_names()
        for thumb in old:
            if self._shot_name(thumb) not in others:
                try:
                    os.remove(os.path.join(self._shots_dir(), self._shot_name(thumb)))
                except OSError:
                    pass
        return True

    def _keep_full(self, pairs: List[tuple]) -> None:
        """Guarda o JPEG enviado, para abrir o print do chat em boa resolução mesmo depois de reiniciar.
        As fotos fixas da sessão não entram na poda das recentes."""
        try:
            folder = self._shots_dir()
            os.makedirs(folder, exist_ok=True)
            for thumb, data in pairs:
                if thumb and data:
                    with open(os.path.join(folder, self._shot_name(thumb)), "wb") as f:
                        f.write(base64.b64decode(data))
            pinned = self._pinned_names()
            files = sorted((os.path.join(folder, n) for n in os.listdir(folder) if n not in pinned), key=os.path.getmtime)
            for old in files[:-self.SHOTS_KEEP]:
                os.remove(old)
        except Exception as err:
            decky.logger.warning(f"Prints: não guardou a foto grande: {err}")

    async def shot_full(self, thumb: str = "") -> str:
        """JPEG em boa resolução (base64) de um print do chat; vazio se não existir mais."""
        def read() -> str:
            try:
                path = os.path.join(self._shots_dir(), self._shot_name(thumb))
                return base64.b64encode(open(path, "rb").read()).decode() if thumb and os.path.isfile(path) else ""
            except OSError:
                return ""
        return await asyncio.to_thread(read)

    async def cancel_ask(self) -> None:
        GEN["n"] += 1

    async def discard_shot(self) -> None:
        if self._shot:
            self._shot.discard()

    async def start_audio(self) -> str:
        if not self._recorder:
            return "MIC|módulo de áudio indisponível"
        return await self._recorder.start()

    async def stop_audio(self) -> float:
        """Segundos gravados; 0 se curto demais, -1 se só houve silêncio."""
        if not self._recorder:
            return 0
        seconds = await self._recorder.stop()
        if seconds >= 0.5 and self._recorder.silent:
            await self._recorder.cancel()
            return -1
        if seconds < 0.5:
            await self._recorder.cancel()
            return 0
        return seconds

    async def play_audio(self, key: int) -> bool:
        try:
            return await self._recorder.play(key) if self._recorder else False
        except OSError as err:
            decky.logger.warning(f"Reprodução: {err}")
            return False

    async def transcribe_audio(self) -> str:
        """Detalhe extra por voz: transcreve a gravação atual para o usuário conferir no campo.
        Whisper (Groq) se houver; senão o Gemini ouve e devolve só o texto. Vazio se falhar."""
        clip = self._recorder.wav() if self._recorder and self._recorder.pcm else b""
        if not clip:
            return ""
        cfg = self._load(self._cfg(), {})
        try:
            if "groq" in ready(cfg):
                prov = providers.PROVIDERS["groq"]
                text = await asyncio.wait_for(asyncio.to_thread(prov.module.transcribe, providers.settings(cfg, prov)["key"], clip, 30), 35)
            elif "google" in ready(cfg):
                prov = providers.PROVIDERS["google"]
                parts = [{"text": "Transcribe this voice message verbatim, in its original language. Reply with the transcription only, nothing else."},
                         {"inlineData": {"mimeType": "audio/wav", "data": base64.b64encode(clip).decode()}}]
                reply = await asyncio.wait_for(asyncio.to_thread(
                    prov.module.call, providers.settings(cfg, prov)["key"], providers.model_of(cfg, prov),
                    [{"role": "user", "parts": parts}], False, 512, "", 30), 35)
                text = reply.get("text") or ""
            else:
                return ""
        except Exception as err:
            decky.logger.warning(f"Transcrição do detalhe: {err!r}")
            return ""
        finally:
            await self.cancel_audio()
        return str(text).strip()[:500]

    async def cancel_audio(self) -> None:
        if self._recorder:
            await self._recorder.cancel()

    def _path(self, base: str, name: str) -> str:
        os.makedirs(base, exist_ok=True)
        return os.path.join(base, name)

    def _load(self, path: str, default: Any) -> Any:
        try:
            with open(path, encoding="utf-8") as fh:
                return json.load(fh)
        except (OSError, ValueError):
            return default

    def _save(self, path: str, data: Any) -> None:
        # grava em um temporário e troca: desligar no meio não corrompe chave nem histórico
        tmp = f"{path}.tmp"
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(data, fh, ensure_ascii=False)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp, path)

    def _cfg(self) -> str:
        return self._path(decky.DECKY_PLUGIN_SETTINGS_DIR, "settings.json")

    def _hist(self) -> str:
        return self._path(decky.DECKY_PLUGIN_RUNTIME_DIR, "history.json")

    def _chats(self) -> Dict[str, List[Dict[str, Any]]]:
        """Um chat por jogo (chave = appid). \"\" é o chat geral. Aceita o formato antigo (lista única)."""
        data = self._load(self._hist(), {})
        if isinstance(data, list):
            return {"": data} if data else {}
        return data if isinstance(data, dict) else {}

    def _save_chat(self, chats: Dict[str, List[Dict[str, Any]]], chat: str, msgs: List[Dict[str, Any]]) -> None:
        chats.pop(chat, None)
        if msgs:
            chats[chat] = msgs[-40:]
        extra = [k for k in chats if k != ""][: max(0, len(chats) - MAX_CHATS)]
        for key in extra:
            chats.pop(key)
        self._save(self._hist(), chats)

    async def _device_line(self) -> str:
        """Aparelho real (nome, SO, tela, RAM), enviado em toda pergunta para a IA não presumir Steam Deck."""
        if "line" not in self._dev_cache:
            def build() -> str:
                dev, met = self._device, self._metrics
                bits = [dev.name() if dev else "", dev.os_name() if dev else "",
                        f"screen {met.screen()}" if met and met.screen() else "",
                        f"{dev.ram_gb()} GB RAM" if dev and dev.ram_gb() else ""]
                return "; ".join(b for b in bits if b)
            self._dev_cache["line"] = await asyncio.to_thread(build)
        info = self._dev_cache["line"]
        power = await asyncio.to_thread(self._device.power) if self._device else ""  # muda a toda hora: não fica em cache
        return (f"[Device: {info or 'unknown handheld PC'}{f'; power: {power}' if power else ''}. Use only this device's real specs "
                "(screen, TDP range, battery); do not assume it is a Steam Deck. The TDP a device allows can be higher when plugged in.]")




    async def get_state(self, chat: str = "") -> Dict[str, Any]:
        cfg = self._load(self._cfg(), {})
        prov = providers.current(cfg)
        have, off, usable = providers.installed(cfg), cfg.get("disabled", []), ready(cfg)
        listed = providers.order(cfg) + [p for p in providers.PROVIDERS if p not in have]
        auto = cfg.get("autoswitch", True)
        return {"has_key": bool(providers.settings(cfg, prov).get("key")), "ready": bool(usable),
                "search": cfg.get("search", False), "model": providers.model_of(cfg, prov), "style": cfg.get("style", "normal"),
                "models": [{"id": m, "group": g} for m, g in prov.module.options()], "autoswitch": auto,
                "provider": prov.id, "audio_ok": ("google" in usable or "groq" in usable) if auto else (prov.audio or "groq" in usable),
                "providers": [{**providers.public(providers.PROVIDERS[p]), "installed": p in have, "enabled": p not in off,
                               "has_key": bool(providers.settings(dict(cfg), providers.PROVIDERS[p]).get("key")),
                               "history_n": hist_n(cfg, providers.PROVIDERS[p])} for p in listed],
                "history": [{k: v for k, v in m.items() if k != "ctx"} for m in self._chats().get(chat, [])]}

    async def set_enabled(self, pid: str, on: bool) -> None:
        cfg = self._load(self._cfg(), {})
        off = [p for p in cfg.get("disabled", []) if p != pid]
        cfg["disabled"] = off if on else off + [pid]
        self._save(self._cfg(), cfg)

    async def move_provider(self, pid: str, delta: int) -> None:
        cfg = self._load(self._cfg(), {})
        order = providers.order(cfg)
        if pid not in order:
            return
        old = order.index(pid)
        new = max(0, min(len(order) - 1, old + (1 if delta > 0 else -1)))
        order.insert(new, order.pop(old))
        cfg["order"] = order
        self._save(self._cfg(), cfg)

    async def set_provider(self, pid: str) -> None:
        cfg = self._load(self._cfg(), {})
        if pid in providers.installed(cfg):
            cfg["provider"] = pid
            self._save(self._cfg(), cfg)

    async def install_provider(self, pid: str) -> bool:
        if pid not in providers.PROVIDERS or pid == providers.DEFAULT:
            return False
        cfg = self._load(self._cfg(), {})
        cfg["installed"] = list(dict.fromkeys([*cfg.get("installed", []), pid]))
        cfg["provider"] = pid
        self._save(self._cfg(), cfg)
        return True

    async def uninstall_provider(self, pid: str) -> bool:
        """Apaga chave, modelo e preferências da IA e volta para o Google."""
        if pid not in providers.PROVIDERS or pid == providers.DEFAULT:
            return False
        GEN["n"] += 1  # descarta uma resposta em andamento
        cfg = self._load(self._cfg(), {})
        cfg.pop(pid, None)
        cfg["installed"] = [p for p in cfg.get("installed", []) if p != pid]
        cfg["provider"] = providers.DEFAULT
        cfg["disabled"] = [p for p in cfg.get("disabled", []) if p != pid]
        for key in [k for k in DEAD if k.startswith(pid + ":")]:
            DEAD.pop(key)
        self._save(self._cfg(), cfg)
        return True

    async def set_style(self, style: str) -> None:
        if style not in ("short", "normal", "long"):
            return
        cfg = self._load(self._cfg(), {})
        cfg["style"] = style
        self._save(self._cfg(), cfg)

    async def set_search(self, on: bool) -> None:
        cfg = self._load(self._cfg(), {})
        cfg["search"] = bool(on)
        self._save(self._cfg(), cfg)

    async def import_key(self, path: str) -> bool:
        try:
            if not path.lower().endswith(".ini") or os.path.getsize(path) > 65536:
                return False
            with open(path, encoding="utf-8-sig") as fh:
                found = parse_ini(fh.read())
        except (OSError, UnicodeError):
            return False
        done = False
        for prov in providers.PROVIDERS.values():
            key, model = found.get(prov.ini_key, ""), found.get(prov.ini_model, "")
            if not self._valid(key):
                continue
            cfg = self._load(self._cfg(), {})
            if prov.id != providers.DEFAULT:
                cfg["installed"] = list(dict.fromkeys([*cfg.get("installed", []), prov.id]))
            own = providers.settings(cfg, prov)
            own["key"] = key
            if model:
                own["model"] = model
            self._save(self._cfg(), cfg)
            done = True
        return done

    async def set_key(self, key: str, pid: str = "") -> bool:
        return self._store(key.strip(), pid)

    async def set_model(self, model: str) -> None:
        cfg = self._load(self._cfg(), {})
        prov = providers.current(cfg)
        providers.settings(cfg, prov)["model"] = model
        DEAD.pop(f"{prov.id}:{model}", None)  # escolha manual: testa de novo
        self._save(self._cfg(), cfg)

    async def set_history(self, pid: str, n: int) -> None:
        cfg = self._load(self._cfg(), {})
        if pid not in providers.installed(cfg):
            return
        providers.settings(cfg, providers.PROVIDERS[pid])["hist_n"] = max(0, min(HIST_MAX, int(n)))
        self._save(self._cfg(), cfg)

    async def set_autoswitch(self, on: bool) -> None:
        cfg = self._load(self._cfg(), {})
        cfg["autoswitch"] = bool(on)
        self._save(self._cfg(), cfg)

    def _valid(self, key: str) -> bool:
        return len(key) >= 20 and key.isascii() and not any(c.isspace() for c in key)

    def _store(self, key: str, pid: str = "") -> bool:
        if not self._valid(key):
            return False
        cfg = self._load(self._cfg(), {})
        prov = providers.PROVIDERS[pid] if pid in providers.installed(cfg) else providers.current(cfg)
        providers.settings(cfg, prov)["key"] = key
        self._save(self._cfg(), cfg)
        return True

    async def test_key(self) -> str:
        """Confere chave e modelo sem gerar texto. Retorna "" se estiver tudo certo."""
        cfg = self._load(self._cfg(), {})
        prov = providers.current(cfg)
        own = providers.settings(cfg, prov)
        if not own.get("key"):
            return "NO_KEY"
        try:
            await asyncio.to_thread(prov.module.check_model, own["key"], providers.model_of(cfg, prov))
        except urllib.error.HTTPError as err:
            return prov.module.error_code(err.code, error_body(err))
        except (urllib.error.URLError, TimeoutError, OSError):
            return "NET"
        return ""

    async def _transcribe(self, cfg: Dict[str, Any], clip: bytes, parts: list) -> bool:
        """Whisper (Groq) vira o áudio em texto dentro da própria pergunta. Falso se não houver Groq ativo ou se falhar."""
        if "groq" not in ready(cfg):
            return False
        prov = providers.PROVIDERS["groq"]
        try:
            text = await asyncio.wait_for(asyncio.to_thread(prov.module.transcribe, providers.settings(cfg, prov)["key"], clip, 30), 35)
        except (urllib.error.URLError, OSError, ValueError, asyncio.TimeoutError) as err:
            decky.logger.warning(f"Whisper: {err!r}")
            return False
        if not text:
            return False
        for i, part in enumerate(parts):
            blob = part.get("inlineData")
            if blob and blob["mimeType"].startswith("audio/"):
                parts[i] = {"text": f"[Transcription of the user's voice message (speech-to-text, may contain errors): {text[:4000]}]"}
            elif part.get("text") == AUDIO_Q:
                parts[i] = {"text": "Answer what is asked in the transcription of the user's voice message."}
        return True

    async def list_chats(self) -> List[Dict[str, Any]]:
        """Chats por jogo guardados, do mais recente ao mais antigo. O chat geral (chave vazia) não entra."""
        chats = self._chats()
        out: List[Dict[str, Any]] = []
        for key in reversed(list(chats)):
            if not key:
                continue
            msgs = chats[key]
            name = next((str(m["game"]) for m in reversed(msgs) if m.get("game")), "")
            out.append({"key": key, "game": name, "n": sum(1 for m in msgs if m.get("role") == "user")})
        return out

    async def clear_history(self, chat: str = "") -> None:
        chats = self._chats()
        for msg in chats.get(chat, []):  # apaga só os áudios e fotos deste chat
            if self._recorder:
                self._recorder.clips.pop(msg.get("clip"), None)
            pinned = self._pinned_names()
            for thumb in msg.get("thumbs") or ([msg["thumb"]] if msg.get("thumb") else []):
                if self._shot_name(thumb) in pinned:
                    continue  # foto da sessão de otimização: só sai no reiniciar a captura
                try:
                    os.remove(os.path.join(self._shots_dir(), self._shot_name(thumb)))
                except OSError:
                    pass
        self._save_chat(chats, chat, [])

    async def ask(self, question: str, game: str = "", audio: bool = False, shot: bool = False,
                  thumb: str = "", photo: str = "",
                  spoiler: bool = False, extra: str = "", metrics: int = 0, lang: str = "", appid: str = "",
                  proton: bool = False, chat: str = "", target: int = 0,
                  more: Any = None, idle: bool = False) -> Dict[str, Any]:
        cfg = self._load(self._cfg(), {})
        if not ready(cfg):
            return {"error": "NO_KEY"}
        GEN["n"] += 1
        gen = GEN["n"]
        if metrics and self._metrics:
            block = await self._metrics.sample(max(1, min(int(metrics), 600)), lambda: gen != GEN["n"], int(target or 0))
            if block is None:
                return {"error": "CANCELLED"}
            extra = f"[{trim_extra(extra, 2500)}\nMeasured on the device while the user played:\n{block}\n{PERF_TAIL}]"
        chats = self._chats()
        history = chats.get(chat, [])
        contents: List[Dict[str, Any]] = []  # o histórico vai resumido dentro da própria pergunta
        clip = self._recorder.wav() if audio and self._recorder and self._recorder.pcm else b""
        parts = [{"text": question or AUDIO_Q}]
        if clip:
            parts.append({"inlineData": {"mimeType": "audio/wav", "data": base64.b64encode(clip).decode()}})
        directive, tokens = STYLES.get(cfg.get("style", "normal"), ("", 1024))
        if any(tag in extra[:600] for tag in ("[Settings request.", "[Bottleneck request.", "[Correction retry.")):
            directive, tokens = "", 2048  # a lista completa não pode ser cortada pelo estilo "curto"
        if extra:
            parts.insert(0, {"text": trim_extra(extra)})
        if directive:
            parts.insert(0, {"text": directive})
        if proton and self._metrics:
            info = await asyncio.to_thread(self._metrics.runtime_info, appid)
            db = ""
            if self._protondb and "ProtonDB summary" not in extra and "ProtonDB: could not" not in extra and appid.isdigit() and int(appid) < 10_000_000:  # atalhos de fora da Steam têm ids enormes
                db = await asyncio.to_thread(self._protondb.summary, appid)
            parts.insert(0, {"text": f"[{info}\n{PROTON_TAIL}{chr(10) + db if db else ''}]"})
        parts.insert(0, {"text": await self._device_line()})
        if lang in LANGS:
            parts.insert(0, {"text": f"[Reply language: {LANGS[lang]}.]"})
        if spoiler:
            parts.insert(0, {"text": "[Spoiler-free mode: do not reveal story, plot twists or unexplored content; give only gradual hints.]"})
        if game:
            note = (f"[Game of this chat: {game[:120]}. The user is NOT playing it right now and no screenshot of it is attached: "
                    "answer about this game from what you know and from the earlier messages.]" if idle
                    else f"[Running game: {game[:120]}. The question is about this game unless it clearly is not.]")
            parts.insert(0, {"text": note})
        jpeg_ok = lambda p: isinstance(p, str) and 0 < len(p) <= 2_000_000 and p.isascii()
        thumb_ok = lambda x: isinstance(x, str) and x.startswith("data:image/jpeg;base64,") and len(x) <= 40_000
        images: List[tuple] = []  # (tipo, base64), na ordem em que os prints foram tirados
        thumbs: List[str] = []
        if shot:
            for item in (more or [])[:MAX_SHOTS - 1]:
                if jpeg_ok(item[0]):
                    images.append(("image/jpeg", item[0]))
                    thumbs.append(item[1])
            if jpeg_ok(photo):  # JPEG leve; o PNG em disco é só a reserva
                images.append(("image/jpeg", photo))
                thumbs.append(thumb)
            elif self._shot and self._shot.path.is_file():
                data = await asyncio.to_thread(self._shot.b64)
                if data:
                    images.append(("image/png", data))
                    thumbs.append(thumb)
        image = bool(images)
        total = len(images)
        if total > 1:
            parts.append({"text": f"[This message has exactly {total} screenshots, in the order they were taken. Each one is labeled \"Screenshot i of {total}\" right before it.]"})
        for i, (mime, data) in enumerate(images, 1):
            if total > 1:
                parts.append({"text": f"Screenshot {i} of {total}:"})
            parts.append({"inlineData": {"mimeType": mime, "data": data}})
        decky.logger.info(f"ask: {total} print(s) enviados")
        contents.append({"role": "user", "parts": parts})
        voice = bool(clip)  # áudio bruto ainda anexado: só o Gemini o recebe
        queue = await asyncio.to_thread(chain, cfg, voice, bool(image))
        if voice and not queue and await self._transcribe(cfg, clip, parts):
            voice = False  # sem Gemini disponível: o Whisper (Groq) transcreve e o texto segue para os demais
            queue = await asyncio.to_thread(chain, cfg, False, bool(image))
        if not queue:
            return {"error": "NOAUDIO" if voice else "NOVISION" if image else "NO_KEY"}
        search = cfg.get("search", False)
        auto = cfg.get("autoswitch", True)
        first_prov, first = queue[0]
        reply: Dict[str, Any] = {}
        failed: List[tuple] = []
        for stage in (0, 1):
            alive = [(p, m) for p, m in queue if DEAD.get(f"{p.id}:{m}", 0) <= time.time()] or queue[:1]
            deadline = time.monotonic() + TOTAL_TIMEOUT
            reply, failed = {}, []
            bad: set = set()  # IAs com chave recusada nesta pergunta
            for prov, model in alive:
                if gen != GEN["n"]:
                    return {"error": "CANCELLED"}
                left = deadline - time.monotonic()
                if prov.id in bad or left < 3:
                    continue
                limit = min(IMAGE_TIMEOUT if image else TEXT_TIMEOUT, left)
                key = providers.settings(cfg, prov)["key"]
                use_search = search and prov.search

                summary = compact_history(history, n=hist_n(cfg, prov))  # cada IA recebe o histórico do tamanho que escolheu
                payload = [{"role": "user", "parts": [{"text": summary}, *contents[0]["parts"]]}] if summary else contents

                async def attempt(with_search: bool) -> Dict[str, Any]:
                    task = asyncio.to_thread(prov.module.call, key, model, payload, with_search, tokens, SYSTEM, limit)
                    return await asyncio.wait_for(task, limit)

                try:
                    try:
                        reply = await attempt(use_search)
                    except urllib.error.HTTPError as err:
                        if not (use_search and prov.module.search_blocked(err.code, error_body(err))):
                            raise
                        reply = await attempt(False)  # busca fora do plano: responde sem ela, avisa e desliga
                        reply["notice"] = "SEARCH"
                        await self.set_search(False)
                    if reply["text"]:
                        break
                    failed.append((prov, model, "EMPTY", 0))
                except urllib.error.HTTPError as err:
                    code, body = err.code, error_body(err)
                    name = prov.module.error_code(code, body)
                    decky.logger.warning(f"{prov.name} {model}: HTTP {code} {body[:200]}")
                    failed.append((prov, model, name, code))
                    if code in SKIP:
                        if code in (429, 402):
                            DEAD[f"{prov.id}:{model}"] = prov.module.dead_until(body, time.time())
                        else:
                            DEAD[f"{prov.id}:{model}"] = float("inf") if code == 404 else time.time() + 180
                    elif prov is first_prov:
                        break  # chave ou pedido recusado na IA principal: mostra o erro
                    elif name == "BAD_KEY":
                        bad.add(prov.id)
                except (asyncio.TimeoutError, urllib.error.URLError, OSError) as err:
                    decky.logger.warning(f"{prov.name} {model}: {err!r}")
                    if not _timed_out(err):
                        failed.append((prov, model, "NET", 0))
                        break
                    DEAD[f"{prov.id}:{model}"] = time.time() + 180
                    failed.append((prov, model, "TIMEOUT", 0))
                except ValueError:
                    failed.append((prov, model, "ERR", 0))
                reply = {}
                if not auto:
                    break
            if reply.get("text") or stage or not voice or not auto or gen != GEN["n"]:
                break
            # Gemini sem cota ou fora do ar: o Whisper (Groq) transcreve e o texto segue para os modelos de texto
            if not await self._transcribe(cfg, clip, parts):
                break
            voice = False
            queue = await asyncio.to_thread(chain, cfg, False, bool(image))
            if not queue:
                break
        if gen != GEN["n"]:
            return {"error": "CANCELLED"}  # o usuário parou: nada é salvo nem apagado
        if not reply.get("text"):
            prov, model, name, code = failed[-1] if failed else (first_prov, first, "TIMEOUT", 0)
            result = {"error": name, "model": model, "code": code, "ai": prov.name}
            if auto and name in ("QUOTA", "MODEL", "BUSY", "TIMEOUT"):
                who = ", ".join(dict.fromkeys(p.name for p, _ in queue))
                result.update(error="AUDIOQUOTA" if clip else "EXHAUSTED", who=who)
            return result
        nosearch = search and not prov.search
        switched = None
        if (prov.id, model) != (first_prov.id, first) or nosearch:
            switched = {"from": first, "to": model, "provider": prov.name, "nosearch": nosearch}
        if switched:
            reply["switched"] = switched
        reply["via"] = f"{prov.name} · {model}"  # quem respondeu: aparece sob a resposta
        sent: Dict[str, Any] = {"game": game[:80]} if game else {}
        if clip:
            sent["clip"] = reply["clip"] = self._recorder.keep(clip)
            await self._recorder.cancel()
            question = f"🎤 {question}".strip()
        if image:
            if self._shot:
                self._shot.discard()  # o arquivo some assim que o envio termina
            question = f"📷{'×' + str(total) if total > 1 else ''} {question}".strip()
            kept = [x for x in thumbs if thumb_ok(x)]
            await asyncio.to_thread(self._keep_full, [(t, d) for t, (_, d) in zip(thumbs, images)])
            if kept:
                sent["thumb"] = kept[0]
            if len(kept) > 1:
                sent["thumbs"] = kept
        if extra:
            sent["ctx"] = trim_extra(extra, 6000)
        chats = self._chats()  # relê: a resposta demora e o arquivo pode ter mudado
        history = chats.get(chat, [])
        history += [{"role": "user", "text": question, **sent},
                    *([{"role": "system", "text": "", "sys": switched}] if switched else []),
                    {"role": "model", **{k: v for k, v in reply.items() if k != "clip"}}]
        self._save_chat(chats, chat, history)
        return reply

    def _drop_claude(self) -> None:
        """Remove chave e preferências do Claude de versões anteriores. O histórico é mantido."""
        try:
            cfg = self._load(self._cfg(), {})
            if "claude" in cfg or "claude" in cfg.get("installed", []) or cfg.get("provider") == "claude":
                cfg.pop("claude", None)
                cfg["installed"] = [p for p in cfg.get("installed", []) if p != "claude"]
                if cfg.get("provider") == "claude":
                    cfg["provider"] = providers.DEFAULT
                self._save(self._cfg(), cfg)
            shutil.rmtree(os.path.join(decky.DECKY_PLUGIN_RUNTIME_DIR, "claude-work"), ignore_errors=True)
        except Exception as err:
            decky.logger.warning(f"Limpeza do Claude falhou: {err}")

    def _migrate(self) -> None:
        """Primeira execução como Decky-Sage: traz chave, configurações e histórico da pasta do Decky-Gemi."""
        try:
            for new_dir, name in ((decky.DECKY_PLUGIN_SETTINGS_DIR, "settings.json"), (decky.DECKY_PLUGIN_RUNTIME_DIR, "history.json")):
                new = os.path.join(new_dir, name)
                old = os.path.join(os.path.dirname(new_dir.rstrip("/")), "Decky-Gemi", name)
                if not os.path.exists(new) and os.path.isfile(old):
                    os.makedirs(new_dir, exist_ok=True)
                    shutil.copy2(old, new)
                    decky.logger.info(f"Migrado do Decky-Gemi: {name}")
        except Exception as err:  # a migração nunca impede o plugin de iniciar
            decky.logger.warning(f"Migração do Decky-Gemi falhou: {err}")

    async def _main(self):
        self._migrate()
        self._drop_claude()
        if self._shot:
            self._shot.discard()  # sobra de uma sessão anterior
        if self._metrics:
            self._metrics.home = getattr(decky, "DECKY_USER_HOME", "")
        decky.logger.info("Decky-Sage iniciado")

    async def _unload(self):
        await self.cancel_measure()  # para a medição e mata o filho do gamescope
        await self.cancel_audio()
        await self.discard_shot()
        decky.logger.info("Decky-Sage encerrado")
