import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const styles = readFileSync("app/secretary.css", "utf8");
const validation = readFileSync("app/lib/ministry-validation.ts", "utf8");
const schema = readFileSync("db/schema.ts", "utf8");
const migration = readFileSync("drizzle/0072_fio_ministerio.sql", "utf8");
const ministriesRoute = readFileSync("app/api/pilot/ministerios/route.ts", "utf8");
const ministryRoute = readFileSync("app/api/pilot/ministerios/[id]/route.ts", "utf8");
const schedulesRoute = readFileSync("app/api/pilot/escalas/route.ts", "utf8");
const scheduleRoute = readFileSync("app/api/pilot/escalas/[id]/route.ts", "utf8");

test("o Fio é uma opção do ministério e as etapas vivem na escala", () => {
  assert.match(migration, /ALTER TABLE `ministerios_comunidade` ADD `fio_habilitado` integer DEFAULT 0 NOT NULL/);
  assert.match(migration, /ALTER TABLE `ministerios_comunidade` ADD `fio_etapas` text DEFAULT '\[\]' NOT NULL/);
  assert.match(migration, /ALTER TABLE `escalas_ministerio` ADD `fio_etapas` text DEFAULT '\[\]' NOT NULL/);
  assert.match(schema, /fioHabilitado: integer\("fio_habilitado", \{ mode: "boolean" \}\)/);
  assert.match(schema, /fioEtapas: text\("fio_etapas"\)/);
});

test("o ministério guarda só o modelo e cada escala nasce com uma cópia própria", () => {
  assert.match(validation, /export function parseFioTemplate\(/);
  assert.match(validation, /export function parseFioSteps\(/);
  assert.match(validation, /export function seedFioSteps\(template: string\[\]\): FioStep\[\]/);
  assert.match(validation, /FIO_MAX_STEPS = 12/);
  assert.match(ministriesRoute, /fio_habilitado, fio_etapas/);
  assert.match(ministryRoute, /fio_habilitado = \?, fio_etapas = \?/);
  // Sem etapas no formulário, a escala herda o modelo do ministério; com
  // etapas, ela varia por conta própria.
  assert.match(schedulesRoute, /let fioEtapas = parsed\.fioEtapas;\s*\n\s*if \(!fioEtapas\.length\) \{/);
  assert.match(schedulesRoute, /fioEtapas = seedFioSteps\(template\)/);
});

test("marcar etapa é de quem opera, redefinir etapas é de quem gerencia", () => {
  assert.match(scheduleRoute, /if \(action === "FIO_ETAPA"\) \{/);
  assert.match(scheduleRoute, /action !== "FIO_ETAPA"/);
  assert.match(scheduleRoute, /if \(action === "FIO_ETAPAS_DEFINIR"\) \{/);
  assert.match(scheduleRoute, /FIO_MINISTERIO_ETAPA_ATUALIZADA/);
  assert.match(scheduleRoute, /FIO_MINISTERIO_ETAPAS_DEFINIDAS/);
});

test("o Fio explica por que uma etapa não pode ser alterada", () => {
  assert.match(styles, /\.fio-access-note,\.fio-action-error/);
});

test("as bolinhas emitem luz, em cascata e sem forçar movimento", () => {
  assert.match(styles, /@keyframes fio-glow/);
  assert.match(styles, /animation:fio-glow 2\.6s ease-in-out infinite backwards/);
  assert.match(styles, /animation-delay:calc\(var\(--i,0\) \* \.16s\)/);
  assert.match(styles, /@media\(prefers-reduced-motion:reduce\)[\s\S]*?\.fio-node:where\(:not\(html\[data-vinkulo-motion="full"\] :is\(\[data-motion-experience="premium"\],\[data-motion-experience="premium"\] \*\)\)\)::before\{animation:none!important\}/);
});

test("escalas encerradas recolhem sozinhas e cabem no celular", () => {
  assert.match(
    styles,
    /@media\(max-width:640px\)\{[\s\S]*?\.fio-encerrada-linha\{[\s\S]*?grid-template-areas:"data titulo" "selo selo"/,
  );
});
