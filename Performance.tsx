import { ModalRoot, Navigation, showModal, TextField } from "@decky/ui";
import { useEffect, useState } from "react";
import { mangoStatus } from "./api";
import { t } from "./i18n";
import { enableMango, evalState, hasBackup, launchHasMako, previewOptions, restartGame, restoreLaunchOptions } from "./launch";
import { loadAnswers, Row, saveAnswers } from "./Questionnaire";
import type { Answers, FgSource } from "./types";
import { loadSession, sessionMismatch, verdictMeasure } from "./optimizeData";
import { GButton, MsgThumb, Skin } from "./ui";
import { analyzePerformance, copyText, deviceName, fmtTime, improveGraphics, notify, restartSession, runningAppId, runningGame, useChat } from "./useChat";

type Mango = { found: boolean; path: string; cmd: string; env: string; folder: string; launched: boolean; script: string };

const TIMES = [20, 60, 180, 300, 600];
const TIME_KEY = "decky-sage-perf-secs";
const savedTime = (): number => { const n = Number(localStorage.getItem(TIME_KEY)); return TIMES.includes(n) ? n : 60; };

/** Pergunta se o jogo está salvo e, ao confirmar, troca a pergunta por "Reiniciando…" até o reinício acabar. */
function RestartModal({ onGo, closeModal }: { onGo: () => Promise<void>; closeModal?: () => void }) {
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    notify("restarting");
    try { await onGo(); } finally { closeModal?.(); }
  };
  return (
    <ModalRoot closeModal={busy ? undefined : closeModal} onCancel={busy ? undefined : closeModal}>
      <Skin>
        <b className="px-title">{busy ? `⏳ ${t("restarting")}` : t("confirmTitle")}</b>
        <div className="px-hint">{busy ? t("restartingDesc") : t("confirmDesc")}</div>
        {!busy && <div className="px-qz-row">
          <GButton on onClick={() => void go()}>{t("confirmOk")}</GButton>
          <GButton onClick={closeModal}>{t("back")}</GButton>
        </div>}
      </Skin>
    </ModalRoot>
  );
}

