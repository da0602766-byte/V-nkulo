import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("mobile navigation keeps compact captions and teams open as accordions", async () => {
  const dashboard = await read("app/components/PilotDashboard.tsx");
  const styles = await read("app/globals.css");
  assert.match(dashboard, /pilot-mobile-label/);
  assert.match(styles, /\.pilot-mobile-nav>a,[\s\S]*font-size:var\(--fs-2xs\)/);
});

test("event actions use blocking, scroll-safe overlays", async () => {
  const events = await read("app/components/EventsWorkspace.tsx");
  assert.match(events, /event-action-overlay/);
  assert.match(events, /document\.body\.style\.overflow = "hidden"/);
});

test("célula em Gestão abre como página cheia, não como modal", async () => {
  const styles = await read("app/globals.css");
  assert.match(styles, /\.cgestao-back \{/);
});

test("publication comments and composer controls are compact and readable", async () => {
  const styles = await read("app/globals.css");
  assert.match(styles, /\.community-comment-body p\s*\{[^}]*overflow-wrap:\s*anywhere/s);
  assert.match(styles, /\.community-composer \.composer-share input\s*\{[^}]*width:17px/s);
  assert.match(styles, /\.community-composer-close\s*\{[^}]*width:34px/s);
});

test("parking exposes reserved spaces and reservations do not require an RSVP", async () => {
  const availability = (await read("app/api/pilot/estacionamento/disponibilidade/route.ts")) + (await read("app/lib/parking-context.ts"));
  const reservations = await read("app/api/pilot/estacionamento/reservas/route.ts");
  assert.match(availability, /FROM estacionamento_reservas r WHERE r\.comunidade_id=\?/);
  assert.match(availability, /COALESCE\(r\.reservada,0\) AS reservada/);
  assert.match(await read("app/components/parking/ParkingSpaceMap.tsx"), /Reservada/);
  assert.doesNotMatch(reservations, /confirmacoes_evento/);
  assert.match(reservations, /status\s*=\s*'PUBLICADO'/);
  assert.match(reservations, /O check-in era permitido até esse horário/);
});
