import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
const events = await readFile(new URL("../app/components/EventsWorkspace.tsx", import.meta.url), "utf8");
const styles = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");

test("votação usa ação compacta, legível e responsiva", () => {
  assert.match(events, /event-poll-toggle-icon/);
  assert.match(events, /event-poll-toggle-action/);
  assert.match(events, /pollEnabled \? "Remover" : "Adicionar"/);
  assert.match(styles, /\.event-poll-toggle:hover/);
  assert.match(styles, /\.event-poll-toggle-action em\s*\{\s*display:none/);
});
