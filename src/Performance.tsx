import { ModalRoot, Navigation, showModal, TextField } from "@decky/ui";
import { useState } from "react";
import { t } from "./i18n";
import { loadAnswers, Row, saveAnswers } from "./Questionnaire";
import type { Answers, FgSource } from "./types";
import { loadSession, sessionMismatch, verdictMeasure } from "./optimizeData";
import { GButton, MsgThumb, Skin } from "./ui";
import { analyzePerformance, deviceName, fmtTime, improveGraphics, notify, restartSession, runningAppId, runningGame, useChat } from "./useChat";

const TIMES = [20, 60, 180, 300, 600];
const TIME_KEY = "decky-sage-perf-secs";
const savedTime = (): number => { const n = Number(localStorage.getItem(TIME_KEY)); return TIMES.includes(n) ? n : 60; };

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
  const summary = `${game} · ${device}`;

  const run = () => {
    saveAnswers(a, appid);
    try { localStorage.setItem(TIME_KEY, String(secs)); } catch { /* sem armazenamento */ }
    closeModal?.();
    void analyzePerformance(sym, a, secs, adjustedOnly);
  };
  const start = () => run();
  const up = (v: string) => setA({ ...a, up: v as Answers["up"], fsr: v === "fsr4" });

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
        {a.fg === "external" && <>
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
        <div className="px-hint px-cl-log">{t("measureReady")}</div>
        <div className="px-hint">{t("perfInfo", { time: fmtTime(secs) })}</div>
        <div className="px-qz-row"><GButton on disabled={!!pending || !hasPhoto} onClick={start}>{t("startPerf", { time: fmtTime(secs) })}</GButton></div>
        {/^\d+$/.test(appid) && Number(appid) < 10_000_000 && (
          <GButton wide onClick={() => Navigation.NavigateToExternalWeb(`https://www.protondb.com/app/${appid}`)}>🔗 {t("protondb")}</GButton>
        )}
      </Skin>
    </ModalRoot>
  );
}

/** Pergunta o problema e a meta de FPS; a medição é pelo gamescope, sem preparar nada. */
export const openPerformance = async () => {
  const game = runningGame();
  const device = await deviceName();
  showModal(<PerformanceModal game={game} device={device} />);
};
