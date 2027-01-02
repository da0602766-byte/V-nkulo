import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { roleFixture } from "./helpers/role-audit.mjs";
import { cleanSongQuery, songLink } from "../app/lib/song-search.ts";

// Nenhum teste sai para a internet: Apple, Google e Spotify são respondidos aqui.
const asked = [];
let google = "ok";
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input?.url || input)), headers = new Headers(init?.headers);
  asked.push({ url, headers });
  if (url.hostname === "itunes.apple.com") {
    if (url.searchParams.get("term").includes("fora do ar")) return new Response("", { status: 503 });
    return Response.json({ results: url.searchParams.get("term").includes("nada") ? [] : [
      { trackId: 1, trackName: "Bondade <b>de Deus", artistName: "Cantora Teste", trackTimeMillis: 301000, trackViewUrl: "https://music.apple.com/br/album/x/1?i=2&uo=4", previewUrl: "https://audio-ssl.itunes.apple.com/a/mzaf_1.plus.aac.p.m4a" },
      { trackId: 2, trackName: "Outra canção", artistName: "Banda Teste", trackTimeMillis: 1000, trackViewUrl: "https://golpe.invalid/x", previewUrl: "https://audio-ssl.itunes.apple.com.golpe.invalid/a.m4a" },
    ] });
  }
  if (url.hostname === "www.googleapis.com") return google === "ok" ? Response.json({ items: [{ id: { videoId: "abcdefghijk" }, snippet: { title: "Bondade de Deus &amp; coral", channelTitle: "Canal" } }] }) : new Response("", { status: 403 });
  if (url.pathname === "/oembed") return Response.json({ title: "Nome do vídeo" });
  throw new Error(`rede fora do teste: ${url.hostname}`);
};
const json = async (response, status) => { const text = await response.text(); assert.equal(response.status, status, text); return JSON.parse(text); };
const load = (path, mocks = {}) => { const exports = {}; vm.runInNewContext(ts.transpileModule(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, require: (name) => mocks[name] || {}, URLSearchParams, Intl, Date }); return exports; };
const SONGS = "/api/pilot/ministerios/musicas", KEY = "/api/proprietario/integracoes/youtube", NOTICES = "/api/proprietario/avisos", PANEL = "/api/proprietario/painel";
// Montada aos pedaços: não é uma chave de verdade.
const fake = ["AI", "za"].join("") + "x".repeat(35);

test("painel, avisos e chave do YouTube são só do proprietário", async () => {
  const f = await roleFixture();
  try {
    const system = await f.account("ADMIN_COMUNIDADE", { owner: true }), church = await f.account("ADMIN_COMUNIDADE", { communityOwner: true }), member = await f.account("MEMBRO");
    for (const path of [PANEL, NOTICES, `${NOTICES}?publico=TODOS`, KEY]) {
      await json(await f.call(path), 401);
      for (const who of [church, member]) await json(await f.call(path, { cookie: who.cookie }), 403);
      assert.equal((await f.call(path, { cookie: system.cookie })).headers.get("cache-control"), "no-store");
    }
    for (const who of [church, member]) {
      await json(await f.call(NOTICES, { cookie: who.cookie, method: "POST", body: { titulo: "Golpe", texto: "Clique aqui", publico: "TODOS", total: 3 } }), 403);
      await json(await f.call(KEY, { cookie: who.cookie, method: "PUT", body: { chave: fake } }), 403);
      await json(await f.call(KEY, { cookie: who.cookie, method: "DELETE" }), 403);
    }
    const outside = (path, method, body) => f.worker.fetch(new Request(`https://audit.invalid${path}`, { method, headers: { cookie: system.cookie, origin: "https://golpe.invalid", "content-type": "application/json", "cf-connecting-ip": "192.0.2.250" }, body: JSON.stringify(body) }), f.env, f.context);
    assert.equal((await outside(KEY, "PUT", { chave: fake })).status, 403, "outro site não guarda chave");
    assert.equal((await outside(NOTICES, "POST", { titulo: "Golpe", texto: "Clique aqui", publico: "TODOS", total: 3 })).status, 403, "outro site não manda aviso");
    assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM notificacoes_sistema WHERE titulo='Golpe'").get().n, 0);
    const panel = await json(await f.call(PANEL, { cookie: system.cookie }), 200);
    assert.equal(panel.meses.length, 12);
    assert.ok(!/@|senha|token/i.test(JSON.stringify(panel)), "o início não leva e-mail, senha nem token");
  } finally { f.db.close(); }
});

