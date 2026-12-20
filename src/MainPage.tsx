import { Focusable, Navigation, TextField } from "@decky/ui";
import { FaStop } from "react-icons/fa";
import { useEffect } from "react";
import AudioStatus from "./AudioStatus";
import Waveform from "./Waveform";
import { t } from "./i18n";
import Signature from "./Signature";
import { CSS_ALL } from "./styles";
import ChatList from "./ChatList";
import { GameBadge, QuickToggle } from "./Shortcuts";
import { openChats } from "./Chats";
import { GButton, ShotChip } from "./ui";
import { chatGame, chatLabel, loadChat, notify, runningGame, viewing, sendChat, setDraft, setPanelVisible, stopAsk, stopIfRecording, toggleAudio, toggleGame, toggleShot, MAX_SHOTS, useChat } from "./useChat";

const row = { "flow-children": "horizontal" } as any;

export default function MainPage() {
  const { messages, pending, draft: text, useGame, recording, audio, shots, shooting, pendingThumbs, quick } = useChat();
  const shot = shots.length > 0;
  const busy = !!pending;
  const running = runningGame();
  const game = chatGame();
  const other = viewing(); // chat de outro jogo: sem atalhos nem print da tela
  const send = () => sendChat();

  useEffect(() => {
    loadChat()
      .then((s) => { if (!s.ready) notify("NO_KEY"); })
      .catch(() => notify("ERR"));
  }, []);

  useEffect(() => () => void stopIfRecording(), []);
  useEffect(() => {
    setPanelVisible("full", true);
    return () => setPanelVisible("full", false);
  }, []);

  const google = () => {
    const query = [game, text.trim()].filter(Boolean).join(" ");
    Navigation.NavigateToExternalWeb(`https://www.google.com/search?q=${encodeURIComponent(query)}`);
  };

  return (
    <Focusable className="px-full px-glass-scope" onCancel={() => Navigation.NavigateBack()}>
      <style>{CSS_ALL}</style>
      <Focusable className="px-row" {...row}>
        <b className="px-title">{t("app")}</b>
        {!running && <GButton on={other} onClick={openChats}>💬 {chatLabel()}</GButton>}
        {!!running && !other && <GameBadge game={running} />}
        {!!running && (
          <GButton on={useGame} onClick={toggleGame}>
            {t("ctx")}: {t(useGame ? "on" : "off")}
          </GButton>
        )}
      </Focusable>

      <div className="px-chatbox px-full-chat">
        <ChatList messages={messages} pending={pending} pendingThumbs={pendingThumbs} game={other ? "" : game} quick={quick && !other} />
      </div>
      {!!game && !other && <QuickToggle />}

      <AudioStatus />

      <Focusable className="px-row" style={{ flexWrap: "nowrap", paddingBottom: 18 }} {...row}>
        {recording ? <div style={{ flex: 1, minWidth: 0 }}><Waveform /></div> : (
          <div className="px-input" style={{ flex: 1, display: "flex", alignItems: "center", gap: 8 }}>
            {shot && <ShotChip shots={shots} />}
            <TextField
              label={shot ? t("shotMsg") : t("ask")}
              disabled={busy}
              value={text}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") void send(); }}
            />
          </div>
        )}
        <GButton rec={recording} disabled={busy} onClick={() => void toggleAudio()}>{t(recording ? "stop" : "audio")}</GButton>
        <GButton ok={shot} disabled={busy || shooting || other || shots.length >= MAX_SHOTS} onClick={() => void toggleShot()}>{t("print")}{shot ? ` ${shots.length}` : ""}</GButton>
        {busy
          ? <GButton rec icon={<FaStop />} onClick={() => void stopAsk()}>{t("stop")}</GButton>
          : <GButton on disabled={!text.trim() && !recording && !audio && !shot} onClick={() => void send()}>{t("send")}</GButton>}
        <GButton disabled={!text.trim()} onClick={google}>{t("google")}</GButton>
      </Focusable>
      <Signature />
    </Focusable>
  );
}
