import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("Termos e Privacidade dizem o que o sistema faz hoje", async () => {
  const [terms, privacy, calendar, removal] = await Promise.all(["app/termos/page.tsx", "app/privacidade/page.tsx", "app/lib/outside-calendar.ts", "app/lib/delete-user-account.ts"].map(read));
  assert.doesNotMatch(terms, /depende de convite individual/);
  assert.match(terms, /conta gratuita/); assert.match(terms, /não abre nenhuma comunidade/);
  assert.match(privacy, /5\.1 Calendários de fora/); assert.match(privacy, /cifrados no servidor/); assert.match(privacy, /não o CPF completo/);
  // O texto promete cifra e exclusão: se o código mudar, o texto precisa mudar junto.
  assert.match(calendar, /AES-GCM/); assert.match(removal, /OUTSIDE_PREFIX/);
});

test("a amostra de boas-vindas cumprimenta a pessoa, não a igreja", async () => {
  const [board, build, dashboard] = await Promise.all(["app/vk/manage/Board.tsx", "app/vk/manage/Build.tsx", "app/components/PilotDashboard.tsx"].map(read));
  assert.match(board, /<Build person=\{person\} \/>/); assert.match(build, /<Tour data=\{tour\} name=\{person\} preview/); assert.match(dashboard, /<Board [^>]*person=\{identity\.nome\}/);
});
