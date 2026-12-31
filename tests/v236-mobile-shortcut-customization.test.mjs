import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const dashboard = readFileSync("app/components/PilotDashboard.tsx", "utf8");
const styles = readFileSync("app/globals.css", "utf8");

test("a escolha dos atalhos fica separada por pessoa e por comunidade", () => {
  assert.match(dashboard, /vinkulo:mobile-shortcuts:\$\{userEmail\.trim\(\)\.toLowerCase\(\)\}:\$\{active\.comunidadeId\}/);
  assert.match(dashboard, /mobileShortcutsLoadedKey\.current !== mobileShortcutStorageKey/);
});

test("coluna inferior usa a mesma largura e margem do feed no celular", () => {
  assert.match(styles, /Início V236 — coluna alinhada ao feed/);
  assert.match(styles, /\.community-home-grid,[\s\S]*?\.community-feed-panel,[\s\S]*?\.community-home-rail \{[\s\S]*?box-sizing:border-box;[\s\S]*?width:100%;[\s\S]*?max-width:100%;[\s\S]*?margin-inline:0!important;/);
});

test("seletor de atalhos cabe em telas estreitas", () => {
  assert.match(styles, /\.pilot-mobile-shortcut-options \{[\s\S]*?grid-template-columns:repeat\(2,minmax\(0,1fr\)\);[\s\S]*?overflow-y:auto;/);
  assert.match(styles, /@media\(max-width:390px\)[\s\S]*?\.pilot-mobile-shortcut-options \{ grid-template-columns:1fr; \}/);
});
