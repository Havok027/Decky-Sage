/** Partes sem interface do "Otimizar": medição salva por jogo e o pedido de configurações. */
import type { Answers } from "./types";

/** final = FPS veio do gamescope (quadros finais exibidos, única fonte desde a 0.4.39).
 * mako = medição antiga (até a 0.4.38) preparada via MAKO, também final. Sem marca: base antiga. */
export interface Measure { at: number; secs: number; text: string; mako?: boolean; final?: boolean }
/** O texto da medição diz a fonte: gamescope = FPS final exibido. */
export const measureIsFinal = (text: string): boolean => text.includes("FPS (gamescope");
const KEY = "decky-sage-measure2"; // as medições antigas tinham FPS médio errado

const all = (): Record<string, Measure> => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; }
};
export const loadMeasure = (appid: string): Measure | null => all()[appid] ?? null;
export const saveMeasure = (appid: string, m: Measure) => {
  try { localStorage.setItem(KEY, JSON.stringify({ ...all(), [appid]: m })); } catch { /* sem armazenamento */ }
};
/** Log vale só na sessão atual do jogo: fechar e reabrir expira a medição pendente. */
export const clearMeasure = (appid: string) => {
  if (!appid) return;
  const rest = all(); delete rest[appid];
  try { localStorage.setItem(KEY, JSON.stringify(rest)); } catch { /* sem armazenamento */ }
};

/** Detalhe extra do usuário (texto ou áudio transcrito): regra só deste envio, nunca salva.
 * Vazio = fluxo normal. Manter algo = compensar nas outras; trocar = avaliar peso/qualidade. */
export const detailRule = (detail = ""): string => {
  const text = detail.replace(/\s+/g, " ").trim().slice(0, 500);
  return text ? `User's extra detail for THIS request only (not a saved rule): "${text}". Obey it as a constraint on this answer: if it asks to keep an option at a value (e.g. shadows High), do NOT lower that option; compensate on other options to reach the target, and if the target cannot be reached while obeying it, say plainly in the reading line what it costs in FPS. If it asks to swap one thing for another (e.g. TSR instead of FSR), weigh weight and quality against the measurement, target and priority: apply the swap if it pays, otherwise explain in one line why not and keep the plan. All other rules above still apply. ` : "";
};

export const PRIORITY: Record<Answers["prio"], string> = {
  bat: "battery life: start from Low/Medium and keep textures at Medium or higher",
  perf: "performance: start from Low, but keep textures at Medium and anisotropic filtering at 4x or higher",
  bal: "balance: start from Medium; textures and anisotropic filtering High; lower only the heavy options",
  qual: "visual quality: textures and anisotropic filtering High or Max, everything else Medium to High; lower only what the target FPS requires",
};

/** Textos fixos da resposta, já no idioma do plugin (a IA copiava os rótulos em inglês). */
export interface ChangeLabels { adjust: string; from: string; to: string; why: string }
export interface Labels extends ChangeLabels { changes: string; full: string; none: string; spare: string; short: string; log: string; noLog: string; reading: string }

/** Um bloco por item, com linha em branco entre blocos (pedido do usuário: o formato com "|" confundia).
 * Ajustar: <parâmetro> / De: <antes> → Para: <depois> / Por quê: <motivo> */
const changeBlock = (l: ChangeLabels, before: string, reason: string): string =>
  `"${l.adjust}: <parameter>"\n"${l.from}: <${before}> → ${l.to}: <after>"\n"${l.why}: <${reason}>"\n<blank line between blocks>`;

/** Resumo do log, escrito pelo plugin (prova de que a medição foi junto). */
export const logSummary = (m: Measure | null, l: Pick<Labels, "log" | "noLog">): string => {
  const fps = m?.text.match(/avg (\d+), 1% low (\d+)/);
  return fps ? `📊 ${l.log}: FPS ${fps[1]} · 1% low ${fps[2]}` : `⚠ ${l.noLog}`;
};

/** Metadados curtos de cada captura (até 4), na ordem em que a IA as recebe: ordem e o
 * resumo da medição (FPS/gargalo) quando houver. Vai no texto do pedido, junto dos rótulos dos prints. */
/** Resultado da medição em uma linha, para a mensagem do sistema no chat antes da IA. */
export const measureResultLine = (text: string, bottleneckLabel: string): string => {
  const n = parseMeasure(text);
  if (!n) return "";
  const gpu = Number(text.match(/GPU load %: avg ([\d.]+)/)?.[1] ?? 0);
  const temp = Math.max(n.cpuTemp, n.gpuTemp);
  const kind = n.bottleneck.startsWith("GPU") ? "GPU" : n.bottleneck.startsWith("CPU") ? "CPU"
    : n.bottleneck.startsWith("VRAM") ? "VRAM" : n.bottleneck.startsWith("thermal") ? "🌡"
    : n.bottleneck.startsWith("power") ? "⚡" : "";
  return [`FPS ${n.avg}`, ...(n.baseEst ? [`base ~${n.baseEst}`] : []), `1% low ${n.low1}`,
    ...(gpu ? [`GPU ${Math.round(gpu)}%`] : []),
    ...(temp ? [`${Math.round(temp)} °C`] : []),
    ...(kind ? [`${bottleneckLabel}: ${kind}`] : [])].join(" · ");
};

export const shotMeta = (count: number, m: Measure | null): string => {
  const n = Math.max(0, Math.min(4, count));
  if (!n) return "";
  const fps = m?.text.match(/avg (\d+), 1% low (\d+), 0\.1% low (\d+)/);
  const bottleneck = m?.text.match(/Dominant bottleneck: ([^\n]+)/);
  const summary = fps ? `measured FPS avg ${fps[1]}, 1% low ${fps[2]}, 0.1% low ${fps[3]}${bottleneck ? `; dominant bottleneck: ${bottleneck[1]}` : ""}` : "no FPS measurement attached";
  return Array.from({ length: n }, (_, i) =>
    `Screenshot ${i + 1} of ${n}: settings screen; ${summary}.`).join("\n") + "\n";
};


