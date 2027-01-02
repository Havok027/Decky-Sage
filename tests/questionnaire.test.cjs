const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const read = (f) => fs.readFileSync(path.join(__dirname, "..", "src", f), "utf8");
const q = read("Questionnaire.tsx");
const perf = read("Performance.tsx");
const css = read("styles.ts");
const i18n = read("i18n.ts");

test("janela compacta: sem campo FPS total, 6 perguntas em linha", () => {
  // A medição pelo gamescope já dá o FPS final; o campo manual só poluía.
  assert.doesNotMatch(q, /rFgTotal/);
  assert.doesNotMatch(perf, /rFgTotal/);
  // 0.4.46: único campo de texto é o detalhe extra opcional, nas duas janelas.
  assert.strictEqual((q.match(/<TextField/g) || []).length, 1);
  assert.match(q, /DetailField/);
  assert.match(perf, /<DetailField/);
  assert.doesNotMatch(i18n, /rFgTotal/);
  // Rótulo e opções na mesma linha nas 6 perguntas.
  assert.strictEqual((q.match(/<Row compact/g) || []).length, 6);
  assert.match(css, /\.px-qz-row\.compact \{ flex-direction: row/);
  // Prioridade e tempo sem grade 2x2/3x2: uma linha só de botões.
  assert.doesNotMatch(q, /cols=/);
  // Uma linha de estado só (medição + print).
  assert.match(q, /hasMeasure"\) : t\("noMeasure"\)\} · \{t\("shotHelps"\)\}/);
  // Respostas lembradas por jogo continuam.
  assert.match(q, /loadAnswers\(appid\)/);
  assert.match(q, /saveAnswers\(a, appid\)/);
});
