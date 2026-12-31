export const ROUTE = "/decky-sage/main";

export interface Source { title: string; url: string }
export interface ProviderInfo { tab: string; key_url: string; desc: Record<string, string>; help: Record<string, string>; search: boolean; privacy: boolean; id: string; name: string; installed: boolean; enabled: boolean; has_key: boolean; history_n: number }
export interface ModelInfo { id: string; group: string }
export interface Msg { role: "user" | "model" | "system"; sys?: { from: string; to: string; provider?: string; nosearch?: boolean }; text: string; sources?: Source[]; via?: string; clip?: number; thumb?: string; thumbs?: string[] }

/** Fonte da geração de quadros: nenhuma, nativa do jogo ou externa (Lossless/MAKO/OptiScaler). */
export type FgSource = "none" | "native" | "external";
/** Migração do sim/não antigo: sim vira nativo do jogo, não vira nenhuma. */
export const fgSource = (v: unknown): FgSource => v === "external" || v === "native" ? v : v === true ? "native" : "none";

/** Respostas do questionário. fgTotal só existe em respostas salvas antigas (campo removido na 0.4.43); leitura mantida para medição antiga sem FPS final. */
export interface Answers { res: "720p" | "800p" | "1200p"; fps: 30 | 40 | 60 | 120; fg: FgSource; fgTotal?: number; fsr: boolean; up: "none" | "fsr" | "fsr4"; prio: "bat" | "bal" | "perf" | "qual" }
export const DEFAULT_ANSWERS: Answers = { res: "1200p", fps: 60, fg: "none", fgTotal: 0, fsr: false, up: "none", prio: "bal" };
