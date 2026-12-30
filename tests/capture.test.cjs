const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

// capture.ts importa @decky/ui e ./api: stubs mínimos com o mesmo contrato usado
let running = "123";
let cancelled = 0;
const stubs = {
  "@decky/ui": { Router: { get MainRunningApp() { return running ? { appid: running } : null; } } },
  "./api": {
    cancelMeasure: async () => { cancelled++; },
    mangoActive: async () => true,
    measure: async () => "FPS (MangoHud log): avg 60, 1% low 50",
  },
};
const source = fs.readFileSync(path.join(__dirname, "..", "src", "capture.ts"), "utf8");
const mod = { exports: {} };
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
new Function("module", "exports", "require", code)(mod, mod.exports, (name) => stubs[name]);
const { captureLog, newCapture, skipWarmup, sleep } = mod.exports;

test("skip vale só para a sessão atual e cancelar acorda a espera", async () => {
  running = "123";
  const first = newCapture();
  const started = Date.now();
  const pending = captureLog(first, "123", 20, 60, () => {});
  skipWarmup(); // Iniciar agora: pula os 120 s desta sessão
  assert.match(await pending, /avg 60/);
  assert.ok(Date.now() - started < 5000);

  const second = newCapture(); // sessão nova não herda o skip
  const waiting = captureLog(second, "123", 20, 60, () => {});
  newCapture(); // cancela/substitui: acorda na hora e devolve null, sem resultado velho
  assert.strictEqual(await waiting, null);
});

test("sleep com token acorda ao cancelar", async () => {
  const token = newCapture();
  const started = Date.now();
  const pending = sleep(60000, token);
  newCapture();
  await pending;
  assert.ok(Date.now() - started < 5000);
});