test("aviso geral chega uma vez a cada pessoa, pede a contagem vista e pode ser recolhido", async () => {
  const f = await roleFixture();
  try {
    const system = await f.account("ADMIN_COMUNIDADE", { owner: true }), church = await f.account("ADMIN_COMUNIDADE", { communityOwner: true }), member = await f.account("MEMBRO"), off = await f.account("MEMBRO");
    f.db.prepare("UPDATE usuarios SET ativo=0 WHERE id=?").run(off.id);
    const as = (path, method, body) => f.call(path, { cookie: system.cookie, method, body }), got = (id) => f.db.prepare("SELECT COUNT(*) AS n FROM notificacoes_sistema WHERE titulo='Novidade' AND usuario_id=?").get(id).n;
    const only = (await json(await as(`${NOTICES}?publico=RESPONSAVEIS&comunidadeId=1`), 200)).total, all = (await json(await as(`${NOTICES}?publico=TODOS&comunidadeId=1`), 200)).total;
    assert.equal(only, 1); assert.ok(all > only);
    const text = { titulo: "Novidade", texto: "A escala agora tem repertório.", comunidadeId: 1 };
    await json(await as(NOTICES, "POST", { ...text, publico: "TODOS", total: all + 1 }), 409);
    await json(await as(NOTICES, "POST", { ...text, publico: "QUALQUER", total: all }), 400);
    await json(await as(NOTICES, "POST", { ...text, titulo: "", publico: "TODOS", total: all }), 400);
    const { aviso } = await json(await as(NOTICES, "POST", { ...text, publico: "RESPONSAVEIS", total: only }), 200);
    assert.deepEqual([got(church.id), got(member.id), got(off.id)], [1, 0, 0]);
    await json(await as(`${NOTICES}?id=${aviso.id}`, "DELETE"), 200);
    assert.equal(got(church.id), 0);
    await json(await as(`${NOTICES}?id=${aviso.id}`, "DELETE"), 404); await json(await as(`${NOTICES}?id=%25`, "DELETE"), 400);
  } finally { f.db.close(); }
});

test("a chave do YouTube fica cifrada e nunca volta", async () => {
  const f = await roleFixture();
  try {
    const system = await f.account("ADMIN_COMUNIDADE", { owner: true }), as = (method, body) => f.call(KEY, { cookie: system.cookie, method, body });
    await json(await as("PUT", { chave: "errada" }), 400);
    google = "recusa"; await json(await as("PUT", { chave: fake }), 400); google = "ok";
    assert.equal((await json(await as("GET"), 200)).configured, false, "chave recusada não é guardada");
    const saved = await json(await as("PUT", { chave: fake }), 200);
    assert.deepEqual([saved.configured, Object.keys(saved).sort().join()], [true, "checkedAt,configured"]);
    const everything = JSON.stringify(f.db.prepare("SELECT * FROM configuracoes").all()) + JSON.stringify(f.db.prepare("SELECT * FROM auditoria_piloto").all()) + await (await as("GET")).text() + await (await f.call(PANEL, { cookie: system.cookie })).text();
    assert.ok(!everything.includes(fake));
    const call = asked.filter((item) => item.url.hostname === "www.googleapis.com").at(-1);
    assert.ok(!call.url.href.includes(fake), "a chave não vai no endereço"); assert.equal(call.headers.get("x-goog-api-key"), fake);
    assert.equal((await json(await as("DELETE"), 200)).configured, false);
  } finally { google = "ok"; f.db.close(); }
});

