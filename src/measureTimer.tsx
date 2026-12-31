import * as deckyUi from "@decky/ui";
import { Router } from "@decky/ui";
import { useEffect, useState } from "react";
import { t } from "./i18n";

/** Timer da medição por cima do jogo, na camada global da Steam UI.
 *
 * Desenhar na camada global não basta: sem pedir composição ao Steam, ela só
 * aparece com a UI visível (QAM aberto). Segurar um pedido de composição
 * mínima no nível Notification enquanto o timer está na tela faz o gamescope
 * compor a camada acima do jogo, com o input continuando no jogo — mesmo
 * mecanismo dos overlays Decky conhecidos. Se o hook interno não for
 * encontrado (atualização do Steam), o timer simplesmente não compõe e a
 * notificação de início/fim segue como reserva.
 */
const COMPOSITION_NOTIFICATION = 1;

type CompositionHook = (level: number) => void;

function isCompositionHook(fn: unknown): fn is CompositionHook {
  if (typeof fn !== "function") return false;
  const src = Function.prototype.toString.call(fn);
  return src.includes("AddMinimumCompositionStateRequest")
    && src.includes("ChangeMinimumCompositionStateRequest")
    && src.includes("RemoveMinimumCompositionStateRequest")
    && !src.includes("m_mapCompositionStateRequests");
}

function findCompositionHook(): CompositionHook | null {
  const ui = deckyUi as Record<string, unknown>;
  try {
    const findExport = ui.findModuleExport as ((pred: (e: unknown) => boolean) => unknown) | undefined;
    if (typeof findExport === "function") {
      const found = findExport((e) => isCompositionHook(e));
      if (isCompositionHook(found)) return found;
    }
    const findChild = ui.findModuleChild as ((pred: (m: unknown) => unknown) => unknown) | undefined;
    if (typeof findChild === "function") {
      const found = findChild((m) => {
        if (!m || typeof m !== "object") return undefined;
        for (const prop of Object.keys(m as Record<string, unknown>)) {
          const fn = (m as Record<string, unknown>)[prop];
          if (isCompositionHook(fn)) return fn;
        }
        return undefined;
      });
      if (isCompositionHook(found)) return found;
    }
  } catch { /* sem hook: fica a notificação de início/fim */ }
  return null;
}

const useComposition = findCompositionHook();

/** Não desenha nada: só segura o pedido de composição enquanto montado. */
function CompositionRequest() {
  if (useComposition) useComposition(COMPOSITION_NOTIFICATION);
  return null;
}

type TimerState = { endsAt: number; appid: string; done: boolean } | null;
const DONE_MS = 4000; // "Medido ✓" fica alguns segundos depois que o tempo para
// O pedido de composição fica montado a medição inteira, sem remontar:
// remontar derruba o pedido por um instante e a camada só volta a compor
// quando a Steam redesenha por outro motivo (teclado, QAM, troca de cena).
let current: TimerState = null;
const listeners = new Set<() => void>();
const publish = () => { for (const fn of listeners) fn(); };

/** Painel/QAM do plugin aberto esconde o timer (não cobre controles); quem sabe é o useChat. */
let panelVisible: () => boolean = () => false;
export const setPanelCheck = (fn: () => boolean) => { panelVisible = fn; };

export const startMeasureTimer = (secs: number, appid: string) => {
  current = { endsAt: Date.now() + secs * 1000, appid, done: false };
  publish();
};
/** Medição terminou: mostra "Medido ✓" por alguns segundos em vez de sumir na hora. */
export const finishMeasureTimer = () => {
  if (!current || current.done) return;
  current = { ...current, endsAt: Date.now() + DONE_MS, done: true };
  publish();
};
export const stopMeasureTimer = () => {
  if (!current) return;
  current = null;
  publish();
};

const fmt = (left: number) => `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;

/** Componente global: pequeno no canto superior esquerdo, sem input, some ao fim/cancelar/sair. */
export function MeasureTimer() {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((n) => n + 1);
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  }, []);
  const active = current;
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setTick((n) => n + 1), 500);
    return () => clearInterval(timer);
  }, [active]);
  if (!active) return null;
  const now = Date.now();
  const left = Math.ceil((active.endsAt - now) / 1000);
  const running = String((Router.MainRunningApp as any)?.appid ?? "");
  if (running !== active.appid) { queueMicrotask(stopMeasureTimer); return null; }
  const done = active.done || left <= 0;
  if (left <= 0) {
    // tempo parou: vira "Medido ✓" por alguns segundos, depois some;
    // sem retornar null no meio, para não desmontar a composição
    queueMicrotask(active.done ? stopMeasureTimer : finishMeasureTimer);
  }
  // Com painel/QAM aberto o timer fica invisível, mas o pedido de composição
  // continua montado: ao fechar, ele volta sem depender de a Steam redesenhar.
  const hidden = panelVisible();
  return (
    <>
      {useComposition ? <CompositionRequest /> : null}
      <div style={{
        position: "fixed", top: 12, left: 12, zIndex: 7002, pointerEvents: "none",
        visibility: hidden ? "hidden" : "visible",
        // Mudança visual mínima a cada tick força o redesenho da camada;
        // só trocar o texto do segundo não bastava no aparelho.
        transform: tick % 2 ? "translateZ(0)" : "translate3d(0.01px,0,0)",
        background: "rgba(0,0,0,.72)", color: "#4ade80", border: "1px solid rgba(74,222,128,.55)",
        borderRadius: 8, padding: "4px 12px", fontSize: 28, fontWeight: 700,
        fontVariantNumeric: "tabular-nums", lineHeight: 1.2,
      }}>
        {done ? t("capMeasured") : `Sage ${fmt(Math.max(left, 0))}`}
      </div>
    </>
  );
}
