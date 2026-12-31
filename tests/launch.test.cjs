const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "..", "src", "launch.ts"), "utf8");
const mod = { exports: {} };
new Function("module", "exports", "require",
  ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(mod, mod.exports, () => ({}));
const { hasOurPrep, removeOurPrep } = mod.exports;

test("limpeza do preparo antigo: só tokens nossos, edição e mako-run ficam", () => {
  const mako = 'WINEDLLOVERRIDES="dxgi=n,b" /home/deck/.local/bin/mako-run env MANGOHUD=1 MANGOHUD_CONFIG="output_folder=/home/deck/MangoHud,autostart_log=1,custom_text=Sage" %command% -dx12';
  assert.strictEqual(hasOurPrep(mako), true);
  assert.strictEqual(removeOurPrep(mako), 'WINEDLLOVERRIDES="dxgi=n,b" /home/deck/.local/bin/mako-run %command% -dx12');
  const wrapper = 'WINEDLLOVERRIDES="dxgi=n,b" /home/deck/.dsmango /home/deck/.local/bin/mako-run %command%';
  assert.strictEqual(removeOurPrep(wrapper), 'WINEDLLOVERRIDES="dxgi=n,b" /home/deck/.local/bin/mako-run %command%');
  const userCfg = 'MANGOHUD_CONFIG="fps_only,output_folder=/home/deck/MangoHud,autostart_log=1,custom_text=Sage" mangohud %command%';
  assert.strictEqual(removeOurPrep(userCfg), 'MANGOHUD_CONFIG="fps_only" mangohud %command%'); // config do usuário fica
  const clean = '/home/deck/.local/bin/mako-run %command%';
  assert.strictEqual(hasOurPrep(clean), false);
  assert.strictEqual(removeOurPrep(clean), clean); // nada novo é inserido
});

test("sem botão Avaliar nem preparo MangoHud no fluxo", () => {
  const read = (n) => fs.readFileSync(path.join(__dirname, "..", "src", n), "utf8");
  assert.ok(!fs.existsSync(path.join(__dirname, "..", "src", "otimizar.tsx")));
  for (const f of ["index.tsx", "Settings.tsx", "Performance.tsx", "Questionnaire.tsx", "useChat.ts", "capture.ts", "api.ts"]) {
    assert.doesNotMatch(read(f), /enableMango|mangoActive|mangoStatus|evalButton|optCorner/, f);
  }
  assert.match(read("index.tsx"), /addGlobalComponent\("DeckySageMeasureTimer"/);
  assert.match(read("index.tsx"), /cleanupOldPrep\(\)/);
});
