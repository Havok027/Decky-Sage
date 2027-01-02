import { addEventListener, removeEventListener, toaster } from "@decky/api";
import { Navigation, Router } from "@decky/ui";
import { useEffect, useState } from "react";
import { ask, cancelAsk, clearHistory, getDevice, setModel, discardShot, dropAudio, getState, playAudio, shotPreview, shotFull, pinShots, unpinShots, startAudio, stopAudio, takeShot, setProvider, installProvider, uninstallProvider, cancelMeasure } from "./api";
import { setPanelCheck, stopMeasureTimer } from "./measureTimer";
import { bottleneckRequest, cleanOptReply, clearSession, compareMeasures, hasAdjustBlock, expireSession, loadMeasure, loadSession, logSummary, MAX_ROUNDS, measureIsFinal, measureResultLine, qualityRequest, retryExtra, saveMeasure, saveSession, sessionContext, sessionMismatch, settingsRequest, shotMeta, smallGain, verdictMeasure } from "./optimizeData";
import type { Measure, OptSession, SessionRun } from "./optimizeData";
import { captureLog, measureSecs, newCapture, NO_FPS, skipWarmup, sleep, WARMUP } from "./capture";
import { protonInfo } from "./protondb";
import { lang, langSetting, saveLangSetting, setAiName, t } from "./i18n";
import type { Answers, ModelInfo, Msg } from "./types";

const SPOILER_KEY = "decky-sage-nospoil";
const OLD_SPOILER_KEY = "decky-gemi-nospoil";
const MULTI_KEY = "decky-sage-multishot";
function loadMulti(): boolean {
  try { return localStorage.getItem(MULTI_KEY) === "1"; } catch { return false; }
}
function loadSpoiler(): boolean {
  try { return (localStorage.getItem(SPOILER_KEY) ?? localStorage.getItem(OLD_SPOILER_KEY)) === "1"; } catch { return false; }
}

/** Estado único do chat, compartilhado entre o menu rápido e a tela cheia. */
export const MAX_SHOTS = 4;
interface Shot { thumb: string; photo: string }
let state = { messages: [] as Msg[], pending: "", draft: "", useGame: true, recording: false, audio: 0, shots: [] as Shot[], shooting: false, waitMsg: null as { q: string; hint: string; chat: string } | null, spoiler: loadSpoiler(), multi: loadMulti(), langChoice: langSetting(), quick: false, models: [] as ModelInfo[], autoswitch: true, quota: "", exhausted: "", pendingThumbs: [] as string[], game: "", view: null as { key: string; game: string } | null, audioOk: true, waitShot: null as { a: Answers; chat: string; measure?: boolean; verify?: boolean; mismatch?: boolean; detail?: string } | null, failedOpt: false, capture: "" as "" | "warmup" | "measure", measureMsg: null as { phase: "warmup" | "measure"; endsAt: number } | null };
const subscribers = new Set<() => void>();
const update = (patch: Partial<typeof state>) => {
  state = { ...state, ...patch };
  subscribers.forEach((notify) => notify());
};

export const notify = (key: string, code?: number, vars?: Record<string, string>) =>
  toaster.toast({ title: t("app"), body: t(key, vars) + ((key === "ERR" || key === "BUSY") && code ? ` (${code})` : "") });
/** Rótulos do formato em blocos (Ajustar/De → Para/Por quê), no idioma do plugin. */
const changeLabels = () => ({ adjust: t("setAdjust"), from: t("setFrom"), to: t("setTo"), why: t("setWhy") });
/** Timer da medição também no chat, como mensagem do sistema: uma só, atualizando;
 * ao terminar vira o resultado (FPS/low/GPU) antes de a IA responder. */
const beginMeasureMsg = (secs: number, warmup = 0) =>
  update({ measureMsg: { phase: warmup ? "warmup" : "measure", endsAt: Date.now() + (warmup || secs) * 1000 } });
const measuringMsg = (secs: number) =>
  update({ measureMsg: { phase: "measure", endsAt: Date.now() + secs * 1000 } });
const endMeasureMsg = (text = "") => {
  if (!state.measureMsg) return;
  const line = text ? measureResultLine(text, t("bottleneck")) : "";
  update({ measureMsg: null, messages: [...state.messages,
    { role: "system" as const, text: line ? `${t("sysResult")} · ${line}` : t("sysResult") }] });
};
const dropMeasureMsg = (cancelled = false) => {
  if (!state.measureMsg) return;
  update({ measureMsg: null, ...(cancelled
    ? { messages: [...state.messages, { role: "system" as const, text: t("sysCancelled") }] } : {}) });
};
const optLabels = () => ({ changes: t("setChanges"), full: t("setFull"), none: t("setNone"), spare: t("setSpare"), short: t("setShort"), log: t("logLabel"), noLog: t("noLog"), reading: t("logReading"), ...changeLabels() });
export const runningGame = (): string => Router.MainRunningApp?.display_name ?? "";
export const runningAppId = (): string => String(Router.MainRunningApp?.appid ?? "");
export const setDraft = (draft: string) => update({ draft });
let poller: ReturnType<typeof setInterval> | undefined;
/** Um chat por jogo: a chave é o appid do jogo aberto (com Contexto ligado); sem jogo, o chat geral. */
let activeChat = "";
let syncing = false;
const autoKey = (): string => (state.useGame && state.game ? runningAppId() || state.game : "");
/** Abriu o chat de outro jogo (ou o geral com um jogo aberto): a pergunta é sobre aquele jogo, não sobre o que está rodando. */
export const viewing = (): boolean => !state.game && !!state.view && state.view.key !== autoKey(); // com jogo aberto o chat é só dele
export const chatKey = (): string => (viewing() ? state.view!.key : autoKey());
/** Jogo a que o chat atual se refere ("" no chat geral). */
export const chatGame = (): string => (viewing() ? state.view!.game : state.useGame ? state.game : "");
export const chatLabel = (): string => chatGame() || t("generalChat");
const chatAppId = (): string => (viewing() ? (/^\d+$/.test(state.view!.key) ? state.view!.key : "") : runningAppId());
const syncChat = () => {
  if (syncing || state.pending || chatKey() === activeChat) return;
  syncing = true;
  void loadChat().catch(() => {}).finally(() => { syncing = false; });
};
let liveApp = ""; // jogo visto aberto nesta carga do plugin: print/log de antes não valem
const expirePending = (appid: string) => {
  if (!appid) return;
  if (expireSession(appid)) void unpinShots(appid).catch(() => {});
  if (failed && failed.appid === appid) { failed = null; update({ failedOpt: false }); }
};
const pollGame = () => {
  const game = runningGame();
  const appid = game ? runningAppId() : "";
  if (appid !== liveApp) { // fechou, trocou ou reabriu: print e log pendentes expiram, histórico fica
    if (liveApp) expirePending(liveApp);
    if (appid) expirePending(appid);
    liveApp = appid;
  }
  if (game !== state.game) update({ game, ...(game ? { view: null } : { quick: false }) });
  syncChat();
};
/** Troca o idioma da interface (e das respostas); "auto" segue o idioma do Steam. */
export const changeLang = (choice: string) => {
  saveLangSetting(choice);
  update({ langChoice: choice });
};

