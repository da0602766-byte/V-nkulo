import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { roleFixture } from "./helpers/role-audit.mjs";
import { DEFAULT_COMMUNITY_HIGHLIGHT, parseCommunityHighlight, TOP_TONES } from "../app/lib/community-highlight.ts";
import { duesNotice } from "../app/lib/dues.ts";
import { arrangeMenu, moveFavorite, readMenuPrefs, toggleFavorite } from "../app/lib/menu-favorites.ts";
import { NUDGE_GAP, NUDGES_A_DAY, noteNudge, pickNudge, readNudgeLog } from "../app/lib/nudges.ts";
import { parseSpace, postReaderSql } from "../app/lib/post-audience.ts";
import { allTips, tipOfDay } from "../app/lib/tips.ts";
import { VERSES, verseOfDay } from "../app/lib/verses.ts";

const FEED = "/api/pilot/publicacoes", GROUPS = `${FEED}/destinos`, TODAY = "/api/pilot/hoje";
const json = async (response, status) => { const text = await response.text(); assert.equal(response.status, status, text); return JSON.parse(text); };

test("publicação dirigida: só o grupo lê, comenta e reage, em todas as portas", async (t) => {
  const f = await roleFixture(); t.after(() => f.db.close());
  const as = (who, path, method = "GET", body) => f.call(path, { cookie: who.cookie, method, body });
  const owner = await f.account("ADMIN_COMUNIDADE", { communityOwner: true }), singer = await f.account("MEMBRO"), guest = await f.account("MEMBRO"), leader = await f.account("MEMBRO"), vice = await f.account("MEMBRO"), other = await f.account("MEMBRO");
  const id = (result) => Number(result.lastInsertRowid);
  const ministry = id(f.db.prepare("INSERT INTO ministerios_comunidade(comunidade_id,nome,categoria,status) VALUES(1,'Louvor de teste','LOUVOR','ATIVO')").run());
  f.db.prepare("INSERT INTO ministerio_voluntarios(comunidade_id,ministerio_id,usuario_id,funcao) VALUES(1,?,?,'Vocal')").run(ministry, singer.id);
  const cell = id(f.db.prepare("INSERT INTO celulas(comunidade_id,nome,responsavel,criado_por,ativo,escopo_confirmado,lider_usuario_id,vice_lider_usuario_id,membros) VALUES(1,'Célula Farol','Liderança','TESTE',1,1,?,?,?)")
    .run(leader.id, vice.id, JSON.stringify([{ name: "Integrante", userId: guest.id, kind: "MEMBER" }, { name: "Visita", kind: "EXTERNAL" }])));
  const base = { titulo: "Ensaio", resumo: "Texto do grupo", conteudo: "Texto do grupo", categoria: "AVISO", status: "PUBLICADA", visibilidade: "COMUNIDADE" };
  const publish = (who, body, status = 201) => as(who, FEED, "POST", { ...base, ...body }).then((response) => json(response, status));

  await publish(owner, { audienciaTipo: "MINISTERIOS", ministerioIds: [], celulaIds: [] }, 400);
  await publish(owner, { audienciaTipo: "MINISTERIOS", celulaIds: [999_999] }, 403);
  await publish(singer, { audienciaTipo: "MINISTERIOS", ministerioIds: [ministry] }, 403);
  const team = Number((await publish(owner, { titulo: "SO-LOUVOR", audienciaTipo: "MINISTERIOS", ministerioIds: [ministry] })).id);
  const group = Number((await publish(owner, { titulo: "SO-CELULA", audienciaTipo: "MINISTERIOS", celulaIds: [cell] })).id);
  const open = Number((await publish(owner, { titulo: "PARA-TODOS", audienciaTipo: "COMUNIDADE" })).id);
  assert.equal(f.db.prepare("SELECT ministerios_json AS alvo FROM publicacoes_piloto WHERE id=?").get(group).alvo, JSON.stringify([`c${cell}`]));

  const readers = { [team]: [owner, singer], [group]: [owner, guest, leader, vice], [open]: [owner, singer, guest, leader, vice, other] };
  for (const who of [owner, singer, guest, leader, vice, other]) {
    const list = (await json(await as(who, `${FEED}?limit=50`), 200)).publicacoes, seen = new Set(list.map((post) => Number(post.id)));
    for (const post of [team, group, open]) {
      const allowed = readers[post].includes(who), status = allowed ? 200 : 404;
      assert.equal(seen.has(post), allowed, `mural ${post}`);
      assert.equal((await as(who, `${FEED}/${post}/comentarios`)).status, status, `ler comentários ${post}`);
      assert.equal((await as(who, `${FEED}/${post}/comentarios`, "POST", { texto: "Que bom!", perfilVisivel: true })).status, allowed ? 201 : 404, `comentar ${post}`);
      assert.equal((await as(who, `${FEED}/${post}/reacoes`, "POST", { tipo: "AMEM" })).status < 300, allowed, `reagir ${post}`);
    }
  }
  assert.deepEqual((await json(await as(guest, `${FEED}?limit=50`), 200)).publicacoes.find((post) => Number(post.id) === group).destinos, [{ k: "c", id: cell, nome: "Célula Farol", tipo: "" }]);

  // O espaço filtra o que a pessoa já podia ler; pedir o de outro grupo não abre nada.
  const inside = async (who, space) => (await json(await as(who, `${FEED}?limit=50&espaco=${space}`), 200)).publicacoes.map((post) => Number(post.id)).filter((post) => [team, group, open].includes(post));
  assert.deepEqual(await inside(singer, `m${ministry}`), [team]); assert.deepEqual(await inside(other, `m${ministry}`), []); assert.deepEqual(await inside(guest, `c${cell}`), [group]);
  assert.deepEqual(await inside(owner, "comunidade"), [open]);
  await json(await as(owner, `${FEED}?espaco=${encodeURIComponent("m1' OR 1=1--")}`), 400);

  const mine = async (who) => (await json(await as(who, GROUPS), 200)).grupos;
  assert.deepEqual((await mine(guest)).map(({ k, id: number, meu, publica }) => ({ k, number, meu, publica })), [{ k: "c", number: cell, meu: true, publica: false }]);
  assert.deepEqual(await mine(other), []);
  assert.ok((await mine(owner)).some((item) => item.k === "m" && item.id === ministry && item.publica && !item.meu));
  assert.equal((await f.call(GROUPS)).status, 401);

  // Saiu do grupo ou a célula fechou: perde o acesso na hora.
  f.db.prepare("UPDATE ministerio_voluntarios SET ativo=0 WHERE usuario_id=?").run(singer.id); f.db.prepare("UPDATE celulas SET ativo=0 WHERE id=?").run(cell);
  assert.equal((await as(singer, `${FEED}/${team}/comentarios`)).status, 404); assert.equal((await as(guest, `${FEED}/${group}/comentarios`)).status, 404);
});

