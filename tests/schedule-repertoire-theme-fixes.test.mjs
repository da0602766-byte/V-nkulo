import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("falhas de notificação não invalidam uma escala já publicada", () => {
  const createRoute = read("app/api/pilot/escalas/route.ts");
  const updateRoute = read("app/api/pilot/escalas/[id]/route.ts");
  assert.match(createRoute, /Promise\.allSettled/);
  assert.match(createRoute, /DELETE FROM escalas_ministerio/);
  assert.match(updateRoute, /Promise\.allSettled/);
  assert.match(updateRoute, /publicada, mas uma ou mais notificações falharam/);
});

test("selecionar uma música mantém um item de repertório com seus sublinks", () => {
  const resources = read("app/lib/schedule-resources.ts");
  assert.match(resources, /groupScheduleResources/);
  assert.match(resources, /mergeScheduleResourceLinks/);
});

test("as duas portas da escala usam a mesma leitura, com o repertório e os links", () => {
  for (const page of [read("app/acesso/[token]/page.tsx"), read("app/escala/[token]/page.tsx")]) assert.match(page, /readSchedule\(schedule/);
  const songs = read("app/vk/access/Songs.tsx"), reading = read("app/vk/access/Read.tsx");
  assert.match(read("app/lib/schedule-reading.ts"), /groupScheduleResources/);
  assert.match(songs, /target="_blank" rel="noopener noreferrer"/);
  assert.match(reading, /<Songs data=\{reading\.repertorio\}/);
  assert.match(reading, /href="\/" aria-label="Ir para tela inicial"/);
  assert.match(reading, /Ninguém nesta equipe ainda/);
});

test("todas as telas do acesso temporário oferecem a volta para a tela inicial", () => {
  for (const name of ["Personal", "Shared", "Read", "Reading"]) assert.match(read(`app/vk/access/${name}.tsx`), /Ir para tela inicial/);
});

test("troca de tema é imediata e bloqueia apenas toques simultâneos", () => {
  const control = read("app/components/ThemeControl.tsx");
  assert.match(control, /transitionInProgress/);
  assert.match(control, /disabled=\{isTransitioning\}/);
  assert.match(control, /applyTheme\(theme\)/);
  assert.match(control, /setTimeout\(resolve, 180\)/);
  assert.doesNotMatch(control, /startViewTransition/);
});

test("menu público usa superfície opaca e ícones vetoriais", () => {
  const globalCss = `${read("app/globals.css")}\n${read("app/interface-fixes.css")}`;
  assert.match(globalCss, /background-color:var\(--reception-surface,#fff\)!important/);
  assert.match(globalCss, /color:var\(--reception-text,#11182a\)!important/);
  assert.match(globalCss, /backdrop-filter:none/);
});

test("resumo das músicas selecionadas exibe títulos, plataformas e remoção", () => {
  const css = read("app/secretary.css");
  assert.match(css, /\.secretary-selected-repertoire li\{[^}]*grid-template-columns:minmax\(0,1fr\) 28px/);
  assert.match(css, /\.secretary-selected-repertoire li>div\{[^}]*grid-template-columns:minmax\(0,1fr\) auto/);
});
