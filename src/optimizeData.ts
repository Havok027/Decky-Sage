/** Partes sem interface do "Otimizar": medição salva por jogo e o pedido de configurações. */
import type { Answers } from "./types";

export interface Measure { at: number; secs: number; text: string }
const KEY = "decky-sage-measure2"; // as medições antigas tinham FPS médio errado

const all = (): Record<string, Measure> => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; }
};
export const loadMeasure = (appid: string): Measure | null => all()[appid] ?? null;
export const saveMeasure = (appid: string, m: Measure) => {
  try { localStorage.setItem(KEY, JSON.stringify({ ...all(), [appid]: m })); } catch { /* sem armazenamento */ }
};

export const PRIORITY: Record<Answers["prio"], string> = {
  bat: "battery life: start from Low/Medium and keep textures at Medium or higher",
  perf: "performance: start from Low, but keep textures at Medium and anisotropic filtering at 4x or higher",
  bal: "balance: start from Medium; textures and anisotropic filtering High; lower only the heavy options",
  qual: "visual quality: textures and anisotropic filtering High or Max, everything else Medium to High; lower only what the target FPS requires",
};

/** Textos fixos da resposta, já no idioma do plugin (a IA copiava os rótulos em inglês). */
export interface Labels { changes: string; full: string; none: string; spare: string; short: string; log: string; noLog: string; reading: string }

/** Resumo do log, escrito pelo plugin (prova de que a medição foi junto). */
export const logSummary = (m: Measure | null, l: Pick<Labels, "log" | "noLog">): string => {
  const fps = m?.text.match(/avg (\d+), 1% low (\d+)/);
  return fps ? `📊 ${l.log}: FPS ${fps[1]} · 1% low ${fps[2]}` : `⚠ ${l.noLog}`;
};

/** Metadados curtos de cada captura (até 4), na ordem em que a IA as recebe: ordem, MangoHud e o
 * resumo da medição (FPS/gargalo) quando houver. Vai no texto do pedido, junto dos rótulos dos prints. */
export const shotMeta = (count: number, m: Measure | null): string => {
  const n = Math.max(0, Math.min(4, count));
  if (!n) return "";
  const fps = m?.text.match(/avg (\d+), 1% low (\d+), 0\.1% low (\d+)/);
  const bottleneck = m?.text.match(/Dominant bottleneck: ([^\n]+)/);
  const summary = fps ? `measured FPS avg ${fps[1]}, 1% low ${fps[2]}, 0.1% low ${fps[3]}${bottleneck ? `; dominant bottleneck: ${bottleneck[1]}` : ""}` : "no MangoHud measurement attached";
  return Array.from({ length: n }, (_, i) =>
    `Screenshot ${i + 1} of ${n}: settings screen with MangoHud overlay; ${summary}.`).join("\n") + "\n";
};

export const settingsRequest = (game: string, dev: string, a: Answers, shot: boolean, m: Measure | null, l: Labels, session = ""): string => {
  const base = a.fg ? Math.round(a.fps / 2) : a.fps;
  return `[Settings request. Game: ${game}. Device: ${dev}. Game render resolution: ${a.res}. Target FPS: ${a.fps}. `
    + (a.fg
      ? `Frame generation: YES, lock the game at ${base} fps base; if the base is below 30 fps, warn it is not recommended. `
      : "Frame generation: no. ")
    + `FSR 4 mod: ${a.fsr ? "yes, enabled by the user" : "no"}. Priority: ${PRIORITY[a.prio]}. `
    + "Do NOT default everything to Low: use Low only for a heavy option when the priority or the target requires it. "
    + (session ? session : "Ignore settings recommended earlier in this chat. ")
    + (m
      ? `Measured on this device on ${new Date(m.at).toISOString().slice(0, 10)}, playing ${m.secs} s with the settings used then (initial loading/shader window already discarded; aggregates only, no raw log): with FPS headroom, raise options; without it, lower the heaviest first. Base every change on the aggregates and the Dominant bottleneck line; the frame generation base/total, when present, is an estimate from frametime patterns.\n${m.text}\n`
      : "No performance measurement is available. ")
    + (shot
      ? "The attached screenshots are the game's settings screen (assume they show what was measured). Compare each visible option with your recommendation and list ONLY those whose value must change, using the on-screen names. Never list an option that stays the same. If a current value is unreadable, do not guess it: omit that option. "
      : "")
    + "Reply ONLY in this plain format, in the reply language, no introduction, explanations or generic warnings. Copy the quoted texts exactly, do not translate them:\n"
    + `"${shot ? l.changes : l.full}"\n"${logSummary(m, l)}"\n` + (m ? `"${l.reading}:" <one short line: what the log shows (FPS against the target, GPU, CPU, temperature or power limit) and what that allows>\n` : "") + `<blank line>\nFPS: <limit>\nTDP: <watts for the current power state> (if plugged in, add the on-battery value)\n<blank line>\n`
    + (shot
      ? `<one changed option per line, exactly as: parameter | before | after | reason (short, tied to the measurement); if none must change, write only "${l.none}">\n`
      : "<one option per line, exactly as: parameter | before (current value, or unknown) | after | reason (short, tied to the measurement)>\n")
    + `<blank line>\n"${l.spare}:" <one change>\n"${l.short}:" <one change>\n`
    + "Add one 'Proton: ...' line only if something should change. This format overrides any other instruction about length or Proton.]";
};

