import { routerHook, toaster } from "@decky/api";
import { afterPatch, appDetailsClasses, createReactTreePatcher, DialogButton, findInReactTree, Focusable, ModalRoot, Router, showModal } from "@decky/ui";
import { useState } from "react";
import { mangoStatus } from "./api";
import { captureLog, measureSecs, newCapture, runningId, sleep, TIME_KEY } from "./capture";
import { t } from "./i18n";
import { enableMango, restoreLaunchOptions } from "./launch";
import { saveMeasure } from "./optimizeData";
import { loadAnswers } from "./Questionnaire";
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

const start = async (appid: string, secs: number) => {
  const mine = newCapture();
  if (Router.MainRunningApp) { toast(t("optRunning")); return; }
  const status = await mangoStatus();
  if ((await enableMango(appid, status.env ?? "", status.script)) !== "ok") { toast(t("cfgFail")); return; }
  set(PENDING, appid);
  const gameId = (window as any).appStore?.GetAppOverviewByAppID?.(Number(appid))?.m_gameid ?? appid;
  (window as any).SteamClient.Apps.RunGame(String(gameId), "", -1, 100);
  for (let i = 0; i < 90 && runningId() !== appid; i++) await sleep(1000);
  if (runningId() !== appid) { await restoreLaunchOptions(appid); toast(t("optFail")); return; }
  toast(t("optStarted"));
  const text = await captureLog(mine, appid, secs, loadAnswers(appid).fps, () => toast(t("capStart").replace("{time}", `${secs / 60} min`)));
  if (text === null) return;
  if (!text) { toast(t("optFail")); return; }
  saveMeasure(appid, { at: Date.now(), secs, text });
  toast(t("optDone"));
};

function StartModal({ appid, closeModal }: { appid: string; closeModal?: () => void }) {
  const [secs, setSecs] = useState(measureSecs);
  return (
    <ModalRoot closeModal={closeModal} onCancel={closeModal}>
      <Skin>
        <b className="px-title">⚡ {t("optimize")}</b>
        <div className="px-hint">{t("optInfo")}</div>
        <Focusable className="px-btnrow g3" {...({ "flow-children": "horizontal" } as any)}>
          {[180, 300, 600].map((s) => <GButton key={s} on={s === secs} onClick={() => setSecs(s)}>{s / 60} min</GButton>)}
        </Focusable>
        <div className="px-qz-row">
          <GButton on onClick={() => { set(TIME_KEY, String(secs)); closeModal?.(); void start(appid, secs); }}>{t("optStart")}</GButton>
        </div>
      </Skin>
    </ModalRoot>
  );
}

function GameButton({ appid }: { appid: string }) {
  if (!buttonOn()) return null;
  return (
    <Focusable style={{ position: "absolute", top: 48, right: 24, zIndex: 20 }}>
      <style>{`
        .px-opt { width: auto !important; min-width: 0 !important; padding: 8px 16px !important; font-weight: 700;
          background: #7c3aed !important; color: #fff !important; border: 2px solid #fff !important; box-shadow: 0 2px 10px rgba(0,0,0,.6) !important; }
        .px-opt.gpfocus, .px-opt:hover { background: #fff !important; color: #4c1d95 !important; border-color: #7c3aed !important; }
      `}</style>
      <DialogButton className="px-opt" onClick={() => showModal(<StartModal appid={appid} />)}>
        ⚡ {t("optimize")}
      </DialogButton>
    </Focusable>
  );
}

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
