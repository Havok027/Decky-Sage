import { Router } from "@decky/ui";
import { cancelMeasure, mangoActive, measure } from "./api";

/** Captura do log enquanto o usuário joga: usada pelo botão Otimizar e pelo envio do formulário. */
export const WARMUP = 120; // ignora menus e carregamento
export const TIME_KEY = "decky-sage-opt-secs";
export const measureSecs = (): number => {
  try { return Number(localStorage.getItem(TIME_KEY)) || 300; } catch { return 300; }
};

let session = 0; // só uma captura por vez: a nova substitui a anterior
let skip = false; // "Iniciar agora"
export const skipWarmup = () => { skip = true; };
export const newCapture = (): number => { skip = false; return ++session; };
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export const runningId = (): string => String((Router.MainRunningApp as any)?.appid ?? "");

/** null = substituída ou cancelada; "" = falhou (jogo fechado, sem MangoHud ou sem FPS). */
export const captureLog = async (token: number, appid: string, secs: number, fps: number, onStart: () => void): Promise<string | null> => {
  for (let i = 0; i < WARMUP && !skip; i++) {
    await sleep(1000);
    if (token !== session) return null;
    if (runningId() !== appid) return "";
  }
  if (!(await mangoActive())) return "";
  if (token !== session) return null;
  onStart();
  const watch = setInterval(() => { if (token !== session || runningId() !== appid) void cancelMeasure(); }, 2000);
  try {
    const text = await measure(secs, fps);
    if (token !== session) return null;
    return text && !text.includes("FPS: not measured") ? text : "";
  } catch {
    return token === session ? "" : null;
  } finally { clearInterval(watch); }
};
