import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("contadores móveis usam mensagens e notificações reais", () => {
  const dashboard = read("app/components/PilotDashboard.tsx");
  const notifications = read("app/components/PilotNotificationCenter.tsx");

  assert.match(dashboard, /onUnreadChange=\{setUnreadNotifications\}/);
  assert.doesNotMatch(dashboard, /pilot-mobile-task-summary|pilot-mobile-device-notifications/);
  assert.match(notifications, /NotificationUnreadSummary/);
  assert.match(notifications, /vinkulo:open-notifications/);
});

test("movimento da referência e cabeçalho público amplo têm contrato final", () => {
  const styles = read("app/globals.css");

  assert.match(styles, /@keyframes pilot-mobile-sheet-in/);
  assert.match(styles, /pilot-mobile-create-button\.active \.pilot-mobile-create-icon/);
  assert.match(styles, /translateY\(-19px\) rotate\(45deg\)/);
  assert.match(styles, /button:not\(\.pilot-mobile-create-button\)\.active::before/);
  assert.match(styles, /width: min\(1440px, calc\(100% - 32px\)\)/);
});
