import { useQuickAccessVisible } from "@decky/api";
import { Focusable, Navigation, TextField } from "@decky/ui";
import { RefObject, useEffect, useRef, useState } from "react";
import { FaArrowLeft, FaCamera, FaComments, FaCog, FaExpandAlt, FaMicrophone, FaPaperPlane, FaStop, FaTrash } from "react-icons/fa";
import AudioStatus from "./AudioStatus";
import Waveform from "./Waveform";
import ChatList from "./ChatList";
import { GameBadge, QuickToggle } from "./Shortcuts";
import { openChats } from "./Chats";
import { t } from "./i18n";
import Settings from "./Settings";
import Signature from "./Signature";
import { CSS_ALL } from "./styles";
import { ROUTE } from "./types";
import { GButton, ShotChip } from "./ui";
import { anyPanelVisible, cancelAudio, chatLabel, clearChat, viewing, stopIfRecording, loadChat, notify, sendChat, setDraft, setPanelVisible, stopAsk, toggleAudio, toggleShot, useChat, MAX_SHOTS } from "./useChat";

const horizontal = { "flow-children": "horizontal" } as any;

/** O Steam mantém abas ocultas montadas: confere se este painel está mesmo na tela. */
function useOnScreen(ref: RefObject<HTMLDivElement>, qamOpen: boolean): boolean {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const el = ref.current;
    const Observer = (el?.ownerDocument.defaultView as any)?.IntersectionObserver;
    if (!el || !Observer) return;
    const io = new Observer((entries: IntersectionObserverEntry[]) => setOn(entries[entries.length - 1].isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, [qamOpen]);
  return on;
}

export default function QamPanel() {
  const { messages, pending, draft, recording, audio, shots, shooting, pendingThumbs, game, useGame, quick } = useChat();
  const shot = shots.length > 0;
  const [view, setView] = useState<"chat" | "settings">("chat");
  const [height, setHeight] = useState(520);
  const root = useRef<HTMLDivElement>(null);
  const qamOpen = useQuickAccessVisible();
  const visible = useOnScreen(root, qamOpen) && qamOpen;
  const panel = useRef({}).current; // há um painel na aba do Decky e outro na aba lateral
  useEffect(() => {
    setPanelVisible(panel, visible);
    return () => setPanelVisible(panel, false);
  }, [visible]);
  const canSend = !pending && (!!draft.trim() || recording || audio > 0 || shot);

  // Fechar o menu ou sair da tela nunca deixa o microfone aberto.
  useEffect(() => {
    if (!recording) return;
    if (!visible && !anyPanelVisible()) void cancelAudio(); // outra tela do plugin pode estar gravando
  }, [visible, recording]);
  useEffect(() => () => void stopIfRecording(), []);

  useEffect(() => {
    if (!visible) return;
    void loadChat().catch(() => notify("ERR"));
    // Ocupa todo o QAM e elimina a folga: encaixa na altura e trava a rolagem do painel do Decky.
    const el0 = root.current;
    const win = el0?.ownerDocument.defaultView;
    let scroller: HTMLElement | null = null;
    for (let p = el0?.parentElement ?? null; p && win; p = p.parentElement) {
      const o = win.getComputedStyle(p).overflowY;
      if (o === "auto" || o === "scroll") { scroller = p; break; }
    }
    const before = scroller?.style.overflowY ?? "";
    const timers: ReturnType<typeof setTimeout>[] = [];
    const fit = (pass: number) => {
      const el = root.current;
      if (!el || !win) return;
      if (scroller) scroller.scrollTop = 0;
      const rect = el.getBoundingClientRect();
      if (pass === 0) {
        setHeight(Math.max(320, Math.floor(win.innerHeight - rect.top - 40))); // 40 = rodapé do Steam
        return;
      }
      // Uma única correção, nos dois sentidos, limitada a 80 px: encosta a base na borda do painel sem oscilar.
      let limit = win.innerHeight - 40;
      let used = rect.bottom;
      if (scroller) {
        const sr = scroller.getBoundingClientRect();
        const pad = parseFloat(win.getComputedStyle(scroller).paddingBottom) || 0;
        limit = Math.min(limit, sr.top + scroller.clientHeight - pad);
        used = Math.max(rect.bottom, ...Array.from(scroller.children, (c) => c.getBoundingClientRect().bottom));
        scroller.style.overflowY = "hidden";
      }
      const delta = Math.max(-80, Math.min(80, Math.round(limit - used)));
      if (Math.abs(delta) > 1) setHeight((h) => Math.max(320, h + delta));
    };
    const run = () => {
      timers.forEach(clearTimeout);
      timers.length = 0;
      [350, 1100].forEach((ms, i) => timers.push(setTimeout(() => fit(i), ms))); // depois da animação de abertura
    };
    run();
    win?.addEventListener("resize", run);
    return () => {
      timers.forEach(clearTimeout);
      win?.removeEventListener("resize", run);
      if (scroller) scroller.style.overflowY = before;
    };
  }, [visible, view]);

  const other = viewing(); // chat de outro jogo: sem atalhos nem print da tela
  const showQuick = !!game && useGame && !other;

  return (
    <div ref={root} className="px-glass-scope px-qam px-chat" style={{ height }}>
      <style>{CSS_ALL}</style>
      {view === "settings" ? (
        <Focusable className="px-settings-view" onCancel={() => setView("chat")}>
          <div className="px-head">
            <GButton icon={<FaArrowLeft />} onClick={() => setView("chat")} />
            <div className="px-head-mid"><b className="px-title">{t("settings")}</b></div>
            <span />
          </div>
          <div className="px-settings-scroll"><Settings /></div>
        </Focusable>
      ) : (
        <>
          <Focusable className="px-head" {...horizontal}>
            <GButton icon={<FaExpandAlt />} onClick={() => Navigation.Navigate(ROUTE)} />
            <div className="px-head-mid">{other ? <b className="px-title">{chatLabel()}</b> : game ? <GameBadge game={game} /> : <b className="px-title">{t("app")}</b>}</div>
            <GButton icon={<FaCog />} onClick={() => setView("settings")} />
          </Focusable>
          <div className="px-chatbox">
            <ChatList messages={messages} pending={pending} pendingThumbs={pendingThumbs} game={other ? "" : useGame ? game : ""} quick={quick && !other} />
          </div>
          <Focusable className="px-controls">
            <AudioStatus />
            <Focusable className="px-btnrow g2" {...horizontal} style={showQuick ? { gridTemplateColumns: "3fr 2fr" } : { gridTemplateColumns: game ? "1fr" : "1fr 1fr" }}>
              {showQuick && <QuickToggle />}
              {!game && <GButton icon={<FaComments />} on={other} onClick={openChats}>{t("chats")}</GButton>}
              <GButton icon={<FaTrash />} disabled={!!pending} onClick={() => void clearChat()}>{t("trash")}</GButton>
            </Focusable>
            <div className="px-composer">
              {recording ? <Waveform /> : (
                <div className={`px-input${shot ? " px-has-shot" : ""}`}>
                  {shot && <ShotChip shots={shots} />}
                  <TextField
                    {...({ placeholder: t(shot ? "shotMsg" : "msg") } as any)}
                    disabled={!!pending}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") void sendChat(); }}
                  />
                </div>
              )}
              <Focusable className="px-btnrow g3" {...horizontal}>
                <GButton icon={<FaMicrophone />} rec={recording} disabled={!!pending} onClick={() => void toggleAudio()}>
                  {t(recording ? "stop" : "audio")}
                </GButton>
                <GButton icon={<FaCamera />} ok={shot} disabled={!!pending || shooting || other || shots.length >= MAX_SHOTS} onClick={() => void toggleShot()}>{t("print")}{shot ? ` ${shots.length}` : ""}</GButton>
                {pending
                  ? <GButton icon={<FaStop />} rec onClick={() => void stopAsk()}>{t("stop")}</GButton>
                  : <GButton icon={<FaPaperPlane />} disabled={!canSend} onClick={() => void sendChat()}>{t("send")}</GButton>}
              </Focusable>
            </div>
          </Focusable>
        </>
      )}
      <Signature className="px-sign" />
    </div>
  );
}
