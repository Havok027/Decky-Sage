import * as deckyUi from "@decky/ui";
import { Router } from "@decky/ui";
import { Component, useEffect, useState, type ReactNode } from "react";
import { measureFps } from "./api";
import { t } from "./i18n";

/** Timer da medição por cima do jogo, na camada global da Steam UI.
 *
 * Desenhar na camada global não basta: sem pedir composição ao Steam, ela só
 * aparece com a UI visível (QAM aberto). Segurar um pedido de composição
 * mínima no nível Notification enquanto o timer está na tela faz o gamescope
 * compor a camada acima do jogo, com o input continuando no jogo.
 *
 * Dois caminhos para o mesmo pedido, método provado no aparelho pelo HUD do
 * painel de controle: primeiro o hook interno da Steam, achado nos módulos;
 * se ele não estiver alcançável (na Steam atual o hook mora dentro do bundle
 * e a busca em módulos não chega nele), o pedido vai direto na loja de
 * composição da janela principal, que continua acessível. Sem nenhum dos
 * dois, o timer não compõe e a notificação de início/fim segue como reserva.
 */
const COMPOSITION_NOTIFICATION = 1;
const REQUEST_NAME = "DeckySage";

type CompositionHook = (level: number) => void;

type CompositionStore = {
  AddMinimumCompositionStateRequest: (level: number, name: string) => void;
  ChangeMinimumCompositionStateRequest: (from: number, to: number, name: string) => void;
  RemoveMinimumCompositionStateRequest: (level: number, name: string) => void;
};

function isCompositionHook(fn: unknown): fn is CompositionHook {
  if (typeof fn !== "function") return false;
  const src = Function.prototype.toString.call(fn);
  return src.includes("AddMinimumCompositionStateRequest")
    && src.includes("ChangeMinimumCompositionStateRequest")
    && src.includes("RemoveMinimumCompositionStateRequest")
    && !src.includes("m_mapCompositionStateRequests");
}

/** Só o acerto fica guardado; a varredura de módulos roda UMA vez por carga.
 * Varrer todos os módulos da Steam (toString em cada export) na thread da UI
 * congela o overlay — e repetir isso a cada segundo, quando nenhum caminho
 * respondia, travava a Steam ao começar a medir. */
let cachedHook: CompositionHook | null = null;
let hookScanned = false;

function findModuleHook(): CompositionHook | null {
  if (cachedHook) return cachedHook;
  if (hookScanned) return null;
  hookScanned = true;
  const ui = deckyUi as Record<string, unknown>;
  try {
    const findExport = ui.findModuleExport as ((pred: (e: unknown) => boolean) => unknown) | undefined;
    if (typeof findExport === "function") {
      const found = findExport((e) => isCompositionHook(e));
      if (isCompositionHook(found)) return (cachedHook = found);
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
      if (isCompositionHook(found)) return (cachedHook = found);
    }
  } catch { /* busca falhou: tenta a loja da janela principal */ }
  return null;
}

/** Loja de composição da janela principal da Steam, se ela já subiu. */
function mainWindowStore(): CompositionStore | null {
  const store = (globalThis as {
    SteamUIStore?: { WindowStore?: { GamepadUIMainWindowInstance?: { CompositionStateStore?: Partial<CompositionStore> } } };
  }).SteamUIStore?.WindowStore?.GamepadUIMainWindowInstance?.CompositionStateStore;
  return store
    && typeof store.AddMinimumCompositionStateRequest === "function"
    && typeof store.ChangeMinimumCompositionStateRequest === "function"
    && typeof store.RemoveMinimumCompositionStateRequest === "function"
    ? store as CompositionStore
    : null;
}

type CompositionPath =
  | { kind: "hook"; hook: CompositionHook }
  | { kind: "store"; store: CompositionStore };

function resolveComposition(): CompositionPath | null {
  // Loja da janela principal primeiro: acesso direto e barato, caminho provado
  // no aparelho. A varredura de módulos só entra se a loja não existir.
  const store = mainWindowStore();
  if (store) return { kind: "store", store };
  const hook = findModuleHook();
  return hook ? { kind: "hook", hook } : null;
}

/** Composição é enfeite: se ela lançar, some só o pedido — nunca a árvore da Steam. */
class CompositionBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}

function HookRequest({ hook }: { hook: CompositionHook }) {
  try { hook(COMPOSITION_NOTIFICATION); } catch { /* sem composição: fica a notificação */ }
  return null;
}

function StoreRequest({ store }: { store: CompositionStore }) {
  useEffect(() => {
    try { store.AddMinimumCompositionStateRequest(COMPOSITION_NOTIFICATION, REQUEST_NAME); } catch { /* sem composição: fica a notificação */ }
    return () => {
      try { store.RemoveMinimumCompositionStateRequest(COMPOSITION_NOTIFICATION, REQUEST_NAME); } catch { /* janela já caiu */ }
    };
  }, [store]);
  return null;
}

/** Não desenha nada: só segura o pedido de composição enquanto montado.
 * O caminho é resolvido a cada montagem (nada de desistir no carregamento do
 * plugin) e, se a Steam ainda não subiu, procura de novo enquanto o timer
 * estiver na tela. */
function CompositionRequest() {
  const [path, setPath] = useState<CompositionPath | null>(null);
  useEffect(() => {
    // Resolve depois da primeira pintura: nada de trabalho pesado no render
    // que o clique em medir acabou de disparar.
    let found = resolveComposition();
    if (found) { setPath(found); return; }
    // Sem caminho ainda: só recheca a loja (barato), nunca revarre módulos.
    const timer = setInterval(() => {
      const store = mainWindowStore();
      if (store) { clearInterval(timer); setPath({ kind: "store", store }); }
    }, 1000);
    return () => clearInterval(timer);
  }, []);
  if (!path) return null;
  return (
    <CompositionBoundary>
      {path.kind === "hook" ? <HookRequest hook={path.hook} /> : <StoreRequest store={path.store} />}
    </CompositionBoundary>
  );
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
  const [fps, setFps] = useState(0);
  useEffect(() => {
    const fn = () => setTick((n) => n + 1);
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  }, []);
  const active = current;
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setTick((n) => n + 1), 500);
    // FPS atual do backend (último segundo), texto menor embaixo do cronômetro
    let alive = true;
    const poll = () => { void measureFps().then((v) => { if (alive) setFps(Number(v) || 0); }).catch(() => {}); };
    poll();
    const fpsTimer = setInterval(poll, 1000);
    return () => { alive = false; clearInterval(timer); clearInterval(fpsTimer); };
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
      <CompositionRequest />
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
        {!done && fps > 0 && <div style={{ fontSize: 20, textAlign: "center" }}>FPS {fps}</div>}
      </div>
    </>
  );
}
