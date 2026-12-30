/** Partes sem interface do "Otimizar": medição salva por jogo e o pedido de configurações. */
import type { Answers } from "./types";

export interface Measure { at: number; secs: number; text: string }
const KEY = "decky-sage-measure";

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

export const settingsRequest = (game: string, dev: string, a: Answers, shot: boolean, m: Measure | null): string => {
  const base = a.fg ? Math.round(a.fps / 2) : a.fps;
  return `[Settings request. Game: ${game}. Device: ${dev}. Game render resolution: ${a.res}. Target FPS: ${a.fps}. `
    + (a.fg
      ? `Frame generation: YES, lock the game at ${base} fps base; if the base is below 30 fps, warn it is not recommended. `
      : "Frame generation: no. ")
    + `FSR 4 mod: ${a.fsr ? "yes, enabled by the user" : "no"}. Priority: ${PRIORITY[a.prio]}. `
    + "Do NOT default everything to Low: use Low only for a heavy option when the priority or the target requires it. "
    + "Ignore settings recommended earlier in this chat. "
    + (m
      ? `Measured on this device on ${new Date(m.at).toISOString().slice(0, 10)}, playing ${m.secs} s with the settings used then: with FPS headroom, raise options; without it, lower the heaviest first.\n${m.text}\n`
      : "No performance measurement is available. ")
    + (shot
      ? "The attached screenshot is the game's settings screen (assume it shows what was measured): give a value for EACH visible option, using its on-screen name. "
      : "")
    + "Reply ONLY in this plain format, in the reply language, no introduction, explanations or generic warnings:\n"
    + "FPS: <limit>\nTDP: <watts for the current power state> (plugged in: also the on-battery value)\n"
    + "<blank line>\n<one option per line as Name: value>\n<blank line>\nIf FPS is spare: <one change>\nIf FPS is short: <one change>\n"
    + "Add one 'Proton: ...' line only if something should change. This format overrides any other instruction about length or Proton.]";
};