export interface Box { left: number; right: number; top: number; bottom: number }
/** Quanto afastar o botão do canto para não cobrir outro elemento (0 = não se tocam). */
export const shiftFor = (btn: Box, other: Box, atBottom: boolean, gap = 8): number => {
  if (other.right <= btn.left || other.left >= btn.right || other.bottom <= btn.top || other.top >= btn.bottom) return 0;
  return Math.ceil(atBottom ? btn.bottom - other.top + gap : other.bottom - btn.top + gap);
};

/** Sessão de otimização por jogo: memória separada do histórico curto do chat. Guarda as fotos das
 * configurações (miniaturas; a foto grande fica no disco do backend), o formulário, o histórico do
 * que foi pedido/respondido em cada fluxo e o último log de cada um. */
export interface SessionRun { at: number; asked: string; reply: string; measure: Measure | null; symptom?: string }
export interface OptSession {
  at: number; answers: Answers; thumbs: string[];
  config: SessionRun[]; perf: SessionRun[];
}
const SESSION_KEY = "decky-sage-session1";
const SESSION_RUNS = 4; // histórico curto por fluxo, para não estourar o pedido nem o armazenamento

const allSessions = (): Record<string, OptSession> => {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) ?? "{}"); } catch { return {}; }
};
export const loadSession = (appid: string): OptSession | null => {
  const s = appid ? allSessions()[appid] : null;
  return s && Array.isArray(s.thumbs) && s.thumbs.length ? s : null;
};
export const saveSession = (appid: string, s: OptSession) => {
  if (!appid) return;
  const cut = (runs: SessionRun[]) => runs.slice(-SESSION_RUNS).map((r) => ({ ...r, asked: r.asked.slice(0, 300), reply: r.reply.slice(0, 1500) }));
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ ...allSessions(), [appid]: { ...s, thumbs: s.thumbs.slice(0, 4), config: cut(s.config), perf: cut(s.perf) } }));
  } catch { /* sem armazenamento */ }
};
export const clearSession = (appid: string) => {
  if (!appid) return;
  const all = allSessions();
  delete all[appid];
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(all)); } catch { /* sem armazenamento */ }
};
/** Mudou resolução, FPS alvo ou prioridade: a foto e a comparação antigas não valem mais. */
export const sessionMismatch = (s: OptSession | null, a: Answers): boolean =>
  !!s && (s.answers.res !== a.res || s.answers.fps !== a.fps || s.answers.prio !== a.prio);

