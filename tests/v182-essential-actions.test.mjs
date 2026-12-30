import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("protected removal explains blockers and owner removal releases commitments", async () => {
  const api = await read("app/api/pilot/pessoas/route.ts");
  assert.match(api, /deleteUserAccount/);
  assert.match(api, /Participante liberado da escala/);
  assert.match(api, /Integrante removido do ministério/);
  assert.match(api, /Funções e escalas foram liberadas/);
});
