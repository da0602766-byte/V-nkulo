import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("..", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");

test("os estilos dos comentários vivem em um bloco único e sem !important", () => {
  const styles = read("app/globals.css");
  assert.match(styles, /\.community-comment-form > label:focus-within/);
  assert.match(styles, /\.community-comment-form > button \{/);
  assert.match(styles, /\.community-comments-skeleton/);
  // A regressão corrigida: uma camada posterior anulava o gradiente do botão.
  assert.doesNotMatch(styles, /community-comment[^{}]*\{[^}]*!important/);
  // O campo virou textarea; as regras antigas de input deixaram de existir.
  assert.doesNotMatch(styles, /\.community-comments-panel>form input/);
});