/** Regra manter/remover FG com base estimada: nome do jogo já vai no pedido, IA julga gênero+números. */
export const fgBaseRule = (a: Answers, m: Measure | null): string => {
  const n = m ? parseMeasure(m.text) : null;
  const base = n?.baseEst ?? 0;
  if (a.fg !== "none" && base) {
    return base >= 40
      ? `Estimated real base ~${base} fps with final ${n!.avg} fps: frame generation is paying off (smooth motion, good response); recommend KEEPING it. `
      : `Estimated real base ~${base} fps with final ${n!.avg} fps: below the 40 fps base where frame generation responds well, so latency follows the base, not the final. Judge by this game's pace (name above): slow camera/no aiming, keeping FG can still be valid, say so; fast game, suggest removing FG for a 40 fps native target with VRR, or lowering ONE heavy option to push the base to 40+ (e.g. base 38 -> 40). Never treat the final FPS as real. `;
  }
  if (a.fg === "none" && n && n.avg >= 38 && n.avg < a.fps)
    return `No frame generation and measured ${n.avg} fps: if this game is not fast-aiming, optionally suggest MAKO Partitioned (real FPS fixed, generates only the missing frames) to reach ${a.fps} fps; base 40+ responds well. `;
  return "";
};

/** Conta pronta do FG para a IA não inventar: base do log, total informado/estimado e meta. */
export const fgAccount = (a: Answers, m: Measure | null): string => {
  const n = m ? parseMeasure(m.text) : null;
  const base = n?.avg ?? 0;
  if (a.fg === "external") {
    if (m?.mako || m?.final) {
      return `Frame generation: EXTERNAL (Lossless Scaling/MAKO/OptiScaler, outside the game); the in-game frame generation is OFF on purpose and must stay off: NEVER suggest enabling the game's own frame generation. `
        + (base ? `This capture already counts the FINAL displayed frames after the external frame generation (the same FPS Steam shows), NOT the base: plugin-computed account: final FPS measured ${base} fps, target ${a.fps} fps; judge the target directly by the log, never double it and never judge a minimum base for frame generation from it (the real base is unknown). `
          : `No measurement yet; target ${a.fps} fps. `);
    }
    const total = a.fgTotal && a.fgTotal > 0 ? a.fgTotal : 0;
    return `Frame generation: EXTERNAL (Lossless Scaling/MAKO/OptiScaler, outside the game); the in-game frame generation is OFF on purpose and must stay off: NEVER suggest enabling the game's own frame generation. `
      + (base ? `This old measurement counts only the base FPS before the external frame generation, and the external generator may hold/limit that base, so the base in the log is NOT the game's free capacity and NOT the final FPS: never judge a minimum base for frame generation from it alone. Plugin-computed account: base measured ${base} fps, `
        + (total ? `final total reported by the user ${total} fps, target ${a.fps} fps; judge the target by the final total, not by the base. `
          : `final total unknown (estimated about ${base * 2} fps at 2x, estimate only), target ${a.fps} fps; do not declare the target met or missed from the base alone. `)
        : `No base measurement yet; target ${a.fps} fps. `);
  }
  if (m?.mako || m?.final) {
    // Via MAKO/gamescope já é o FPS final exibido (mesmo número da Steam): nunca dobrar nem tratar como base.
    return (a.fg === "native"
      ? `Frame generation: the game's own (native), already on. `
      : `Frame generation: none reported by the user. `)
      + (base ? `This capture already counts the FINAL displayed frames: plugin-computed account: final FPS measured ${base} fps, target ${a.fps} fps; judge the target directly by the log, never double it and never judge a minimum base for frame generation from it (the real base is unknown). `
        : `No measurement yet; target ${a.fps} fps. `);
  }
  if (a.fg === "native") {
    return `Frame generation: the game's own (native), already on. Plugin-computed account: target ${a.fps} fps needs about ${Math.round(a.fps / 2)} fps base at 2x`
      + (base ? `; measured ${base} fps in the log, so doubling gives about ${base * 2} fps. ` : ". ")
      + "Frame generation is only recommended with a real base of 30 fps or more; below that, warn instead of promising the target. ";
  }
  return `Frame generation: none. `
    + (base && base < 30
      ? `Measured base is ${base} fps, below the 30 fps minimum to recommend frame generation: do NOT suggest enabling frame generation; suggest lowering settings, resolution or upscaler quality, or a lower target. `
      : base ? `Measured ${base} fps; frame generation may be suggested only as optional, since the base is at least 30 fps. ` : "");
};

/** Nunca prometer meta sem a conta fechar. */
const promiseRule = "Never promise the target FPS unless the plugin-computed account above reaches it; if the account does not reach the target, say so plainly and suggest lowering the target, the render resolution or the upscaler quality instead of promising. ";

/** Conta pronta quando a média bate a meta mas o 1% low fica abaixo da tolerância antiga:
 * o problema é estabilidade/queda, não média (a IA dizia "meta com estabilidade" a 60/42).
 * Em Qualidade visual, média na meta + low >= 70% já é tolerância do plugin: nada obrigatório. */
