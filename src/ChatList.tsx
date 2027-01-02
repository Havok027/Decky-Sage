import { Focusable, Navigation, showModal } from "@decky/ui";
import { useEffect, useRef, useState } from "react";
import { FaRobot } from "react-icons/fa";
import { t } from "./i18n";
import type { Msg } from "./types";
import ModelPicker from "./ModelPicker";
import { pretty } from "./models";
import Shortcuts from "./Shortcuts";
import { GButton, MsgThumb } from "./ui";
import SettingsModal from "./SettingsModal";
import { verdictMeasure } from "./optimizeData";
import { cancelCapture, cancelFailed, retryFailed, startCaptureNow, cancelSettings, chatKey, closeQuick, cancelWaiting, confirmSettings, copyText, currentSession, improveGraphics, listen, restartSession, MAX_SHOTS, sendWaiting, toggleShot, useChat, verifySettings } from "./useChat";

const systemText = (s: Msg["sys"]): string => {
  if (!s) return "";
  const swap = s.from === s.to ? ""
    : s.provider && s.provider !== "Gemini" ? t("took", { p: s.provider, model: pretty(s.to) })
    : t("switched", { from: pretty(s.from), to: pretty(s.to) });
  return [swap, s.nosearch ? t("nosearch") : ""].filter(Boolean).join(" ");
};

