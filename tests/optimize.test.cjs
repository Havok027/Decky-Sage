const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "..", "src", "optimizeData.ts"), "utf8");
const mod = { exports: {} };
new Function("module", "exports", ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(mod, mod.exports);
const { settingsRequest } = mod.exports;
const a = { res: "800p", fps: 60, fg: false, fsr: false, up: "none", prio: "qual" };

test("pedido leva a prioridade, o formato e a medição quando existe", () => {
  const without = settingsRequest("Valheim", "Legion Go", a, false, null);
  assert.ok(without.startsWith("[Settings request."));
  assert.match(without, /visual quality/);
  assert.match(without, /No performance measurement/);
  assert.match(without, /If FPS is spare/);
  assert.match(settingsRequest("Valheim", "Legion Go", a, true, { at: 0, secs: 300, text: "FPS: avg 71" }), /FPS: avg 71/);
});