export const toggleQuick = () => update({ quick: !state.quick });
export const closeQuick = () => { if (state.quick) update({ quick: false }); };
export const toggleSpoiler = () => {
  update({ spoiler: !state.spoiler });
  try { localStorage.setItem(SPOILER_KEY, state.spoiler ? "1" : "0"); } catch { /* sem armazenamento */ }
};
/** Vários prints: os atalhos com print esperam no chat para você juntar mais prints antes de enviar. */
export const toggleMulti = () => {
  update({ multi: !state.multi });
  try { localStorage.setItem(MULTI_KEY, state.multi ? "1" : "0"); } catch { /* sem armazenamento */ }
};
/** Troca para o chat de outro jogo, o geral ou o do jogo aberto. */
export const openChat = (key: string, game: string) => {
  if (state.pending || state.recording) return;
  const live = !!key && !!state.game && key === runningAppId(); // é o jogo aberto: volta a seguir o jogo
  const follow = live || key === autoKey();
  if (state.shots.length) void discardShot().catch(() => {}); // o print é da tela do jogo aberto, não deste chat
  update({ view: follow ? null : { key, game }, ...(live ? { useGame: true } : {}), quick: false, shots: [], exhausted: "", quota: "" });
  syncChat();
};
export const toggleGame = () => { update({ useGame: !state.useGame }); syncChat(); };

/** Sincroniza com o histórico salvo no backend. */
export const loadChat = async () => {
  const key = chatKey();
  const saved = await getState(key);
  const fresh = !state.pending && key === chatKey(); // jogo trocado durante a leitura: o próximo ciclo recarrega
  if (fresh) activeChat = key;
  setAiName(saved.providers.find((p) => p.id === saved.provider)?.name ?? "Gemini");
  update({ audioOk: saved.audio_ok, models: saved.models, autoswitch: saved.autoswitch, ...(fresh ? { messages: saved.history } : {}) });
  return saved;
};

/** Imagens maiores só na memória (miniatura -> JPEG), para abrir a foto do chat. Máx. 8. */
const fulls = new Map<string, string>();
export const fullOf = (thumb: string): string => fulls.get(thumb) ?? thumb;
const remember = (thumb: string, photo: string) => {
  if (!thumb || !photo) return;
  fulls.set(thumb, `data:image/jpeg;base64,${photo}`);
  while (fulls.size > 8) fulls.delete(fulls.keys().next().value as string);
};

/** Telas à vista agora: menu rápido (aba do Decky e/ou aba lateral) e tela cheia. */
const onScreen = new Set<string | object>();
export const setPanelVisible = (panel: string | object, visible: boolean) => { if (visible) onScreen.add(panel); else onScreen.delete(panel); };
export const anyPanelVisible = (): boolean => onScreen.size > 0;
setPanelCheck(anyPanelVisible); // timer da medição some com painel/QAM aberto

/** Copia o texto (clipboard; se falhar, seleção temporária). */
export const copyText = async (text: string) => {
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    try {
      const box = document.createElement("textarea");
      box.value = text;
      box.style.cssText = "position:fixed;opacity:0";
      document.body.appendChild(box);
      box.select();
      ok = document.execCommand("copy");
      box.remove();
    } catch { /* sem cópia */ }
  }
  notify(ok ? "copied" : "COPYFAIL");
};

let switching = false;

const finishAudio = async () => {
  const seconds = await stopAudio();
  update({ recording: false, audio: Math.max(0, seconds) });
  if (seconds <= 0) notify(seconds < 0 ? "SILENT" : "SHORT");
};

/** Começa ou encerra a gravação; o áudio só é enviado no botão Enviar. */
export const toggleAudio = async () => {
  if (switching || state.pending) return;
  if (!state.audioOk && !state.recording) { notify("NOAUDIO"); return; }
  switching = true;
  try {
    if (state.recording) await finishAudio();
    else {
      update({ audio: 0 });
      const error = await startAudio();
      if (error) toaster.toast({ title: t("MIC"), body: error.split("|")[1] ?? "" });
      else update({ recording: true });
    }
  } catch {
    update({ recording: false });
    notify("MIC");
  } finally {
    switching = false;
  }
};

export const cancelAudio = async () => {
  update({ recording: false, audio: 0 });
  await dropAudio().catch(() => notify("ERR"));
};

export const stopIfRecording = async () => {
  if (state.recording) await cancelAudio();
};

