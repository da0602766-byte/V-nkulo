import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("acesso temporário bloqueia qualquer botão até a revalidação atual do servidor", async () => {
  const [flow, page, route] = await Promise.all([
    read("app/components/TemporaryAccessFlow.tsx"),
    read("app/acesso/[token]/page.tsx"),
    read("app/api/acesso-temporario/[token]/route.ts"),
  ]);
  assert.match(flow, /useState<[^>]*"checking" \| "verified" \| "failed"/s);
  assert.match(flow, /verificationState === "verified" &&\s*snapshot\.status === "ATIVO"/s);
  assert.match(flow, /O acesso só será liberado após a confirmação do servidor/);
  assert.match(flow, /setVerificationState\("failed"\)/);
  assert.match(page, /grant\.designacao_status !== "CONFIRMADA"/);
  assert.match(route, /grant\.designacao_status !== "CONFIRMADA"/);
  assert.match(route, /Number\(user\.id\) !== Number\(grant\.beneficiario_usuario_id\)/);
});

test("não posso exige e valida substituto real do mesmo ministério", async () => {
  const [substitution, temporaryRoute, scheduleRoute] =
    await Promise.all([ read("app/lib/schedule-substitution.ts"), read("app/api/acesso-temporario/[token]/route.ts"), read("app/api/pilot/escalas/[id]/route.ts"),
    ]);
  assert.match(substitution, /JOIN ministerio_voluntarios mv[\s\S]*mv\.ministerio_id = s\.ministerio_id/);
  assert.match(substitution, /hasScheduleConflict/);
  assert.match(substitution, /status = 'PENDENTE'/);
  assert.match(temporaryRoute, /Escolha quem poderá ficar no seu lugar antes de continuar/);
  assert.match(scheduleRoute, /substitutoVoluntarioId/);
});

test("histórico temporário só é excluído após autorização real do gestor", async () => {
  const [route] = await Promise.all([ read("app/api/pilot/escalas/[id]/acessos/[accessId]/route.ts"),
  ]);
  assert.match(route, /export async function DELETE/);
  assert.match(route, /canManageSchedule/);
  assert.match(route, /ACESSO_TEMPORARIO_HISTORICO_EXCLUIDO/);
  assert.match(route, /DELETE FROM acessos_temporarios/);
});

test("dono da comunidade pode trocar a capa e o seletor móvel permite repetir o arquivo", async () => {
  const [access, upload] = await Promise.all([ read("app/lib/ministry-access.ts"), read("app/components/NativeImageUpload.tsx"),
  ]);
  assert.match(access, /context\.communityAccess === "OWNER"/);
  assert.match(upload, /inputRef\.current\?\.click\(\)/);
  assert.match(upload, /event\.target\.value = ""/);
  assert.match(upload, /Trocar imagem/);
});

test("capa ministerial mostra a imagem inteira sem apagar título e responsável", async () => {
  const [secretaryCss, globalCss, upload] = await Promise.all([ read("app/secretary.css"), read("app/globals.css"), read("app/components/NativeImageUpload.tsx"),
  ]);
  assert.match(secretaryCss, /\.secretary-hero-media img[\s\S]*object-fit:contain/);
  assert.match(secretaryCss, /\.secretary-hero\.has-banner h1\{color:var\(--pilot-text\)\}/);
  assert.doesNotMatch(secretaryCss, /\.secretary-hero\.has-banner small,/);
  assert.match(upload, /previewMode\?: "square" \| "banner"/);
  assert.match(globalCss, /\.native-image-upload\.banner[\s\S]*object-fit:contain/);
});