test("o identificador que entra na regra de leitura é sempre um número", () => {
  for (const wrong of ["1 OR 1=1", 1.5, -1, 0, Number.NaN]) assert.throws(() => postReaderSql("p", wrong));
  assert.equal(postReaderSql("p", 1, true), "1 = 1");
  for (const wrong of ["", "m0", "m1x", "x1", "c", "m99999999999", null]) assert.equal(parseSpace(wrong), null, String(wrong));
  assert.deepEqual(parseSpace("c12"), { k: "c", id: 12 }); assert.deepEqual(parseSpace("comunidade"), { all: true });
});

test("cartão do dia: aviso com cor para todos, plano só para quem assina", async (t) => {
  const f = await roleFixture(); t.after(() => f.db.close());
  const as = (who, path, method = "GET", body) => f.call(path, { cookie: who.cookie, method, body });
  const owner = await f.account("ADMIN_COMUNIDADE", { communityOwner: true }), admin = await f.account("ADMIN_COMUNIDADE"), member = await f.account("MEMBRO");
  assert.equal((await f.call(TODAY)).status, 401);
  const save = (who, highlight, status, topDays) => as(who, "/api/pilot/community-highlight", "PATCH", { communityId: 1, highlight, ...(topDays ? { topDays } : {}) }).then((response) => json(response, status));
  await save(member, { cardVerse: false }, 403); await save(owner, { topTone: "url(x)" }, 400);
  await save(owner, { topText: "Culto às 18h", topOn: true, topTone: "VINHO", cardEvent: false }, 200, 7);
  const day = await json(await as(member, TODAY), 200);
  assert.deepEqual(day.aviso, { texto: "Culto às 18h", cor: "VINHO" }); assert.deepEqual(day.mostrar, { versiculo: true, evento: false }); assert.equal(day.plano, null);
  await save(owner, { topOn: false }, 200); assert.equal((await json(await as(member, TODAY), 200)).aviso, null);

  const contract = { id: "gratuito", nome: "Contrato de teste", descricao: "", valor_centavos: 5000, periodicidade: "MENSAL", duracao_dias: 30, ativo: true, contratavel: true, destaque: false, personalizado: false, modulos: ["events", "ministries", "cells", "people"], recursos: ["feed", "requests"], limites: { usuarios: null, administradores: null, cadastros: null, celulas: null, ministerios: null }, condicoes: "", versao: 1 };
  f.db.prepare("INSERT INTO assinaturas_comunidade(comunidade_id,plano_id,status,contrato,fundamento,aprovado_por,termina_em) VALUES(1,'gratuito','ATIVA',?,'GRATUITO',?,?)").run(JSON.stringify(contract), owner.id, new Date(Date.now() - 5.5 * 86_400_000).toISOString());
  const late = await json(await as(owner, TODAY), 200);
  assert.equal(late.plano.late, true); assert.match(late.plano.t, /venceu há 5 dias/);
  for (const who of [admin, member]) assert.equal((await json(await as(who, TODAY), 200)).plano, null, "dinheiro não aparece para mais ninguém");
});

