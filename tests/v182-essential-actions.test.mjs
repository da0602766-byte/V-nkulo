import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("mural keeps typed composer shortcuts above its posts", async () => {
  const home = await read("app/components/CommunityHome.tsx");
  const composer = await read("app/components/feed/FeedComposerBar.tsx");
  assert.match(home, /<FeedComposerBar/);
  for (const intent of ["text", "image", "event"]) assert.ok(composer.includes(`onOpen("${intent}")`));
  assert.match(composer, /className="worship-composer-tools"/);
  assert.match(home, /aria-label="Criar publicação" onSubmit=\{createPost\}/);
  assert.ok(home.indexOf("<FeedComposerBar") < home.indexOf("visiblePosts.map"));
});

test("requests start with a guided shortcut that opens the existing form", async () => {
  const requests = await read("app/components/RequestsWorkspace.tsx");
  assert.ok(requests.indexOf("Como podemos cuidar de você hoje?") < requests.indexOf("Resumo do atendimento"));
  assert.match(requests, /const open = \(event: Event\) => \{ event\.preventDefault\(\); setMode\("member"\); openCreate\("ORACAO"\); \}/);
  assert.match(requests, /compose\.open && <RequestComposer/);
});

test("protected removal explains blockers and owner removal releases commitments", async () => {
  const people = await read("app/components/PeopleWorkspace.tsx");
  const api = await read("app/api/pilot/pessoas/route.ts");
  assert.match(people, /people-removal-guidance/);
  assert.match(people, /Ir para o local/);
  assert.match(api, /deleteUserAccount/);
  assert.match(api, /Participante liberado da escala/);
  assert.match(api, /Integrante removido do ministério/);
  assert.match(api, /Funções e escalas foram liberadas/);
});