export const stabilityAccount = (a: Answers, m: Measure | null): string => {
  const n = m ? parseMeasure(m.text) : null;
  if (!n || n.avg < a.fps || n.low1 >= a.fps * 0.8) return "";
  if (a.prio === "qual" && n.low1 >= a.fps * 0.7)
    return `Plugin-computed account: average ${n.avg} fps at the ${a.fps} fps target with 1% low ${n.low1}; for the visual-quality priority the plugin already accepts this as tolerance, so NO mandatory change: do not repeat earlier changes. `;
  return `Plugin-computed account: average ${n.avg} fps already at the ${a.fps} fps target, but 1% low ${n.low1} is below the ${Math.round(a.fps * 0.8)} fps tolerance: the problem is stability/drops, NOT the average; do NOT claim the target was met with stability, and focus any new step on raising the 1% low. `;
};

/** Peso dos ajustes: subir não é proibido, mas troca precisa fechar a conta. Abaixo da meta,
 * um item só sobe se a redução de outro paga o peso e o ganho no foco vale; sem isso, só reduz. */
export const weightRule = (a: Answers, m: Measure | null): string => {
  const n = m ? parseMeasure(m.text) : null;
  const gpu = m ? Number(m.text.match(/GPU load %: avg ([\d.]+)/)?.[1] ?? 0) : 0;
  const vram = m ? Number(m.text.match(/VRAM used %: avg ([\d.]+)/)?.[1] ?? 0) : 0;
  const nums = n ? `Measured: ${n.avg} fps average against the ${a.fps} fps target${gpu ? `, GPU load ${Math.round(gpu)}%` : ""}${vram ? `, VRAM ${Math.round(vram)}% used` : ""}. ` : "";
  return nums
    + "Weight rule: before suggesting any change, weigh what each option costs, what lowering it frees, and what it delivers for the chosen priority. "
    + "Below the target, raising an option is allowed ONLY as a trade: another option must be lowered enough to pay for the extra weight, and the gain for the priority must be worth that weight; the reason must name the trade and cite the measured numbers above. "
    + "If the trade does not close, do not raise anything: only lower what the target requires. "
    + "Textures weigh little when VRAM use is low, so raising textures can be paid by spare VRAM; anisotropic filtering and similar GPU options weigh more when GPU load is already saturated, so never justify them with a generic 'negligible impact' claim. "
    + "This holds for every priority; only what the priority values in the trade changes. ";
};

/** Dicas opcionais Se sobrar/Se faltar conforme a prioridade: 1 cada, um degrau, nada exagerado.
 * "Se sobrar" só existe com folga real: abaixo da meta a dica é redução ou troca paga. */
export const tipRule = (a: Answers, l: Pick<Labels, "spare" | "short">, m?: Measure | null): string => {
  const n = m ? parseMeasure(m.text) : null;
  const below = !!n && !(n.avg >= a.fps * 1.15 && n.low1 >= a.fps); // folga real: média e 1% low
  const by: Record<Answers["prio"], string> = {
    qual: "if FPS is spare, suggest ONE graphics improvement with the highest visual impact; if FPS falls short, suggest the ONE reduction with the smallest visual loss",
    perf: "if FPS is spare, keep the margin (at most one light tip, or none); if FPS falls short, suggest the ONE reduction with the biggest FPS gain",
    bal: "if FPS is spare, suggest one balanced graphics improvement; if FPS falls short, suggest one balanced reduction",
    bat: "if FPS is spare, suggest keeping the margin for battery (at most one light tip, or none); if FPS falls short, suggest the ONE reduction that saves the most power",
  };
  return `Optional tips, following the chosen priority: ${by[a.prio]}. At most ONE tip in "${l.spare}:" and ONE in "${l.short}:", one step only, nothing exaggerated; tips are optional, never count as required changes, never block concluding and never require a new measurement. If there is no spare/shortfall, write only that there is none. `
    + (below ? `There is NO spare FPS in this measurement (${n!.avg} avg, 1% low ${n!.low1}, target ${a.fps} fps): the "${l.spare}:" tip must say there is none, and any tip is a reduction or a trade whose lowering pays for the raise, named in the tip. ` : "");
};

/** Limpa a resposta da IA antes de mostrar/salvar: ajuste obrigatório só dentro do bloco
 * Ajustar/De → Para/Por quê; dica só nas linhas Se sobrar/Se faltar (1 cada); com FG externo,
 * qualquer sugestão de ligar o FG nativo é cortada. */
/** Direção de um bloco De → Para quando os valores são comparáveis (escala conhecida ou número).
 * 1 = sobe, -1 = reduz, 0 = não dá para saber (na dúvida, não cortar). */
const SCALE: Record<string, number> = {
  desligado: 0, off: 0, desactivado: 0, desativado: 0, ligado: 1, on: 1, activado: 1, ativado: 1,
  baixa: 1, baixo: 1, low: 1, baja: 1, bajo: 1, "média": 2, "médio": 2, medium: 2, media: 2, medio: 2,
  alta: 3, alto: 3, high: 3, ultra: 4, "máxima": 4, "máximo": 4, max: 4, "máxima calidad": 4,
};
const valueRank = (raw: string): number | null => {
  const s = raw.toLowerCase().replace(/[\[\]()]/g, " ").trim();
  const num = s.match(/(\d+(?:[.,]\d+)?)\s*x?\b/);
  for (const w of s.split(/[^a-záéíóúàâêôãõçñ]+/)) if (w in SCALE) return SCALE[w];
  return num ? Number(num[1].replace(",", ".")) : null;
};
export const blockDirection = (block: string[], l: Pick<Labels, "from" | "to">): number => {
  const line = block.find((x) => x.trim().startsWith(`${l.from}:`)) ?? "";
  const parts = line.split(/→|->/);
  if (parts.length < 2) return 0;
  const from = valueRank(parts[0].slice(parts[0].indexOf(":") + 1));
  const to = valueRank(parts.slice(1).join(" "));
  if (from === null || to === null || from === to) return 0;
  // escala de palavras e número solto não se misturam: 2x -> 8x é número dos dois lados, ok
  return to > from ? 1 : -1;
};

