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

export const settingsRequest = (game: string, dev: string, a: Answers, shot: boolean, m: Measure | null, l: Labels): string => {
  const base = a.fg ? Math.round(a.fps / 2) : a.fps;
  return `[Settings request. Game: ${game}. Device: ${dev}. Game render resolution: ${a.res}. Target FPS: ${a.fps}. `
    + (a.fg
      ? `Frame generation: YES, lock the game at ${base} fps base; if the base is below 30 fps, warn it is not recommended. `
      : "Frame generation: no. ")
    + `FSR 4 mod: ${a.fsr ? "yes, enabled by the user" : "no"}. Priority: ${PRIORITY[a.prio]}. `
    + "Do NOT default everything to Low: use Low only for a heavy option when the priority or the target requires it. "
    + "Ignore settings recommended earlier in this chat. "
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
