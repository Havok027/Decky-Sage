import { definePlugin, routerHook } from "@decky/api";
import { staticClasses } from "@decky/ui";
import { FaSearch } from "react-icons/fa";
import MainPage from "./MainPage";
import QamPanel from "./QamPanel";
import { t } from "./i18n";
import { ROUTE } from "./types";

import { disposeChat } from "./useChat";
import { cleanupOldPrep } from "./launch";
import { MeasureTimer, stopMeasureTimer } from "./measureTimer";
import { disposeSidebar, initSidebar } from "./sidebar";

export default definePlugin(() => {
  routerHook.addRoute(ROUTE, () => <MainPage />, { exact: true });
  initSidebar(<QamPanel />);
  routerHook.addGlobalComponent("DeckySageMeasureTimer", () => <MeasureTimer />);
  void cleanupOldPrep(); // tira o preparo antigo do MangoHud das opções de inicialização, uma vez
  return {
    name: "Decky-Sage",
    titleView: <div className={staticClasses.Title}>{t("app")}</div>,
    content: <QamPanel />,
    icon: <FaSearch />,
    onDismount() {
      stopMeasureTimer();
      routerHook.removeGlobalComponent("DeckySageMeasureTimer");
      disposeSidebar();
      disposeChat();
      routerHook.removeRoute(ROUTE);
    },
  };
});
