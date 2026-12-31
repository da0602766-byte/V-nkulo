import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { applyChanges, changesSince, inOrder, knownOf, parseKnown, versionOf, WEEK_POSTS } from "../app/lib/navigation-sync.ts";
import { roleFixture } from "./helpers/role-audit.mjs";

const SYNC = "/api/pilot/sincronizar", MURAL = "/api/pilot/publicacoes";
const stamp = (days) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 19).replace("T", " ");
async function setup(t, posts = 40) {
  const f = await roleFixture(); t.after(() => f.db.close());
  const owner = await f.account("ADMIN_COMUNIDADE", { communityOwner: true }), member = await f.account("MEMBRO");
  const add = f.db.prepare("INSERT INTO publicacoes_piloto(comunidade_id,titulo,resumo,conteudo,categoria,visibilidade,status,origem,criado_por,canal_feed,criado_em) VALUES(?,?,'',?,'COMUNIDADE','COMUNIDADE','PUBLICADA','COMUNIDADE',?,1,?)");
  const post = (title, days, community = 1) => Number(add.run(community, title, `Texto de ${title}`, owner.id, stamp(days)).lastInsertRowid);
  f.db.exec("DELETE FROM publicacoes_piloto"); f.db.exec("BEGIN"); for (let i = 0; i < posts; i += 1) post(`Aviso ${i}`, 10 + i / 20); f.db.exec("COMMIT");
  const sync = async (who, copy) => { const response = await f.call(SYNC, { cookie: who.cookie, method: "POST", body: copy ? { escopo: copy.escopo, publicacoes: knownOf(copy.posts), eventos: knownOf(copy.events), escalas: [] } : {} }); return { status: response.status, data: await response.json() }; };
  const keep = (data, copy) => ({ escopo: data.escopo, posts: applyChanges(data.publicacoes, data.completo ? {} : copy?.posts || {}), events: applyChanges(data.eventos, data.completo ? {} : copy?.events || {}), order: data.publicacoes.ordem });
  return { ...f, owner, member, post, sync, keep, get: async (path, who) => (await f.call(path, { cookie: who.cookie })).json() };
}

test("regras: só volta o que mudou, o que saiu é avisado e buraco pede carga completa", () => {
  const first = [{ id: 3, t: "c" }, { id: 2, t: "b" }, { id: 1, t: "a" }], whole = changesSince(first, []), saved = applyChanges(whole, {});
  assert.deepEqual(inOrder(whole.ordem, saved), first);
  const next = changesSince([{ id: 4, t: "d" }, { id: 3, t: "c" }, { id: 1, t: "A" }], knownOf(saved));
  assert.deepEqual(next.itens.map((entry) => entry.item.id), [4, 1]); assert.deepEqual(next.removidos, [2]);
  const merged = applyChanges(next, saved); assert.deepEqual(inOrder(next.ordem, merged).map((item) => item.t), ["d", "c", "A"]); assert.equal(merged[2], undefined);
  assert.equal(applyChanges(changesSince([{ id: 3, t: "c" }], knownOf(saved)), {}), null);
  assert.deepEqual(parseKnown([[1, "x"], ["1", "x"], [-1, "x"], [2], null, [3, "y".repeat(99)], [4, 5]]), [[1, "x"]]);
  assert.equal(parseKnown(Array.from({ length: 5000 }, (_, i) => [i + 1, "x"])).length, 200);
  assert.equal(new Set(Array.from({ length: 20_000 }, (_, id) => versionOf({ id, n: 0 }))).size, 20_000);
});

