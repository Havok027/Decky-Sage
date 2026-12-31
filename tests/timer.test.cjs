const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const src = fs.readFileSync(path.join(__dirname, "..", "src", "measureTimer.tsx"), "utf8");

test("timer: composição montada a medição inteira, sem remontar", () => {
  // Remontar derrubava o pedido e a camada só voltava quando a Steam redesenhava.
  assert.doesNotMatch(src, /RENEW_MS/);
  assert.doesNotMatch(src, /<CompositionRequest key=/);
  assert.match(src, /<CompositionRequest \/>/);
  // Painel/QAM aberto esconde o timer, mas não desmonta a composição.
  assert.doesNotMatch(src, /if \(panelVisible\(\)\) return null/);
  assert.match(src, /visibility: hidden \? "hidden" : "visible"/);
  // Mudança visual mínima a cada tick força o redesenho da camada.
  assert.match(src, /transform: tick % 2/);
  // Fim do tempo vira "Medido ✓" sem retornar null no meio.
  assert.doesNotMatch(src, /if \(!active\.done\) return null/);
  assert.match(src, /capMeasured/);
});

test("timer: fallback direto na janela principal quando o hook não é alcançável", () => {
  // Na Steam atual o hook mora no bundle e a busca em módulos não chega nele;
  // o pedido vai direto na loja de composição da janela principal.
  assert.match(src, /GamepadUIMainWindowInstance/);
  assert.match(src, /CompositionStateStore/);
  assert.match(src, /AddMinimumCompositionStateRequest\(COMPOSITION_NOTIFICATION, REQUEST_NAME\)/);
  assert.match(src, /RemoveMinimumCompositionStateRequest\(COMPOSITION_NOTIFICATION, REQUEST_NAME\)/);
  assert.match(src, /REQUEST_NAME = "DeckySage"/);
  // Nada de resolver uma vez no carregamento e desistir: resolve a cada
  // montagem e procura de novo enquanto o timer estiver na tela.
  assert.doesNotMatch(src, /const useComposition = findCompositionHook\(\)/);
  assert.match(src, /useState<CompositionPath \| null>\(resolveComposition\)/);
  assert.match(src, /setInterval\(\(\) => \{\s*const found = resolveComposition\(\)/);
});
