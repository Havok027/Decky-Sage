import { DialogButton, Focusable, ModalRoot, showModal } from "@decky/ui";
import { FaCamera } from "react-icons/fa";
import type { CSSProperties, ReactNode } from "react";
import { t } from "./i18n";
import { CSS_ALL } from "./styles";
import { shotFull } from "./api";
import { fullOf, removeShot } from "./useChat";

interface BtnProps {
  children?: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  on?: boolean;
  autoFocus?: boolean;
  style?: CSSProperties;
  label?: string;
  /** Texto longo: altura livre, alinhado à esquerda e com quebra de linha. */
  wide?: boolean;
  icon?: ReactNode;
  /** Gravação em andamento: destaque vermelho. */
  rec?: boolean;
  /** Destaque verde (Print ativado manualmente). */
  ok?: boolean;
}

/** Botão padrão (vidro + foco luminoso). Use no lugar do ButtonItem, que não recebe o estilo de foco. */
export function GButton({ children, onClick, disabled, on, autoFocus, style, label, wide, icon, rec, ok }: BtnProps) {
  return (
    <DialogButton
      className={`px-own px-glow${wide ? " px-opt" : ""}${on ? " px-on" : ""}${rec ? " px-rec" : ""}${ok ? " px-ok" : ""}`}
      {...(autoFocus ? ({ autoFocus: true } as any) : {})}
      disabled={disabled}
      aria-label={label}
      style={{ opacity: disabled ? 0.5 : 1, ...style }}
      onClick={disabled ? undefined : onClick}
    >
      {icon}
      {children}
    </DialogButton>
  );
}

/** Aplica o visual dentro de um modal (showModal). */
export function Skin({ children }: { children: ReactNode }) {
  return (
    <div className="px-glass-scope px-modal">
      <style>{CSS_ALL}</style>
      {children}
    </div>
  );
}

/** Indicador de print anexado: miniatura (ou câmera) com × para remover. */
export function ShotChip({ shots }: { shots: Array<{ thumb: string }> }) {
  const thumb = shots[shots.length - 1]?.thumb;
  const drop = () => void removeShot();
  return (
    <Focusable className="px-chip px-focusable" onActivate={drop} onClick={drop} aria-label={t("remove")}>
      {thumb ? <img src={thumb} alt="" /> : <FaCamera />}
      <b>×</b>
      {shots.length > 1 && <em>{shots.length}</em>}
    </Focusable>
  );
}

function ImageModal({ src, closeModal }: { src: string; closeModal?: () => void }) {
  return (
    <ModalRoot closeModal={closeModal} onCancel={closeModal}>
      <Focusable onActivate={closeModal} onClick={closeModal}>
        <img src={src} alt="" style={{ display: "block", width: "100%", maxHeight: "75vh", objectFit: "contain", borderRadius: 8 }} />
      </Focusable>
    </ModalRoot>
  );
}

/** Foto enviada no chat; tocar (ou A) abre a imagem maior. */
export function MsgThumb({ thumb }: { thumb: string }) {
  const open = async () => {
    let src = fullOf(thumb);
    if (src === thumb) { // fora da memória: busca a foto grande guardada no disco
      const saved = await shotFull(thumb).catch(() => "");
      if (saved) src = `data:image/jpeg;base64,${saved}`;
    }
    showModal(<ImageModal src={src} />);
  };
  return (
    <Focusable className="px-msg-thumb-btn px-focusable" onActivate={() => void open()} onClick={() => void open()}>
      <img className="px-msg-thumb" src={thumb} alt="" />
    </Focusable>
  );
}
