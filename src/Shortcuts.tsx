import { Focusable } from "@decky/ui";
import { FaGamepad } from "react-icons/fa";
import { t } from "./i18n";
import { GButton } from "./ui";
import { LOCKED, useMessages } from "./messages";
import { openQuestionnaire } from "./Questionnaire";
import { queueMessage, quickAsk, toggleMulti, toggleQuick, toggleSpoiler, useChat } from "./useChat";

/** Instrução enviada à IA junto com o print (o chat mostra só a pergunta curta). */
const HINT: Record<string, string> = {
  "1": "[Task: the attached screenshot is the current game screen. Identify what the user is pointing at (enemy, item, menu, symbol, UI element or mechanic) and explain what it IS and what it DOES or is used for in this game. If unsure, say what you see.]",
  "7": "[Task: using the attached screenshot of the current game screen, explain how the visible system, mechanic, menu or feature works, step by step, and how to use it. If unclear, say what you see.]",
  "2": "[Task: from the attached screenshot of the current game screen, say where the user should go next.]",
  "3": "[Task: from the attached screenshot of the current game screen, give a strategy to beat the visible enemy, boss or challenge.]",
  "4": "[Task: from the attached screenshot of the current game screen, sum up the user's next objective or quest step.]",
};

/** Para mensagens criadas ou alteradas pelo usuário (com e sem print). */
const CUSTOM_HINT = "[Task: answer the user's question about the current game, using the attached screenshots if there are any; with more than one, compare what they show.]";
const TEXT_HINT = "[Task: answer the user's question about the current game.]";

/** Atalhos com jogo aberto: pergunta em destaque e, abaixo, uma linha do que ela faz. */
export default function Shortcuts({ game, disabled, onPick }: { game: string; disabled?: boolean; onPick?: () => void }) {
  const { spoiler, multi, shots } = useChat();
  const list = useMessages();
  const item = (key: string, title: string, sub: string, run: () => void) => (
    <GButton key={key} wide disabled={disabled} onClick={() => { onPick?.(); run(); }}>
      <span className="px-q">
        <b className="px-q-t">{title}</b>
        {sub && <small className="px-sub">{sub}</small>}
      </span>
    </GButton>
  );
  return (
    <Focusable className="px-quick">
      <div className="px-quick-title"><FaGamepad /><span>{t("detected", { game })}</span></div>
      {list.map((m) => {
        const original = m.isDefault && !m.edited;
        return item(m.id, `${m.icon} ${m.text}`, original ? t(`d${m.id}`) : "", () => {
        const hint = original ? HINT[m.id] : m.shot ? CUSTOM_HINT : TEXT_HINT;
        // Modo vários prints (e nenhum print já anexado): espera no chat. Senão, envia direto.
        void (m.shot && multi && !shots.length ? queueMessage(m.text, hint) : quickAsk(m.text, m.shot, hint));
      });
      })}
      {LOCKED.map(([n, icon]) => item(n, `${icon} ${t(`q${n}`)}`, t(`d${n}`), () => void openQuestionnaire()))}
      <GButton on={multi} onClick={toggleMulti}>📷 {t("multiShot")}: {t(multi ? "on" : "off")}</GButton>
      <GButton on={spoiler} onClick={toggleSpoiler}>🙈 {t("spoiler")}: {t(spoiler ? "on" : "off")}</GButton>
    </Focusable>
  );
}

/** Selo com o jogo ativo, no topo. */
export function GameBadge({ game }: { game: string }) {
  return (
    <div className="px-badge-row">
      <span className="px-badge"><FaGamepad /> {t("badge", { game })}</span>
    </div>
  );
}

/** Botão que recolhe/expande os atalhos de jogo (recolhidos por padrão). */
export function QuickToggle() {
  const { quick } = useChat();
  return <GButton on={quick} onClick={toggleQuick}>⚡ {t("quick")} {quick ? "▴" : "▾"}</GButton>;
}
