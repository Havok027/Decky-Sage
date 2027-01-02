const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "..", "src", "optimizeData.ts"), "utf8");
const mod = { exports: {} };
new Function("module", "exports", ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(mod, mod.exports);
const { settingsRequest, shotMeta } = mod.exports;
const l = { changes: "Só mudanças", full: "Lista completa", none: "Nada", spare: "Se sobrar FPS", short: "Se faltar FPS", log: "Log", noLog: "Sem log", reading: "Leitura", adjust: "Ajustar", from: "De", to: "Para", why: "Por quê" };
const a = { res: "800p", fps: 60, fg: "none", fsr: false, up: "none", prio: "qual" };

test("pedido leva a prioridade, o formato e a medição quando existe", () => {
  const without = settingsRequest("Valheim", "Legion Go", a, false, null, l);
  assert.ok(without.startsWith("[Settings request."));
  assert.match(without, /visual quality/);
  assert.match(without, /No performance measurement/);
  assert.match(without, /Se sobrar FPS/);
  assert.match(settingsRequest("Valheim", "Legion Go", a, true, { at: 0, secs: 300, text: "FPS: avg 71" }, l), /FPS: avg 71/);
  assert.match(without, /Lista completa/);
  assert.match(without, /Sem log/);
  assert.match(settingsRequest("V", "L", a, false, { at: 0, secs: 20, text: "FPS (MangoHud log): avg 71, 1% low 50, x" }, l), /FPS 71 · 1% low 50/);
  assert.match(settingsRequest("Valheim", "Legion Go", a, true, null, l), /ONLY those whose value must change/);
});

test("o botão se afasta do que já está no canto", () => {
  const { shiftFor } = mod.exports;
  const btn = { left: 100, right: 200, top: 48, bottom: 88 };
  const badge = { left: 150, right: 250, top: 40, bottom: 100 };
  assert.strictEqual(shiftFor(btn, badge, false), 60); // topo: desce
  assert.strictEqual(shiftFor(btn, badge, true), 56); // embaixo: sobe
  assert.strictEqual(shiftFor(btn, { left: 300, right: 400, top: 40, bottom: 100 }, false), 0);
});

test("formato em blocos Ajustar/De → Para/Por quê e metadados das capturas", () => {
  const out = settingsRequest("Valheim", "Legion Go", a, true, { at: 0, secs: 300, text: "FPS (MangoHud log): avg 71, 1% low 50, 0.1% low 40\n- Dominant bottleneck: GPU (avg load 99%)" }, l);
  assert.match(out, /"Ajustar: <parameter>"\n"De: <before> → Para: <after>"\n"Por quê: <reason/);
  assert.doesNotMatch(out, /parameter \| before/);
  const meta = shotMeta(4, { at: 0, secs: 300, text: "FPS (MangoHud log): avg 71, 1% low 50, 0.1% low 40\n- Dominant bottleneck: GPU (avg load 99%)" });
  assert.match(meta, /Screenshot 1 of 4: settings screen; measured FPS avg 71/);
  assert.match(meta, /Screenshot 4 of 4/);
  assert.match(meta, /dominant bottleneck: GPU/);
  assert.strictEqual(shotMeta(0, null), "");
  assert.strictEqual(shotMeta(9, null).trim().split("\n").length, 4); // teto de 4
});

test("sessão por jogo guarda foto e histórico; reiniciar apaga; mudança de alvo trava", () => {
  const store = {};
  global.localStorage = {
    getItem: (k) => store[k] ?? null,
    setItem: (k, v) => { store[k] = v; },
  };
  const { loadSession, saveSession, clearSession, sessionMismatch, compareMeasures, sessionContext, bottleneckRequest } = mod.exports;
  const run = { at: 1, asked: "q", reply: "Sombras | Alto | Médio | GPU saturada", measure: { at: 1, secs: 60, text: "FPS (MangoHud log): avg 50, 1% low 40, 0.1% low 30\nCPU temp C: avg 80.0 / min 70.0 / max 90.0\nGPU temp C: avg 75.0 / min 70.0 / max 85.0\n- Dominant bottleneck: GPU (avg load 99%)" } };
  saveSession("100", { at: 1, answers: a, thumbs: ["data:x"], config: [run], perf: [] });
  const s = loadSession("100");
  assert.deepStrictEqual(s.thumbs, ["data:x"]);
  assert.strictEqual(s.config[0].reply, run.reply);
  assert.strictEqual(loadSession("200"), null);
  assert.strictEqual(sessionMismatch(s, a), false);
  assert.strictEqual(sessionMismatch(s, { ...a, fps: 30 }), true);
  assert.strictEqual(sessionMismatch(s, { ...a, res: "720p" }), true);
  assert.strictEqual(sessionMismatch(s, { ...a, prio: "bat" }), true);
  const after = { at: 2, secs: 60, text: "FPS (MangoHud log): avg 60, 1% low 48, 0.1% low 35\nCPU temp C: avg 78.0 / min 70.0 / max 88.0\nGPU temp C: avg 72.0 / min 70.0 / max 80.0\n- Dominant bottleneck: none" };
  const cmp = compareMeasures(run.measure, after);
  assert.match(cmp, /FPS avg 50 -> 60 \(\+10\)/);
  assert.match(cmp, /GPU temp 75 C -> 72 C \(-3\)/);
  assert.match(cmp, /Dominant bottleneck: GPU \(avg load 99%\) -> none/);
  const ctx = sessionContext(s, "config", true, cmp, l);
  assert.match(ctx, /changed ONLY what was asked/);
  assert.match(ctx, /Sombras \| Alto \| Médio/);
  const req = settingsRequest("Valheim", "Legion Go", a, true, after, l, ctx);
  assert.doesNotMatch(req, /Ignore settings recommended earlier/);
  const perf = bottleneckRequest("Valheim", "Legion Go", "low FPS", a, after, sessionContext({ ...s, perf: [run] }, "perf", true, cmp, l), l);
  assert.match(perf, /^\[Bottleneck request\./);
  assert.match(perf, /"Ajustar: <parameter>"/);
  assert.doesNotMatch(perf, /parameter \| before/);
  assert.match(perf, /current settings screens of this game session/);
  clearSession("100");
  assert.strictEqual(loadSession("100"), null);
});

test("veredito do plugin: meta, tolerância, folga, calor e gargalo", () => {
  const { verdictMeasure, smallGain, changedParams, qualityRequest, MAX_ROUNDS } = mod.exports;
  const m = (avg, low, cpu = 80, gpu = 75, dom = "none found") => ({ at: 1, secs: 60,
    text: `FPS (MangoHud log): avg ${avg}, 1% low ${low}, 0.1% low 30\nCPU temp C: avg ${cpu}.0\nGPU temp C: avg ${gpu}.0\n- Dominant bottleneck: ${dom}` });
  assert.strictEqual(verdictMeasure(m(62, 55), 60).kind, "met");
  assert.strictEqual(verdictMeasure(m(62, 55, 80, 75, "GPU (avg load 99%)"), 60).kind, "met"); // carga com meta batida não bloqueia
  assert.strictEqual(verdictMeasure(m(58, 50), 60).kind, "tolerance");
  assert.strictEqual(verdictMeasure(m(75, 65), 60).kind, "headroom");
  assert.strictEqual(verdictMeasure(m(75, 65), 60).headroom, 25);
  assert.strictEqual(verdictMeasure(m(62, 55, 95), 60).kind, "below"); // 95 C bloqueia
  const warn = verdictMeasure(m(60, 55, 90, 88), 60); // exemplo: alvo 60, 90 C e 60 FPS estáveis
  assert.strictEqual(warn.kind, "met"); // conclui aceitável, sem bloquear
  assert.strictEqual(warn.heatWarn, true);
  assert.strictEqual(warn.temp, 90);
  assert.strictEqual(verdictMeasure(m(75, 65, 92), 60).kind, "met"); // folga de FPS sem folga térmica: sem Melhorar gráfico
  assert.strictEqual(verdictMeasure(m(60, 55, 92, 90, "thermal (hot and FPS falling: throttling)"), 60).kind, "below"); // throttling bloqueia
  assert.strictEqual(verdictMeasure(m(62, 55, 80, 75, "VRAM (avg 95% used)"), 60).kind, "below");
  assert.strictEqual(verdictMeasure(m(40, 30), 60).kind, "below");
  assert.strictEqual(verdictMeasure(null, 60).kind, "unknown");
  assert.strictEqual(MAX_ROUNDS, 3);
  assert.strictEqual(smallGain(m(50, 40), m(51, 41)), true);
  assert.strictEqual(smallGain(m(50, 40), m(55, 44)), false);
  const s = { config: [{ reply: "Sombras | Alto | Médio | GPU\nTexturas | Alto | Alto | manter" }], perf: [{ reply: "Ajustar: Reflexos\nDe: Alto → Para: Baixo\nPor quê: gargalo\n\nAdjust: Fog\nFrom: High → To: Low\nWhy: headroom" }] };
  assert.deepStrictEqual(changedParams(s), ["Sombras", "Texturas", "Reflexos", "Fog"]); // formato antigo e novo
  const q = qualityRequest("Valheim", "Legion Go", a, m(75, 65), 25, "", l);
  assert.match(q, /headroom budget: about 25%/);
  assert.match(q, /at most 2 blocks/);
  assert.match(q, /"Ajustar: <parameter>"/);
  const req = settingsRequest("Valheim", "Legion Go", a, true, m(50, 40, 80, 75, "GPU (avg load 99%)"), l);
  assert.doesNotMatch(req, /with FPS headroom, raise options/);
  assert.match(req, /mandatory ONLY if its expected gain is relevant/);
  assert.match(req, /90-94 C with stable FPS is acceptable/);
});

test("notificação da resposta dispara antes do return (regressão: toast inalcançável)", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "src", "useChat.ts"), "utf8");
  const notice = src.indexOf("if (r.notice) notify(r.notice);");
  const toast = src.indexOf("if (!anyPanelVisible())");
  const ret = src.indexOf("return replyText");
  assert.ok(notice > 0 && toast > notice && ret > toast, "toast precisa vir antes do return da resposta");
});

