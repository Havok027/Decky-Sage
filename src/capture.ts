import { Router } from "@decky/ui";
import { cancelMeasure, measure } from "./api";
import { finishMeasureTimer, startMeasureTimer, stopMeasureTimer } from "./measureTimer";

/** Medição pelo gamescope enquanto o usuário joga: usada pelos fluxos de configuração e gargalo. */
export const WARMUP = 120; // ignora menus e carregamento
export const TIME_KEY = "decky-sage-opt-secs";
export const measureSecs = (): number => {
  try { return Number(localStorage.getItem(TIME_KEY)) || 300; } catch { return 300; }
};

let session = 0; // só uma captura por vez: a nova substitui a anterior
let skipFor = 0; // "Iniciar agora" vale só para a sessão atual, não vaza para a próxima
const waiters = new Set<{ token: number; wake: () => void }>();

/** Dorme, mas acorda na hora se a sessão for substituída/cancelada ou se pularem a espera. */
export const sleep = (ms: number, token?: number): Promise<void> => new Promise<void>((resolve) => {
  const entry = { token: token ?? -1, wake: () => { clearTimeout(timer); waiters.delete(entry); resolve(); } };
  const timer = setTimeout(entry.wake, ms);
  if (token !== undefined) waiters.add(entry);
});

const wakeStale = () => { for (const w of [...waiters]) if (w.token !== session) w.wake(); };

export const skipWarmup = () => {
  skipFor = session;
  for (const w of [...waiters]) if (w.token === session) w.wake();
};
export const newCapture = (): number => { skipFor = 0; const token = ++session; wakeStale(); return token; };
export const runningId = (): string => String((Router.MainRunningApp as any)?.appid ?? "");

/** Medição rodou, mas o gamescope não deu FPS: quem chama avisa e pede o total visto. */
export const NO_FPS = "\u0000nofps";

/** null = substituída ou cancelada; "" = falhou (jogo fechado); NO_FPS = gamescope sem amostras. */
export const captureLog = async (token: number, appid: string, secs: number, fps: number, onStart: () => void): Promise<string | null> => {
  if (token !== session) return null;
  for (let i = 0; i < WARMUP && skipFor !== token; i++) {
    await sleep(1000, token);
    if (token !== session) return null; // cancelada/substituída: backend nem começou
    if (runningId() !== appid) return "";
  }
  if (token !== session) return null;
  if (runningId() !== appid) return "";
  onStart();
  startMeasureTimer(secs, appid); // timer na tela; notificação de início/fim é a reserva
  let cancelled = false;
  const watch = setInterval(() => {
    if (!cancelled && (token !== session || runningId() !== appid)) {
      cancelled = true; // cancela o backend uma vez só, ao sair do jogo ou abortar
      void cancelMeasure().catch(() => {});
      clearInterval(watch);
    }
  }, 2000);
  let measured = false;
  try {
    const text = await measure(secs, fps, appid);
    if (token !== session) return null; // nunca devolve resultado de sessão velha
    if (!text) return "";
    measured = !text.includes("FPS: not measured");
    return measured ? text : NO_FPS;
  } catch {
    return token === session ? "" : null;
  } finally { clearInterval(watch); if (measured) finishMeasureTimer(); else stopMeasureTimer(); }
};