/** Reduz o print: miniatura pequena (chat) e JPEG leve (envio, bem mais rápido que o PNG). */
const makeImages = async (): Promise<{ thumb: string; photo: string }> => {
  try {
    const png = await shotPreview();
    if (!png) return { thumb: "", photo: "" };
    const img = new Image();
    await new Promise<void>((done, fail) => {
      img.onload = () => done();
      img.onerror = () => fail();
      img.src = `data:image/png;base64,${png}`;
    });
    const scale = (w: number, quality: number): string => {
      const width = Math.min(w, img.width);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = Math.max(1, Math.round((img.height / img.width) * width));
      canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/jpeg", quality);
    };
    return { thumb: scale(192, 0.6), photo: scale(1280, 0.8).split(",")[1] ?? "" };
  } catch {
    return { thumb: "", photo: "" }; // sem miniatura/JPEG: o backend usa o PNG
  }
};

/** Captura e soma um print aos já anexados; false se falhar ou se chegou ao limite. */
const attachShot = async (): Promise<boolean> => {
  if (state.shots.length >= MAX_SHOTS) return false;
  update({ shooting: true });
  try {
    const ok = await takeShot();
    if (!ok) {
      notify("SHOT");
      return false;
    }
    const next = await makeImages();
    // Sem o JPEG só existe o arquivo do último print: não dá para juntar com os anteriores.
    update({ shots: next.photo ? [...state.shots.filter((s) => s.photo), next] : [next] });
    return true;
  } catch {
    notify("SHOT");
    return false;
  } finally {
    update({ shooting: false });
  }
};

/** Remove o último print anexado; sem nenhum, apaga o arquivo do disco. */
export const removeShot = async () => {
  if (state.pending) return;
  update({ shots: state.shots.slice(0, -1) });
  if (!state.shots.length) await discardShot().catch(() => {});
};

/** Print manual: cada toque soma um print à próxima mensagem (texto ou áudio). */
export const toggleShot = async () => {
  if (state.shooting || state.pending || viewing()) return;
  await attachShot();
};

// O backend avisa com -1 quando a gravação chega ao limite.
const onLimit = (level: number) => {
  if (level < 0 && state.recording) void toggleAudio();
};
addEventListener("gemi_audio_level", onLimit);


/** Chamado quando o plugin é descarregado. */
export const disposeChat = () => {
  newCapture(); // acorda esperas da sessão velha
  void cancelMeasure().catch(() => {}); // e para a medição no backend, sem envio depois
  held = null;
  dropMeasureMsg();
  stopMeasureTimer();
  if (poller) clearInterval(poller);
  poller = undefined;
  removeEventListener("gemi_audio_level", onLimit);
  void dropAudio().catch(() => {});
  void discardShot().catch(() => {});
};

/** Toca um áudio enviado (ou o anexado, com 0). */
export const listen = async (key: number) => {
  const ok = await playAudio(key).catch(() => false);
  if (!ok) notify("PLAY");
};

interface Outgoing { question: string; audio: number; shots: Shot[]; extra?: string; metrics?: number; proton?: boolean; target?: number; clean?: (text: string) => string; mustChange?: boolean;
  /** Fluxo de otimização já com print+log: erro da IA reenvia os mesmos dados, nunca pede de novo. */
  opt?: boolean; appid?: string; onDone?: (reply: string) => void }

let run = 0;
let retry: { out: Outgoing; keepDraft: boolean } | null = null;
let failed: { out: Outgoing; keepDraft: boolean; appid: string } | null = null; // print+log salvos aguardando Tentar de novo
let undo: (() => void) | null = null;