export interface CleanCtx { target: number; measure: Measure | null }

export const cleanOptReply = (text: string, l: Labels, fg: Answers["fg"], session?: OptSession | null, ctx?: CleanCtx): string => {
  const applied = session ? appliedChanges(session) : [];
  // Abaixo da meta: subida só como troca paga (motivo cita o pagamento e há redução na resposta)
  // ou textura com VRAM folgada. Sem isso, o bloco é cortado. Na dúvida de direção, não corta.
  const n = ctx?.measure ? parseMeasure(ctx.measure.text) : null;
  const belowAvg = !!ctx && !!n && n.avg < ctx.target;
  const noSpare = !!ctx && !!n && !(n.avg >= ctx.target * 1.15 && n.low1 >= ctx.target);
  const vram = ctx?.measure ? Number(ctx.measure.text.match(/VRAM used %: avg ([\d.]+)/)?.[1] ?? 0) : 0;
  const allBlocks: string[][] = [];
  const srcLines = text.split("\n");
  for (let i = 0; i < srcLines.length; i++)
    if (srcLines[i].trim().startsWith(`${l.adjust}:`)) allBlocks.push(srcLines.slice(i, i + 3));
  const hasReduction = allBlocks.some((b) => blockDirection(b, l) < 0);
  const paidTrade = (block: string[]): boolean => {
    const joined = block.join(" ").toLowerCase();
    // qualidade das texturas paga com VRAM folgada; filtragem de texturas é GPU, não entra aqui
    if (/textur/.test(joined) && !/(filtrag|filter|anisotr)/.test(joined) && vram > 0 && vram <= 70) return true;
    return hasReduction && /(paga|pago|compensa|troca|offset|paid by|pays for|trade)/.test(joined);
  };
  const fgOn = /(gera|frame\s*gen|fg\b)/i;
  const turnOn = /(lig|ativ|habilit|enable|turn on|activ|encend)/i;
  const out: string[] = [];
  let spare = false, short = false, inTips = false;
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const isSpare = trimmed.startsWith(`${l.spare}:`);
    const isShort = trimmed.startsWith(`${l.short}:`);
    if (isSpare || isShort) {
      if (isSpare ? spare : short) continue; // no máximo 1 dica de cada
      if (isSpare) spare = true; else short = true;
      inTips = true;
      const [head, ...rest] = trimmed.split(":");
      const tip = rest.join(":").split(";")[0].trim(); // uma dica só, sem lista
      if (fg === "external" && fgOn.test(tip) && turnOn.test(tip)) { out.push(`${head}: —`); continue; }
      // sem folga real não há "se sobrar": só redução ou troca paga nomeada na dica
      if (noSpare && isSpare && !/(paga|pago|compensa|troca|offset|paid by|pays for|trade|reduz|baix|lower|reduce|baj)/i.test(tip)) { out.push(`${head}: —`); continue; }
      out.push(tip ? `${head}: ${tip}` : trimmed);
      continue;
    }
    if (trimmed.startsWith(`${l.adjust}:`)) {
      const block = lines.slice(i, i + 3);
      const joined = block.join(" ");
      i += 2;
      if (inTips) continue; // dica fora do formato de dica não vira ajuste obrigatório
      if (isRepeatedBlock(block, l, applied)) continue; // já aplicado: a foto guardada mostra o valor antigo, não repetir
      if (fg === "external" && fgOn.test(joined) && turnOn.test(joined)) continue; // nunca ligar FG nativo com externo ativo
      if (belowAvg && blockDirection(block, l) > 0 && !paidTrade(block)) continue; // subida sem pagamento abaixo da meta
      out.push(...block);
      continue;
    }
    if (!trimmed) { out.push(line); continue; }
    if (inTips && !/^(FPS|TDP|Proton)\s*:/i.test(trimmed)) continue; // depois das dicas, só FPS/TDP/Proton
    // ajuste obrigatório fora do bloco: seta solta, bullet com imperativo ou "reduzir X para Y"
    if (/→|->/.test(trimmed) && !trimmed.startsWith(`${l.from}:`)) continue;
    if (/^[-•*]\s/.test(trimmed) && /(reduz|aument|baix|sub|lig|deslig|ativ|desativ|ajust|mud|troc|lower|raise|enable|disable|reduce|increase|baj|sube|activ)/i.test(trimmed)) continue;
    if (/^(reduz|aument|baix|sub|lig|deslig|ativ|desativ|ajust|mud|troc|lower|raise|enable|disable|reduce|increase|baj|activ)/i.test(trimmed)) continue;
    if (fg === "external" && fgOn.test(trimmed) && turnOn.test(trimmed)
      && !trimmed.startsWith(l.changes) && !trimmed.startsWith(l.log)) continue;
    out.push(line);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
};

/** A resposta tem algum bloco Ajustar? (para detectar "só repetição" após a limpeza) */
export const hasAdjustBlock = (text: string, l: Pick<Labels, "adjust">): boolean =>
  text.split("\n").some((line) => line.trim().startsWith(`${l.adjust}:`));

/** Reenvio da trava nada-a-mudar: a ordem de correção vai no COMEÇO do extra, citando a resposta
 * anterior. No fim ela caía fora do corte de tamanho do backend e a IA respondia genérico só
 * pelas fotos, sem log nem formato. O pedido original (log e formato) segue inteiro depois. */