test("com 6.000 publicações a primeira visita traz só a semana e a volta traz só o que mudou", async (t) => {
  const f = await setup(t, 6000), week = Array.from({ length: 25 }, (_, i) => f.post(`Semana ${i}`, i / 5));
  f.db.prepare("INSERT INTO eventos_comunidade(comunidade_id,titulo,descricao,inicia_em,termina_em,local,status,criado_por) VALUES(1,'Culto de teste','',?,?,'Templo','PUBLICADO',?)").run(new Date(Date.now() + 86_400_000).toISOString(), new Date(Date.now() + 90_000_000).toISOString(), f.owner.id);
  const started = performance.now(), first = await f.sync(f.member), spent = performance.now() - started;
  assert.equal(first.status, 200); assert.equal(first.data.completo, true); assert.equal(first.data.publicacoes.itens.length, 25); assert.equal(first.data.hasMore, true);
  assert.deepEqual([...first.data.publicacoes.ordem].sort((a, b) => a - b), week); assert.equal(first.data.eventos.itens[0].item.titulo, "Culto de teste");
  const size = JSON.stringify(first.data).length; assert.ok(size < 60_000, `${size} bytes`); assert.ok(spent < 3000, `${spent} ms`);
  let copy = f.keep(first.data);
  const quiet = await f.sync(f.member, copy);
  assert.equal(quiet.data.completo, false); assert.equal(quiet.data.publicacoes.itens.length, 0); assert.equal(quiet.data.eventos.itens.length, 0); assert.deepEqual(quiet.data.publicacoes.removidos, []);
  assert.ok(JSON.stringify(quiet.data).length < 1500, "visita sem novidade quase não gasta dados");
  const fresh = f.post("Novidade", 0); f.db.prepare("UPDATE publicacoes_piloto SET conteudo='Corrigido' WHERE id=?").run(week[3]); f.db.prepare("UPDATE publicacoes_piloto SET status='ARQUIVADA' WHERE id=?").run(week[5]);
  assert.equal((await f.call(`${MURAL}/${week[7]}/reacoes`, { cookie: f.owner.cookie, method: "POST", body: { tipo: "AMEM" } })).status, 200);
  const delta = await f.sync(f.member, copy);
  assert.deepEqual(delta.data.publicacoes.itens.map((entry) => entry.item.id).sort((a, b) => a - b), [week[3], week[7], fresh].sort((a, b) => a - b)); assert.deepEqual(delta.data.publicacoes.removidos, [week[5]]);
  copy = f.keep(delta.data, copy);
  const shown = inOrder(copy.order, copy.posts), whole = f.keep((await f.sync(f.member)).data);
  assert.deepEqual(shown, inOrder(whole.order, whole.posts), "juntar as mudanças dá o mesmo mural que baixar tudo");
  // O histórico continua de onde a semana parou, sem repetir nem pular.
  const older = await f.get(`${MURAL}?limit=20&cursor=${encodeURIComponent(delta.data.nextCursor)}`, f.member);
  assert.equal(older.publicacoes.length, 20); assert.ok(older.publicacoes.every((post) => post.titulo.startsWith("Aviso"))); assert.equal(older.publicacoes[0].titulo, "Aviso 0");
});

test("semana cheia tem teto, e semana vazia mostra as três últimas", async (t) => {
  const f = await setup(t, 12), quiet = await f.sync(f.member);
  assert.equal(quiet.data.publicacoes.itens.length, 3); assert.equal(quiet.data.hasMore, true);
  for (let i = 0; i < 90; i += 1) f.post(`Cheia ${i}`, i / 100);
  const full = await f.sync(f.member); assert.equal(full.data.publicacoes.itens.length, WEEK_POSTS); assert.equal(full.data.hasMore, true);
  const next = await f.get(`${MURAL}?limit=20&cursor=${encodeURIComponent(full.data.nextCursor)}`, f.member); assert.equal(next.publicacoes[0].titulo, `Cheia ${WEEK_POSTS}`);
});