/** Envia já limpando o campo (o texto não fica na tela); se falhar ou for parado, devolve tudo ao usuário. */
const submit = async (out: Outgoing, keepDraft = false): Promise<string> => {
  const id = ++run;
  const hasAudio = out.audio > 0;
  const draft = state.draft;
  const card = state.waitMsg;
  const shot = out.shots.length > 0;
  const last = out.shots[out.shots.length - 1];
  const thumbs = out.shots.map((s) => s.thumb).filter(Boolean);
  out.shots.forEach((s) => remember(s.thumb, s.photo)); // já na espera da resposta, tocar na foto abre a grande
  update({ exhausted: "", quota: "" });
  update({
    pending: out.question || (hasAudio ? "🎤" : "📷"), pendingThumbs: thumbs,
    ...(keepDraft ? {} : { draft: "" }),
    ...(hasAudio ? { audio: 0 } : {}),
    ...(shot ? { shots: [], waitMsg: null } : {}),
  });
  const restore = () => update({
    ...(keepDraft ? {} : { draft: draft || out.question }),
    ...(hasAudio ? { audio: out.audio } : {}),
    ...(shot ? { shots: out.shots, waitMsg: card } : {}),
  });
  undo = restore;
  const askOnce = () => ask(out.question, chatGame(), hasAudio, shot, last?.thumb ?? "", last?.photo ?? "", state.spoiler, out.extra ?? "", out.metrics ?? 0, lang(), chatAppId(), !!out.proton, activeChat, out.target ?? 0, out.shots.slice(0, -1).map((s) => [s.photo, s.thumb]), viewing());
  // Cota: o backend já trocou modelo/provedor na fila; espera curta e reenvia print+log salvos.
  // Erro inesperado: idem. Nunca pede print ou medição de novo por erro da IA.
  const RETRYABLE = ["EXHAUSTED", "QUOTA", "MODEL", "BUSY", "TIMEOUT", "NET", "ERR", "EMPTY"];
  try {
    let r = await askOnce();
    for (let attempt = 0; out.opt && r.error && RETRYABLE.includes(r.error) && attempt < 1 && id === run; attempt++) {
      await new Promise((res) => setTimeout(res, r.error === "NET" || r.error === "ERR" ? 3000 : 5000));
      if (id !== run) return "";
      r = await askOnce();
    }
    if (id !== run) return ""; // parado pelo usuário
    if (r.error) {
      if (out.opt && RETRYABLE.includes(r.error)) { // tudo falhou: dados salvos, botão Tentar de novo
        failed = { out, keepDraft, appid: out.appid ?? runningAppId() };
        update({ failedOpt: true, exhausted: r.error === "EXHAUSTED" ? (r.who ?? "") : state.exhausted });
        notify(r.error === "EXHAUSTED" ? "retryHint" : r.error, r.code);
        return "";
      }
      if (r.ai) setAiName(r.ai);
      if (r.error === "EXHAUSTED") update({ exhausted: r.who ?? "" });
      else if (r.error !== "CANCELLED") notify(r.error, r.code);
      if (r.error === "QUOTA" || r.error === "MODEL") {
        retry = { out, keepDraft }; // depois de escolher o modelo, reenvia esta mensagem
        update({ quota: r.model ?? "" });
      }
      restore();
      return "";
    }
    let replyText = out.clean ? out.clean(r.text ?? "") : (r.text ?? ""); // conferida antes de mostrar e salvar
    if (out.mustChange && !hasAdjustBlock(replyText, optLabels())) {
      // Abaixo da tolerância "nada a mudar" não conclui: pede de novo uma vez, exigindo redução.
      // A ordem vai no começo do extra (retryExtra): no fim ela caía fora do corte do backend.
      const again = await ask(out.question, chatGame(), hasAudio, shot, last?.thumb ?? "", last?.photo ?? "", state.spoiler,
        retryExtra(out.extra ?? "", replyText),
        out.metrics ?? 0, lang(), chatAppId(), !!out.proton, activeChat, out.target ?? 0, out.shots.slice(0, -1).map((x) => [x.photo, x.thumb]), viewing()).catch(() => null);
      if (id !== run) return "";
      if (again && !again.error) replyText = out.clean ? out.clean(again.text ?? "") : (again.text ?? "");
      if (!hasAdjustBlock(replyText, optLabels()))
        replyText = replyText.split("\n").filter((l) => l.trim() !== t("setNone")).join("\n").trim() + `\n\n⚠ ${t("sessNoProposal")}`;
    }
    update({
      messages: [...state.messages,
        { role: "user", text: `${shot ? `📷${thumbs.length > 1 ? `×${thumbs.length}` : ""} ` : ""}${hasAudio ? "🎤 " : ""}${out.question}`.trim(), clip: r.clip, thumb: thumbs[0], thumbs: thumbs.length > 1 ? thumbs : undefined },
        ...(r.switched ? [{ role: "system" as const, text: "", sys: r.switched }] : []),
        { role: "model", text: replyText, sources: r.sources, via: r.via }],
      quota: "",
    });
    retry = null;
    failed = null; update({ failedOpt: false });
    out.onDone?.(replyText);
    if (r.notice) notify(r.notice);
    if (!anyPanelVisible()) { // painel fechado: avisa que a resposta chegou (antes do return, senão nunca dispara)
      const text = replyText.replace(/\s+/g, " ").trim();
      toaster.toast({ title: t("app"), body: `${t("done")}: ${text.length > 90 ? `${text.slice(0, 90)}…` : text}` });
    }
    return replyText;
  } catch {
    if (id !== run) return "";
    notify("ERR");
    if (out.opt) { failed = { out, keepDraft, appid: out.appid ?? runningAppId() }; update({ failedOpt: true }); }
    else restore();
    return "";
  } finally {
    if (id === run) {
      undo = null;
      update({ pending: "", pendingThumbs: [] });
    }
  }
};

/** Para a pesquisa em andamento e devolve a mensagem ao campo para enviar outra. */
/** OK do seletor de modelo: troca e reenvia a mensagem que ficou sem resposta. */
export const chooseModel = async (id: string) => {
  await setModel(id).catch(() => {});
  update({ quota: "" });
  const again = retry;
  retry = null;
  if (again) await submit(again.out, again.keepDraft);
};

/** Tentar de novo após erro da IA: reenvia print+log salvos, sem medir nem recapturar. */
export const retryFailed = async () => {
  const again = failed;
  if (!again || state.pending) return;
  failed = null; update({ failedOpt: false, exhausted: "" });
  await submit(again.out, again.keepDraft);
};
export const cancelFailed = () => {
  const again = failed;
  failed = null; update({ failedOpt: false, exhausted: "", ...(again ? { shots: again.out.shots } : {}) });
};

export const stopAsk = async () => {
  const back = undo;
  if (!back) return;
  undo = null;
  run++;
  update({ pending: "", pendingThumbs: [] });
  back();
  await cancelAsk().catch(() => {});
};

export const sendChat = async () => {
  if (state.recording) await toggleAudio();
  const question = state.draft.trim();
  if ((!question && state.audio <= 0 && !state.shots.length) || state.pending || state.shooting) return;
  await submit({ question, audio: state.audio, shots: state.shots });
};

/** Atalho de jogo: envia os prints já anexados (ou tira um) junto da pergunta; ou só a pergunta. */
export const quickAsk = async (question: string, withShot = true, extra = "") => {
  if (state.pending || state.shooting || state.recording) return;
  const auto = withShot && !state.shots.length; // print tirado por este atalho, não pelo botão Print
  if (auto) await attachShot(); // se falhar, a pergunta segue sem print
  const mine = state.shots;
  await submit({ question, audio: 0, shots: withShot ? mine : [], extra }, true);
  // Se o envio falhou ou foi parado, o print automático não fica anexado.
  if (auto && !state.pending && mine.length && state.shots === mine) await removeShot();
};

/** Mensagem criada com print: espera no chat para o usuário juntar quantos prints quiser. */
export const queueMessage = async (q: string, hint: string) => {
  if (state.pending || state.shooting || state.recording) return;
  update({ waitMsg: { q, hint, chat: chatKey() }, quick: false });
  if (!state.shots.length) await attachShot();
};

