import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("visão geral privada integra perfil, logout e resposta persistente de escalas", async () => {
  const [dashboard, styles] = await Promise.all([ source("app/components/PilotDashboard.tsx"), source("app/globals.css"),
  ]);
  assert.match(dashboard, /action="\/api\/auth\/logout" method="post"/);
  assert.match(dashboard, /pilot-user-popover/);
  assert.match(styles, /community-home-command/);
  assert.match(styles, /community-schedule-list/);
});

test("proprietário verificado aparece nas superfícies pessoais e de conteúdo", async () => {
  const [badge, dashboard, owner] = await Promise.all([ source("app/components/VerifiedOwnerName.tsx"), source("app/components/PilotDashboard.tsx"), source("app/components/OwnerConsoleShell.tsx"),
  ]);
  assert.match(badge, /Proprietário verificado/);
  for (const file of [dashboard, owner]) {
    assert.match(file, /VerifiedOwnerName/);
  }
});

test("confirmação avisa responsáveis e compartilhamento permanece compacto e autorizado", async () => {
  const [api, gate, publicHeader, dashboard, secretaryStyles] = await Promise.all([ source("app/api/pilot/escalas/[id]/route.ts"), source("app/components/SharedScheduleAccessGate.tsx"), source("app/components/PublicHeader.tsx"), source("app/components/PilotDashboard.tsx"), source("app/secretary.css"),
  ]);
  assert.match(api, /Participação confirmada na escala/);
  assert.match(api, /ministerio_checklist_itens/);
  assert.match(api, /SELECT responsavel_usuario_id AS usuario_id/);
  assert.match(gate, /Acessar esta escala/);
  assert.match(secretaryStyles, /max-height: calc\(100dvh - 36px\)/);
  assert.doesNotMatch(publicHeader, /VÍNKULO · CONECTA · EDIFICA · TRANSFORMA/);
  assert.doesNotMatch(dashboard, /VÍNKULO · CONECTA · EDIFICA · TRANSFORMA/);
});
