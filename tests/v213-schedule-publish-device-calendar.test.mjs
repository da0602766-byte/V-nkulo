import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("rascunho de escala possui publicação explícita, validada e auditada", async () => {
  const route = await read("app/api/pilot/escalas/[id]/route.ts");
  assert.match(route, /if \(action === "PUBLICAR"\)/);
  assert.match(route, /Defina um responsável antes de publicar a escala/);
  assert.match(route, /Adicione pelo menos um integrante antes de publicar a escala/);
  assert.match(route, /WHERE id = \? AND comunidade_id = \? AND status = 'RASCUNHO'/);
  assert.match(route, /ESCALA_V213_PUBLICADA/);
});

test("no aplicativo Android o arquivo é baixado pelo próprio aparelho", async () => {
  const files = await read("app/lib/device-files.ts");
  // O app novo guarda pelo próprio aparelho; o antigo baixa de um endereço do Vínkulo.
  assert.match(files, /nativeFilesReady\(\)\) return saveNatively\(file\)/);
  assert.match(files, /window\.location\.assign\(target\.href\)/);
});

test("calendário da escala abre inclusão autorizada no calendário disponível no aparelho", async () => {
  const bridge = await read("app/lib/androidNativeBridge.ts");
  assert.match(bridge, /addCalendarEvent\?: \(eventJson: string\)/);
  assert.match(bridge, /calendar\.google\.com\/calendar\/render/);
  assert.match(bridge, /action=android\.intent\.action\.INSERT/);
  assert.match(bridge, /intent:\/\/com\.android\.calendar\/events/);
  assert.doesNotMatch(bridge, /package=com\.google\.android\.calendar/);
  assert.match(bridge, /action", "TEMPLATE"/);
});
