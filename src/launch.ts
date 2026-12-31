const BACKUP = "decky-sage-launch-backup";
const PENDING = "decky-sage-opt-pending";
const steam = (): any => (window as any).SteamClient;

/** Limpeza única do preparo antigo do MangoHud (até a 0.4.38 o Avaliar editava as opções de
 * inicialização; a medição agora é pelo gamescope e não toca nelas). Remove só o que era nosso,
 * preservando edições do usuário e wrappers como o mako-run. */
type Saved = { orig: string; applied: string };

const load = (): Record<string, Saved> => {
  try {
    const raw = JSON.parse(localStorage.getItem(BACKUP) ?? "{}");
    return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, typeof v === "string" ? { orig: v, applied: "" } : v as Saved]));
  } catch { return {}; }
};
const save = (data: Record<string, Saved>) => {
  try { localStorage.setItem(BACKUP, JSON.stringify(data)); } catch { /* sem armazenamento */ }
};

/** Lê as opções de inicialização atuais do jogo; null se o Steam não responder. */
const readOptions = (appid: number): Promise<string | null> => new Promise((resolve) => {
  const apps = steam()?.Apps;
  if (!apps?.RegisterForAppDetails) { resolve(null); return; }
  let done = false;
  let reg: any;
  const finish = (value: string | null) => {
    if (done) return;
    done = true;
    try { reg?.unregister?.(); } catch { /* ignora */ }
    resolve(value);
  };
  try {
    reg = apps.RegisterForAppDetails(appid, (d: any) => finish(typeof d?.strLaunchOptions === "string" ? d.strLaunchOptions : ""));
    if (done) reg?.unregister?.();
  } catch { finish(null); }
  setTimeout(() => finish(null), 4000);
});

const OURS = ["output_folder", "autostart_log", "legacy_layout", "font_size", "gpu_stats", "gpu_temp",
  "cpu_stats", "cpu_temp", "ram", "fps", "frametime", "custom_text", "exec"];
const ESSENTIAL = ["output_folder", "autostart_log", "custom_text", "exec"];
const keyOf = (opt: string): string => opt.split("=")[0].trim();
const splitOpts = (value: string): string[] => value.replace(/^["']|["']$/g, "").split(",").map((x) => x.trim()).filter(Boolean);
const CFG_RE = /MANGOHUD_CONFIG=("[^"]*"|'[^']*'|\S*)/;

/** Há preparo antigo nosso no comando? (wrapper .dsmango ou config com o marcador Sage) */
export const hasOurPrep = (cur: string): boolean =>
  /(^|[\s/])\.dsmango(\s|$)/.test(cur) || /MANGOHUD_CONFIG=("[^"]*custom_text=Sage[^"]*"|'[^']*custom_text=Sage[^']*'|\S*custom_text=Sage\S*)/.test(cur);

const hasMako = (cur: string): boolean => /(^|\s)(\S*\/)?mako-run(?=\s|$)/.test(cur);

/** Remove só o preparo antigo nosso do comando atual, sem ressuscitar comando antigo nem apagar edição. */
export const removeOurPrep = (cur: string): string => {
  let next = cur.trim().replace(/(^|\s)\S*\.dsmango(?=\s|$)/g, " ");
  const found = next.match(CFG_RE);
  if (found && /custom_text=Sage/.test(found[1])) {
    const opts = splitOpts(found[1]);
    // config só nossa sai inteira; com opções do usuário, saem só as essenciais que somamos
    const userOpts = opts.filter((x) => !OURS.includes(keyOf(x)));
    const kept = userOpts.length ? opts.filter((x) => !ESSENTIAL.includes(keyOf(x))) : [];
    next = kept.length ? next.replace(CFG_RE, `MANGOHUD_CONFIG="${kept.join(",")}"`) : next.replace(CFG_RE, " ");
    // o MANGOHUD=1 que pusemos no env depois do mako-run sai junto; env vazio também sai
    if (hasMako(next)) next = next.replace(/(\bmako-run\s+env(?:\s+[A-Za-z_][A-Za-z0-9_]*=(?:"[^"]*"|'[^']*'|\S*))*?)\s+MANGOHUD=1(?=\s|$)/, "$1");
  }
  next = next.replace(/(^|\s)env(?=\s+%command%|\s*$)/g, " ");
  return next.replace(/\s+/g, " ").trim();
};

/** Devolve as opções sem o nosso preparo: sem edição, exatamente o original guardado. */
const restoreOne = async (appid: string): Promise<void> => {
  const saved = load();
  const item = saved[appid];
  try {
    const cur = await readOptions(Number(appid));
    if (cur === null) {
      if (item) steam().Apps.SetAppLaunchOptions(Number(appid), item.orig);
    } else if (item?.applied && cur.trim() === item.applied.trim()) {
      steam().Apps.SetAppLaunchOptions(Number(appid), item.orig);
    } else if (hasOurPrep(cur)) {
      steam().Apps.SetAppLaunchOptions(Number(appid), removeOurPrep(cur));
    }
  } catch { /* Steam não respondeu: tenta de novo na próxima abertura do plugin */ return; }
  delete saved[appid];
  save(saved);
};

/** Na abertura do plugin: limpa o preparo antigo de todos os jogos guardados, uma vez. */
export const cleanupOldPrep = async (): Promise<void> => {
  const ids = Object.keys(load());
  try {
    const pending = localStorage.getItem(PENDING) ?? "";
    if (pending && !ids.includes(pending)) ids.push(pending);
    localStorage.removeItem(PENDING);
  } catch { /* sem armazenamento */ }
  for (const id of ids) await restoreOne(id);
};
