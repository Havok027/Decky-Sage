import { definePlugin, routerHook } from "@decky/api";
import { staticClasses } from "@decky/ui";
import { FaSearch } from "react-icons/fa";
import MainPage from "./MainPage";
import QamPanel from "./QamPanel";
import { t } from "./i18n";
import { ROUTE } from "./types";

import { disposeChat } from "./useChat";
import { disposeSidebar, initSidebar } from "./sidebar";

export default definePlugin(() => {
  routerHook.addRoute(ROUTE, () => <MainPage />, { exact: true });
  initSidebar(<QamPanel />);
  return {
    name: "Decky-Sage",
    titleView: <div className={staticClasses.Title}>{t("app")}</div>,
    content: <QamPanel />,
    icon: <FaSearch />,
    onDismount() {
      disposeSidebar();
      disposeChat();
      routerHook.removeRoute(ROUTE);
    },
  };
});
