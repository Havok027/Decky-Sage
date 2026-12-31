import { Router } from "@decky/ui";

const BACKUP = "decky-sage-launch-backup";
const steam = (): any => (window as any).SteamClient;

/** orig = opções do usuário antes de mexermos; applied = o que gravamos (só restauramos se ele não editou depois). */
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

/** Há opções originais guardadas deste jogo (o plugin mexeu nelas e ainda não restaurou). */
export const hasBackup = (appid: string): boolean => !!appid && appid in load();
export const anyBackup = (): boolean => Object.keys(load()).length > 0;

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

/** Opções da nossa config de medição (a mesma que metrics.py monta). As essenciais entram mesmo
 * quando o usuário já tem MANGOHUD_CONFIG próprio: pasta do log, autostart e cronômetro. */
const OURS = ["output_folder", "autostart_log", "legacy_layout", "font_size", "gpu_stats", "gpu_temp",
  "cpu_stats", "cpu_temp", "ram", "fps", "frametime", "custom_text", "exec"];
const ESSENTIAL = ["output_folder", "autostart_log", "custom_text", "exec"];
const keyOf = (opt: string): string => opt.split("=")[0].trim();
const splitOpts = (value: string): string[] => value.replace(/^["']|["']$/g, "").split(",").map((x) => x.trim()).filter(Boolean);

/** Valor do MANGOHUD_CONFIG do env vindo do backend (MANGOHUD_CONFIG="..."). */
const envOpts = (env: string): string[] => splitOpts(env.replace(/^MANGOHUD_CONFIG=/, ""));

/** Soma opções às do usuário sem apagar as dele: nas chaves somadas, o nosso valor vale. */
const mergeOpts = (mine: string[], ours: string[]): string[] => {
  const keys = new Set(ours.map(keyOf));
  return [...mine.filter((x) => !keys.has(keyOf(x))), ...ours];
};
const cfgAssign = (opts: string[]): string => `MANGOHUD_CONFIG="${opts.join(",")}"`;
const CFG_RE = /MANGOHUD_CONFIG=("[^"]*"|'[^']*'|\S*)/;

/** Há preparo nosso no comando atual? (wrapper .dsmango ou config com o marcador Sage) */
export const hasOurPrep = (cur: string): boolean =>
  /(^|[\s/])\.dsmango(\s|$)/.test(cur) || /MANGOHUD_CONFIG=("[^"]*custom_text=Sage[^"]*"|'[^']*custom_text=Sage[^']*'|\S*custom_text=Sage\S*)/.test(cur);

/** O comando usa o MAKO (mako-run)? Ele limpa o MangoHud herdado, então o nosso entra depois dele. */
export const hasMako = (cur: string): boolean => /(^|\s)(\S*\/)?mako-run(?=\s|$)/.test(cur);

/** Encaixa o MangoHud nas opções que o usuário já tem, sem apagar nada dele. */
export const mergeOptions = (cur: string, env: string): string => {
  const ours = envOpts(env);
  let next = cur.trim();
  const found = next.match(CFG_RE);
  if (found) {
    // já existe MANGOHUD_CONFIG do usuário: preserva o dele e soma só pasta/log/cronômetro
    const essential = ours.filter((x) => ESSENTIAL.includes(keyOf(x)));
    next = next.replace(CFG_RE, cfgAssign(mergeOpts(splitOpts(found[1]), essential)));
  } else if (next.includes("%command%")) {
    next = `${cfgAssign(ours)} ${next}`;
  }
  if (!/(^|[\s/])mangohud(\s|$)/.test(next)) {
    next = next.includes("%command%")
      ? next.replace("%command%", "mangohud %command%")
      : `${cfgAssign(ours)} mangohud %command%${next ? ` ${next}` : ""}`;
  }
  return next;
};

/** Põe o wrapper logo depois das variáveis iniciais, ANTES de outros wrappers. */
export const wrap = (orig: string, script: string): string => {
  const cur = orig.trim();
  if (!cur.includes("%command%")) return `${script} %command%${cur ? ` ${cur}` : ""}`;
  // gamescope e similares: o `--` separa as opções do jogo, então o MangoHud vai logo antes do %command%
  if (/\s--\s+%command%/.test(cur)) return cur.replace("%command%", `${script} %command%`);
  const lead = cur.match(/^(?:[A-Za-z_][A-Za-z0-9_]*=(?:"[^"]*"|'[^']*'|\S*)\s+)*/);
  const at = lead ? lead[0].length : 0;
  return `${cur.slice(0, at)}${script} ${cur.slice(at)}`;
};

/** Com MAKO: variáveis DEPOIS do mako-run, coladas no jogo (ele limpa o que vem antes e o binário
 * mangohud antes dele quebra a abertura). Reaproveita um env que já exista depois dele. */
const applyAfterMako = (cur: string, env: string): string => {
  const ours = envOpts(env);
  const mako = cur.match(/(^|\s)(\S*\/)?mako-run(?=\s|$)/)!;
  const at = (mako.index ?? 0) + mako[0].length;
  const head = cur.slice(0, at);
  let rest = cur.slice(at).trim();
  const withCmd = (tail: string) => tail.includes("%command%") ? tail : `${tail} %command%`.trim();
  const envLead = rest.match(/^env((?:\s+[A-Za-z_][A-Za-z0-9_]*=(?:"[^"]*"|'[^']*'|\S*))*)(?=\s|$)/);
  if (!envLead) return `${head} env MANGOHUD=1 ${cfgAssign(ours)} ${withCmd(rest)}`.trim();
  let vars = envLead[1].trim();
  const after = rest.slice(envLead[0].length).trim();
  const found = vars.match(CFG_RE);
  if (found) {
    const essential = ours.filter((x) => ESSENTIAL.includes(keyOf(x)));
    vars = vars.replace(CFG_RE, cfgAssign(mergeOpts(splitOpts(found[1]), essential)));
  } else {
    vars = `${vars} ${cfgAssign(ours)}`.trim();
  }
  vars = /(^|\s)MANGOHUD=/.test(vars) ? vars.replace(/(^|\s)MANGOHUD=\S*/, "$1MANGOHUD=1") : `MANGOHUD=1 ${vars}`;
  return `${head} env ${vars} ${withCmd(after)}`.trim();
};

/** Como fica o comando com o nosso preparo, a partir do comando ATUAL (edições do usuário ficam). */
export const applyMango = (cur: string, env: string, script = ""): string => {
  const now = cur.trim();
  if (hasOurPrep(now)) return now; // já ligado: ligar de novo não duplica
  if (hasMako(now)) return applyAfterMako(now, env);
  if (script && !/mangohud/i.test(now)) return wrap(now, script);
  return mergeOptions(now, env);
};

/** Remove só o nosso preparo do comando atual, sem ressuscitar comando antigo nem apagar edição. */
export const removeMango = (cur: string): string => {
  let next = cur.trim().replace(/(^|\s)\S*\.dsmango(?=\s|$)/g, " ");
  const found = next.match(CFG_RE);
  if (found && /custom_text=Sage/.test(found[1])) {
    const opts = splitOpts(found[1]);
    // config só nossa sai inteira; com opções do usuário, saem só as essenciais que somamos
    const userOpts = opts.filter((x) => !OURS.includes(keyOf(x)));
    const kept = userOpts.length ? opts.filter((x) => !ESSENTIAL.includes(keyOf(x))) : [];
    next = kept.length ? next.replace(CFG_RE, cfgAssign(kept)) : next.replace(CFG_RE, " ");
    // o MANGOHUD=1 que pusemos no env depois do mako-run sai junto; env vazio também sai
    if (hasMako(next)) next = next.replace(/(\bmako-run\s+env(?:\s+[A-Za-z_][A-Za-z0-9_]*=(?:"[^"]*"|'[^']*'|\S*))*?)\s+MANGOHUD=1(?=\s|$)/, "$1");
  }
  next = next.replace(/(^|\s)env(?=\s+%command%|\s*$)/g, " ");
  return next.replace(/\s+/g, " ").trim();
};

/** Estado real do Avaliar pelo comando atual; null se o Steam não responder. */
export const evalState = async (appid: string): Promise<boolean | null> => {
  const cur = await readOptions(Number(appid));
  return cur === null ? null : hasOurPrep(cur);
};

/** O comando atual deste jogo usa o MAKO? */
export const launchHasMako = async (appid: string): Promise<boolean> => {
  const cur = await readOptions(Number(appid));
  return cur !== null && hasMako(cur);
};

/** Como ficariam as opções do jogo com o MangoHud (para copiar e colar à mão). */
export const previewOptions = async (appid: string, env: string, script: string): Promise<string> => {
  const cur = await readOptions(Number(appid));
  return cur === null ? "" : applyMango(cur, env, script);
};

/** Liga o preparo a partir do comando ATUAL, preservando edições manuais mesmo com backup antigo. */
export const enableMango = async (appid: string, env: string, script = ""): Promise<"ok" | "fail"> => {
  const id = Number(appid);
  const apps = steam()?.Apps;
  if (!id || !apps?.SetAppLaunchOptions) return "fail";
  const cur = await readOptions(id);
  if (cur === null) return "fail";
  const next = applyMango(cur, env, script);
  const saved = load();
  try {
    saved[appid] = { orig: removeMango(cur), applied: next };
    save(saved);
    if (next !== cur.trim()) apps.SetAppLaunchOptions(id, next);
    await new Promise((r) => setTimeout(r, 700));
    const back = await readOptions(id); // o Steam pode recusar ou cortar opções muito longas: confere antes de reiniciar
    if (back !== null && back.trim() !== next.trim()) {
      apps.SetAppLaunchOptions(id, cur);
      delete saved[appid];
      save(saved);
      return "fail";
    }
    return "ok";
  } catch { return "fail"; }
};

/** Desliga removendo só o nosso preparo do comando atual (edição do usuário fica). Sem edição,
 * devolve exatamente o original guardado. Funciona também sem backup (preparo colado à mão). */
export const restoreLaunchOptions = async (appid: string): Promise<boolean> => {
  if (!appid) return false;
  const saved = load();
  const item = saved[appid];
  try {
    const cur = await readOptions(Number(appid));
    if (cur === null) {
      if (!item) return false;
      steam().Apps.SetAppLaunchOptions(Number(appid), item.orig);
    } else if (item?.applied && cur.trim() === item.applied.trim()) {
      steam().Apps.SetAppLaunchOptions(Number(appid), item.orig);
    } else if (hasOurPrep(cur)) {
      steam().Apps.SetAppLaunchOptions(Number(appid), removeMango(cur));
    } else if (!item) {
      return false; // nada nosso no comando e nada guardado
    }
    delete saved[appid];
    save(saved);
    return true;
  } catch { return false; }
};

let seen = false;

/** Quando a sessão do jogo aberta com o nosso MangoHud termina (fechou ou reiniciou): restaura as opções e apaga o log. */
export const watchLaunch = async (active: () => Promise<boolean>, clean: () => Promise<void>): Promise<boolean> => {
  const ids = Object.keys(load());
  if (!ids.length) { seen = false; return false; }
  if (await active()) { seen = true; return false; }
  if (!seen) return false; // ainda não reiniciaram o jogo com o comando
  seen = false;
  for (const id of ids) await restoreLaunchOptions(id);
  await clean();
  return true;
};

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const running = (): boolean => { try { return !!Router.MainRunningApp; } catch { return false; } };
/** Espera o jogo passar a estar (want=true) ou deixar de estar (want=false) em execução. */
const waitRunning = async (want: boolean, ms: number): Promise<boolean> => {
  for (let t = 0; t < ms; t += 500) { if (running() === want) return true; await sleep(500); }
  return running() === want;
};

/** Fecha e abre de novo o jogo em execução. ok = reabriu; closed = fechou mas não reabriu; fail = nem fechou. */
export const restartGame = async (): Promise<"ok" | "closed" | "fail"> => {
  const app: any = Router.MainRunningApp;
  const sc = steam();
  const apps = sc?.Apps;
  if (!app || !apps?.TerminateApp) return "fail";
  const gameId = String(app.gameid ?? app.appid);
  try {
    apps.TerminateApp(gameId, false);
    // O Steam novo demora mais a encerrar a sessão e ignora a abertura enquanto ela existe: espera de verdade, sem tempo fixo.
    if (!(await waitRunning(false, 20000))) { apps.TerminateApp(gameId, true); await waitRunning(false, 10000); }
    if (running()) return "fail";
    await sleep(2000);
    const launchers = [
      () => apps.RunGame?.(gameId, "", -1, 100),
      () => sc?.URL?.ExecuteSteamURL?.(`steam://rungameid/${gameId}`),
      () => apps.RunGame?.(gameId, "", -1, 100),
    ];
    for (const go of launchers) {
      try { go(); } catch { /* tenta o próximo jeito */ }
      if (await waitRunning(true, 10000)) return "ok"; // só vale se o jogo realmente voltou
    }
    return "closed";
  } catch { return running() ? "fail" : "closed"; }
};
