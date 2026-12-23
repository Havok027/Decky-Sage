import { afterPatch, createReactTreePatcher, findInReactTree, getReactRoot } from "@decky/ui";
import { placeTab } from "./sidebarOrder";

/**
 * O Decky só adiciona abas no fim. Aqui, depois dele, reordenamos a lista de abas do QAM antes de o Steam
 * desenhá-la (usa a interface interna do Steam: se ela mudar, a aba apenas fica no lugar padrão).
 */
const KEY = "decky-sage-sidebar-pos";
const VIEWS = ["QuickAccessMenuBrowserView", "QuickAccessMenuEmbedded"];

let tabId = 0;
let info: { index: number; total: number } | null = null;
let patches: { unpatch: () => void }[] = [];
let fibers: any[] = [];
let retry: ReturnType<typeof setTimeout> | undefined;

const load = (): number => {
  try {
    const value = parseInt(localStorage.getItem(KEY) ?? "", 10);
    return value >= 0 ? value : -1;
  } catch { return -1; }
};
let wanted = load();

/** Posição atual (a partir de 0) e total de abas; null enquanto o menu não for redesenhado. */
export const positionInfo = () => info && { ...info };

/** Sobe (-1) ou desce (+1) a aba uma casa. */
export const moveTabBy = (delta: number) => {
  if (!info) return;
  wanted = Math.max(0, Math.min(info.total - 1, info.index + delta));
  info = { ...info, index: wanted };
  try { localStorage.setItem(KEY, String(wanted)); } catch { /* sem armazenamento */ }
};

const wrapped = new WeakMap<object, any>();
const wrappers = new WeakSet<object>();
const wrap = (original: any) => {
  let type = wrapped.get(original);
  if (!type) {
    type = (props: any) => {
      try {
        if (tabId && props?.tabs) info = placeTab(props.tabs, tabId, wanted) ?? info;
      } catch (err) { console.warn("[Decky-Sage] posição da aba", err); }
      return window.SP_REACT.createElement(original, props);
    };
    wrapped.set(original, type);
    wrappers.add(type);
  }
  return type;
};

const install = (attempt: number) => {
  if (patches.length) return;
  try {
    const rootNode = document.getElementById("root");
    const root = rootNode && getReactRoot(rootNode as any);
    for (const view of VIEWS) {
      const fiber: any = root && findInReactTree(root, (n: any) => !!n?.elementType?.type?.toString?.().includes(view));
      if (!fiber) continue;
      const renderer = fiber.elementType;
      const handler = createReactTreePatcher(
        [(tree: any) => findInReactTree(tree, (n: any) => n?.props?.onFocusNavDeactivated)],
        (_args: any[], ret: any) => {
          const node: any = findInReactTree(ret, (n: any) => Array.isArray(n?.props?.tabs));
          if (node?.type && !wrappers.has(node.type)) node.type = wrap(node.type);
          return ret;
        },
        "DeckySageTab",
      );
      patches.push(afterPatch(renderer, "type", handler));
      fibers.push(fiber);
      // o menu já desenhado precisa passar a usar a versão com o ajuste (mesma técnica do Decky)
      fiber.type = renderer.type;
      if (fiber.alternate) fiber.alternate.type = renderer.type;
    }
  } catch (err) { console.warn("[Decky-Sage] posição da aba", err); }
  // logo após ligar o aparelho o menu pode ainda não existir: tenta de novo por 1 min
  if (!patches.length && attempt < 30) retry = setTimeout(() => install(attempt + 1), 2000);
};

export const startPositioning = (id: number) => {
  tabId = id;
  clearTimeout(retry);
  install(0);
};

export const stopPositioning = () => {
  clearTimeout(retry);
  tabId = 0;
  info = null;
  try {
    patches.reverse().forEach((p) => p.unpatch());
    for (const fiber of fibers) {
      fiber.type = fiber.elementType.type;
      if (fiber.alternate) fiber.alternate.type = fiber.elementType.type;
    }
  } catch (err) { console.warn("[Decky-Sage] posição da aba", err); }
  patches = [];
  fibers = [];
};