export const retryExtra = (extra: string, previous = ""): string => {
  const prev = previous.replace(/\s+/g, " ").trim().slice(0, 300);
  return `[Correction retry. Your previous reply proposed NO change${prev ? ` ("${prev}")` : ""}, `
    + "but the plugin measurement is BELOW tolerance, so concluding is not allowed. This is a correction "
    + "of that reply, not a new request: reply again in the exact same format as the original request "
    + "below, with at least one mandatory reduction block aimed at stability/1% low. Do not write that "
    + "nothing must change. The original request, its measurement log and its reply format follow and "
    + `still apply in full.]\n${extra}`;
};

export const settingsRequest = (game: string, dev: string, a: Answers, shot: boolean, m: Measure | null, l: Labels, session = "", detail = ""): string => {
  return `[Settings request. Game: ${game}. Device: ${dev}. Game render resolution: ${a.res}. Target FPS: ${a.fps}. `
    + fgAccount(a, m) + fgBaseRule(a, m) + stabilityAccount(a, m) + promiseRule + weightRule(a, m) + detailRule(detail)
    + `FSR 4 mod: ${a.fsr ? "yes, enabled by the user" : "no"}. Priority: ${PRIORITY[a.prio]}. `
    + "Do NOT default everything to Low: use Low only for a heavy option when the priority or the target requires it. "
    // Log antes do histórico da sessão: crítico primeiro, para o corte de tamanho nunca comer a medição.
    + (m
      ? `Measured on this device on ${new Date(m.at).toISOString().slice(0, 10)}, playing ${m.secs} s with the settings used then (initial loading/shader window already discarded; aggregates only, no raw log): the plugin already decided the target was not met with tolerance, so list a change as mandatory ONLY if its expected gain is relevant (about 5% or more FPS) or it fixes the dominant bottleneck or temperature; never suggest a change just because FPS is above or below the target, and put anything else as optional. Temperature rule: 90-94 C with stable FPS is acceptable; cooling down by lowering a setting or TDP is OPTIONAL only, never mandatory. 95 C or more, or FPS falling from heat (throttling), must be reduced. Base every change on the aggregates and the Dominant bottleneck line; the frame generation base/total, when present, is an estimate from frametime patterns.\n${m.text}\n`
      : "No performance measurement is available. ")
    + (session ? session : "Ignore settings recommended earlier in this chat. ")
    + (shot
      ? "The attached screenshots are the game's settings screen (assume they show what was measured). Compare each visible option with your recommendation and list ONLY those whose value must change, using the on-screen names. Never list an option that stays the same. If a current value is unreadable, do not guess it: omit that option. "
      : "")
    + "Reply ONLY in this plain format, in the reply language, no introduction, explanations or generic warnings. Copy the quoted texts exactly, do not translate them:\n"
    + `"${shot ? l.changes : l.full}"\n"${logSummary(m, l)}"\n` + (m ? `"${l.reading}:" <one short line: what the log shows (FPS against the target, GPU, CPU, temperature or power limit) and what that allows>\n` : "") + `<blank line>\nFPS: <limit>\nTDP: <watts for the current power state> (if plugged in, add the on-battery value)\n<blank line>\n`
    + (shot
      ? `<one block per changed option, exactly as:\n${changeBlock(l, "before", "reason, short, tied to the measurement")}\nif none must change, write only "${l.none}">\n`
      : `<one block per option, exactly as:\n${changeBlock(l, "before, current value or unknown", "reason, short, tied to the measurement")}>\n`)
    + `<blank line>\n"${l.spare}:" <one optional tip>\n"${l.short}:" <one optional tip>\n` + tipRule(a, l, m)
    + "Add one 'Proton: ...' line only if something should change. This format overrides any other instruction about length or Proton.]";
};

export interface Box { left: number; right: number; top: number; bottom: number }
/** Quanto afastar o botão do canto para não cobrir outro elemento (0 = não se tocam). */
export const shiftFor = (btn: Box, other: Box, atBottom: boolean, gap = 8): number => {
  if (other.right <= btn.left || other.left >= btn.right || other.bottom <= btn.top || other.top >= btn.bottom) return 0;
  return Math.ceil(atBottom ? btn.bottom - other.top + gap : other.bottom - btn.top + gap);
};

/** Sessão de otimização por jogo: memória separada do histórico curto do chat. Guarda as fotos das
 * configurações (miniaturas; a foto grande fica no disco do backend), o formulário, o histórico do
 * que foi pedido/respondido em cada fluxo e o último log de cada um. */
export interface SessionRun { at: number; asked: string; reply: string; measure: Measure | null; symptom?: string }
export interface OptSession {
  at: number; answers: Answers; thumbs: string[];
  config: SessionRun[]; perf: SessionRun[];
  /** Fase da convergência: atingir a meta, melhorar gráfico (só a pedido) ou concluído. */
  phase?: "target" | "quality" | "done";
  rounds?: { target: number; quality: number }; // teto de 3 por fase
  done?: { at: number; kind: string; headroom: number; measure: Measure };
  qualityLast?: string; // última melhoria gráfica pedida, para mandar voltar só ela se cair
}
const SESSION_KEY = "decky-sage-session1";
const SESSION_RUNS = 4; // histórico curto por fluxo, para não estourar o pedido nem o armazenamento

