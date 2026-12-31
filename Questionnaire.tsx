import { Focusable, ModalRoot, showModal, TextField } from "@decky/ui";
import { useEffect, useState } from "react";
import { t } from "./i18n";
import { loadMeasure, loadSession } from "./optimizeData";
import { launchHasMako } from "./launch";
import { TIME_KEY } from "./capture";
import { type Answers, DEFAULT_ANSWERS, fgSource, type FgSource } from "./types";
import { GButton, MsgThumb, Skin } from "./ui";
import { deviceName, queueSettings, runningAppId, runningGame, useChat } from "./useChat";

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

export function Row<T extends string | number | boolean>({ label, value, options, onPick, cols }:
  { label: string; value: T; options: Array<[T, string]>; onPick: (v: T) => void; cols?: "g2" | "g3" }) {
  return (
    <div className="px-qz-row">
      <div className="px-label">{label}</div>
      <Focusable className={`px-btnrow${cols ? ` ${cols}` : ""}`} {...horizontal}>
        {options.map(([v, text]) => (
          <GButton key={String(v)} on={v === value} onClick={() => onPick(v)}>{v === value ? "● " : ""}{text}</GButton>
        ))}
      </Focusable>
    </div>
  );
}

const TIMES = [20, 60, 180, 300, 600];
const savedSecs = (): number => { try { const n = Number(localStorage.getItem(TIME_KEY)); return TIMES.includes(n) ? n : 300; } catch { return 300; } };

function QuestionnaireModal({ game, device, closeModal }: { game: string; device: string; closeModal?: () => void }) {
  const appid = runningAppId();
  const [a, setA] = useState<Answers>(() => loadAnswers(appid));
  const [secs, setSecs] = useState(savedSecs);
  const [mako, setMako] = useState(false); // via MAKO o log já é o FPS final: sem campo de total
  useEffect(() => { void launchHasMako(appid).then(setMako).catch(() => {}); }, []);
  const { pending, shots } = useChat();
  const attached = shots.filter((x) => x.photo);
  const thumbs = attached.length ? attached.map((x) => x.thumb) : loadSession(appid)?.thumbs ?? [];
  const yesNo: Array<[boolean, string]> = [[true, t("yes")], [false, t("no")]];
  return (
    <ModalRoot closeModal={closeModal} onCancel={closeModal}>
      <Skin>
        <b className="px-title">⚙️ {t("q5")}</b>
        <div className="px-hint">{game} · {device}</div>
        <Row label={t("rRes")} value={a.res} onPick={(res) => setA({ ...a, res })}
          options={[["720p", "720p"], ["800p", "800p"], ["1200p", "1200p"]]} />
        <Row label={t("rFps")} value={a.fps} onPick={(fps) => setA({ ...a, fps })}
          options={[[30, "30"], [40, "40"], [60, "60"], [120, "120"]]} />
        <Row label={t("rFg")} value={a.fg} onPick={(fg) => setA({ ...a, fg })} cols="g3"
          options={[["none", t("fgNone")], ["native", t("fgNative")], ["external", t("fgExternal")]] as Array<[FgSource, string]>} />
        {a.fg === "external" && !mako && <>
          <TextField label={t("rFgTotal")} value={a.fgTotal ? String(a.fgTotal) : ""}
            onChange={(e) => setA({ ...a, fgTotal: Math.max(0, Math.min(999, Number(e.target.value.replace(/\D/g, "")) || 0)) })} />
          <div className="px-hint">{t("fgTotalHint")}</div>
        </>}
        <Row label={t("rFsr")} value={a.fsr} onPick={(fsr) => setA({ ...a, fsr, up: fsr ? "fsr4" : "none" })} options={yesNo} />
        <Row label={t("rPrio")} value={a.prio} onPick={(prio) => setA({ ...a, prio })}
          cols="g2" options={[["perf", t("p_perf")], ["bal", t("p_bal")], ["qual", t("p_qual")], ["bat", t("p_bat")]]} />
        <Row label={t("rTime")} value={secs} onPick={setSecs} cols="g3"
          options={TIMES.map((s): [number, string] => [s, s < 60 ? `${s} s` : `${s / 60} min`])} />
        {!!thumbs.length && <div className="px-shots">{thumbs.map((src, i) => <MsgThumb key={i} thumb={src} />)}</div>}
        <div className="px-hint">{loadMeasure(appid) ? t("hasMeasure") : t("noMeasure")}</div>
        <div className="px-hint">{t("shotHelps")}</div>
        <div className="px-qz-row">
          <GButton on disabled={!!pending} onClick={() => { saveAnswers(a, appid); try { localStorage.setItem(TIME_KEY, String(secs)); } catch { /* sem armazenamento */ } queueSettings(a); closeModal?.(); }}>{t("send")}</GButton>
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
