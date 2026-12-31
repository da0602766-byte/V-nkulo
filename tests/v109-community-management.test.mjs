import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("as permissões consideram quem é dono da comunidade e as de continuidade", async () => {
  const [tenant] = await Promise.all([
    source("app/lib/tenant.ts"),
  ]);
  assert.match(tenant, /isCommunityOwner/);
  assert.match(tenant, /continuityPermissions/);
  assert.match(tenant, /isCommunityOwner \|\| user\.system_owner/);
});

test("menu principal do computador fica recolhido e mantém nomes acessíveis", async () => {
  const [styles] = await Promise.all([source("app/globals.css")]);
  assert.match(styles, /@media \(min-width:821px\)/);
  assert.match(styles, /grid-template-columns:84px minmax\(0,1fr\)/);
  assert.match(styles, /\.pilot-sidebar-label/);
});

test("backend aplica retenção de 24 horas somente a solicitações concluídas", async () => {
  const [route, retention] = await Promise.all([
    source("app/api/pilot/solicitacoes-entrada/route.ts"),
    source("app/lib/join-request-retention.ts"),
  ]);

  assert.match(route, /cleanupResolvedJoinRequests/);
  assert.match(route, /JOIN_REQUEST_RETENTION_DAYS/);
  assert.match(retention, /JOIN_REQUEST_RETENTION_DAYS = 1/);
  assert.match(retention, /status IN \('APROVADA', 'RECUSADA'\)/);
  assert.match(retention, /comunidade_id = \?/);
  assert.doesNotMatch(retention, /status = 'PENDENTE'/);
});

test("notificações e mensagens suspendem polling quando a página não está visível", async () => {
  const [notifications, dashboard] = await Promise.all([
    source("app/components/PilotNotificationCenter.tsx"),
    source("app/components/PilotDashboard.tsx"),
  ]);

  assert.match(notifications, /AbortController/);
  assert.match(notifications, /document\.visibilityState === "visible"/);
  assert.match(notifications, /visibilitychange/);
  assert.match(notifications, /requestRef\.current\?\.abort\(\)/);
  assert.match(dashboard, /document\.visibilityState === "visible"/);
  assert.match(dashboard, /document\.addEventListener\("visibilitychange"/);
});