export const sendWaiting = async () => {
  const wait = state.waitMsg;
  if (!wait || !state.shots.length || state.pending || state.shooting || state.recording) return;
  await submit({ question: wait.q, audio: 0, shots: state.shots, extra: wait.hint }, true);
};

export const cancelWaiting = async () => {
  if (state.pending) return;
  update({ waitMsg: null, shots: [] });
  await discardShot().catch(() => {});
};

let device = "";

/** Nome do aparelho (lido uma vez do sistema). */
export const deviceName = async (): Promise<string> => {
  if (!device) device = (await getDevice().catch(() => "")) || "SteamOS handheld";
  return device;
};

const SYMPTOM: Record<string, string> = {
  "1": "stuttering", "2": "low FPS", "3": "overheating", "4": "battery drain", "5": "no specific problem, just optimize",
};

export const fmtTime = (s: number): string => (s < 60 ? `${s} s` : `${s / 60} min`);
const UP = { none: "none", fsr: "FSR", fsr4: "FSR 4 mod" };


/** Sessão guardada do jogo aberto (fotos das configurações + histórico por fluxo). */
export const currentSession = (): OptSession | null => loadSession(runningAppId());

/** Reiniciar a captura: apaga a sessão e as fotos fixas deste jogo; a próxima exige fotos novas. */
export const restartSession = async () => {
  const appid = runningAppId();
  clearSession(appid);
  await unpinShots(appid).catch(() => {});
  if (state.waitShot) update({ waitShot: { a: state.waitShot.a, chat: state.waitShot.chat, measure: state.waitShot.measure }, shots: [] });
};

/** Fotos guardadas prontas para reenviar (foto grande do disco); null se alguma sumiu. */
const savedShots = async (session: OptSession): Promise<Shot[] | null> => {
  const shots: Shot[] = [];
  for (const thumb of session.thumbs) {
    const photo = await shotFull(thumb).catch(() => "");
    if (!photo) return null;
    shots.push({ thumb, photo });
  }
  return shots.length ? shots : null;
};

/** Guarda/atualiza a sessão após uma resposta: foto fixa no disco e histórico do fluxo. */
const storeSession = (appid: string, a: Answers, shots: Shot[], origin: "config" | "perf", run: SessionRun, patch: Partial<OptSession> = {}) => {
  const thumbs = shots.map((x) => x.thumb).filter(Boolean);
  if (!appid || !thumbs.length) return;
  const old = loadSession(appid);
  const fresh = !old || sessionMismatch(old, a); // print novo (sessão nova do jogo) mantém o histórico
  const session: OptSession = {
    at: fresh ? Date.now() : old.at, answers: a, thumbs,
    config: fresh ? [] : old.config, perf: fresh ? [] : old.perf,
    ...(fresh ? {} : { phase: old.phase, rounds: old.rounds, done: old.done, qualityLast: old.qualityLast }),
    ...patch,
  };
  session[origin] = [...session[origin], run];
  saveSession(appid, session);
  void pinShots(appid, thumbs).catch(() => {});
};


const roundsOf = (s: OptSession | null) => s?.rounds ?? { target: 0, quality: 0 };

/** O plugin conclui sozinho (meta/tolerância/limite): mostra antes/depois e NÃO chama a IA. */
const concludeLocal = (appid: string, a: Answers, shots: Shot[], origin: "config" | "perf", measured: Measure, before: Measure | null, kind: string) => {
  const v = verdictMeasure(measured, a.fps, a);
  const session = loadSession(appid);
  const rounds = roundsOf(session);
  const done = { at: Date.now(), kind, headroom: v.headroom, measure: measured };
  if (session) saveSession(appid, { ...session, answers: a, phase: "done", rounds, done });
  else storeSession(appid, a, shots, origin, { at: Date.now(), asked: "", reply: "", measure: measured }, { phase: "done", rounds, done });
  const cmp = compareMeasures(before, measured);
  const text = `✅ ${t(kind === "limit" ? "sessLimit" : kind === "tolerance" ? "sessTolerance" : kind === "repeat" ? "sessNoNew" : "sessDone", { fps: String(v.avg), low: String(v.low1), target: String(a.fps) })}`
    + (cmp ? `\n${cmp}` : "") + (v.kind === "headroom" ? `\n${t("sessHeadroom", { pct: String(v.headroom) })}` : "")
    + (v.heatWarn ? `\n${t("sessHeatWarn", { temp: String(v.temp) })}` : "");
  update({ waitShot: null, capture: "", messages: [...state.messages, { role: "model", text }] });
  notify("sessDoneToast");
};

/** Verificação de melhoria gráfica: caiu abaixo da tolerância, volta só a última mudança e conclui. */
const qualityVerdict = (appid: string, a: Answers, shots: Shot[], measured: Measure, before: Measure | null): boolean => {
  const session = loadSession(appid);
  if (!session || session.phase !== "quality") return false;
  const v = verdictMeasure(measured, a.fps, a);
  if (v.kind === "below") {
    const rounds = roundsOf(session);
    saveSession(appid, { ...session, phase: "done", rounds, done: { at: Date.now(), kind: "revert", headroom: v.headroom, measure: before ?? measured } });
    update({ waitShot: null, capture: "", messages: [...state.messages,
      { role: "model", text: `↩ ${t("sessRevert")}\n${session.qualityLast ?? ""}` }] });
    notify("sessRevertToast");
    return true;
  }
  if (v.kind === "unknown") return false; // FG externo sem total: não conclui só pela base
  concludeLocal(appid, a, shots, "config", measured, before, v.kind);
  return true;
};

