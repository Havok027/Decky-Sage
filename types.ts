export const ROUTE = "/decky-sage/main";

export interface Source { title: string; url: string }
export interface ProviderInfo { tab: string; key_url: string; desc: Record<string, string>; help: Record<string, string>; search: boolean; privacy: boolean; id: string; name: string; installed: boolean; enabled: boolean; has_key: boolean; history_n: number }
export interface ModelInfo { id: string; group: string }
export interface Msg { role: "user" | "model" | "system"; sys?: { from: string; to: string; provider?: string; nosearch?: boolean }; text: string; sources?: Source[]; via?: string; clip?: number; thumb?: string; thumbs?: string[] }

/** Respostas do questionário de configurações. */
export interface Answers { res: "720p" | "800p" | "1200p"; fps: 30 | 40 | 60 | 120; fg: boolean; fsr: boolean; up: "none" | "fsr" | "fsr4"; prio: "bat" | "bal" | "perf" | "qual" }
export const DEFAULT_ANSWERS: Answers = { res: "1200p", fps: 60, fg: false, fsr: false, up: "none", prio: "bal" };