test("saída, retorno e mudança de acesso: a cópia antiga deixa de valer", async (t) => {
  const f = await setup(t, 5), team = Number(f.db.prepare("INSERT INTO ministerios_comunidade(comunidade_id,nome,status,criado_por) VALUES(1,'Louvor de teste','ATIVO',?)").run(f.owner.id).lastInsertRowid);
  f.db.prepare("INSERT INTO ministerio_voluntarios(comunidade_id,ministerio_id,usuario_id,funcao,ativo) VALUES(1,?,?,'Voz',1)").run(team, f.member.id);
  const secret = f.post("Só do louvor", 1);
  f.db.prepare("UPDATE publicacoes_piloto SET audiencia_tipo='MINISTERIOS', ministerios_json=? WHERE id=?").run(JSON.stringify([team]), secret);
  const before = f.keep((await f.sync(f.member)).data); assert.ok(before.posts[secret], "quem é do ministério vê");
  f.db.prepare("UPDATE ministerio_voluntarios SET ativo=0 WHERE usuario_id=?").run(f.member.id);
  const after = await f.sync(f.member, before);
  assert.equal(after.data.completo, true); assert.notEqual(after.data.escopo, before.escopo); assert.ok(!after.data.publicacoes.ordem.includes(secret)); assert.doesNotMatch(JSON.stringify(after.data), /Só do louvor/);
  // A cópia de outra pessoa não vira passe: o escopo é de quem está logado.
  const owner = f.keep((await f.sync(f.owner)).data), borrowed = await f.sync(f.member, owner);
  assert.equal(borrowed.data.completo, true); assert.doesNotMatch(JSON.stringify(borrowed.data), /Só do louvor/);
  f.db.prepare("UPDATE usuario_comunidades SET status='INATIVO' WHERE id=?").run(f.member.membership);
  const out = await f.sync(f.member, before); assert.ok([401, 403].includes(out.status)); assert.equal(out.data.publicacoes, undefined);
  f.db.prepare("UPDATE usuario_comunidades SET status='ATIVO' WHERE id=?").run(f.member.membership);
  const back = await f.sync(f.member, f.keep(after.data)); assert.equal(back.status, 200); assert.ok(!back.data.publicacoes.ordem.includes(secret));
  assert.equal((await f.call(SYNC, { method: "POST", body: {} })).status, 401);
  const foreign = await f.account("MEMBRO", { community: 2 }), other = await f.sync(foreign, before);
  assert.equal(other.data.comunidade, 2); assert.equal(other.data.completo, true); assert.equal(other.data.publicacoes.ordem.length, 0);
});

test("orientação fixada: só a moderação fixa, no máximo três, e ela aparece mesmo antiga", async (t) => {
  const f = await setup(t, 30), ids = f.db.prepare("SELECT id FROM publicacoes_piloto ORDER BY criado_em LIMIT 4").all().map((row) => row.id);
  const pin = async (who, id, acao = "FIXAR") => (await f.call(`${MURAL}/${id}`, { cookie: who.cookie, method: "PATCH", body: { acao } })).status;
  assert.equal(await pin(f.member, ids[0]), 403);
  for (const id of ids.slice(0, 3)) assert.equal(await pin(f.owner, id), 200);
  assert.equal(await pin(f.owner, ids[3]), 409);
  const seen = (await f.sync(f.member)).data; assert.deepEqual(seen.publicacoes.ordem.slice(0, 3).sort(), ids.slice(0, 3).sort());
  assert.ok(seen.publicacoes.itens.slice(0, 3).every((entry) => entry.item.fixada === 1)); assert.equal(seen.publicacoes.ordem.length, 6);
  f.db.prepare("UPDATE publicacoes_piloto SET status='ARQUIVADA' WHERE id=?").run(ids[0]);
  assert.ok(!(await f.sync(f.member)).data.publicacoes.ordem.includes(ids[0]), "fixada e ocultada não vaza"); assert.equal(await pin(f.owner, ids[3]), 200, "a ocultada libera o lugar");
  assert.equal(await pin(f.owner, ids[1], "SOLTAR"), 200); assert.ok(!(await f.sync(f.member)).data.publicacoes.ordem.includes(ids[1]));
  const foreign = f.post("De fora", 0, 2); assert.ok([403, 404].includes(await pin(f.owner, foreign)));
});

test("sair apaga a cópia de navegação e mantém o que a pessoa guardou", async (t) => {
  const f = await setup(t, 1), [copy, keeper, dashboard] = await Promise.all(["lib/navigation-copy.ts", "components/NavigationCopyKeeper.tsx", "components/PilotDashboard.tsx"].map((path) => readFile(new URL(`../app/${path}`, import.meta.url), "utf8")));
  const out = await f.call("/api/auth/logout", { cookie: f.member.cookie, method: "POST" });
  assert.ok(out.headers.getSetCookie().some((cookie) => /^vk_copia=;/.test(cookie) && /Max-Age=0/i.test(cookie)));
  assert.doesNotMatch(copy.replace(/\/\*[\s\S]*?\*\//g, ""), /vinkulo-private-media|deleteDatabase|localStorage/);
  assert.match(keeper, /\/api\/auth\/logout/); assert.match(keeper, /"\/login", "\/sem-comunidade", "\/acesso-negado"/); assert.equal(dashboard.match(/await dropCopies\(\)/g).length, 2);
});
