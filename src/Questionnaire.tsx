import { Focusable, ModalRoot, showModal, TextField } from "@decky/ui";
import { useState } from "react";
import { t } from "./i18n";
import { loadMeasure, loadSession } from "./optimizeData";
import { TIME_KEY } from "./capture";
import { type Answers, DEFAULT_ANSWERS, fgSource, type FgSource } from "./types";
import { GButton, MsgThumb, Skin } from "./ui";
import { deviceName, notify, queueSettings, runningAppId, runningGame, useChat } from "./useChat";
import { dropAudio, startAudio, stopAudio, transcribeAudio } from "./api";

const horizontal = { "flow-children": "horizontal" } as any;

const BY_GAME = "decky-sage-answers-game";
const byGame = (): Record<string, Answers> => {
  try { return JSON.parse(localStorage.getItem(BY_GAME) ?? "{}"); } catch { return {}; }
};

/** Respostas salvas para ESTE jogo; null se o usuário nunca configurou (não se presume FSR, framegen etc.). */
export const savedAnswers = (appid: string): Answers | null => {
  const found = byGame()[appid];
  return found ? { ...DEFAULT_ANSWERS, ...found, fg: fgSource((found as any).fg), up: found.up ?? (found.fsr ? "fsr4" : "none") } : null;
};

/** Respostas deste jogo ou, na primeira vez, o padrão. */
export const loadAnswers = (appid = ""): Answers => savedAnswers(appid) ?? DEFAULT_ANSWERS;

export const saveAnswers = (a: Answers, appid: string) => {
  try { localStorage.setItem(BY_GAME, JSON.stringify({ ...byGame(), [appid]: a })); } catch { /* sem armazenamento */ }
};

export function Row<T extends string | number | boolean>({ label, value, options, onPick, cols, compact }:
  { label: string; value: T; options: Array<[T, string]>; onPick: (v: T) => void; cols?: "g2" | "g3"; compact?: boolean }) {
  return (
    <div className={`px-qz-row${compact ? " compact" : ""}`}>
      <div className="px-label">{label}</div>
      <Focusable className={`px-btnrow${cols ? ` ${cols}` : ""}`} {...horizontal}>
        {options.map(([v, text]) => (
          <GButton key={String(v)} on={v === value} onClick={() => onPick(v)}>{v === value ? "● " : ""}{text}</GButton>
        ))}
      </Focusable>
    </div>
  );
}

/** Detalhe extra opcional: texto aberto ou áudio transcrito para conferir antes de enviar.
 * Vazio = fluxo normal. Vale só neste envio. */
export function DetailField({ value, onChange, onBusy }: { value: string; onChange: (v: string) => void; onBusy?: (busy: boolean) => void }) {
  const [rec, setRec] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (b: boolean) => { setBusy(b); onBusy?.(b); };
  const toggle = async () => {
    if (busy) return;
    if (!rec) {
      const error = await startAudio().catch(() => "MIC|");
      if (error) { notify("MIC"); return; }
      setRec(true); onBusy?.(true);
      return;
    }
    setRec(false); set(true);
    try {
      const seconds = await stopAudio();
      const text = seconds > 0 ? await transcribeAudio().catch(() => "") : "";
      if (text) onChange((value ? `${value} ${text}` : text).slice(0, 500));
      else { await dropAudio().catch(() => {}); notify("detailFail"); }
    } catch { notify("detailFail"); }
    set(false);
  };
  return (
    <div className="px-qz-row">
      <TextField label={t("detail")} value={value} placeholder={t("detailHint")}
        onChange={(e) => onChange(e.target.value.slice(0, 500))} />
      <GButton disabled={busy} onClick={() => void toggle()}>{busy ? t("detailBusy") : rec ? t("detailStop") : t("detailAudio")}</GButton>
    </div>
  );
}

const TIMES = [20, 60, 180, 300, 600];
const savedSecs = (): number => { try { const n = Number(localStorage.getItem(TIME_KEY)); return TIMES.includes(n) ? n : 300; } catch { return 300; } };

function QuestionnaireModal({ game, device, closeModal }: { game: string; device: string; closeModal?: () => void }) {
  const appid = runningAppId();
  const [a, setA] = useState<Answers>(() => loadAnswers(appid));
  const [secs, setSecs] = useState(savedSecs);
  const [detail, setDetail] = useState("");
  const [detailBusy, setDetailBusy] = useState(false);
  const { pending, shots } = useChat();
  const attached = shots.filter((x) => x.photo);
  const thumbs = attached.length ? attached.map((x) => x.thumb) : loadSession(appid)?.thumbs ?? [];
  const yesNo: Array<[boolean, string]> = [[true, t("yes")], [false, t("no")]];
  return (
    <ModalRoot closeModal={closeModal} onCancel={closeModal}>
      <Skin>
        <b className="px-title">⚙️ {t("q5")}</b>
        <div className="px-hint">{game} · {device}</div>
        <Row compact label={t("rRes")} value={a.res} onPick={(res) => setA({ ...a, res })}
          options={[["720p", "720p"], ["800p", "800p"], ["1200p", "1200p"]]} />
        <Row compact label={t("rFps")} value={a.fps} onPick={(fps) => setA({ ...a, fps })}
          options={[[30, "30"], [40, "40"], [60, "60"], [120, "120"]]} />
        <Row compact label={t("rFg")} value={a.fg} onPick={(fg) => setA({ ...a, fg })}
          options={[["none", t("fgNone")], ["native", t("fgNative")], ["external", t("fgExternal")]] as Array<[FgSource, string]>} />
        <Row compact label={t("rFsr")} value={a.fsr} onPick={(fsr) => setA({ ...a, fsr, up: fsr ? "fsr4" : "none" })} options={yesNo} />
        <Row compact label={t("rPrio")} value={a.prio} onPick={(prio) => setA({ ...a, prio })}
          options={[["perf", t("p_perf")], ["bal", t("p_bal")], ["qual", t("p_qual")], ["bat", t("p_bat")]]} />
        <Row compact label={t("rTime")} value={secs} onPick={setSecs}
          options={TIMES.map((s): [number, string] => [s, s < 60 ? `${s} s` : `${s / 60} min`])} />
        {!!thumbs.length && <div className="px-shots">{thumbs.map((src, i) => <MsgThumb key={i} thumb={src} />)}</div>}
        <DetailField value={detail} onChange={setDetail} onBusy={setDetailBusy} />
        <div className="px-hint">{loadMeasure(appid) ? t("hasMeasure") : t("noMeasure")} · {t("shotHelps")}</div>
        <div className="px-qz-row">
          <GButton on disabled={!!pending || detailBusy} onClick={() => { saveAnswers(a, appid); try { localStorage.setItem(TIME_KEY, String(secs)); } catch { /* sem armazenamento */ } queueSettings(a, detail.trim()); closeModal?.(); }}>{t("send")}</GButton>
        </div>
      </Skin>
    </ModalRoot>
  );
}

/** Abre o questionário com as últimas respostas já marcadas. */
export const openQuestionnaire = async () => {
  const game = runningGame();
  const device = await deviceName();
  showModal(<QuestionnaireModal game={game} device={device} />);
};
