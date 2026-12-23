const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "..", "src", "sidebarOrder.ts"), "utf8");
const mod = { exports: {} };
new Function("module", "exports", ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(mod, mod.exports);
const { placeTab } = mod.exports;
const list = () => [{ key: 1 }, null, { key: 2 }, { key: 9 }];
const keys = (tabs) => tabs.map((t) => t && t.key);

test("move a aba sem mexer nos espaços vazios", () => {
  const tabs = list();
  assert.deepStrictEqual(placeTab(tabs, 9, 0), { index: 0, total: 3 });
  assert.deepStrictEqual(keys(tabs), [9, null, 1, 2]);
  placeTab(tabs, 9, 0); // repetir não muda nada
  assert.deepStrictEqual(keys(tabs), [9, null, 1, 2]);
});

test("posição padrão, fora do limite e aba ausente", () => {
  const tabs = list();
  assert.deepStrictEqual(placeTab(tabs, 2, -1), { index: 1, total: 3 });
  assert.deepStrictEqual(keys(tabs), [1, null, 2, 9]);
  assert.strictEqual(placeTab(tabs, 1, 99).index, 2);
  assert.strictEqual(placeTab(tabs, 7, 0), null);
});
