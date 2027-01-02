const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const read = (f) => fs.readFileSync(path.join(__dirname, "..", "src", f), "utf8");
const q = read("Questionnaire.tsx");
const css = read("styles.ts");
const i18n = read("i18n.ts");
const shortcuts = read("Shortcuts.tsx");
const messages = read("messages.ts");
const chat = read("ChatList.tsx");
const useChat = read("useChat.ts");

test("janela única: configurações + sintoma opcional, sem segunda opção", () => {
  assert.ok(!fs.existsSync(path.join(__dirname, "..", "src", "Performance.tsx")));
  assert.doesNotMatch(shortcuts, /openPerformance/);
  assert.match(messages, /LOCKED[^=]*= \[\["5", "⚙️"\]\]/);
  // Sintoma opcional na mesma janela; com sintoma vai ao gargalo, sem vai às configurações.
  assert.match(q, /label=\{t\("rSym"\)\}/);
  assert.match(q, /symptom \? void analyzePerformance|if \(symptom\) void analyzePerformance/);
  assert.match(q, /else queueSettings/);
  // Sem campo FPS total; único texto é o detalhe extra.
  assert.doesNotMatch(q, /rFgTotal/);
  assert.strictEqual((q.match(/<TextField/g) || []).length, 1);
  assert.match(q, /DetailField/);
  assert.doesNotMatch(i18n, /rFgTotal/);
  // 7 perguntas compactas em linha (res, fps, fg, upscale, prioridade, sintoma, tempo).
  assert.strictEqual((q.match(/<Row compact/g) || []).length, 7);
  assert.match(css, /\.px-qz-row\.compact \{ flex-direction: row/);
  assert.doesNotMatch(q, /cols=/);
  assert.match(q, /hasMeasure"\) : t\("noMeasure"\)\} · \$\{t\("shotHelps"\)\}/);
  assert.match(q, /loadAnswers\(appid\)/);
  assert.match(q, /saveAnswers\(a, appid\)/);
  // Sessão preservada na janela única: concluído, melhorar gráfico, reiniciar.
  assert.match(q, /sessDoneState/);
  assert.match(q, /improveGraphics/);
  assert.match(q, /sessRestart/);
});

test("timer no chat: mensagem do sistema, resultado e cancelar", () => {
  assert.match(chat, /measureMsg/);
  assert.match(chat, /sysMeasuring/);
  assert.match(chat, /cancelCapture/);
  assert.match(useChat, /beginMeasureMsg/);
  assert.match(useChat, /endMeasureMsg\(text\)/);
  assert.match(useChat, /measureResultLine/);
  assert.match(useChat, /sysCancelled/);
  // Cancelar limpa timer e estado, devolve formulário/prints.
  assert.match(useChat, /stopMeasureTimer\(\);\s*\n\s*dropMeasureMsg\(true\)/);
  assert.match(i18n, /sysMeasuring: "⚙️ Sistema: medindo… \{time\}"/);
  assert.match(i18n, /sysResult: "⚙️ Sistema: medido ✓"/);
});