export interface MeasureNums { avg: number; low1: number; low01: number; cpuTemp: number; gpuTemp: number; bottleneck: string }
export const parseMeasure = (text: string): MeasureNums | null => {
  const fps = text.match(/avg (\d+), 1% low (\d+), 0\.1% low (\d+)/);
  if (!fps) return null;
  const temp = (name: string) => Number(text.match(new RegExp(`${name} temp C: avg ([\\d.]+)`))?.[1] ?? 0);
  return {
    avg: Number(fps[1]), low1: Number(fps[2]), low01: Number(fps[3]),
    cpuTemp: temp("CPU"), gpuTemp: temp("GPU"),
    bottleneck: text.match(/Dominant bottleneck: ([^\n]+)/)?.[1] ?? "",
  };
};
const delta = (label: string, before: number, after: number, unit: string) =>
  before && after ? `${label} ${before}${unit} -> ${after}${unit} (${after - before >= 0 ? "+" : ""}${Math.round((after - before) * 10) / 10})` : "";
/** Comparação antes/depois calculada no plugin, a partir dos resumos de medição já existentes. */
export const compareMeasures = (before: Measure | null, after: Measure | null): string => {
  const b = before ? parseMeasure(before.text) : null;
  const a = after ? parseMeasure(after.text) : null;
  if (!b || !a) return "";
  const parts = [
    delta("FPS avg", b.avg, a.avg, ""), delta("1% low", b.low1, a.low1, ""), delta("0.1% low", b.low01, a.low01, ""),
    delta("CPU temp", Math.round(b.cpuTemp), Math.round(a.cpuTemp), " C"), delta("GPU temp", Math.round(b.gpuTemp), Math.round(a.gpuTemp), " C"),
    b.bottleneck || a.bottleneck ? `Dominant bottleneck: ${b.bottleneck || "?"} -> ${a.bottleneck || "?"}` : "",
  ].filter(Boolean);
  return parts.length ? `Plugin-computed before/after comparison: ${parts.join("; ")}.` : "";
};

/** Bloco da sessão injetado só nos fluxos de otimização/gargalo (nunca no chat normal). */
export const sessionContext = (s: OptSession, origin: "config" | "perf", adjustedOnly: boolean, comparison: string): string => {
  const runs = origin === "config" ? s.config : s.perf;
  const last = runs[runs.length - 1];
  if (!last) return "";
  return `Saved ${origin === "config" ? "settings" : "bottleneck"} session for this game from ${new Date(s.at).toISOString().slice(0, 10)}: `
    + `the attached screenshots are the saved settings screens (the user did not recapture them). `
    + (adjustedOnly
      ? "The user confirms they changed ONLY what was asked last time and nothing else; the screenshots may still show the old values, so trust the previous recommendation below for the current values. "
      : "")
    + `Previous request: ${last.asked}\nPrevious recommendation:\n${last.reply}\n`
    + (comparison ? `${comparison} ` : "")
    + "Report ONLY what must change now, one per line as: parameter | before | after | reason. ";
};

/** Pedido da sessão de gargalo: a foto guardada serve só para a IA saber as opções a alterar. */
export const bottleneckRequest = (game: string, dev: string, symptom: string, a: Answers, m: Measure, session: string, db = ""): string => {
  const base = a.fg ? Math.round(a.fps / 2) : a.fps;
  return `[Bottleneck request. Game: ${game}. Device: ${dev}. Reported problem: ${symptom}. `
    + `Setup: render resolution ${a.res}, TARGET FPS ${a.fps}, upscaler ${a.up}, frame generation ${a.fg ? `yes (base ${base} fps)` : "no"}, priority ${PRIORITY[a.prio]}. `
    + (session ? `${session}` : "The attached screenshots are the game's settings screens: use them ONLY to know which options exist and their current values. ")
    + `Measured on this device just now, playing ${m.secs} s (initial loading/shader window already discarded; aggregates only, no raw log):\n${m.text}\n`
    + "Use the plugin's Findings and the Dominant bottleneck line; never contradict them. If no bottleneck was found, say so and offer only optional improvements. "
    + "Reply ONLY in this plain format, in the reply language, no introduction or generic warnings:\n"
    + "<one short line: the dominant bottleneck and what the measurement shows>\n"
    + "<one changed option per line, exactly as: parameter | before | after | reason (short, tied to the measurement); use the on-screen names from the screenshots; never list an option that stays the same; if none must change, write only that nothing must change>\n"
    + "FPS: <limit>\nTDP: <watts for the current power state> (if plugged in, add the on-battery value)\n"
    + `Add one 'Proton: ...' line only if something should change.${db ? ` ${db}` : ""}]`;
};