test("a busca de músicas é só do Louvor e não conta quem perguntou", async () => {
  const f = await roleFixture();
  try {
    const leader = await f.account("ADMIN_COMUNIDADE", { communityOwner: true }), member = await f.account("MEMBRO");
    const make = (category, community = 1) => Number(f.db.prepare("INSERT INTO ministerios_comunidade(comunidade_id,nome,categoria,status,responsavel_usuario_id) VALUES(?,?,?,'ATIVO',?)").run(community, `Teste ${category} ${community}`, category, leader.id).lastInsertRowid);
    const worship = make("LOUVOR"), welcome = make("RECEPCAO"), ask = (who, id, query) => f.call(`${SONGS}?ministerioId=${id}&${new URLSearchParams(query)}`, { cookie: who.cookie });
    await json(await f.call(`${SONGS}?ministerioId=${worship}&q=bondade`), 401);
    await json(await ask(leader, welcome, { q: "bondade" }), 403); await json(await ask(member, worship, { q: "bondade" }), 403); await json(await ask(leader, 999999, { q: "bondade" }), 403);
    await json(await ask(leader, worship, { q: "ab" }), 400);
    asked.length = 0;
    const found = await json(await ask(leader, worship, { q: "Bondade de Deus" }), 200);
    assert.ok(!/[<>]/.test(JSON.stringify(found.songs))); assert.equal(found.songs[0].segundos, 301); assert.equal(found.songs[0].apple, "https://music.apple.com/br/album/x/1?i=2"); assert.equal(found.songs[1].apple, "", "link de outro site é jogado fora");
    assert.deepEqual(found.songs.map((song) => Boolean(song.trecho)), [true, false], "só toca som da Apple");
    await json(await ask(leader, worship, { q: "bondade  de DEUS" }), 200);
    assert.equal(asked.length, 1, "a mesma busca não sai duas vezes");
    assert.ok(!/cookie|authorization/i.test([...asked[0].headers.keys()].join())); assert.ok(!asked[0].url.href.includes("audit"));
    assert.deepEqual((await json(await ask(leader, worship, { q: "nada disso" }), 200)).songs, []);
    await json(await ask(leader, worship, { q: "fora do ar" }), 503);
    assert.equal((await json(await ask(leader, worship, { video: "Bondade de Deus" }), 200)).video, null, "sem chave não há vídeo");
    const pasted = await json(await ask(leader, worship, { link: "https://youtu.be/abcdefghijk?si=rastro" }), 200);
    assert.deepEqual([pasted.link.url, pasted.titulo], ["https://www.youtube.com/watch?v=abcdefghijk", "Nome do vídeo"]);
    await json(await ask(leader, worship, { link: "http://169.254.169.254/latest" }), 400);
    const status = []; for (let i = 0; i < 22; i += 1) status.push((await ask(leader, worship, { q: `canção ${i}` })).status);
    assert.ok(status.includes(429), "há limite por pessoa");
  } finally { f.db.close(); }
});

test("link colado: só YouTube e Spotify, sem rastreio", () => {
  for (const good of ["https://www.youtube.com/watch?v=abcdefghijk&list=1", "https://m.youtube.com/shorts/abcdefghijk", "https://music.youtube.com/watch?v=abcdefghijk&si=1"]) assert.equal(songLink(good)?.url, "https://www.youtube.com/watch?v=abcdefghijk");
  assert.equal(songLink(`https://open.spotify.com/intl-pt/track/${"a".repeat(22)}?si=rastro`)?.url, `https://open.spotify.com/track/${"a".repeat(22)}`);
  for (const bad of ["", "http://youtube.com/watch?v=abcdefghijk", "https://youtube.com.golpe.invalid/watch?v=abcdefghijk", "https://a@youtube.com/watch?v=abcdefghijk", "https://youtube.com:8443/watch?v=abcdefghijk", "javascript:alert(1)", "https://open.spotify.com/playlist/x"]) assert.equal(songLink(bad), null, bad);
  assert.equal(cleanSongQuery(" a\u0000  <b> ").includes("<"), false); assert.equal(cleanSongQuery("x".repeat(500)).length, 80);
});

test("contas do início: receita mensal, doze meses e endereços antigos", () => {
  const { monthlyCents, fillMonths } = load("app/lib/owner-overview.ts"), { readPlace } = load("app/vk/owner/model.ts");
  assert.equal(monthlyCents('{"valor_centavos":12000,"periodicidade":"ANUAL"}', "PAGO"), 1000); assert.equal(monthlyCents('{"valor_centavos":4900,"periodicidade":"MENSAL"}', "PAGO"), 4900);
  assert.equal(monthlyCents('{"valor_centavos":4900,"periodicidade":"MENSAL"}', "ISENCAO"), 0); assert.equal(monthlyCents("quebrado", "PAGO"), 0);
  // 1º de janeiro às 2h em Londres ainda é dezembro no Brasil.
  const months = fillMonths(Date.parse("2027-01-01T02:00:00Z"), { pessoas: 5, comunidades: 1 }, [{ mes: "2026-12", n: 3 }], []);
  assert.deepEqual([months[0].mes, months.at(-1).mes, months.length, months[0].totalPessoas, months.at(-1).totalPessoas], ["2026-01", "2026-12", 12, 5, 8]);
  const at = (search) => { const place = readPlace(search); return `${place.area}:${place.sub}`; };
  assert.deepEqual(["", "?tab=requests", "?tab=audit", "?tab=planos", "?tab=saude&ver=limpeza", "?tab=<script>"].map(at), ["inicio:", "pedidos:comunidades", "saude:registro", "planos:", "saude:limpeza", "inicio:"]);
});
