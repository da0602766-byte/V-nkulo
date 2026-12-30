import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = path => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("servidor de desenvolvimento só atende este computador por padrão", async () => {
  const config = await source("vite.config.ts");
  assert.match(config, /host: process\.env\.VINKULO_DEV_HOST \|\| "127\.0\.0\.1"/);
  assert.doesNotMatch(config, /0\.0\.0\.0/);
});

test("pagamento e compartilhamento voltam para o domínio em uso", async () => {
  for (const path of ["app/lib/parking-shop-orders.ts", "app/compartilhar/publicacao/[id]/page.tsx"]) {
    const text = await source(path);
    assert.doesNotMatch(text, /chatgpt\.site/);
    assert.match(text, /https:\/\/vinkulo\.tech/);
  }
});

test("avisos de pedidos não levam título nem autor", async () => {
  for (const path of ["app/api/pilot/solicitacoes/route.ts", "app/api/pilot/solicitacoes/central/route.ts"]) {
    for (const [call] of (await source(path)).matchAll(/notifyUser\(db, \{[\s\S]*?\}\)/g)) {
      assert.doesNotMatch(call, /message:[^\n]*(titulo|access\.user\.nome)/, call);
    }
  }
});