/** Melhorar gráfico: só por toque do usuário, com folga real como orçamento e teto de 3 passos. */
export const improveGraphics = async () => {
  if (state.pending || state.shooting || state.recording || state.capture) return;
  const appid = runningAppId();
  const session = loadSession(appid);
  if (!session?.done || !session.thumbs.length) return; // print expirou: capture de novo antes
  const rounds = roundsOf(session);
  if (rounds.quality >= MAX_ROUNDS) { notify("sessLimitToast"); return; }
  const shots = await savedShots(session);
  if (!shots) { notify("sessGone"); return; }
  const a = session.answers;
  const token = newCapture();
  skipWarmup();
  update({ capture: "measure" });
  beginMeasureMsg(60);
  notify("collecting", undefined, { time: fmtTime(60) });
  const text = await captureLog(token, appid, 60, a.fps, () => {});
  update({ capture: "" });
  if (text === null) { dropMeasureMsg(); return; }
  if (!text || text === NO_FPS) { dropMeasureMsg(); notify(text === NO_FPS ? "capNoFps" : "capFail"); return; }
  endMeasureMsg(text);
  const measured: Measure = { at: Date.now(), secs: 60, text, final: measureIsFinal(text) };
  notify("capDoneGs"); // fim da medição por aviso (reserva do timer na tela)
  saveMeasure(appid, measured);
  const v = verdictMeasure(measured, a.fps, a);
  if (v.kind === "unknown") { notify("fgTotalHint"); return; } // sem total final, não julga pela base limitada
  if (v.kind !== "headroom") { concludeLocal(appid, a, shots, "config", measured, session.done.measure, v.kind); return; }
  const dev = await deviceName();
  const extra = qualityRequest(state.game, dev, a, measured, v.headroom,
    sessionContext(session, "config", true, compareMeasures(session.done.measure, measured), changeLabels()), changeLabels());
  const line = `✨ ${t("sessImproveAsk", { game: state.game, pct: String(v.headroom) })} · 📷`;
  let repeatOnly = false;
  await submit({ question: line, audio: 0, shots, extra, proton: false, opt: true, appid, clean: (x) => { const c = cleanOptReply(x, optLabels(), a.fg, session, { target: a.fps, measure: measured }); repeatOnly = hasAdjustBlock(x, optLabels()) && !hasAdjustBlock(c, optLabels()); return c; },
    onDone: (reply) => {
      if (repeatOnly) { concludeLocal(appid, a, shots, "config", measured, session.done!.measure, "repeat"); return; }
      const cur = loadSession(appid) ?? session;
      saveSession(appid, { ...cur, phase: "quality", rounds: { ...rounds, quality: rounds.quality + 1 }, qualityLast: reply });
    } }, true);
};

/** Gargalo: mede pelo gamescope, reenvia a foto guardada e a IA só informa o que alterar. */
export const analyzePerformance = async (sym: string, a: Answers, secs = 60, adjustedOnly = true, detail = "") => {
  if (state.pending || state.shooting || state.recording || state.capture) return;
  const appid = runningAppId();
  const session = loadSession(appid);
  const attached = state.shots.filter((x) => x.photo);
  if (session && sessionMismatch(session, a) && !attached.length) { notify("sessRestartNeeded"); return; }
  const shots = attached.length ? attached : session ? await savedShots(session) : null;
  if (!shots?.length) { notify("perfNeedShot"); return; } // sem foto guardada: pede a captura antes de analisar
  const dev = await deviceName();
  const game = state.game;
  const up = a.up === "none" ? "" : ` · ${UP[a.up]}`;
  const line = `📊 ${t("perfAsk", { game, device: dev })} · ${t(`sym${sym}`)} · 🎯 ${a.fps} fps · ${a.res}${up}${a.fg !== "none" ? ` · ${t("fg")} (${t(a.fg === "external" ? "fgExternal" : "fgNative")})` : ""} · 📷`;
  const db = await protonInfo(appid);
  const token = newCapture();
  skipWarmup(); // o usuário já está jogando: mede já, sem a espera de 2 min
  update({ capture: "measure" });
  beginMeasureMsg(secs);
  notify("collecting", undefined, { time: fmtTime(secs) });
  const text = await captureLog(token, appid, secs, a.fps, () => {});
  update({ capture: "" });
  if (text === null) { dropMeasureMsg(); return; } // cancelada: nada é enviado
  if (!text || text === NO_FPS) { dropMeasureMsg(); notify(text === NO_FPS ? "capNoFps" : "capFail"); return; }
  endMeasureMsg(text);
  const measured: Measure = { at: Date.now(), secs, text, final: measureIsFinal(text) };
  notify("capDoneGs"); // fim da medição por aviso (reserva do timer na tela)
  saveMeasure(appid, measured);
  const before = session?.perf[session.perf.length - 1]?.measure ?? null;
  if (session?.perf.length && adjustedOnly) { // verificação: o plugin decide o final, sem IA
    const v = verdictMeasure(measured, a.fps, a);
    const rounds = roundsOf(session);
    if (v.kind === "met" || v.kind === "tolerance" || v.kind === "headroom") { concludeLocal(appid, a, shots, "perf", measured, before, v.kind); return; }
    if (rounds.target + 1 >= MAX_ROUNDS || (rounds.target >= 1 && smallGain(before, measured))) {
      concludeLocal(appid, a, shots, "perf", measured, before, "limit"); return;
    }
    saveSession(appid, { ...session, phase: "target", rounds: { ...rounds, target: rounds.target + 1 } });
  }
  const sessionText = session?.perf.length ? sessionContext(session, "perf", adjustedOnly, compareMeasures(before, measured), changeLabels()) : "";
  const extra = bottleneckRequest(game, dev, SYMPTOM[sym], a, measured, sessionText, optLabels(), db, detail);
  let repeatOnly = false;
  await submit({ question: line, audio: 0, shots, extra, proton: true, target: a.fps, opt: true, appid, mustChange: verdictMeasure(measured, a.fps, a).kind === "below", clean: (x) => { const c = cleanOptReply(x, optLabels(), a.fg, session && !sessionMismatch(session, a) ? session : null, { target: a.fps, measure: measured }); repeatOnly = hasAdjustBlock(x, optLabels()) && !hasAdjustBlock(c, optLabels()); return c; },
    onDone: (reply) => {
      if (repeatOnly) { concludeLocal(appid, a, shots, "perf", measured, before, "repeat"); return; }
      storeSession(appid, a, shots, "perf", { at: Date.now(), asked: line, reply, measure: measured, symptom: sym });
    } }, true);
};


