const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "..", "src", "optimizeData.ts"), "utf8");
const mod = { exports: {} };
new Function("module", "exports", ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(mod, mod.exports);
const { settingsRequest, shotMeta } = mod.exports;
const l = { changes: "Só mudanças", full: "Lista completa", none: "Nada", spare: "Se sobrar FPS", short: "Se faltar FPS", log: "Log", noLog: "Sem log", reading: "Leitura" };
const a = { res: "800p", fps: 60, fg: false, fsr: false, up: "none", prio: "qual" };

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

test("formato compacto parâmetro | antes | depois | motivo e metadados das capturas", () => {
  const out = settingsRequest("Valheim", "Legion Go", a, true, { at: 0, secs: 300, text: "FPS (MangoHud log): avg 71, 1% low 50, 0.1% low 40\n- Dominant bottleneck: GPU (avg load 99%)" }, l);
  assert.match(out, /parameter \| before \| after \| reason/);
  const meta = shotMeta(4, { at: 0, secs: 300, text: "FPS (MangoHud log): avg 71, 1% low 50, 0.1% low 40\n- Dominant bottleneck: GPU (avg load 99%)" });
  assert.match(meta, /Screenshot 1 of 4: settings screen with MangoHud overlay; measured FPS avg 71/);
  assert.match(meta, /Screenshot 4 of 4/);
  assert.match(meta, /dominant bottleneck: GPU/);
  assert.strictEqual(shotMeta(0, null), "");
  assert.strictEqual(shotMeta(9, null).trim().split("\n").length, 4); // teto de 4
});