function PerformanceModal({ game, device, closeModal }: { game: string; device: string; closeModal?: () => void }) {
  const appid = runningAppId();
  const [sym, setSym] = useState("5");
  const [secs, setSecs] = useState(savedTime);
  const [a, setA] = useState<Answers>(() => loadAnswers(appid)); // por jogo: o que o usuário ajustar fica salvo
  const { pending, shots } = useChat();
  const [session, setSession] = useState(() => loadSession(appid));
  const [adjustedOnly, setAdjustedOnly] = useState(true);
  const attached = shots.filter((x) => x.photo);
  const mismatch = sessionMismatch(session, a) && !attached.length;
  const hasPhoto = attached.length > 0 || (!!session && !mismatch);
  const choose = async (choice: "only" | "other" | "restart") => {
    if (choice === "only") { setAdjustedOnly(true); return; }
    await restartSession(); // ajustou outras coisas ou reiniciar: exige fotos novas
    setSession(null);
    setAdjustedOnly(false);
    notify("sessCleared");
  };
  const [mango, setMango] = useState<Mango | null>(null);
  const [armed, setArmed] = useState(hasBackup(appid));
  const refresh = async () => { const m = await mangoStatus().catch(() => null); setMango(m); return m; };
  const [mako, setMako] = useState(false); // via MAKO o log já é o FPS final: sem campo de total
  useEffect(() => { void refresh(); void evalState(appid).then((v) => { if (v !== null) setArmed(v); }); void launchHasMako(appid).then(setMako).catch(() => {}); }, []); // estado pelo comando real
  const ready = (m: Mango | null) => !!m?.launched && m.found; // MangoHud ativo nesta sessão do jogo
  const summary = `${game} · ${device}`;

  const run = () => {
    saveAnswers(a, appid);
    try { localStorage.setItem(TIME_KEY, String(secs)); } catch { /* sem armazenamento */ }
    closeModal?.();
    void analyzePerformance(sym, a, secs, adjustedOnly);
  };
  const start = async () => {
    const m = await refresh();
    if (ready(m)) run(); else notify(!m ? "logStill" : m.launched ? "logWait" : "logNoEnv");
  };
  /** Pergunta se o jogo está salvo e só então fecha e reabre com o MangoHud. */
  const restart = (configure: boolean) => showModal(
    <RestartModal onGo={async () => {
      saveAnswers(a, appid);
      if (configure) {
        const r = await enableMango(appid, mango?.env ?? "", mango?.script ?? "");
        if (r !== "ok") { notify("cfgFail"); return; }
        setArmed(true);
      }
      closeModal?.();
      const r = await restartGame();
      if (r === "closed") notify("reopenFail"); else if (r === "fail") notify("restartFail");
    }} />,
  );
  const restore = async () => { if (await restoreLaunchOptions(appid)) { setArmed(false); notify("restored"); } };
  const up = (v: string) => setA({ ...a, up: v as Answers["up"], fsr: v === "fsr4" });
  const on = ready(mango);

  return (
    <ModalRoot closeModal={closeModal} onCancel={closeModal}>
      <Skin>
        <b className="px-title">📊 {t("q6")}</b>
        <div className="px-hint">{summary}</div>
        <Row label={t("rSym")} value={sym} onPick={setSym} cols="g3"
          options={[["1", t("sym1")], ["2", t("sym2")], ["3", t("sym3")], ["4", t("sym4")], ["5", t("sym5")]]} />
        <Row label={t("rRes")} value={a.res} onPick={(res) => setA({ ...a, res })} cols="g3"
          options={[["720p", "720p"], ["800p", "800p"], ["1200p", "1200p"]]} />
        <Row label={t("rFps")} value={a.fps} onPick={(fps) => setA({ ...a, fps })} cols="g3"
          options={[[30, "30"], [40, "40"], [60, "60"], [120, "120"]]} />
        <Row label={t("rUp")} value={a.up} onPick={up} cols="g3"
          options={[["none", t("upNone")], ["fsr", t("upFsr")], ["fsr4", t("upFsr4")]]} />
        <Row label={t("rFg")} value={a.fg} onPick={(fg) => setA({ ...a, fg })} cols="g3"
          options={[["none", t("fgNone")], ["native", t("fgNative")], ["external", t("fgExternal")]] as Array<[FgSource, string]>} />
        {a.fg === "external" && !mako && <>
          <TextField label={t("rFgTotal")} value={a.fgTotal ? String(a.fgTotal) : ""}
            onChange={(e) => setA({ ...a, fgTotal: Math.max(0, Math.min(999, Number(e.target.value.replace(/\D/g, "")) || 0)) })} />
          <div className="px-hint">{t("fgTotalHint")}</div>
        </>}
        <Row label={t("rTime")} value={secs} onPick={setSecs} cols="g3" options={TIMES.map((s): [number, string] => [s, fmtTime(s)])} />
        {(!!session?.thumbs.length && !attached.length || !!attached.length) && (
          <div className="px-shots">
            {!attached.length && session?.thumbs.map((src, i) => <MsgThumb key={i} thumb={src} />)}
            {attached.map((x, i) => <MsgThumb key={i} thumb={x.thumb} />)}
          </div>
        )}
        <div className="px-hint">{mismatch ? t("sessRestartNeeded") : hasPhoto ? t("perfSavedShots", { date: session ? new Date(session.at).toLocaleDateString() : "" }) : t("perfNeedShot")}</div>
        {!!session?.done && (
          <div className="px-hint">{t("sessDoneState", { date: new Date(session.done.at).toLocaleDateString() })}
            {verdictMeasure(session.done.measure, session.answers.fps, session.answers).heatWarn && <><br />{t("sessHeatWarn", { temp: String(verdictMeasure(session.done.measure, session.answers.fps, session.answers).temp) })}</>}
            {verdictMeasure(session.done.measure, session.answers.fps, session.answers).kind === "headroom" && (session.rounds?.quality ?? 0) < 3 && (
              <GButton wide on disabled={!!pending} onClick={() => { closeModal?.(); void improveGraphics(); }}>{t("sessImprove")}</GButton>
            )}
          </div>
        )}
        {!!session?.perf.length && (
          <>
            <div className="px-hint">{t("perfAskAdjusted")}</div>
            <div className="px-qz-row">
              <GButton on={adjustedOnly} onClick={() => void choose("only")}>{t("sessOnly")}</GButton>
              <GButton onClick={() => void choose("other")}>{t("sessOther")}</GButton>
              <GButton onClick={() => void choose("restart")}>{t("sessRestart")}</GButton>
            </div>
          </>
        )}
        {on
          ? <><div className="px-hint px-cl-log">{t("mangoOk")}</div>
              <div className="px-hint">{t("perfInfo", { time: fmtTime(secs) })}</div>
              <div className="px-qz-row"><GButton on disabled={!!pending || !hasPhoto} onClick={() => void start()}>{t("startPerf", { time: fmtTime(secs) })}</GButton></div></>
          : <><div className="px-hint">⚠️ {t(armed ? "armedRestart" : "needRestart")}</div>
              {armed
                ? <GButton on wide disabled={!!pending} onClick={() => restart(false)}>🔄 {t("restartNow")}</GButton>
                : <GButton on wide disabled={!!pending || !appid || !mango} onClick={() => restart(true)}>⚙️ {t("cfgRestart")}</GButton>}
              <GButton wide disabled={!hasPhoto} onClick={() => void start()}>✅ {t("reDone")}</GButton>
              {!!mango && <GButton wide onClick={() => void previewOptions(appid, mango.env, mango.script).then((full) => copyText(full || mango.cmd))}>📋 {t("copy")}</GButton>}</>}
        {armed && <GButton wide onClick={() => void restore()}>↩ {t("restoreOpts")}</GButton>}
        {/^\d+$/.test(appid) && Number(appid) < 10_000_000 && (
          <GButton wide onClick={() => Navigation.NavigateToExternalWeb(`https://www.protondb.com/app/${appid}`)}>🔗 {t("protondb")}</GButton>
        )}
      </Skin>
    </ModalRoot>
  );
}

/** Pergunta o problema e a meta de FPS; o MangoHud é obrigatório para medir o FPS real. */
export const openPerformance = async () => {
  const game = runningGame();
  const device = await deviceName();
  showModal(<PerformanceModal game={game} device={device} />);
};