/** Questionário respondido: fica no chat enquanto o usuário junta os prints (vale sempre, mesmo com "Vários prints" desligado). */
export const queueSettings = (a: Answers, detail = "") => {
  if (state.capture) return;
  const session = viewing() ? null : loadSession(runningAppId());
  const mismatch = sessionMismatch(session, a);
  const verify = (!!session?.config.length || session?.phase === "quality") && !mismatch && !!session?.thumbs.length; // sem print da sessão, captura nova (histórico segue) // 2ª vez: pergunta se ajustou só o pedido
  // com jogo aberto a medição pelo gamescope está sempre pronta: sem preparo nem reinício
  update({ waitShot: { a, chat: chatKey(), verify, mismatch, detail, measure: !viewing() && !!runningAppId() }, quick: false });
};

export const cancelSettings = async () => {
  if (state.pending || state.capture) return;
  update({ waitShot: null, shots: [] });
  await discardShot().catch(() => {});
};

type Wait = NonNullable<typeof state.waitShot>;
let held: { wait: Wait; shots: Shot[]; token: number } | null = null; // formulário e prints durante a captura (token = sessão dona)

const giveBack = () => {
  if (held) update({ capture: "", waitShot: held.wait, shots: held.shots });
  held = null;
};

/** Pula a espera: fecha o menu para o usuário voltar ao jogo e começa a capturar. */
export const startCaptureNow = () => {
  if (state.capture !== "warmup") return;
  skipWarmup();
  Navigation.CloseSideMenus();
};

export const cancelCapture = () => {
  if (!state.capture) return;
  newCapture(); // sessão velha nunca envia: sem duplicar
  void cancelMeasure().catch(() => {});
  stopMeasureTimer();
  dropMeasureMsg(true);
  if (held) giveBack(); // formulário e prints de volta
  else update({ capture: "" });
};

/** Jogo aberto: avisa, espera 2 min, mede pelo gamescope e só então envia à IA. */
const captureThenAsk = async (wait: Wait, shotsIn: Shot[] = state.shots, adjustedOnly = false) => {
  if (held) return; // já há uma captura em andamento: segundo toque não duplica o envio
  const mine = newCapture();
  const appid = runningAppId();
  const secs = measureSecs();
  held = { wait, shots: shotsIn, token: mine };
  update({ waitShot: null, shots: [], capture: "warmup" });
  beginMeasureMsg(secs, WARMUP);
  Navigation.CloseSideMenus();
  notify("capWarn", undefined, { time: fmtTime(secs) });
  const text = await captureLog(mine, appid, secs, wait.a.fps, () => { update({ capture: "measure" }); measuringMsg(secs); notify("capStart", undefined, { time: fmtTime(secs) }); });
  if (text === null) { dropMeasureMsg(); if (held?.token === mine) giveBack(); return; }
  if (text && text !== NO_FPS) endMeasureMsg(text); else dropMeasureMsg();
  if (text && text !== NO_FPS) {
    saveMeasure(appid, { at: Date.now(), secs, text, final: measureIsFinal(text) });
    notify("capDoneGs"); // fim da medição por aviso (reserva do timer na tela)
  }
  while (held?.token === mine && (state.pending || state.shooting || state.recording)) await sleep(1000, mine); // não atropela outra mensagem
  if (held?.token !== mine) return; // cancelada ou substituída: nada é enviado
  if (!text || text === NO_FPS || chatKey() !== wait.chat) { giveBack(); notify(text === NO_FPS ? "capNoFps" : "capFail"); return; }
  const shots = held.shots;
  held = null; // reivindica o envio antes de mandar: cancelar depois daqui não devolve nem duplica
  update({ capture: "", shots });
  const before = state.messages.length;
  const sessionNow = loadSession(appid);
  const prev = sessionNow?.config.slice(-1)[0]?.measure ?? null;
  const fresh = loadMeasure(appid);
  if (adjustedOnly && fresh && sessionNow?.phase === "quality") { // verificando melhoria gráfica
    if (qualityVerdict(appid, wait.a, shots, fresh, sessionNow.done?.measure ?? prev)) return;
  }
  if (adjustedOnly && fresh && prev) { // verificação: meta/tolerância/limite concluem sem chamar a IA
    const v = verdictMeasure(fresh, wait.a.fps, wait.a);
    const rounds = roundsOf(sessionNow);
    if (v.kind === "met" || v.kind === "tolerance" || v.kind === "headroom") { concludeLocal(appid, wait.a, shots, "config", fresh, prev, v.kind); return; }
    if (rounds.target + 1 >= MAX_ROUNDS || (rounds.target >= 1 && smallGain(prev, fresh))) {
      concludeLocal(appid, wait.a, shots, "config", fresh, prev, "limit"); return;
    }
    if (sessionNow) saveSession(appid, { ...sessionNow, phase: "target", rounds: { ...rounds, target: rounds.target + 1 } });
  }
  await askSettings(wait.a, true, { shots, adjustedOnly, beforeMeasure: prev, detail: wait.detail });
  if (state.messages.length === before && !retry && !failed) update({ waitShot: wait });
};

