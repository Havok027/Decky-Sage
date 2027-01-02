import { useEffect, useState } from "react";
import { t } from "./i18n";

/** Mensagens automáticas (atalhos de jogo). As de análise (5 e 6) têm lógica própria e são imutáveis. */
export const DEFAULTS: Array<[string, string]> = [["1", "💡"], ["7", "❓"], ["2", "🧭"], ["3", "⚔️"], ["4", "🎯"]];
export const LOCKED: Array<[string, string]> = [["5", "⚙️"]]; // otimizar: configurações + gargalo numa janela só
export const MAX_MESSAGES = 20;
export const MAX_CHARS = 200;

interface Store {
  edited: Record<string, string>; // id padrão -> texto alterado
  custom: Array<{ id: string; text: string; shot?: boolean }>; // sem "shot" = com print
}
const KEY = "decky-sage-messages";

function read(): Store {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "{}");
    return { edited: s.edited ?? {}, custom: Array.isArray(s.custom) ? s.custom : [] };
  } catch {
    return { edited: {}, custom: [] };
  }
}

let store = read();
const subscribers = new Set<() => void>();
const commit = (next: Store) => {
  store = next;
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* sem armazenamento */ }
  subscribers.forEach((f) => f());
};

export interface Message { id: string; icon: string; text: string; isDefault: boolean; edited: boolean; shot: boolean }

export const messages = (): Message[] => [
  ...DEFAULTS.map(([id, icon]) => ({ id, icon, text: store.edited[id] ?? t(`q${id}`), isDefault: true, edited: id in store.edited, shot: true })),
  ...store.custom.map((m) => ({ ...m, icon: "💬", isDefault: false, edited: false, shot: m.shot !== false })),
];

/** Cria (id vazio) ou altera uma mensagem. */
export const saveMessage = (id: string, value: string, shot = true) => {
  const text = value.trim().slice(0, MAX_CHARS);
  if (!text) return;
  if (DEFAULTS.some(([d]) => d === id)) {
    if (text === t(`q${id}`)) return resetMessage(id);
    commit({ ...store, edited: { ...store.edited, [id]: text } });
  } else if (id) {
    commit({ ...store, custom: store.custom.map((m) => (m.id === id ? { id, text, shot } : m)) });
  } else if (messages().length < MAX_MESSAGES) {
    commit({ ...store, custom: [...store.custom, { id: `c${Date.now()}`, text, shot }] });
  }
};
export const resetMessage = (id: string) => {
  const edited = { ...store.edited };
  delete edited[id];
  commit({ ...store, edited });
};
export const resetAll = () => commit({ ...store, edited: {} });
export const removeMessage = (id: string) => commit({ ...store, custom: store.custom.filter((m) => m.id !== id) });

/** Redesenha quando as mensagens mudam. */
export function useMessages(): Message[] {
  const [, setTick] = useState(0);
  useEffect(() => {
    const refresh = () => setTick((n) => n + 1);
    subscribers.add(refresh);
    refresh();
    return () => { subscribers.delete(refresh); };
  }, []);
  return messages();
}
