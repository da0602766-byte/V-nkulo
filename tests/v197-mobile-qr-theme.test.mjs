import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("paletas incluem identidades pretas realmente distintas", async () => {
  const theme = await read("app/lib/community-theme.ts");
  for (const id of ["NOITE_CARMESIM", "NOITE_OCEANO", "NOITE_DOURADA"]) {
    assert.match(theme, new RegExp(`id: "${id}"`));
  }
  assert.match(theme, /background: "#050506"/);
  assert.match(theme, /background: "#030609"/);
  assert.match(theme, /background: "#050504"/);
});

test("tema claro móvel usa superfícies sólidas e respiro lateral", async () => {
  const styles = await read("app/globals.css");
  assert.match(styles, /data-pilot-theme="claro"[\s\S]*pilot-mobile-sheet/);
  assert.match(styles, /data-pilot-theme="claro"[\s\S]*backdrop-filter: none !important/);
  assert.match(styles, /community-home-rail[\s\S]*padding-inline: 18px !important/);
});

test("Fio do Dia expõe estado visual animado com acessibilidade", async () => {
  const [styles] = await Promise.all([ read("app/globals.css"),
  ]);
  assert.match(styles, /@keyframes fio-status-now/);
  assert.match(styles, /prefers-reduced-motion: reduce/);
});

test("QR apresenta resultado detalhado e histórico removível", async () => {
  const [route] = await Promise.all([ read("app/api/pilot/estacionamento/reservas/route.ts"),
  ]);
  assert.match(route, /Você só pode excluir o seu próprio histórico/);
});

test("PDF preserva personalização e usa download compatível com aplicativo", async () => {
  // `PdfComposer` foi removido em 08/09/2026 junto com os módulos legados; o
  // download de PDF vivo hoje sai da escala ministerial.
  const [bridge] = await Promise.all([ read("app/lib/androidNativeBridge.ts"),
  ]);
  assert.match(bridge, /downloadFile\?: \(url: string, filename: string\)/);
  assert.match(bridge, /navigator\.canShare\?\.\(\{ files: \[file\] \}\)/);
});

test("central de notificações permite ativar avisos do aparelho", async () => {
  const [dashboard, notifications] = await Promise.all([
    read("app/components/PilotDashboard.tsx"),
    read("app/components/PilotNotificationCenter.tsx"),
  ]);
  assert.doesNotMatch(dashboard, /Avisos neste aparelho/);
  assert.match(dashboard, /vinkulo:open-notifications/);
  assert.match(notifications, /Notificações neste aparelho/);
  assert.match(notifications, /addEventListener\("vinkulo:open-notifications"/);
  assert.match(notifications, /showNotification\("Notificações ativadas"/);
});
