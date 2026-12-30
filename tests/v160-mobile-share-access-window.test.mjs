import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("custom release dates remain controlled and are validated without reverting", async () => {
  const [accessApi] = await Promise.all([ read("app/api/pilot/escalas/[id]/acessos/route.ts"),
  ]);
  assert.match(accessApi, /endsAt <= Date\.now\(\)/);
  assert.doesNotMatch(accessApi, /startsAt < scheduleStartsAt/);
  assert.doesNotMatch(accessApi, /endsAt > scheduleEndsAt/);
});
