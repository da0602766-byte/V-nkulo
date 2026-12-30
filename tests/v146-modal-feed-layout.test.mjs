import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("..", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");

test("os estilos preservam modal, feed compacto e largura estável", () => {
  const styles = read("app/globals.css");
  assert.match(styles, /\.community-composer-overlay/);
  assert.match(styles, /width:min\(1280px,calc\(100vw - 132px\)\)/);
  assert.match(styles, /\.feed-responsive-image \{ aspect-ratio:16 \/ 7\.4; max-height:360px; \}/);
});
