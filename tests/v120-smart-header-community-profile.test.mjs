import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");

test("cabeçalhos públicos e comunitários recolhem; console do proprietário mantém barra fixa", async () => {
  const [behavior, layout, publicHeader, owner, styles] = await Promise.all([source("app/components/SmartScrollHeader.tsx"), source("app/layout.tsx"), source("app/components/PublicHeader.tsx"), source("app/vk/owner/Owner.tsx"), source("app/globals.css")]);
  assert.match(layout, /<SmartScrollHeader \/>/);
  assert.match(publicHeader, /data-smart-scroll-header/);
  assert.doesNotMatch(owner, /data-smart-scroll-header/);
  assert.match(owner, /<Top/);
  assert.match(behavior, /delta > 8 && currentY > 110/);
  assert.match(behavior, /delta < -8/);
  assert.match(styles, /\[data-smart-scroll-header\]\[data-scroll-hidden="true"\]/);
});

test("perfil público separa capa, identidade e informações no modo claro", async () => {
  const [page, styles] = await Promise.all([
    source("app/comunidades/[slug]/page.tsx"),
    source("app/globals.css"),
  ]);
  assert.doesNotMatch(page, /community-public-hero/);
  assert.match(styles, /html\[data-pilot-theme="claro"\] \.community-profile-shell/);
  assert.match(styles, /\.community-profile-information/);
});
