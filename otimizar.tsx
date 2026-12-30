import { routerHook, toaster } from "@decky/api";
import { afterPatch, appDetailsClasses, createReactTreePatcher, DialogButton, findInReactTree, Focusable, ModalRoot, Router, showModal } from "@decky/ui";
import { useEffect, useRef, useState } from "react";
import { mangoStatus } from "./api";
import { shiftFor } from "./optimizeData";
import { measureSecs, newCapture, runningId, TIME_KEY } from "./capture";
import { t } from "./i18n";
import { enableMango, restoreLaunchOptions } from "./launch";
import { GButton, Skin } from "./ui";

/** Botão "Otimizar" na página do jogo: abre com MangoHud, mede e guarda a média (nada é enviado à IA). */
const ROUTE = "/library/app/:appid";
const SHOW = "decky-sage-opt-button";
const PENDING = "decky-sage-opt-pending";

const get = (k: string): string => { try { return localStorage.getItem(k) ?? ""; } catch { return ""; } };
const set = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sem armazenamento */ } };
const toast = (body: string) => toaster.toast({ title: "Decky-Sage", body, duration: 8000 });

export const buttonOn = () => get(SHOW) !== "0";
export const setButtonOn = (on: boolean) => set(SHOW, on ? "1" : "0");

/** Só prepara as opções de inicialização e o tempo: quem abre o jogo é o usuário, e a captura começa no envio do formulário. */
let starting = false; // trava de toque duplo enquanto prepara
const start = async (appid: string) => {
  if (starting) return;
  if (Router.MainRunningApp) { toast(t("optRunning")); return; }
  starting = true;
  try {
    const status = await mangoStatus();
    if ((await enableMango(appid, status.env ?? "", status.script)) !== "ok") { toast(t("cfgFail")); return; }
    set(PENDING, appid);
    toast(t("optReady"));
  } finally { starting = false; }
};

function StartModal({ appid, closeModal }: { appid: string; closeModal?: () => void }) {
  const [secs, setSecs] = useState(measureSecs);
  return (
    <ModalRoot closeModal={closeModal} onCancel={closeModal}>
      <Skin>
        <b className="px-title">⚡ {t("optimize")}</b>
        <div className="px-hint">{t("optInfo")}</div>
        <Focusable className="px-btnrow g3" {...({ "flow-children": "horizontal" } as any)}>
          {[20, 60, 180, 300, 600].map((s) => <GButton key={s} on={s === secs} onClick={() => setSecs(s)}>{s < 60 ? `${s} s` : `${s / 60} min`}</GButton>)}
        </Focusable>
        <div className="px-qz-row">
          <GButton on onClick={() => { set(TIME_KEY, String(secs)); closeModal?.(); void start(appid); }}>{t("optStart")}</GButton>
        </div>
      </Skin>
    </ModalRoot>
  );
}

/** Há algo desenhado sob o botão (selo de outro plugin, logo)? Ignora fundos grandes e caixas invisíveis. */
const overlap = (box: HTMLElement, atBottom: boolean, base?: { left: number; right: number; top: number; bottom: number; width: number; height: number }): number => {
  const doc = box.ownerDocument;
  const win = doc.defaultView;
  const me = base ?? box.getBoundingClientRect(); // mede sempre da posição original, sem acumular desvio
  if (!win || !me.width) return 0;
  let shift = 0;
  for (const fx of [0.05, 0.5, 0.95]) {
    for (const fy of [0.1, 0.5, 0.9]) {
      for (const el of Array.from(doc.elementsFromPoint(me.left + me.width * fx, me.top + me.height * fy))) {
        if (el === box || box.contains(el) || el.contains(box)) continue;
        const r = el.getBoundingClientRect();
        if (r.width > win.innerWidth * 0.45 || r.height > win.innerHeight * 0.3) continue;
        const css = win.getComputedStyle(el);
        const drawn = /^(img|svg|path|canvas)$/i.test(el.tagName) || !/transparent|, 0\)$/.test(css.backgroundColor)
          || Array.from(el.childNodes).some((n) => n.nodeType === 3 && !!n.textContent?.trim());
        if (drawn && css.visibility !== "hidden" && css.opacity !== "0") shift = Math.max(shift, shiftFor(me, r, atBottom));
      }
    }
  }
  return shift;
};