const allSessions = (): Record<string, OptSession> => {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) ?? "{}"); } catch { return {}; }
};
export const loadSession = (appid: string): OptSession | null => {
  const s = appid ? allSessions()[appid] : null;
  if (!s || !s.answers) return null; // sem print (expirado ao fechar o jogo) o histórico continua valendo
  const fg = (s.answers as any)?.fg; // migração do sim/não antigo guardado na sessão
  return { ...s, thumbs: Array.isArray(s.thumbs) ? s.thumbs : [], config: s.config ?? [], perf: s.perf ?? [], answers: { ...s.answers, fg: fg === "external" || fg === "native" ? fg : fg === true ? "native" : "none" } };
};
export const saveSession = (appid: string, s: OptSession) => {
  if (!appid) return;
  const cut = (runs: SessionRun[]) => runs.slice(-SESSION_RUNS).map((r) => ({ ...r, asked: r.asked.slice(0, 300), reply: r.reply.slice(0, 1500) }));
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ ...allSessions(), [appid]: { ...s, thumbs: s.thumbs.slice(0, 4), config: cut(s.config), perf: cut(s.perf) } }));
  } catch { /* sem armazenamento */ }
};
export const clearSession = (appid: string) => {
  if (!appid) return;
  const all = allSessions();
  delete all[appid];
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(all)); } catch { /* sem armazenamento */ }
};
/** Fechou e reabriu o jogo: expira só print e log pendentes (opções sempre recentes);
 * histórico de rodadas, ajustes testados e concluído ficam. Retorna true se havia print. */
export const expireSession = (appid: string): boolean => {
  clearMeasure(appid);
  const s = loadSession(appid);
  if (!s || !s.thumbs.length) return false;
  saveSession(appid, { ...s, thumbs: [] });
  return true;
};
/** Mudou resolução, FPS alvo, prioridade ou fonte do FG: a foto e a comparação antigas não valem mais. */
export const sessionMismatch = (s: OptSession | null, a: Answers): boolean =>
  !!s && (s.answers.res !== a.res || s.answers.fps !== a.fps || s.answers.prio !== a.prio || s.answers.fg !== a.fg);

export interface MeasureNums { avg: number; low1: number; low01: number; cpuTemp: number; gpuTemp: number; bottleneck: string; baseEst?: number }
export const parseMeasure = (text: string): MeasureNums | null => {
  const fps = text.match(/avg (\d+), 1% low (\d+), 0\.1% low (\d+)/);
  if (!fps) return null;
  const temp = (name: string) => Number(text.match(new RegExp(`${name} temp C: avg ([\\d.]+)`))?.[1] ?? 0);
  return {
    avg: Number(fps[1]), low1: Number(fps[2]), low01: Number(fps[3]),
    cpuTemp: temp("CPU"), gpuTemp: temp("GPU"),
    bottleneck: text.match(/Dominant bottleneck: ([^\n]+)/)?.[1] ?? "",
    baseEst: Number(text.match(/estimated real base ~(\d+) fps/)?.[1] ?? 0) || undefined,
  };
};
const delta = (label: string, before: number, after: number, unit: string) =>
  before && after ? `${label} ${before}${unit} -> ${after}${unit} (${after - before >= 0 ? "+" : ""}${Math.round((after - before) * 10) / 10})` : "";
/** Comparação antes/depois calculada no plugin, a partir dos resumos de medição já existentes. */
export const compareMeasures = (before: Measure | null, after: Measure | null): string => {
  const b = before ? parseMeasure(before.text) : null;
  const a = after ? parseMeasure(after.text) : null;
  if (!b || !a) return "";
  const parts = [
    delta("FPS avg", b.avg, a.avg, ""), delta("1% low", b.low1, a.low1, ""), delta("0.1% low", b.low01, a.low01, ""),
    delta("CPU temp", Math.round(b.cpuTemp), Math.round(a.cpuTemp), " C"), delta("GPU temp", Math.round(b.gpuTemp), Math.round(a.gpuTemp), " C"),
    b.bottleneck || a.bottleneck ? `Dominant bottleneck: ${b.bottleneck || "?"} -> ${a.bottleneck || "?"}` : "",
  ].filter(Boolean);
  return parts.length ? `Plugin-computed before/after comparison: ${parts.join("; ")}.` : "";
};

/** Bloco da sessão injetado só nos fluxos de otimização/gargalo (nunca no chat normal). */
export const sessionContext = (s: OptSession, origin: "config" | "perf", adjustedOnly: boolean, comparison: string, l: ChangeLabels): string => {
  const runs = origin === "config" ? s.config : s.perf;
  const last = runs[runs.length - 1];
  if (!last) return "";
  return `Saved ${origin === "config" ? "settings" : "bottleneck"} session for this game from ${new Date(s.at).toISOString().slice(0, 10)}: `
    + `the attached screenshots are the current settings screens of this game session. `
    + (adjustedOnly
      ? "The user confirms they changed ONLY what was asked last time and nothing else; the screenshots may still show the old values, so trust the previous recommendation below for the current values. "
      : "")
    + appliedContext(s)
    + `Previous request: ${last.asked}\nPrevious recommendation:\n${last.reply}\n`
    + (comparison ? `${comparison} ` : "")
    + antiFlip(s)
    + `Report ONLY what must change now, one block per item exactly as:\n${changeBlock(l, "before", "reason, short, tied to the measurement")}\na change is mandatory ONLY with relevant expected gain (about 5% or more FPS) or to fix the dominant bottleneck/temperature, anything else must be marked optional. Temperature rule: 90-94 C with stable FPS is acceptable; cooling down by lowering a setting or TDP is OPTIONAL only, never mandatory. 95 C or more, or FPS falling from heat (throttling), must be reduced. `;
};


/** Veredito do PLUGIN (não da IA): meta, tolerância, folga ou abaixo. Gargalo de carga GPU/CPU com a
 * meta batida é o esperado e não bloqueia; VRAM, limite de energia e calor de verdade bloqueiam.
 * Temperatura: 90-94 C com FPS estável é aceitável (aviso, redução opcional, sem folga térmica para
 * melhorar gráfico); 95 C ou mais, ou throttling (FPS caindo por calor), pede redução. */
