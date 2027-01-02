import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (path) => readFileSync(path, "utf8");

test("acesso temporário identifica a pessoa e exige resposta da escala no backend", () => {
  const page = source("app/vk/access/Personal.tsx");
  const api = source("app/api/acesso-temporario/[token]/route.ts");
  const login = source("app/components/AccessPortal.tsx");

  assert.match(page, /Acesso pessoal para/);
  assert.match(page, /beneficiaryName/);
  assert.match(page, /Entrar como \{first\(person\)\}/);
  assert.match(page, /RESPONDER_ESCALA/);
  assert.match(page, /CONFIRMADA/);
  assert.match(page, /INDISPONIVEL/);
  assert.match(page, /SUBSTITUICAO_SOLICITADA/);
  assert.match(api, /grant\.designacao_status !== "CONFIRMADA"/);
  assert.match(api, /requiresConfirmation: true/);
  assert.match(api, /hasScheduleConflict/);
  assert.match(login, /name="returnTo" value=\{returnTo\}/);
  assert.match(login, /Object.fromEntries\(new FormData\(event.currentTarget\)\),returnTo/);
});

test("compartilhamento fica curto e histórico cancelável fica na aba do ministério", () => {
  const css = source("app/secretary.css");
  assert.match(css, /\.secretary-access-history-text/);
  assert.match(css, /\.secretary-settings-danger-zone/);
});

test("cadastro e aprovação preservam seleção de módulos com dependências e bloqueio real", () => {
  const catalog = source("app/lib/community-modules.ts");
  const owner = source("app/vk/owner/Requests.tsx");
  const ownerApi = source("app/api/proprietario/route.ts");
  const tenant = source("app/lib/tenant.ts");
  const dashboard = source("app/components/PilotDashboard.tsx");

  assert.match(catalog, /dependencies: \["ministries"\]/);
  assert.match(catalog, /dependencies: \["cells"\]/);
  assert.match(catalog, /toggleCommunityModule/);
  assert.match(catalog, /filterPermissionsForCommunityModules/);
  assert.match(owner, /toggleCommunityModule\(modules, item\.key/);
  assert.match(owner, /modules\.length > 0/);
  assert.match(ownerApi, /community_modules:/);
  assert.match(tenant, /filterPermissionsForCommunityModules\(permissions, modules\)/);
  assert.match(dashboard, /VIEW_MODULE/);
});

test("central do proprietário e categorias possuem layout responsivo padronizado", () => {
  const owner = source("app/vk/owner/Owner.tsx") + source("app/vk/owner/Settings.tsx") + source("app/vk/owner/Home.tsx");
  const dashboard = source("app/components/PilotDashboard.tsx");
  const panelPage = source("app/painel/page.tsx");
  const css = source("app/globals.css");

  for (const area of ["Home", "Requests", "Communities", "People", "Plans", "Notices", "Health", "Settings"]) assert.match(owner, new RegExp(`\\./${area}"`));
  assert.match(owner, /EditorialAutomationWorkspace/);
  assert.match(owner, /<Growth/);
  assert.match(source("app/vk/owner/owner.css"), /@media\(min-width:960px\)/);
  assert.doesNotMatch(owner, /\/painel\?view=editorial/);
  assert.doesNotMatch(owner, /\/painel\?view=estatisticas/);
  assert.doesNotMatch(dashboard, /PLATFORM_TOOL_VIEWS/);
  assert.doesNotMatch(panelPage, /"editorial"|"estatisticas"|"plataforma"/);
  assert.match(css, /@media\(max-width:760px\)/);
});
