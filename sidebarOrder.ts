/** Move a aba para a posição pedida (-1 = não mexe). Espaços vazios da lista do Steam ficam onde estão. */
export function placeTab(tabs: any[], id: number, pos: number): { index: number; total: number } | null {
  const slots = tabs.map((tab, i) => (tab ? i : -1)).filter((i) => i >= 0);
  const list = slots.map((i) => tabs[i]);
  const from = list.findIndex((tab) => tab.key === id);
  if (from < 0) return null;
  const to = pos < 0 ? from : Math.min(pos, list.length - 1);
  if (to !== from) {
    list.splice(to, 0, ...list.splice(from, 1));
    slots.forEach((slot, i) => { tabs[slot] = list[i]; });
  }
  return { index: to, total: list.length };
}
