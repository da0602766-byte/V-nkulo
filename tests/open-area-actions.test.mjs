import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const source = ts.transpileModule(await read("app/lib/open-area.ts"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function load(answerAt) {
  const sent = [];
  const queue = [];
  class CustomEvent { constructor(type, init) { this.type = type; Object.assign(this, init); } }
  const window = {
    setTimeout: (run) => queue.push(run),
    clearTimeout: (id) => { if (id) queue[id - 1] = null; },
    dispatchEvent: (event) => { sent.push(event.type); return sent.length !== answerAt; },
  };
  const exports = {};
  runInNewContext(source, { exports, window, CustomEvent });
  const drain = () => { for (let i = 0; i < queue.length; i += 1) queue[i]?.(); };
  return { ...exports, sent, drain };
}

test("o atalho insiste até a tela de destino responder, e então para", () => {
  const lab = load(4);
  lab.startAction("vinkulo:new-schedule");
  lab.drain();
  assert.equal(lab.sent.length, 4);
});

test("sem resposta o atalho desiste, e ação sem confirmação sai uma vez só", () => {
  const silent = load(0);
  silent.startAction("vinkulo:new-schedule");
  silent.drain();
  assert.equal(silent.sent.length, 50);
  const single = load(0);
  single.startAction("vinkulo:help-open");
  single.drain();
  assert.equal(single.sent.length, 1);
});

test("ir para outra tela cancela o atalho anterior", () => {
  const lab = load(0);
  lab.startAction("vinkulo:new-event");
  lab.cancelAction();
  lab.drain();
  assert.equal(lab.sent.length, 0);
});

test("toda tela que recebe um atalho confirmado responde uma vez", async () => {
  const { CONFIRMED_ACTIONS } = load(0);
  const files = (await Promise.all(["app/components/", "app/vk/"].map(async (folder) => (await readdir(new URL(`../${folder}`, import.meta.url), { recursive: true })).filter((name) => name.endsWith(".tsx")).map((name) => folder + name.replaceAll("\\", "/"))))).flat();
  const sources = await Promise.all(files.map(read));
  for (const action of CONFIRMED_ACTIONS) {
    const listeners = sources.flatMap((text) => [...text.matchAll(new RegExp(`addEventListener\\("${action}", (\\w+)\\)`, "g"))].map((match) => [text, match]));
    assert.ok(listeners.length, `${action} precisa de uma tela que responda`);
    for (const [text, match] of listeners) {
      // O tratador pode nascer de uma função comum: basta existir e confirmar.
      const from = Math.max(0, text.lastIndexOf("useEffect(", match.index));
      assert.match(text.slice(from, match.index), new RegExp(`\\b${match[1]} = `), `${action} sem tratador`);
      assert.ok(/\.preventDefault\(\)/.test(text.slice(from, match.index)), `${action} não confirma o recebimento`);
    }
  }
});
