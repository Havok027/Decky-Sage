"""OpenRouter: só modelos gratuitos (`:free`). A lista com visão, e os modelos de texto DeepSeek/Kimi grátis, vêm da API pública (cache de 6 h).

Modalidades: print + texto (STATIC e os da API com visão) ou só texto (TEXT). Nenhum modelo daqui recebe áudio bruto."""
import time
from typing import Any, Dict, List

import openai_compat
from openai_compat import dead_until, error_code  # noqa: F401

BASE = "https://openrouter.ai/api/v1"
FREE = "openrouter/free"  # roteador que sorteia um modelo grátis: imprevisível, fica por último
STATIC = ["nvidia/nemotron-3.5-super-vl:free", "google/gemma-4-31b-it:free", "google/gemma-4-26b-a4b-it:free",
          "particle-ai/particle-1:free",
          "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"]  # grátis com print, do melhor para o pior (o omni é o reserva leve)
TEXT = ["z-ai/glm-5.3:free", "nvidia/nemotron-3-ultra-550b-a55b:free"]  # grátis, só texto: builds, logs e transcrições
RENAMED = {"nvidia/nemotron-3-nano-omni:free": "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
           "nvidia/nemotron-3-ultra:free": "nvidia/nemotron-3-ultra-550b-a55b:free"}  # slugs que saíram do catálogo: modelo salvo antigo cai no sucessor
WANTED = ("deepseek", "kimi")  # famílias pedidas: entram sozinhas se a API listar uma variante `:free`
DEFAULT_MODEL = STATIC[0]
MODELS = ([(m, "best" if i == 0 else "fast") for i, m in enumerate(STATIC)] + [(m, "text") for m in TEXT]
          + [(FREE, "auto")])
CACHE: Dict[str, Any] = {"at": 0.0, "ids": [], "text": []}


def _free(m: Dict[str, Any]) -> bool:
    mid = m.get("id", "")
    return mid.endswith(":free") and not any(x in mid for x in ("safety", "guard"))


def free_vision(data: Dict[str, Any]) -> List[str]:
    return [m["id"] for m in data.get("data", [])
            if _free(m) and "image" in (m.get("architecture") or {}).get("input_modalities", [])]


def free_text(data: Dict[str, Any]) -> List[str]:
    """Grátis só texto das famílias DeepSeek e Kimi."""
    return [m["id"] for m in data.get("data", [])
            if _free(m) and "image" not in (m.get("architecture") or {}).get("input_modalities", [])
            and any(w in m["id"].lower() for w in WANTED)]


def ranked(ids: List[str]) -> List[str]:
    """Conhecidos na ordem de prioridade, depois os novos na ordem da API. O roteador sorteador nunca entra aqui."""
    return [m for m in STATIC if m in ids] + [m for m in ids if m not in STATIC and m not in TEXT and m != FREE]


def texts() -> List[str]:
    return TEXT + [m for m in CACHE["text"] if m not in TEXT and m not in CACHE["ids"]]


def options() -> list:
    ids = ranked(CACHE["ids"])
    if not ids:
        return MODELS + [(m, "text") for m in texts() if m not in TEXT]
    return [(m, "best" if i == 0 else "fast") for i, m in enumerate(ids)] + [(m, "text") for m in texts()] + [(FREE, "auto")]


def sees_images(model: str) -> bool:
    return model in STATIC or model in CACHE["ids"] or model == FREE


def queue(pref: str, image: bool = False) -> List[str]:
    """Com print, só modelos com visão. Sem print, os de só texto entram logo depois do melhor com visão."""
    if time.time() - CACHE["at"] > 6 * 3600:
        try:
            data = openai_compat.request(BASE + "/models", "", timeout=8)
            CACHE["ids"], CACHE["text"] = free_vision(data), free_text(data)
            CACHE["at"] = time.time()
        except (OSError, ValueError, KeyError, TypeError):
            CACHE["at"] = time.time() - 6 * 3600 + 300  # falhou: usa a lista fixa e tenta em 5 min
    seen = ranked(CACHE["ids"]) or list(STATIC)
    rest = seen if image else seen[:1] + texts() + seen[1:]
    pref = RENAMED.get(pref, pref)  # modelo salvo de slug morto: usa o sucessor, sem quebrar
    if pref == FREE:  # escolha manual do usuário: vale primeiro
        return [FREE, *rest[:4]]
    first = [pref] if sees_images(pref) or not image else []
    return list(dict.fromkeys([*first, *rest]))[:4 if image else 5] + [FREE]


def call(key: str, model: str, contents: list, search: bool, tokens: int, system: str, timeout: float = 30) -> Dict[str, Any]:
    body = {"model": model, "messages": openai_compat.messages(contents, system), "max_tokens": max(tokens, 1024)}
    return openai_compat.chat(BASE + "/chat/completions", key, body, timeout)


def check_model(key: str, model: str) -> None:
    openai_compat.request(BASE + "/key", key)