/** Afasta o botão enquanto houver algo no canto; selos de outros plugins podem carregar depois. */
function useClearCorner(atBottom: boolean, key: string) {
  const ref = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    setOffset(0);
    let tries = 0;
    let base: { left: number; right: number; top: number; bottom: number; width: number; height: number } | undefined;
    const timer = setInterval(() => {
      const el = ref.current;
      if (el && !base) { const r = el.getBoundingClientRect(); if (r.width) base = { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; }
      // recalcula do zero a cada vez: se o selo sumir, o botão volta ao canto em vez de ficar afastado
      const shift = el ? overlap(el, atBottom, base) : 0;
      setOffset(Math.min(shift, 320));
      if (++tries >= 20) clearInterval(timer);
    }, 500);
    return () => clearInterval(timer); // desmontar limpa o timer
  }, [atBottom, key]);
  return { ref, offset };
}

function GameButton({ appid }: { appid: string }) {
  const corner = buttonCorner();
  const bottom = corner.startsWith("b");
  const { ref, offset } = useClearCorner(bottom, `${appid}-${corner}`);
  if (!buttonOn()) return null;
  const color = COLORS[buttonColor()];
  const text = buttonColor() === "white" ? "#111" : "#fff";
  const button = (
    <Focusable style={{ position: "absolute", zIndex: 20, ...(bottom ? { bottom: 16 + offset } : { top: 48 + offset }), ...(corner.endsWith("l") ? { left: 24 } : { right: 24 }) }}>
      <style>{`
        .px-opt { width: auto !important; min-width: 0 !important; padding: 8px 16px !important; font-weight: 700;
          background: ${color} !important; color: ${text} !important; border: 2px solid ${text} !important; box-shadow: 0 2px 10px rgba(0,0,0,.6) !important; }
        .px-opt.gpfocus, .px-opt:hover { background: ${text} !important; color: ${color} !important; border-color: ${color} !important; }
      `}</style>
      <div ref={ref}>
        <DialogButton className="px-opt" onClick={() => showModal(<StartModal appid={appid} />)}>⚡ {t("optimize")}</DialogButton>
      </div>
    </Focusable>
  );
  // o botão entra logo abaixo da capa: nos cantos de baixo, ancora nesse ponto (borda inferior da capa)
  return bottom ? <div style={{ position: "relative", height: 0, zIndex: 20 }}>{button}</div> : button;
}

/** Cor e canto do botão, escolhidos em Configurações. */
export const COLORS: Record<string, string> = { purple: "#7c3aed", blue: "#1d4ed8", green: "#15803d", red: "#b91c1c", orange: "#c2410c", black: "#111111", white: "#ffffff" };
export const CORNERS = ["tl", "tr", "bl", "br"] as const;
const COLOR = "decky-sage-opt-color";
const CORNER = "decky-sage-opt-corner";
export const buttonColor = () => (COLORS[get(COLOR)] ? get(COLOR) : "purple");
export const setButtonColor = (c: string) => set(COLOR, c);
export const buttonCorner = () => ((CORNERS as readonly string[]).includes(get(CORNER)) ? get(CORNER) : "tr");
export const setButtonCorner = (c: string) => set(CORNER, c);

let patch: any;

export const initOptimize = () => {
  // o aparelho desligou ou o jogo travou antes de restaurar: devolve as opções agora
  const left = get(PENDING);
  if (left && runningId() !== left) void restoreLaunchOptions(left).then(() => set(PENDING, ""));
  try {
    patch = routerHook.addPatch(ROUTE, (tree: any) => {
      const route: any = findInReactTree(tree, (x: any) => x?.renderFunc);
      if (!route) return tree;
      let appid = "";
      const handler = createReactTreePatcher([
        (node: any) => {
          const found: any = findInReactTree(node, (x: any) => x?.props?.children?.props?.overview);
          appid = String(found?.props?.children?.props?.overview?.appid ?? "");
          return found?.props?.children;
        },
      ], (_: any[], ret: any) => {
        const box: any = findInReactTree(ret, (x: any) => Array.isArray(x?.props?.children) && x?.props?.className?.includes(appDetailsClasses.InnerContainer));
        if (box && appid && !box.props.children.some((c: any) => c?.key === "sage-opt")) box.props.children.splice(1, 0, <GameButton key="sage-opt" appid={appid} />);
        return ret;
      }, "DeckySageOptimize");
      afterPatch(route, "renderFunc", handler);
      return tree;
    });
  } catch (err) { console.warn("[Decky-Sage] botão Otimizar", err); }
};

export const disposeOptimize = () => {
  newCapture();
  if (patch) routerHook.removePatch(ROUTE, patch);
  patch = undefined;
};