test("recado do plano: avisa uma semana antes e depois do vencimento", () => {
  const now = Date.parse("2026-12-31T12:00:00Z"), at = (days) => new Date(now + days * 86_400_000).toISOString(), say = (status, days) => duesNotice({ status, termina_em: days === null ? null : at(days) }, now);
  assert.equal(say("ATIVA", null), null); assert.equal(say("ATIVA", 8), null); assert.equal(say("PENDENTE", -3), null);
  assert.deepEqual([say("ATIVA", 3).late, say("ATIVA", 3).t], [false, "O plano vence em 3 dias"]);
  assert.deepEqual([say("ATIVA", -1).late, say("ATIVA", -1).t], [true, "O plano venceu há 1 dia"]); assert.equal(say("ATIVA", -.2).t, "O plano venceu hoje"); assert.equal(say("SUSPENSA", 40).late, true);
});

test("destaque antigo continua valendo e a cor é uma das oferecidas", () => {
  const { topTone, cardVerse, cardEvent, ...before } = DEFAULT_COMMUNITY_HIGHLIGHT;
  assert.deepEqual([topTone, cardVerse, cardEvent], ["COMUNIDADE", true, true]);
  assert.deepEqual(parseCommunityHighlight(before), DEFAULT_COMMUNITY_HIGHLIGHT);
  for (const tone of TOP_TONES) assert.equal(parseCommunityHighlight({ ...DEFAULT_COMMUNITY_HIGHLIGHT, topTone: tone }).topTone, tone);
  for (const wrong of ["", "red", 1, null]) assert.throws(() => parseCommunityHighlight({ ...DEFAULT_COMMUNITY_HIGHLIGHT, topTone: wrong })); assert.throws(() => parseCommunityHighlight({ ...DEFAULT_COMMUNITY_HIGHLIGHT, cardVerse: "sim" }));
});

