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
  assert.match(q, /if \(symptom && !mismatch\) void analyzePerformance/);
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

test("captura nova: Enviar travado sem print novo, foto antiga não confunde", () => {
  const ui = read("ui.tsx");
  // Botão desabilitado não dispara clique (controle inclusive).
  assert.match(ui, /onClick=\{disabled \? undefined : onClick\}/);
  // Enviar só acende/libera com print novo; contador e miniaturas são dos prints novos.
  assert.match(chat, /on=\{!!shots\.length\} disabled=\{shooting \|\| !shots\.length\} onClick=\{\(\) => void confirmSettings\(true\)\}/);
  assert.match(chat, /shots\.map\(\(x, i\) => <MsgThumb key=\{i\} thumb=\{x\.thumb\} \/>\)/);
  assert.doesNotMatch(chat, /\{!!session && session\.thumbs\.map/);
  // Trava no envio: mismatch/medição sem print novo retorna sem resetar o processo.
  assert.match(useChat, /\(wait\.mismatch \|\| wait\.measure\) && !state\.shots\.length\) return/);
  // Cancelar sai da espera; formulário segue salvo por jogo.
  assert.match(useChat, /cancelSettings = async \(\) => \{[^}]*waitShot: null/);
  assert.match(q, /saveAnswers\(a, appid\)/);
});

test("Sim, só isso confirma e segue; outras/reiniciar exigem foto nova", () => {
  assert.match(q, /if \(choice === "only"\) \{ setAdjustedOnly\(true\); send\(true\); return; \}/);
  assert.match(q, /if \(symptom && !mismatch\) void analyzePerformance\(sym, a, secs, only, detail\.trim\(\)\)/);
  assert.match(q, /else queueSettings\(a, detail\.trim\(\)\)/); // mismatch: captura nova no chat
  assert.match(q, /await restartSession\(\); \/\/ ajustou outras coisas ou reiniciar/);
  assert.match(q, /onClick=\{\(\) => send\(\)\}/); // Enviar não passa o evento como "only"
});