export type VerdictKind = "met" | "tolerance" | "headroom" | "below" | "unknown";
export interface Verdict { kind: VerdictKind; avg: number; low1: number; headroom: number; hot: boolean; heatWarn: boolean; temp: number; bottleneck: string }
export const verdictMeasure = (m: Measure | null, target: number, a?: Answers): Verdict => {
  const n = m ? parseMeasure(m.text) : null;
  if (!n || !target) return { kind: "unknown", avg: 0, low1: 0, headroom: 0, hot: false, heatWarn: false, temp: 0, bottleneck: "" };
  const temp = Math.max(n.cpuTemp, n.gpuTemp);
  const hot = temp >= 95 || /thermal.*(throttling|95)/i.test(n.bottleneck);
  const heatWarn = !hot && temp >= 90;
  const blocking = /VRAM|power limit/i.test(n.bottleneck);
  // FG externo fora do MAKO: o log mede a base (que o gerador pode segurar); a meta vale pelo FPS
  // final informado e, sem total, não conclui só pela base. Via MAKO o log já é o FPS final
  // exibido (média e 1% low finais): julga direto pelo log, sem dobrar nem exigir total.
  let avg = n.avg, low1 = n.low1;
  if (a?.fg === "external" && !m?.mako && !m?.final) {
    const total = a.fgTotal && a.fgTotal > 0 ? a.fgTotal : 0;
    if (!total) {
      const base = { avg, low1, headroom: 0, hot, heatWarn, temp: Math.round(temp), bottleneck: n.bottleneck };
      return { ...base, kind: hot || blocking ? "below" : "unknown" };
    }
    avg = total;
    low1 = Math.min(total, Math.round(n.low1 * (total / Math.max(1, n.avg)))); // 1% low final estimado pela mesma razão
  }
  // Com FG e base estimada abaixo de 40: meta no final não conclui calado (1% low final esconde
  // a base caindo); vira abaixo para a IA avisar/sugerir, mesmo com média e low finais na meta.
  const baseLow = a?.fg !== undefined && a.fg !== "none" && !!n.baseEst && n.baseEst < 40;
  const headroom = Math.round((avg / target - 1) * 100);
  const base = { avg, low1, headroom, hot, heatWarn, temp: Math.round(temp), bottleneck: n.bottleneck };
  if (hot || blocking || baseLow) return { ...base, kind: "below" };
  if (!heatWarn && avg >= target * 1.15 && low1 >= target) return { ...base, kind: "headroom" };
  if (avg >= target && low1 >= target * 0.85) return { ...base, kind: "met" };
  // Qualidade visual (objetivo de gráfico): média na meta + 1% low >= 70% já conclui
  // (caso real 60/42 bem jogável). Equilibrado/Desempenho/bateria mantêm o critério abaixo.
  if (a?.prio === "qual" && avg >= target && low1 >= target * 0.7) return { ...base, kind: "tolerance" };
  if (avg >= target * 0.95 && low1 >= target * 0.8) return { ...base, kind: "tolerance" };
  return { ...base, kind: "below" };
};
export const MAX_ROUNDS = 3;
/** Melhora pequena entre rodadas: parar e concluir com o melhor resultado, sem loop infinito. */
export const smallGain = (before: Measure | null, after: Measure | null): boolean => {
  const b = before ? parseMeasure(before.text) : null;
  const a = after ? parseMeasure(after.text) : null;
  return !!b && !!a && b.avg > 0 && (a.avg - b.avg) / b.avg < 0.03;
};
/** Normaliza parâmetro/valor para comparar repetição: caixa, acentos, colchetes e pontuação fora. */
const normChange = (x: string): string => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[\[\](){}"'`]/g, " ").replace(/[^a-z0-9]+/g, " ").trim();

export interface AppliedChange { param: string; to: string }
/** Ajustes já aplicados (parâmetro = valor Para mais recente) dos runs config+perf, em ordem.
 * Lê bloco Ajustar/De → Para e formato antigo com "|"; dicas Se sobrar/faltar não entram. */
export const appliedChanges = (s: OptSession): AppliedChange[] => {
  const byParam = new Map<string, AppliedChange>();
  const runs = [...s.config, ...s.perf].sort((x, y) => x.at - y.at);
  for (const run of runs) {
    const lines = run.reply.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (/^(Se sobrar|Se faltar|If spare|If short|Si sobran|Si faltan)/i.test(line)) continue;
      const block = line.match(/^(?:Ajustar|Adjust)\s*:\s*(.+?)\s*$/i);
      if (block) {
        const to = (lines[i + 1] ?? "").match(/(?:→|->)\s*(?:Para|To)\s*:\s*(.+?)\s*$/i)?.[1];
        if (to) byParam.set(normChange(block[1]), { param: block[1].trim(), to: to.trim() });
        continue;
      }
      const parts = line.split("|").map((x) => x.trim());
      if (parts.length >= 3 && parts[0] && parts[2] && !/^(FPS|TDP|Proton)$/i.test(parts[0]))
        byParam.set(normChange(parts[0]), { param: parts[0], to: parts[2] });
    }
  }
  return Array.from(byParam.values()).slice(-12);
};
/** Bloco repetido: mesmo parâmetro normalizado e mesmo Para já aplicado. Degrau novo passa. */
const isRepeatedBlock = (block: string[], l: Labels, applied: AppliedChange[]): boolean => {
  if (!applied.length) return false;
  const param = block[0]?.trim().slice(l.adjust.length + 1).trim() ?? "";
  const to = (block[1] ?? "").match(/(?:→|->)\s*[^:]+:\s*(.+?)\s*$/)?.[1] ?? "";
  return applied.some((x) => normChange(x.param) === normChange(param) && normChange(x.to) === normChange(to));
};
/** Lista explícita de já aplicados para o pedido: vale acima da foto guardada (valor antigo). */
const appliedContext = (s: OptSession): string => {
  const applied = appliedChanges(s);
  return applied.length
    ? `Already applied by the user (CURRENT values, they override the saved screenshots, which still show the old values): ${applied.map((x) => `${x.param} = ${x.to}`).join("; ")}. NEVER suggest any of these same changes again; a further change to the same parameter is allowed only as a NEW step starting from the applied value, with relevant expected gain. `
    : "";
};

