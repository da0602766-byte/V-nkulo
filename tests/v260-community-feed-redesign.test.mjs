import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("..", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");

test("reações são persistentes, limitadas a tipos aceitos e isoladas por comunidade", () => {
  const route = read("app/api/pilot/publicacoes/[id]/reacoes/route.ts");
  const migration = read("drizzle/0076_feed_reactions.sql");
  assert.match(route, /requireTenantPermission\("feed\.view"\)/);
  assert.match(route, /comunidade_id = \?/);
  assert.match(route, /INSERT INTO reacoes_publicacao/);
  assert.match(route, /await db.batch/);
  assert.match(route, /DELETE FROM reacoes_publicacao/);
  assert.match(route, /const TYPES = \["AMEM", "CORACAO", "ORACAO", "ALEGRIA"\]/);
  assert.match(migration, /CREATE UNIQUE INDEX `reacoes_publicacao_unica_idx`/);
  assert.match(migration, /ON DELETE cascade/);
});

test("o feed carrega totais de reações junto das publicações, sem uma requisição por item", () => {
  const route = read("app/api/pilot/publicacoes/route.ts");
  assert.match(route, /AS reacoes_json/);
  assert.match(route, /AS minhas_reacoes_json/);
});

test("o estilo do feed é delimitado e adapta a composição para celular", () => {
  const styles = read("app/globals.css");
  assert.match(styles, /\.community-feed-redesign \{/);
  assert.match(styles, /\.community-feed-tabs/);
  assert.match(styles, /\.community-reaction-picker/);
  assert.match(styles, /@media \(max-width: 680px\)/);
});

test("o compositor do mural redesenhado não herda a regra legada de tamanho zero", () => {
  const styles = read("app/globals.css");
  assert.match(styles, /\.community-home:not\(\.community-feed-redesign\) \.community-composer\s*\{\s*width: 0;\s*height: 0;/);
  assert.match(styles, /\.community-feed-redesign \.community-composer\s*\{\s*width: 100%;\s*height: auto;/);
});

test("layout do mural respeita o espaço útil entre desktop, tablet e celular", () => {
  const styles = read("app/globals.css");
  assert.match(styles, /@media \(min-width: 821px\) and \(max-width: 1100px\) \{\s*\.pilot-dashboard\[data-ui-version="v2"\] \.community-feed-redesign \.community-home-grid \{\s*grid-template-columns: minmax\(0, 1fr\) !important;/);
  assert.match(styles, /\.community-feed-redesign \.community-home-command \{\s*display: flex !important;/);
  assert.match(styles, /@media \(max-width: 820px\) \{\s*\.pilot-dashboard\[data-ui-version="v2"\] \.community-feed-redesign \.community-home-command \{ align-items: flex-start !important; \}\s*\.pilot-dashboard\[data-ui-version="v2"\] \.community-feed-redesign \.community-home-intro \{ width: 100%; flex: none; \}/);
});

test("o compositor do mural mantém largura e altura próprias em telas maiores", () => {
  const styles = read("app/globals.css");
  assert.match(
    styles,
    /\.pilot-dashboard\[data-ui-version="v2"\] \.community-feed-redesign > \.community-composer\s*\{[^}]*width:\s*100%\s*!important;[^}]*height:\s*auto\s*!important;/s,
  );
});