/** Botões do aviso no chat. Se o print ou o envio falhar, o formulário continua guardado. */
/** Botões da 2ª vez: só o pedido (reenvia a foto guardada), outras coisas ou reiniciar (fotos novas). */
export const verifySettings = async (choice: "only" | "other" | "restart") => {
  const wait = state.waitShot;
  if (!wait?.verify || state.pending || state.shooting || state.recording || state.capture) return;
  if (choice !== "only") {
    await restartSession();
    notify("sessCleared");
    return;
  }
  const session = loadSession(runningAppId());
  const shots = session ? await savedShots(session) : null;
  if (!session || !shots) { // foto guardada sumiu do disco: volta a exigir captura nova
    await restartSession();
    notify("sessGone");
    return;
  }
  if (state.waitShot !== wait || state.capture) return;
  if (!viewing() && runningAppId()) { await captureThenAsk(wait, shots, true); return; }
  const prev = session.config.slice(-1)[0]?.measure ?? null;
  if (!(await askSettings(wait.a, true, { shots, adjustedOnly: true, beforeMeasure: prev, detail: wait.detail }))) update({ waitShot: wait });
};

export const confirmSettings = async (withShot: boolean) => {
  const wait = state.waitShot;
  if (!wait || wait.verify || state.pending || state.shooting || state.recording || state.capture) return;
  if ((wait.mismatch || wait.measure) && !state.shots.length) return; // foto nova obrigatória: Enviar sem print não reseta nada
  if (state.waitShot !== wait || state.capture) return; // segundo toque
  if (!viewing() && runningAppId()) {
    if (!withShot || !state.shots.length) { update({ waitShot: { ...wait, measure: true } }); return; } // com medição, o print é necessário
    await captureThenAsk(wait);
    return;
  }
  const before = state.messages.length;
  if (!(await askSettings(wait.a, withShot, { detail: wait.detail }))) return;
  if (state.messages.length === before && !retry && !failed) update({ waitShot: wait });
};

/** Envia o questionário: o chat mostra uma linha curta; o Gemini recebe o contexto completo. */
export const askSettings = async (a: Answers, withShot = false, opts: { shots?: Shot[]; adjustedOnly?: boolean; beforeMeasure?: Measure | null; detail?: string } = {}): Promise<boolean> => {
  if (state.pending || state.shooting || state.recording) return false;
  const dev = await deviceName();
  const game = state.game;
  const appid = runningAppId();
  const auto = withShot && !opts.shots && !state.shots.length; // print tirado por este envio, não pelo botão Print
  if (auto) {
    update({ shooting: true }); // bloqueia um segundo toque durante a espera
    Navigation.CloseSideMenus();
    await new Promise((r) => setTimeout(r, 600)); // dá tempo de o menu fechar antes do print
    if (!(await attachShot())) return false;
  }
  const mine = opts.shots ?? state.shots;
  const shot = withShot && mine.length > 0;
  const measured = loadMeasure(appid);
  const session = loadSession(appid);
  const sessionText = session && opts.adjustedOnly
    ? sessionContext(session, "config", true, compareMeasures(opts.beforeMeasure ?? null, measured), changeLabels()) : "";
  const line = `⚙️ ${t("q5ask", { game, device: dev })} · ${a.res} · ${a.fps} fps${a.fg !== "none" ? ` · ${t("fg")} (${t(a.fg === "external" ? "fgExternal" : "fgNative")})` : ""}${a.fsr ? " · FSR 4 mod" : ""} · ${t(`p_${a.prio}`)}${shot ? " · 📷" : ""} · ${logSummary(measured, { log: t("logLabel"), noLog: t("noLog") })}`;
  const extra = settingsRequest(game, dev, a, shot, measured, optLabels(), sessionText, opts.detail ?? "")
    + (shot ? shotMeta(mine.length, measured) : ""); // metadados curtos das até 4 capturas
  update({ waitShot: null });
  let repeatOnly = false;
  await submit({ question: line, audio: 0, shots: shot ? mine : [], extra, proton: true, opt: !!measured, appid, mustChange: !!measured && verdictMeasure(measured, a.fps, a).kind === "below", clean: (x) => { const c = cleanOptReply(x, optLabels(), a.fg, session && !sessionMismatch(session, a) ? session : null, { target: a.fps, measure: measured }); repeatOnly = hasAdjustBlock(x, optLabels()) && !hasAdjustBlock(c, optLabels()); return c; },
    onDone: (reply) => {
      if (repeatOnly && measured) concludeLocal(appid, a, mine, "config", measured, opts.beforeMeasure ?? null, "repeat");
      else if (shot) storeSession(appid, a, mine, "config", { at: Date.now(), asked: line, reply, measure: measured });
    } }, true);
  if (auto && !state.pending && state.shots === mine) await removeShot();
  return true;
};

export const clearChat = async () => {
  if (state.pending) return;
  cancelCapture();
  await clearHistory(activeChat);
  update({ exhausted: "", waitShot: null, messages: [], audio: 0, shots: [], waitMsg: null, recording: false, quota: "", failedOpt: false });
  retry = null; failed = null;
  fulls.clear();
  await Promise.all([discardShot(), dropAudio()].map((p) => p.catch(() => {})));
};

/** Troca, instala ou remove uma IA: para o que estiver em andamento e recarrega o estado. */
export const changeProvider = async (action: "set" | "install" | "uninstall", id: string) => {
  if (state.pending) await stopAsk();
  if (state.recording || state.audio) await cancelAudio();
  await (action === "set" ? setProvider : action === "install" ? installProvider : uninstallProvider)(id);
  retry = null; failed = null;
  update({ quota: "", exhausted: "", failedOpt: false });
  await loadChat();
};

export function useChat() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const refresh = () => setTick((n) => n + 1);
    subscribers.add(refresh);
    if (!poller) {
      pollGame();
      poller = setInterval(pollGame, 2000);
    }
    refresh();
    return () => {
      subscribers.delete(refresh);
      if (!subscribers.size && poller) {
        clearInterval(poller);
        poller = undefined;
      }
    };
  }, []);
  return state;
}
