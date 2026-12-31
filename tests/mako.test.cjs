const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "..", "src", "launch.ts"), "utf8");
const mod = { exports: {} };
const stubRequire = () => ({ Router: {} }); // @decky/ui não existe fora do aparelho
new Function("module", "exports", "require", ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(mod, mod.exports, stubRequire);
const { applyMango, removeMango, hasOurPrep, hasMako } = mod.exports;

const ENV = 'MANGOHUD_CONFIG="output_folder=/home/deck/MangoHud,autostart_log=1,legacy_layout=0,font_size=32,gpu_stats,gpu_temp,cpu_stats,cpu_temp,ram,fps,frametime,custom_text=Sage,exec=cat /home/deck/MangoHud/sage_timer.txt"';
const SCRIPT = "/home/deck/.dsmango";

test("com MAKO: env depois do mako-run, sem binário mangohud antes dele", () => {
  const cur = 'WINEDLLOVERRIDES="dxgi=n,b" /home/deck/.local/bin/mako-run %command%';
  const on = applyMango(cur, ENV, SCRIPT);
  assert.ok(on.indexOf("mako-run") < on.indexOf("env MANGOHUD=1"), on);
  assert.match(on, /env MANGOHUD=1 MANGOHUD_CONFIG="output_folder=\/home\/deck\/MangoHud,autostart_log=1/);
  assert.match(on, /custom_text=Sage,exec=cat \/home\/deck\/MangoHud\/sage_timer\.txt" %command%$/);
  assert.doesNotMatch(on, /\.dsmango/);
  assert.strictEqual(hasMako(on), true);
  assert.strictEqual(hasOurPrep(on), true);
  // ligar de novo não duplica; desligar volta ao comando original exato
  assert.strictEqual(applyMango(on, ENV, SCRIPT), on);
  assert.strictEqual(removeMango(on), cur);
  // ciclo repetido estável
  assert.strictEqual(removeMango(applyMango(removeMango(on), ENV, SCRIPT)), cur);
});

test("env existente depois do mako-run é reaproveitado sem duplicar", () => {
  const cur = "/home/deck/.local/bin/mako-run env FOO=bar %command%";
  const on = applyMango(cur, ENV, SCRIPT);
  assert.strictEqual(on.split(" env ").length - 1, 1, on);
  assert.match(on, /env MANGOHUD=1 FOO=bar MANGOHUD_CONFIG=/);
  assert.strictEqual(removeMango(on), cur); // FOO=bar do usuário fica, env não some
});

test("MANGOHUD_CONFIG do usuário é preservado; somam só pasta/log/cronômetro", () => {
  const cur = '/home/deck/.local/bin/mako-run env MANGOHUD_CONFIG="position=top-left,background_alpha=0.5" %command%';
  const on = applyMango(cur, ENV, SCRIPT);
  assert.match(on, /position=top-left,background_alpha=0\.5,output_folder=\/home\/deck\/MangoHud,autostart_log=1,custom_text=Sage,exec=cat/);
  assert.doesNotMatch(on, /font_size=32/); // não impõe o layout inteiro sobre o dele
  const off = removeMango(on);
  assert.match(off, /MANGOHUD_CONFIG="position=top-left,background_alpha=0\.5"/);
  assert.doesNotMatch(off, /custom_text=Sage|MANGOHUD=1/);
});

test("edição manual preservada ao ligar e desligar; desligar não ressuscita comando antigo", () => {
  const edited = 'WINEDLLOVERRIDES="dxgi=n,b" /home/deck/.local/bin/mako-run %command% -novid -high';
  const on = applyMango(edited, ENV, SCRIPT);
  assert.match(on, /WINEDLLOVERRIDES="dxgi=n,b"/);
  assert.match(on, /%command% -novid -high$/);
  // usuário editou DEPOIS de ligar: desligar tira só o nosso preparo e mantém a edição
  const editedAfter = on.replace("-novid", "-novid -windowed");
  const off = removeMango(editedAfter);
  assert.strictEqual(off, 'WINEDLLOVERRIDES="dxgi=n,b" /home/deck/.local/bin/mako-run %command% -novid -windowed -high');
  assert.strictEqual(hasOurPrep(off), false);
});

test("sem MAKO: wrapper atual; desligar remove o .dsmango e mantém o resto", () => {
  const cur = 'WINEDLLOVERRIDES="dxgi=n,b" %command%';
  const on = applyMango(cur, ENV, SCRIPT);
  assert.strictEqual(on, 'WINEDLLOVERRIDES="dxgi=n,b" /home/deck/.dsmango %command%');
  assert.strictEqual(applyMango(on, ENV, SCRIPT), on);
  assert.strictEqual(removeMango(on), cur);
  assert.strictEqual(removeMango('FOO=bar /home/deck/.dsmango %command% -x'), "FOO=bar %command% -x");
});

test("estado pelo comando real: preparo nosso detectado nos dois modos", () => {
  assert.strictEqual(hasOurPrep("/home/deck/.local/bin/mako-run %command%"), false);
  assert.strictEqual(hasOurPrep('%command%'), false);
  assert.strictEqual(hasOurPrep(applyMango("/home/deck/.local/bin/mako-run %command%", ENV, SCRIPT)), true);
  assert.strictEqual(hasOurPrep(applyMango("%command%", ENV, SCRIPT)), true);
});
