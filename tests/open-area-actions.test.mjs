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
  single.startAction("vinkulo:parking-action");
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
  const files = (await readdir(new URL("../app/components/", import.meta.url))).filter((name) => name.endsWith(".tsx"));
  const sources = await Promise.all(files.map((name) => read(`app/components/${name}`)));
  for (const action of CONFIRMED_ACTIONS) {
    const listeners = sources.flatMap((text) => [...text.matchAll(new RegExp(`addEventListener\\("${action}", (\\w+)\\)`, "g"))].map((match) => [text, match]));
    assert.ok(listeners.length, `${action} precisa de uma tela que responda`);
    for (const [text, match] of listeners) {
      const from = text.lastIndexOf(`const ${match[1]} = (event: Event) => {`, match.index);
      assert.ok(from > 0 && text.slice(from, match.index).includes("event.preventDefault()"), `${action} não confirma o recebimento`);
    }
  }
});