test("FG externo: conta pronta, nunca FG nativo, veredito pelo total final", () => {
  const { fgAccount, verdictMeasure, settingsRequest, cleanOptReply, sessionMismatch } = mod.exports;
  const m = { at: 1, secs: 60, text: "FPS (MangoHud log): avg 22, 1% low 17, 0.1% low 12\nCPU temp C: avg 82.0\nGPU temp C: avg 80.0\n- Dominant bottleneck: none found" };
  const ext = { ...a, fg: "external", fgTotal: 56 };
  const acc = fgAccount(ext, m);
  assert.match(acc, /EXTERNAL/);
  assert.match(acc, /NEVER suggest enabling the game's own frame generation/);
  assert.match(acc, /base measured 22 fps, final total reported by the user 56 fps, target 60 fps/);
  assert.match(acc, /never judge a minimum base/);
  const req = settingsRequest("Miles Morales", "Legion Go S", ext, true, m, l);
  assert.match(req, /Never promise the target FPS unless the plugin-computed account/);
  assert.match(req, /highest visual impact/); // prioridade qualidade visual nas dicas
  assert.match(req, /At most ONE tip/);
  // veredito: 56/60 com low estimado 43 -> tolerância (média >=57? 56 <57) = below; sem total = unknown
  assert.strictEqual(verdictMeasure(m, 60, ext).kind, "below");
  assert.strictEqual(verdictMeasure(m, 60, ext).avg, 56);
  assert.strictEqual(verdictMeasure(m, 60, { ...ext, fgTotal: 0 }).kind, "unknown");
  assert.strictEqual(verdictMeasure(m, 60, { ...ext, fgTotal: 62 }).kind, "tolerance");
  // base 23 sem FG: não sugerir FG (abaixo de 30) nem prometer 60 dobrando
  const low = fgAccount(a, { ...m, text: m.text.replace("avg 22", "avg 23") });
  assert.match(low, /do NOT suggest enabling frame generation/);
  // trocar fonte do FG força reiniciar captura
  assert.strictEqual(sessionMismatch({ answers: a }, ext), true);
  // limpeza: bloco de ligar FG nativo cortado, ajuste fora do bloco cortado, 1 dica de cada
  const dirty = ["Só mudanças", "Log: FPS 22", "", "FPS: 60", "TDP: 30W", "",
    "Ajustar: GERAÇÃO DE QUADROS", "De: DESL. → Para: LIG.", "Por quê: dobrar", "",
    "Ajustar: Sombras", "De: Alta → Para: Média", "Por quê: GPU", "",
    "Reduzir QUALIDADE DAS SOMBRAS para BAIXA",
    "Se sobrar FPS: subir texturas; subir reflexos",
    "Se sobrar FPS: outra dica",
    "Se faltar FPS: baixar sombras um degrau",
    "Proton: GE-Proton"].join("\n");
  const clean = cleanOptReply(dirty, l, "external");
  assert.doesNotMatch(clean, /GERAÇÃO DE QUADROS/);
  assert.match(clean, /Ajustar: Sombras/);
  assert.doesNotMatch(clean, /Reduzir QUALIDADE/);
  assert.strictEqual(clean.split("Se sobrar FPS").length - 1, 1);
  assert.match(clean, /Se sobrar FPS: subir texturas$/m);
  assert.match(clean, /Se faltar FPS: baixar sombras/);
  assert.match(clean, /Proton: GE-Proton/);
});

test("migração do fg antigo na sessão guardada", () => {
  const { loadSession, saveSession } = mod.exports;
  saveSession("300", { at: 1, answers: { ...a, fg: true }, thumbs: ["data:x"], config: [], perf: [] });
  assert.strictEqual(loadSession("300").answers.fg, "native");
  saveSession("301", { at: 1, answers: { ...a, fg: false }, thumbs: ["data:x"], config: [], perf: [] });
  assert.strictEqual(loadSession("301").answers.fg, "none");
});

test("via MAKO o log já é o FPS final: julga direto, sem dobrar nem exigir total", () => {
  const { fgAccount, verdictMeasure } = mod.exports;
  const mk = (avg, low) => ({ at: 1, secs: 60, mako: true,
    text: `FPS (MangoHud log): avg ${avg}, 1% low ${low}, 0.1% low 40\nCPU temp C: avg 82.0\nGPU temp C: avg 80.0\n- Dominant bottleneck: none found` });
  const ext = { ...a, fg: "external", fgTotal: 0 };
  // log 56, meta 60: julgado direto pelo log (não unknown, não dobra para 112);
  // 56 fica abaixo da tolerância vigente (95% de 60 = 57), como qualquer log comum
  const v = verdictMeasure(mk(56, 50), 60, ext);
  assert.strictEqual(v.kind, "below");
  assert.strictEqual(verdictMeasure(mk(58, 50), 60, ext).kind, "tolerance");
  assert.strictEqual(v.avg, 56);
  assert.strictEqual(v.low1, 50);
  // log 70, meta 60: folga pelo log
  const h = verdictMeasure(mk(70, 62), 60, ext);
  assert.strictEqual(h.kind, "headroom");
  assert.strictEqual(h.headroom, 17);
  // conta para a IA: final no log, base desconhecida, nunca FG nativo
  const acc = fgAccount(ext, mk(56, 50));
  assert.match(acc, /FINAL displayed frames/);
  assert.match(acc, /final FPS measured 56 fps, target 60 fps/);
  assert.match(acc, /never double it/);
  assert.match(acc, /NEVER suggest enabling the game's own frame generation/);
  // FG Não/Nativo via MAKO: log final exibido, sem dobrar
  assert.match(fgAccount({ ...a, fg: "native" }, mk(56, 50)), /FINAL displayed frames/);
  assert.doesNotMatch(fgAccount({ ...a, fg: "native" }, mk(56, 50)), /doubling gives/);
  assert.match(fgAccount(a, mk(56, 50)), /FINAL displayed frames/);
  // fora do MAKO com externo: sem total = unknown, com total usa o total (0.4.36)
  const base = { ...mk(22, 17), mako: false };
  assert.strictEqual(verdictMeasure(base, 60, ext).kind, "unknown");
  assert.strictEqual(verdictMeasure(base, 60, { ...ext, fgTotal: 62 }).avg, 62);
  // medição antiga sem marca não vira final retroativamente
  const old = { at: 1, secs: 60, text: mk(56, 50).text };
  assert.strictEqual(verdictMeasure(old, 60, ext).kind, "unknown");
});


test("60/42 conclui só em Qualidade visual; repetido cortado, degrau novo mantido", () => {
  const { verdictMeasure, appliedChanges, cleanOptReply, hasAdjustBlock, sessionContext, settingsRequest } = mod.exports;
  const m = (avg, low) => ({ at: 1, secs: 60,
    text: `FPS (MangoHud log): avg ${avg}, 1% low ${low}, 0.1% low 30\nCPU temp C: avg 80.0\nGPU temp C: avg 75.0\n- Dominant bottleneck: none found` });
  // caso real: 60/42 bem jogável em Qualidade visual (prio qual) conclui; outras prioridades não
  assert.strictEqual(verdictMeasure(m(60, 42), 60, { ...a, prio: "qual" }).kind, "tolerance");
  assert.strictEqual(verdictMeasure(m(60, 42), 60, { ...a, prio: "bal" }).kind, "below");
  assert.strictEqual(verdictMeasure(m(60, 42), 60, { ...a, prio: "perf" }).kind, "below");
  assert.strictEqual(verdictMeasure(m(60, 42), 60, { ...a, prio: "bat" }).kind, "below");
  assert.strictEqual(verdictMeasure(m(60, 41), 60, { ...a, prio: "qual" }).kind, "below"); // abaixo de 70%
  assert.strictEqual(verdictMeasure(m(57, 42), 60, { ...a, prio: "qual" }).kind, "below"); // média fora da meta
  assert.strictEqual(verdictMeasure(m(58, 50), 60, { ...a, prio: "bal" }).kind, "tolerance"); // tolerância antiga intacta
  // já aplicado: bloco + formato antigo, dica não entra, mais recente vence
  const s = { at: 1, answers: a, thumbs: ["data:x"], perf: [],
    config: [{ at: 1, asked: "q", measure: m(50, 40), reply: [
      "Ajustar: Qualidade das sombras", "De: [Alta] → Para: [Média]", "Por quê: GPU", "",
      "Ajustar: Pontos de luz ativos", "De: [Alta] (40) → Para: [Média] (20)", "Por quê: iluminação", "",
      "Se faltar FPS: baixar Reflexos para Baixo"].join("\n") },
    { at: 2, asked: "q", measure: m(55, 40), reply: "Reflexos | Alto | Médio | gargalo" }] };
  assert.deepStrictEqual(appliedChanges(s), [
    { param: "Qualidade das sombras", to: "[Média]" },
    { param: "Pontos de luz ativos", to: "[Média] (20)" },
    { param: "Reflexos", to: "Médio" }]);
  // contexto: já aplicado acima da foto, proibido repetir
  const ctx = sessionContext(s, "config", true, "", l);
  assert.match(ctx, /Already applied by the user \(CURRENT values, they override the saved screenshots/);
  assert.match(ctx, /Qualidade das sombras = \[Média\]/);
  assert.match(ctx, /NEVER suggest any of these same changes again/);
  // resposta repetida do caso real é cortada; degrau novo (Média -> Baixa) fica
  const reply = ["Só mudanças", "",
    "Ajustar: Qualidade das sombras", "De: [Alta] → Para: [Média]", "Por quê: alinhar", "",
    "Ajustar: Pontos de luz ativos", "De: [Alta] (40) → Para: [Média] (20)", "Por quê: prévio", "",
    "Ajustar: Qualidade das sombras", "De: [Média] → Para: [Baixa]", "Por quê: estabilidade", "",
    "Se sobrar FPS: subir Distância de renderização", "Se faltar FPS: baixar Limite de resolução 3D"].join("\n");
  const clean = cleanOptReply(reply, l, "none", s);
  assert.strictEqual(clean.split("Ajustar: Qualidade das sombras").length - 1, 1);
  assert.match(clean, /De: \[Média\] → Para: \[Baixa\]/);
  assert.doesNotMatch(clean, /Pontos de luz ativos/);
  // só repetição: nenhum bloco sobra (useChat conclui sem ajuste novo)
  const onlyRepeat = cleanOptReply(reply.split("\n").slice(0, 9).join("\n"), l, "none", s);
  assert.strictEqual(hasAdjustBlock(onlyRepeat, l), false);
  // conta de estabilidade para quem ainda chama a IA (Equilibrado 60/42)
  const req = settingsRequest("Jogo", "Legion Go", { ...a, prio: "bal" }, true, m(60, 42), l);
  assert.match(req, /problem is stability\/drops, NOT the average/);
  assert.match(req, /do NOT claim the target was met with stability/);
});

test("gamescope sem log (mod dxgi): FPS final julga direto, sem total nem dobrar", () => {
  const { fgAccount, verdictMeasure, measureIsFinal } = mod.exports;
  const text = "FPS (gamescope final displayed frames): avg 60, 1% low 42, 0.1% low 30\nCPU temp C: avg 80.0\nGPU temp C: avg 75.0\n- Dominant bottleneck: none found";
  assert.strictEqual(measureIsFinal(text), true);
  assert.strictEqual(measureIsFinal("FPS (MangoHud log): avg 60"), false);
  const m = { at: 1, secs: 60, text, final: true };
  const ext = { ...a, fg: "external", fgTotal: 0 }; // sem total informado: o final já vem medido
  assert.strictEqual(verdictMeasure(m, 60, ext).kind, "tolerance"); // qual 60/42, como via MAKO
  const acc = fgAccount(ext, m);
  assert.match(acc, /FINAL displayed frames/);
  assert.match(acc, /final FPS measured 60 fps/);
  assert.match(acc, /NEVER suggest enabling the game's own frame generation/);
  assert.doesNotMatch(acc, /base in log/);
});

test("peso dos ajustes: troca paga passa, subida sem pagamento corta (47/60, GPU 99%, VRAM 35%)", () => {
  const { cleanOptReply, weightRule, blockDirection } = mod.exports;
  const text = "FPS (gamescope final displayed frames): avg 47, 1% low 24, 0.1% low 15\nGPU load %: avg 99.0\nVRAM used %: avg 35.0\nCPU temp C: avg 80.0\nGPU temp C: avg 76.0\n- Dominant bottleneck: GPU (avg load 99%)";
  const m = { at: 1, secs: 60, text, final: true };
  const ctx = { target: 60, measure: m };
  assert.match(weightRule(a, m), /47 fps average against the 60 fps target, GPU load 99%, VRAM 35% used/);
  assert.match(weightRule(a, m), /ONLY as a trade/);
  assert.strictEqual(blockDirection(["Ajustar: X", "De: Média → Para: Alta", "Por quê: y"], l), 1);
  assert.strictEqual(blockDirection(["Ajustar: X", "De: Anisotrópica 2x → Para: Anisotrópica 8x", "Por quê: y"], l), 1);
  assert.strictEqual(blockDirection(["Ajustar: X", "De: Média → Para: Baixa", "Por quê: y"], l), -1);
  const base = ["Só mudanças", "",
    "Ajustar: QUALIDADE DAS TEXTURAS", "De: Média → Para: Alta", "Por quê: VRAM 35% usada, sobra memória.", "",
    "Ajustar: DENSIDADE DA MULTIDÃO", "De: Média → Para: Baixa", "Por quê: alivia a GPU em 99%.", ""];
  // filtragem 8x com motivo genérico, sem citar pagamento: cortada mesmo havendo redução
  const unpaid = cleanOptReply([...base,
    "Ajustar: FILTRAGEM DE TEXTURAS", "De: Anisotrópica 2x → Para: Anisotrópica 8x", "Por quê: impacto insignificante na GPU.", "",
    "Se sobrar FPS: Aumente a Filtragem para 16x.", "Se faltar FPS: Reduza a resolução."].join("\n"), l, "none", null, ctx);
  assert.match(unpaid, /QUALIDADE DAS TEXTURAS/); // textura paga com VRAM folgada fica
  assert.doesNotMatch(unpaid, /FILTRAGEM/);
  assert.match(unpaid, /DENSIDADE DA MULTIDÃO/);
  assert.match(unpaid, /Se sobrar FPS: —/); // sem folga real, sem dica de subida
  // filtragem paga pela multidão, dito no motivo: troca válida passa inteira
  const paid = cleanOptReply([...base,
    "Ajustar: FILTRAGEM DE TEXTURAS", "De: Anisotrópica 2x → Para: Anisotrópica 8x", "Por quê: troca paga pela redução da densidade da multidão; GPU em 99% não sobe sem pagamento.", "",
    "Se sobrar FPS: —", "Se faltar FPS: Reduza a resolução."].join("\n"), l, "none", null, ctx);
  assert.match(paid, /FILTRAGEM DE TEXTURAS/);
  // acima da meta, subida normal não é cortada
  const above = { target: 60, measure: { ...m, text: text.replace("avg 47", "avg 71") } };
  assert.match(cleanOptReply([...base,
    "Ajustar: FILTRAGEM DE TEXTURAS", "De: Anisotrópica 2x → Para: Anisotrópica 8x", "Por quê: nitidez."].join("\n"), l, "none", null, above), /FILTRAGEM/);
});

test("prioridades: Qualidade low 70%, demais 80%; se sobrar só com folga real", () => {
  const { verdictMeasure, cleanOptReply } = mod.exports;
  const m = (avg, low) => ({ at: 1, secs: 300, final: true,
    text: `FPS (gamescope final displayed frames): avg ${avg}, 1% low ${low}, 0.1% low 30\nCPU temp C: avg 80.0\nGPU temp C: avg 76.0\n- Dominant bottleneck: none found` });
  assert.strictEqual(verdictMeasure(m(60, 42), 60, { ...a, prio: "qual" }).kind, "tolerance");
  for (const prio of ["perf", "bal", "bat"])
    assert.strictEqual(verdictMeasure(m(60, 42), 60, { ...a, prio }).kind, "below", prio);
  assert.strictEqual(verdictMeasure(m(60, 60), 60, { ...a, prio: "qual" }).kind, "met"); // low novo do framegen
  const reply = "Se sobrar FPS: Aumente os detalhes para média.\nSe faltar FPS: Reduza a profundidade de campo.";
  const noSpare = cleanOptReply(reply, l, "external", null, { target: 60, measure: m(60, 34) });
  assert.match(noSpare, /Se sobrar FPS: —/); // média na meta sem low não é folga
  const spare = cleanOptReply(reply, l, "external", null, { target: 60, measure: m(75, 65) });
  assert.match(spare, /Aumente os detalhes/);
});

test("trava nada-a-mudar: abaixo da tolerância pede de novo e avisa", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "src", "useChat.ts"), "utf8");
  assert.match(src, /mustChange: verdictMeasure\(measured, a\.fps, a\)\.kind === "below"/);
  assert.match(src, /mustChange: !!measured && verdictMeasure\(measured, a\.fps, a\)\.kind === "below"/);
  assert.match(src, /retryExtra\(out\.extra \?\? "", replyText\)/);
  assert.match(src, /sessNoProposal/);
});

test("reenvio longo: ordem de correção e log sobrevivem ao corte de 8000", () => {
  const { retryExtra, bottleneckRequest } = mod.exports;
  const m = { at: 1, secs: 300, final: true,
    text: "FPS (gamescope final displayed frames): avg 47, 1% low 24, 0.1% low 18\nGPU load %: avg 99\n- Dominant bottleneck: GPU (avg load 99%)" };
  const session = "Saved session filler. ".repeat(600); // histórico gigante empurrava log/formato para fora do corte
  const flows = [
    settingsRequest("Miles Morales", "Legion Go S", { ...a, fg: "external", fsr: true }, true, m, l, session),
    bottleneckRequest("Miles Morales", "Legion Go S", "low FPS", { ...a, fg: "external", fsr: true }, m, session, l),
  ];
  for (const extra of flows) {
    assert.ok(extra.length > 8000, "pedido precisa passar do corte para o teste valer");
    assert.ok(extra.indexOf("avg 47") < extra.indexOf("Saved session filler"), "log antes da sessão");
    assert.ok(extra.indexOf("avg 47") < 8000, "log dentro do corte");
    const again = retryExtra(extra, "Nada a mudar: mantenha como está.");
    assert.ok(again.startsWith("[Correction retry."), "ordem no começo, não no fim");
    assert.match(again.slice(0, 8000), /previous reply proposed NO change \("Nada a mudar/);
    assert.match(again.slice(0, 8000), /avg 47/); // log presente após o corte simples
    assert.match(again, /"Ajustar: <parameter>"/); // formato segue no pedido (backend guarda o fim)
  }
});

test("0.4.46 detalhe extra: regra só do envio, vazio não muda nada", () => {
  const { detailRule, bottleneckRequest } = mod.exports;
  assert.strictEqual(detailRule(""), "");
  assert.strictEqual(detailRule("   "), "");
  const rule = detailRule("manter sombra no alto");
  assert.match(rule, /THIS request only/);
  assert.match(rule, /manter sombra no alto/);
  assert.match(rule, /do NOT lower that option; compensate/);
  assert.match(rule, /costs in FPS/);
  assert.match(detailRule("usar TSR em vez de FSR"), /weigh weight and quality/);
  const m = { at: 1, secs: 60, final: true, text: "FPS (gamescope final displayed frames): avg 47, 1% low 24, 0.1% low 18" };
  assert.match(settingsRequest("Jogo", "Dev", a, true, m, l, "", "manter sombra no alto"), /manter sombra no alto/);
  assert.match(bottleneckRequest("Jogo", "Dev", "low FPS", a, m, "", l, "", "usar TSR"), /usar TSR/);
  assert.doesNotMatch(settingsRequest("Jogo", "Dev", a, true, m, l), /extra detail/);
});

test("0.4.46 fechar e reabrir o jogo expira print e log, histórico fica", () => {
  const store = {};
  global.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
  const { loadSession, saveSession, expireSession, loadMeasure, saveMeasure } = mod.exports;
  const run = { at: 1, asked: "q", reply: "Ajustar: Sombras", measure: null };
  saveSession("700", { at: 1, answers: a, thumbs: ["data:image/jpeg;base64,x"], config: [run], perf: [run],
    phase: "done", rounds: { target: 2, quality: 1 }, done: { at: 2, kind: "met", headroom: 10, measure: { at: 2, secs: 60, text: "avg 60" } } });
  saveMeasure("700", { at: 2, secs: 60, text: "avg 60, 1% low 50" });
  assert.strictEqual(expireSession("700"), true);
  const s = loadSession("700"); // sem print a sessão continua carregando
  assert.deepStrictEqual(s.thumbs, []);
  assert.strictEqual(s.config.length, 1);
  assert.strictEqual(s.perf.length, 1);
  assert.strictEqual(s.phase, "done");
  assert.strictEqual(s.rounds.target, 2);
  assert.strictEqual(s.done.kind, "met");
  assert.strictEqual(loadMeasure("700"), null);
  assert.strictEqual(expireSession("700"), false);
});

test("0.4.46 erro da IA reenvia print e log salvos, sem pedir de novo", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "src", "useChat.ts"), "utf8");
  assert.match(src, /RETRYABLE = \["EXHAUSTED", "QUOTA", "MODEL", "BUSY", "TIMEOUT", "NET", "ERR", "EMPTY"\]/);
  assert.match(src, /out\.opt && r\.error && RETRYABLE\.includes\(r\.error\)/);
  assert.match(src, /failed = \{ out, keepDraft, appid:/);
  assert.match(src, /export const retryFailed/);
  assert.match(src, /opt: true, appid/);
  assert.match(src, /expirePending\(liveApp\)/);
  const chat = fs.readFileSync(path.join(__dirname, "..", "src", "ChatList.tsx"), "utf8");
  assert.match(chat, /retryFailed/);
  assert.match(chat, /retryHint/);
});

test("resultado da medição em uma linha para o chat", () => {
  const { measureResultLine } = mod.exports;
  const text = "FPS (gamescope final displayed frames): avg 59, 1% low 43, 0.1% low 30\nGPU load %: avg 97.2 / min 90 / max 99\nGPU temp C: avg 76.0 / min 70 / max 80\n- Dominant bottleneck: GPU (avg load 97%)";
  assert.strictEqual(measureResultLine(text, "gargalo"), "FPS 59 · 1% low 43 · GPU 97% · 76 °C · gargalo: GPU");
  assert.strictEqual(measureResultLine("sem fps", "gargalo"), "");
});

test("0.4.49 base estimada: veredito, linha e regra FG", () => {
  const { verdictMeasure, measureResultLine, fgBaseRule } = mod.exports;
  const text = "FPS (gamescope final displayed frames): avg 60, 1% low 58, 0.1% low 50, estimated real base ~38 fps (frametime pattern, estimate only)\n- Dominant bottleneck: GPU (avg load 88%)";
  const m = { at: 0, secs: 60, text, final: true };
  const a = { res: "1200p", fps: 60, prio: "qual", fg: "external", fsr: true, up: "fsr" };
  assert.strictEqual(verdictMeasure(m, 60, a).kind, "below"); // meta final com base 38 nao conclui calado
  assert.match(measureResultLine(text, "gargalo"), /FPS 60 · base ~38 · 1% low 58/);
  assert.match(fgBaseRule(a, m), /below the 40 fps base/);
  assert.match(fgBaseRule(a, m), /40 fps native target with VRR/);
  const ok = { ...m, text: text.replace("~38", "~42") };
  assert.strictEqual(verdictMeasure(ok, 60, a).kind, "met");
  assert.match(fgBaseRule(a, ok), /KEEPING/);
});
