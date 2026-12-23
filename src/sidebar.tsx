import { tabsHook } from "@decky/api";
import { staticClasses } from "@decky/ui";
import { FaSearch } from "react-icons/fa";
import { ReactNode } from "react";
import { t } from "./i18n";
import { startPositioning, stopPositioning } from "./sidebarPosition";

/** Aba própria na barra lateral do QAM (ao lado do ícone do Decky). Opcional, desligada por padrão. */
const KEY = "decky-sage-sidebar";
const TAB_ID = 0x53616765; // id numérico único ("Sage")

/** Versões antigas do Decky Loader não expõem o tabsHook. */
export const sidebarSupported = (): boolean => !!tabsHook?.add;

export const sidebarOn = (): boolean => {
  try { return localStorage.getItem(KEY) === "1"; } catch { return false; }
};

export const removeSidebar = () => {
  try { tabsHook?.removeById(TAB_ID); } catch (err) { console.warn("[Decky-Sage] sidebar", err); }
};

let content: ReactNode = null;

const addSidebar = () => {
  if (!sidebarSupported() || !content) return;
  removeSidebar(); // nunca duas abas iguais
  try {
    tabsHook.add({ id: TAB_ID, title: <div className={staticClasses.Title}>{t("app")}</div>, icon: <FaSearch />, content });
    startPositioning(TAB_ID);
  } catch (err) { console.warn("[Decky-Sage] sidebar", err); }
};

/** O painel vem do index (evita importação circular) e a aba volta se estava ligada. */
export const initSidebar = (panel: ReactNode) => {
  content = panel;
  if (sidebarOn()) addSidebar();
};

/** Plugin descarregado: tira a aba e o ajuste de posição. */
export const disposeSidebar = () => {
  stopPositioning();
  removeSidebar();
};

export const setSidebar = (on: boolean) => {
  try { localStorage.setItem(KEY, on ? "1" : "0"); } catch { /* sem armazenamento */ }
  if (on) addSidebar(); else removeSidebar();
};
