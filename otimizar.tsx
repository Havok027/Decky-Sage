import { routerHook, toaster } from "@decky/api";
import { afterPatch, appDetailsClasses, createReactTreePatcher, DialogButton, findInReactTree, Focusable, ModalRoot, Router, showModal } from "@decky/ui";
import { useState } from "react";
import { mangoStatus } from "./api";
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
const start = async (appid: string) => {
  if (Router.MainRunningApp) { toast(t("optRunning")); return; }
  const status = await mangoStatus();
  if ((await enableMango(appid, status.env ?? "", status.script)) !== "ok") { toast(t("cfgFail")); return; }
  set(PENDING, appid);
  toast(t("optReady"));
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

function GameButton({ appid }: { appid: string }) {
  if (!buttonOn()) return null;
  const color = COLORS[buttonColor()];
  const text = buttonColor() === "white" ? "#111" : "#fff";
  const corner = buttonCorner();
  const bottom = corner.startsWith("b");
  const button = (
    <Focusable style={{ position: "absolute", zIndex: 20, ...(bottom ? { bottom: 16 } : { top: 48 }), ...(corner.endsWith("l") ? { left: 24 } : { right: 24 }) }}>
      <style>{`
        .px-opt { width: auto !important; min-width: 0 !important; padding: 8px 16px !important; font-weight: 700;
          background: ${color} !important; color: ${text} !important; border: 2px solid ${text} !important; box-shadow: 0 2px 10px rgba(0,0,0,.6) !important; }
        .px-opt.gpfocus, .px-opt:hover { background: ${text} !important; color: ${color} !important; border-color: ${color} !important; }
      `}</style>
      <DialogButton className="px-opt" onClick={() => showModal(<StartModal appid={appid} />)}>⚡ {t("optimize")}</DialogButton>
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
