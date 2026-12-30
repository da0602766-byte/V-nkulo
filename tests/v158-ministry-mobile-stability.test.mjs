import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
const styles = await readFile(
  new URL("../app/secretary.css", import.meta.url),
  "utf8",
);

test("ministry detail uses a single mobile hero column and non-clipped tabs", () => {
  assert.match(styles, /\.pilot-dashboard\[data-ui-version="v2"\] \.secretary-workspace \.secretary-hero\.has-banner\{/);
  assert.match(styles, /display:grid!important;\s*grid-template-columns:minmax\(0,1fr\)!important;/);
  assert.match(styles, /\.secretary-tabs\{[\s\S]*?grid-template-columns:repeat\(4,minmax\(0,1fr\)\);[\s\S]*?overflow:visible;/);
});
