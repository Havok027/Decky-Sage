const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const read = (name) => fs.readFileSync(path.join(__dirname, "..", "src", name), "utf8");

test("botão Avaliar alterna ON/OFF sem modal de tempo e remove a variável ao desligar", () => {
  const src = read("otimizar.tsx");
  assert.match(src, /evalButton.*ON.*OFF/s, "rótulo mostra o estado atual");
  assert.match(src, /evalState\(appid\)/, "estado relido do comando real");
  assert.match(src, /sage-opt-\$\{appid\}/, "chave por jogo, sem reaproveitar estado");
  assert.match(src, /restoreLaunchOptions\(appid\)/, "desligar restaura as opções (remove a variável)");
  assert.match(src, /enableMango\(appid/, "ligar configura o MangoHud");
  assert.match(src, /evalOn/);
  assert.match(src, /evalOff/);
  assert.doesNotMatch(src, /StartModal|showModal|measureSecs/, "sem modal nem pergunta de tempo");
  assert.match(src, /Router\.MainRunningApp/, "jogo aberto bloqueia a troca");
  assert.match(src, /#15803d/, "ON verde realçado");
  assert.match(src, /#2a2d34/, "OFF cinza apagado");
});

test("sem seleção de cores, mas a posição nos quatro cantos continua", () => {
  const opt = read("otimizar.tsx");
  const settings = read("Settings.tsx");
  assert.doesNotMatch(opt, /buttonColor|COLORS|opt-color/);
  assert.doesNotMatch(settings, /optColor|buttonColor|COLORS/);
  assert.match(opt, /CORNERS = \["tl", "tr", "bl", "br"\]/);
  assert.match(settings, /CORNERS\.map/);
  assert.match(settings, /setButtonCorner/);
  assert.match(opt, /useClearCorner/, "desvio anti-sobreposição mantido");
});

test("Melhores configurações tem tempos salvos e fotos 1x2; Analisar desempenho também 1x2", () => {
  const q = read("Questionnaire.tsx");
  assert.match(q, /TIMES = \[20, 60, 180, 300, 600\]/);
  assert.match(q, /label=\{t\("rTime"\)\}/);
  assert.match(q, /localStorage\.setItem\(TIME_KEY, String\(secs\)\)/, "tempo salvo para a captura");
  assert.match(q, /className="px-shots"/);
  assert.match(q, /loadSession\(appid\)\?\.thumbs/, "foto guardada aparece no formulário");
  const perf = read("Performance.tsx");
  assert.match(perf, /className="px-shots"/);
  const styles = read("styles.ts");
  assert.match(styles, /\.px-shots \{ display: grid; grid-template-columns: repeat\(2,/);
  assert.match(styles, /\.px-modal \{ --px-h: 36px;/, "modal compacto");
  assert.match(styles, /\.px-qam \{ --px-h: 34px; \}/, "QAM intacto");
});

test("textos Avaliar nos três idiomas", () => {
  const i18n = read("i18n.ts");
  for (const key of ["evalButton", "evalOn", "evalOff", "fgNone", "fgNative", "fgExternal", "rFgTotal", "evalMako"]) {
    assert.strictEqual(i18n.split(`${key}:`).length - 1, 3, key);
  }
  assert.doesNotMatch(i18n, /optColor:/);
});