/** Parâmetros já alterados nas rodadas anteriores (anti-volta entre fases). Lê o formato em blocos
 * ("Ajustar: X" / "Adjust: X") e o antigo com "|" das sessões já guardadas. */
export const changedParams = (s: OptSession): string[] => {
  const names = new Set<string>();
  for (const run of [...s.config, ...s.perf]) {
    for (const line of run.reply.split("\n")) {
      if (/^\s*(Se sobrar|Se faltar|If spare|If short|Si sobran|Si faltan)/i.test(line)) continue; // dica opcional não vira trava
      const block = line.match(/^\s*(?:Ajustar|Adjust)\s*:\s*(.+?)\s*$/i);
      if (block && block[1]) { names.add(block[1]); continue; }
      const parts = line.split("|");
      if (parts.length >= 3 && parts[0].trim() && !/^(FPS|TDP|Proton)$/i.test(parts[0].trim())) names.add(parts[0].trim());
    }
  }
  return Array.from(names).slice(0, 12);
};
const antiFlip = (s: OptSession): string => {
  const names = changedParams(s);
  return names.length
    ? `Anti-flip rule: these parameters were already changed in earlier rounds (${names.join(", ")}); do NOT revert or re-raise any of them unless the measurement below proves real headroom or a dominant bottleneck/temperature problem. `
    : "";
};

/** Pedido de melhoria gráfica: só a pedido do usuário, folga como orçamento, no máximo 2 itens. */
export const qualityRequest = (game: string, dev: string, a: Answers, m: Measure, headroom: number, session: string, l: ChangeLabels): string =>
  `[Graphics improvement request, explicitly asked by the user because the game already meets its target. Game: ${game}. Device: ${dev}. `
  + `Setup: render resolution ${a.res}, TARGET FPS ${a.fps}, priority ${PRIORITY[a.prio]}. ` + fgAccount(a, m) + fgBaseRule(a, m) + stabilityAccount(a, m) + promiseRule + `Measured headroom budget: about ${headroom}% FPS above the target; spend at most that budget and keep the 1% low at or above the target. `
  + (session ? `${session}` : "The attached screenshots are the saved settings screens: use them ONLY to know which options exist and their current values. ")
  + `Measured on this device just now, playing ${m.secs} s (aggregates only, no raw log):\n${m.text}\n`
  + "Suggest ONLY 1 or 2 improvements with the highest visual impact that fit the headroom budget. Never list an option that stays the same, and never lower anything in this request. "
  + "Reply ONLY in this plain format, in the reply language, no introduction or generic warnings:\n"
  + "<one short line: the headroom found and what it allows>\n"
  + `<at most 2 blocks, one per improved option, exactly as:\n${changeBlock(l, "before", "reason, short, visual impact")}\nuse the on-screen names from the screenshots>]`;

/** Pedido da sessão de gargalo: a foto guardada serve só para a IA saber as opções a alterar. */
export const bottleneckRequest = (game: string, dev: string, symptom: string, a: Answers, m: Measure, session: string, l: Labels, db = "", detail = ""): string => {
  return `[Bottleneck request. Game: ${game}. Device: ${dev}. Reported problem: ${symptom}. `
    + `Setup: render resolution ${a.res}, TARGET FPS ${a.fps}, upscaler ${a.up}, priority ${PRIORITY[a.prio]}. ` + fgAccount(a, m) + fgBaseRule(a, m) + stabilityAccount(a, m) + promiseRule + weightRule(a, m) + detailRule(detail)
    // Log antes do histórico da sessão: crítico primeiro, para o corte de tamanho nunca comer a medição.
    + `Measured on this device just now, playing ${m.secs} s (initial loading/shader window already discarded; aggregates only, no raw log):\n${m.text}\n`
    + (session ? `${session}` : "The attached screenshots are the game's settings screens: use them ONLY to know which options exist and their current values. ")
    + "Use the plugin's Findings and the Dominant bottleneck line; never contradict them. List a change as mandatory ONLY if its expected gain is relevant (about 5% or more FPS) or it fixes the dominant bottleneck or temperature; if no bottleneck was found, say so and offer only optional improvements, clearly marked optional. Temperature rule: 90-94 C with stable FPS is acceptable; cooling down by lowering a setting or TDP is OPTIONAL only, never mandatory. 95 C or more, or FPS falling from heat (throttling), must be reduced. "
    + "Reply ONLY in this plain format, in the reply language, no introduction or generic warnings:\n"
    + "<one short line: the dominant bottleneck and what the measurement shows>\n"
    + `<one block per changed option, exactly as:\n${changeBlock(l, "before", "reason, short, tied to the measurement")}\nuse the on-screen names from the screenshots; never list an option that stays the same; if none must change, write only that nothing must change>\n`
    + `"${l.spare}:" <one optional tip>\n"${l.short}:" <one optional tip>\n` + tipRule(a, l, m)
    + "FPS: <limit>\nTDP: <watts for the current power state> (if plugged in, add the on-battery value)\n"
    + `Add one 'Proton: ...' line only if something should change.${db ? ` ${db}` : ""}]`;
};