test("menu: favoritas primeiro e nenhum aviso some dentro de um grupo fechado", () => {
  const areas = ["inicio", "fio", "eventos", "pessoas", "ministerios", "celulas"].map((id) => ({ id, g: "Comunidade" })).concat([{ id: "solicitacoes", g: "Cuidado" }, { id: "visitantes", g: "Cuidado", n: 2 }, { id: "mensagens", g: "Cuidado" }, { id: "comunidade", g: "Operação" }, { id: "redes", g: "Operação" }]);
  areas.find((area) => area.id === "ministerios").n = 3;
  const start = arrangeMenu(areas, {}, "inicio");
  assert.deepEqual(start.fav.map((area) => area.id), ["inicio", "fio", "eventos", "solicitacoes", "mensagens"]);
  assert.deepEqual(start.groups.map(({ g, open, fixed, n, shown }) => [g, open, fixed, n, shown.length]), [["Comunidade", false, false, 3, 0], ["Cuidado", true, true, 0, 1], ["Operação", false, false, 0, 0]]);
  const here = arrangeMenu(areas, {}, "pessoas").groups[0]; assert.deepEqual(here.shown.map((area) => area.id), ["pessoas"], "a área aberta continua à vista");
  const all = [...start.fav, ...start.groups.flatMap((group) => group.list)]; assert.equal(new Set(all).size, areas.length, "nenhuma área se perde");
  assert.equal(arrangeMenu(areas, { fav: ["redes", "sumiu"], open: { Comunidade: true } }, "inicio").groups[0].open, true);
  assert.deepEqual(toggleFavorite(["a"], "b"), ["a", "b"]); assert.deepEqual(toggleFavorite(["a", "b"], "a"), ["b"]);
  assert.deepEqual(moveFavorite(["a", "b", "c"], "c", -1), ["a", "c", "b"]); assert.deepEqual(moveFavorite(["a"], "a", 1), ["a"]);
  for (const raw of [null, "x", "[]", '{"fav":3,"open":[1]}']) assert.deepEqual(readMenuPrefs(raw), {});
});

test("balõezinhos: três por dia no máximo, com folga e sem insistir", () => {
  const day = "2026-12-31", options = ["a", "b", "c", "d", "e"].map((id) => ({ id, at: id, text: id }));
  let log = readNudgeLog(null, day), now = 1_000_000; const shown = [];
  for (let turn = 0; turn < 8; turn += 1, now += NUDGE_GAP) { const item = pickNudge(options, log, now); if (item) { shown.push(item.id); log = noteNudge(log, item.id, now); assert.equal(pickNudge(options, log, now + NUDGE_GAP - 1), null, "espera a folga"); } }
  assert.equal(shown.length, NUDGES_A_DAY); assert.equal(new Set(shown).size, NUDGES_A_DAY);
  const next = readNudgeLog(JSON.stringify(log), "2027-01-01"); assert.equal(next.shown.length, 0); assert.ok(!shown.includes(pickNudge(options, next, now).id), "assunto de ontem descansa hoje");
  assert.equal(pickNudge(options, { ...log, shown: [], last: 0, off: true }, now), null, "quem fechou não vê mais no dia");
  assert.equal(pickNudge([...options, { id: "z", at: "z", text: "z", live: true }], readNudgeLog(null, day), now).id, "z");
  assert.equal(pickNudge([{ id: "u", at: "u", text: "u", once: true }], { ...next, past: { u: "2026-01-01" } }, now), null);
});

test("palavra do dia e curiosidades: cabem no cartão e respeitam quem lê", async () => {
  for (const { r, t } of VERSES) { assert.ok(t.length <= 117 && /^\p{Lu}/u.test(t), r); assert.match(r, /^\d? ?\p{L}+ \d+:\d+$/u); }
  assert.equal(verseOfDay(new Date(2026, 11, 31, 0, 1)), verseOfDay(new Date(2026, 11, 31, 23, 59))); assert.notEqual(verseOfDay(new Date(2026, 11, 31)), verseOfDay(new Date(2027, 0, 1)));
  assert.match(await readFile(new URL("../app/creditos/page.tsx", import.meta.url), "utf8"), /Bíblia Livre.*Creative Commons Atribuição 3\.0/);
  const member = { permissions: [], areas: ["inicio", "fio"], sections: [], owner: false };
  for (let day = 0; day < allTips.length * 2; day += 1) { const tip = tipOfDay(new Date(2027, 0, 1 + day), member); assert.ok(tip && !tip.needs && !tip.owner && (!tip.area || member.areas.includes(tip.area)), tip?.id); }
});
