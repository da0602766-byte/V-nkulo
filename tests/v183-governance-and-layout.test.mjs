import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("publicação escolhe canal e ministérios e passa por aprovação", () => {
  const route = read("app/api/pilot/publicacoes/route.ts");
  const migration = read("drizzle/0059_publication_governance.sql");
  assert.match(route, /status = wantsPublish && !canModerate \? "EM_ANALISE"/);
  assert.match(route, /Publicação aguardando aprovação/);
  assert.match(migration, /ministerios_json/);
  assert.match(migration, /aprovacao_status/);
});

test("denúncia fica nos três pontos e abre a publicação no contexto correto", () => {
  assert.match(read("app/vk/owner/Requests.tsx"), /openCommunity\(Number\(row\.comunidade_id\), post\)/);
  assert.match(read("app/vk/owner/data.ts"), /#publicacao-/);
});

test("agenda pública exige aprovação", () => {
  const agenda = read("app/api/pilot/agenda/route.ts");
  assert.match(agenda, /approvalStatus = publico && !canApprove \? "PENDENTE"/);
});

test("gestão, visitantes, notificações e mensagens seguem o novo layout", () => {
  const styles = read("app/globals.css");
  assert.match(styles, /scrollbar-width:none/);
  assert.match(styles, /community-central-workspace/);
});
