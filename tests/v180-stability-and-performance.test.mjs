import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("ações administrativas sincronizam sem esconder toda a tela", async () => {
  const [owner] = await Promise.all([ read("app/vk/owner/data.ts"),
  ]);

  // Recarregar mantém os dados na tela até a resposta nova chegar.
  assert.match(owner, /const now = state\?\.turn === turn \? state : null/);
  assert.doesNotMatch(owner, /setState\(null\)/);
});

test("tipos centrais de tenant e banco permanecem explícitos", async () => {
  const [tenant, cloudflare] = await Promise.all([
    read("app/lib/tenant.ts"),
    read("worker/cloudflare-types.d.ts"),
  ]);

  assert.match(tenant, /export type TenantPermissionResult/);
  assert.match(tenant, /Promise<TenantPermissionResult>/);
  assert.match(cloudflare, /interface D1Result<T = unknown>/);
  assert.match(cloudflare, /run<T = unknown>\(\): Promise<D1Result<T>>/);
});