/** Balões do chat no menu rápido. O auto-scroll pausa se o usuário rolar para cima. */
export default function ChatList({ messages, pending, pendingThumbs = [], game = "", quick = false }: { messages: Msg[]; pending: string; pendingThumbs?: string[]; game?: string; quick?: boolean }) {
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const { quota, exhausted, failedOpt, waitShot, waitMsg, shots, shooting, capture, measureMsg } = useChat();
  const queued = !!waitMsg && waitMsg.chat === chatKey();
  const waiting = !!waitShot && waitShot.chat === chatKey();
  const session = currentSession();
  const doneHeadroom = session?.done ? verdictMeasure(session.done.measure, session.answers.fps) : null;
  const sessionDate = session ? new Date(session.at).toLocaleDateString() : "";

  const [, setTick] = useState(0);
  useEffect(() => { // relógio da mensagem do sistema enquanto mede
    if (!measureMsg) return;
    const timer = setInterval(() => setTick((n) => n + 1), 500);
    return () => clearInterval(timer);
  }, [measureMsg]);

  useEffect(() => {
    if (pending || quick) stick.current = true;
    const el = list.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages, pending, quick, quota, exhausted, waiting, queued, shots.length]);

  const bubble = (key: string | number, msg: Msg, copy = false) => msg.role === "system" ? (
    <div key={key} className="px-msg system">
      <div className="px-sys">{msg.text || systemText(msg.sys)}</div>
    </div>
  ) : (
    <div key={key} className={`px-msg ${msg.role}`}>
      {msg.role === "model" && <FaRobot className="px-bot" />}
      <Focusable className="px-bubble px-focusable" onActivate={() => {}}>
        {(msg.thumbs ?? (msg.thumb ? [msg.thumb] : [])).map((src, i) => <MsgThumb key={i} thumb={src} />)}
        {msg.text}
        {msg.role === "model" && !!msg.via && <div className="px-via">{msg.via}</div>}
        {copy && <GButton wide onClick={() => void copyText(msg.text)}>📋 {t("copy")}</GButton>}
        {!!msg.clip && <GButton wide onClick={() => void listen(msg.clip!)}>▶ {t("listen")}</GButton>}
        {msg.sources?.map((s) => (
          <GButton key={s.url} wide onClick={() => Navigation.NavigateToExternalWeb(s.url)}>{s.title}</GButton>
        ))}
      </Focusable>
    </div>
  );

  return (
    <div
      ref={list}
      className="px-list"
      onScroll={(e) => {
        const el = e.currentTarget;
        stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
      }}
    >
      <Focusable style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {!messages.length && !pending && !quick && !waiting && !queued && <div className="px-hint">{t("empty")}</div>}
        {messages.map((m, i) => bubble(i, m, m.role === "model"))}
        {!!pending && bubble("q", { role: "user", text: pending, thumbs: pendingThumbs })}
        {!!quota && !pending && <ModelPicker failed={quota} />}
        {failedOpt && !pending && (
          <div className="px-msg system">
            <div className="px-sys">
              {t("retryHint")}
              <GButton wide on onClick={() => void retryFailed()}>{t("retrySend")}</GButton>
              <GButton wide onClick={cancelFailed}>{t("cancelMsg")}</GButton>
            </div>
          </div>
        )}
        {!!exhausted && !pending && !failedOpt && (
          <div className="px-msg system">
            <div className="px-sys">
              {t("exhausted", { who: exhausted })}
              <GButton wide onClick={() => showModal(<SettingsModal />)}>{t("settings")}</GButton>
            </div>
          </div>
        )}
        {waiting && !pending && (
          <div className="px-msg system">
            <div className="px-sys">
              {waitShot!.verify
                ? session?.thumbs.map((src, i) => <MsgThumb key={i} thumb={src} />)
                : shots.map((x, i) => <MsgThumb key={i} thumb={x.thumb} />)}
              {waitShot!.verify ? (
                <>
                  {t("sessSaved", { date: sessionDate })}
                  <br />{t("sessAsk")}
                  {waitShot!.measure && <><br />{t("capHint")}</>}
                  <GButton wide on disabled={shooting} onClick={() => void verifySettings("only")}>{t("sessOnly")}</GButton>
                  <GButton wide disabled={shooting} onClick={() => void verifySettings("other")}>{t("sessOther")}</GButton>
                  <GButton wide disabled={shooting} onClick={() => void verifySettings("restart")}>{t("sessRestart")}</GButton>
                </>
              ) : (
                <>
                  {waitShot!.mismatch ? t("sessRestartNeeded") : t("waitShot")}
                  <br />{t("onlyChanges")}
                  {waitShot!.measure && <><br />{t("capHint")}</>}
                  <GButton wide disabled={shooting || shots.length >= MAX_SHOTS} onClick={() => void toggleShot()}>📷 {t("print")} ({shots.length}/{MAX_SHOTS})</GButton>
                  <GButton wide on={!!shots.length} disabled={shooting || !shots.length} onClick={() => void confirmSettings(true)}>{t("send")}</GButton>
                  {!waitShot!.measure && !waitShot!.mismatch && <GButton wide disabled={shooting} onClick={() => void confirmSettings(false)}>{t("noShot")}</GButton>}
                </>
              )}
              <GButton wide onClick={() => void cancelSettings()}>{t("cancelMsg")}</GButton>
            </div>
          </div>
        )}
        {!!session?.done && !waiting && !pending && !capture && (
          <div className="px-msg system">
            <div className="px-sys">
              {session.thumbs.map((src, i) => <MsgThumb key={i} thumb={src} />)}
              {t("sessDoneState", { date: new Date(session.done.at).toLocaleDateString() })}
              {doneHeadroom?.kind === "headroom" && <><br />{t("sessHeadroom", { pct: String(doneHeadroom.headroom) })}</>}
              {doneHeadroom?.heatWarn && <><br />{t("sessHeatWarn", { temp: String(doneHeadroom.temp) })}</>}
              {!!session.thumbs.length && doneHeadroom?.kind === "headroom" && (session.rounds?.quality ?? 0) < 3 && (
                <GButton wide on disabled={shooting} onClick={() => void improveGraphics()}>{t("sessImprove")}</GButton>
              )}
              <GButton wide disabled={shooting} onClick={() => void restartSession()}>{t("sessRestart")}</GButton>
            </div>
          </div>
        )}
        {measureMsg ? (
          <div className="px-msg system">
            <div className="px-sys">
              {t(measureMsg.phase === "warmup" ? "sysWarmup" : "sysMeasuring", {
                time: (() => { const left = Math.max(0, Math.ceil((measureMsg.endsAt - Date.now()) / 1000));
                  return `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`; })(),
              })}
              {measureMsg.phase === "warmup" && <GButton wide on onClick={startCaptureNow}>▶ {t("capNow")}</GButton>}
              <GButton wide onClick={cancelCapture}>{t("cancelMsg")}</GButton>
            </div>
          </div>
        ) : capture && (
          <div className="px-msg system">
            <div className="px-sys">
              {t(capture === "warmup" ? "capWaiting" : "capRunning")}
              {capture === "warmup" && <GButton wide on onClick={startCaptureNow}>▶ {t("capNow")}</GButton>}
              <GButton wide onClick={cancelCapture}>{t("cancelMsg")}</GButton>
            </div>
          </div>
        )}
        {queued && !pending && (
          <div className="px-msg system">
            <div className="px-sys">
              {waitMsg.q}
              <br />{t("waitMore")}
              <GButton wide disabled={shooting || shots.length >= MAX_SHOTS} onClick={() => void toggleShot()}>📷 {t("morePrint")} ({shots.length}/{MAX_SHOTS})</GButton>
              <GButton wide on={!!shots.length} disabled={shooting || !shots.length} onClick={() => void sendWaiting()}>{t("send")}</GButton>
              <GButton wide onClick={() => void cancelWaiting()}>{t("cancelMsg")}</GButton>
            </div>
          </div>
        )}
        {quick && !!game && <Shortcuts game={game} disabled={!!pending} onPick={closeQuick} />}
        {!!pending && bubble("w", { role: "model", text: t("wait") })}
      </Focusable>
    </div>
  );
}
