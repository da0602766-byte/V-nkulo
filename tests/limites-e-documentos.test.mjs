import assert from "node:assert/strict";
import test from "node:test";
import { handoffType, plainFileName, putParcel, readParcel } from "../app/lib/device-handoff.ts";
import { toHex, toHsl } from "../app/vk/tone.ts";
import { roleFixture } from "./helpers/role-audit.mjs";

const PEDIDOS = "/api/pilot/solicitacoes", LIMITES = "/api/pilot/solicitacoes/limites";
function bucket() {
  const files = new Map();
  return { files, async put(key, value, options = {}) { files.set(key, { bytes: new Uint8Array(await new Response(value).arrayBuffer()), ...options }); return { key }; },
    async get(key) { const file = files.get(key); return file ? { body: new Response(file.bytes).body, size: file.bytes.length, httpMetadata: file.httpMetadata, arrayBuffer: async () => file.bytes.buffer } : null; },
    async delete(key) { for (const one of [key].flat()) files.delete(one); }, async head(key) { return files.has(key) ? { key } : null; }, async list() { return { objects: [...files.keys()].map((key) => ({ key })), truncated: false }; } };
}
async function setup(t) {
  const f = await roleFixture(); t.after(() => f.db.close());
  f.env.BUCKET = bucket();
  const owner = await f.account("ADMIN_COMUNIDADE", { communityOwner: true }), member = await f.account("MEMBRO"), other = await f.account("MEMBRO");
  const send = async (who, path, body, method = "POST") => { const response = await f.call(path, { cookie: who.cookie, method, body }); return { status: response.status, data: await response.json().catch(() => null), response }; };
  const ask = (who, tipo) => send(who, PEDIDOS, { tipo, titulo: "Pedido de teste", descricao: "Texto fictício para o teste de limite.", visibilidade: "PRIVADA" });
  const raw = (who, path, bytes, name, method = "PUT") => f.worker.fetch(new Request(`https://audit.invalid${path}`, { method, headers: { cookie: who.cookie, origin: "https://audit.invalid", "content-type": "application/octet-stream", "x-vinkulo-name": encodeURIComponent(name), "cf-connecting-ip": "192.0.2.9" }, body: bytes }), f.env, f.context);
  return { ...f, owner, member, other, send, ask, raw };
}

test("oração e visita têm limite por hora e por dia, por pessoa e por tipo", async (t) => {
  const f = await setup(t), status = [];
  for (let i = 0; i < 4; i += 1) status.push((await f.ask(f.member, "ORACAO")).status);
  assert.deepEqual(status, [201, 201, 201, 429]);
  assert.deepEqual([(await f.ask(f.member, "VISITA")).status, (await f.ask(f.member, "VISITA")).status, (await f.ask(f.member, "VISITA")).status], [201, 201, 429]);
  const stop = await f.ask(f.member, "ORACAO"); assert.match(stop.data.error, /limite/i); assert.ok(Number(stop.response.headers.get("retry-after")) > 0);
  assert.equal((await f.ask(f.other, "ORACAO")).status, 201, "o limite de um não atinge o outro");
  // A janela venceu: volta a aceitar.
  f.db.prepare("UPDATE controlled_auth_rate_limits SET expira_em=expira_em-3601").run(); assert.equal((await f.ask(f.member, "ORACAO")).status, 201);
  assert.equal(f.db.prepare("SELECT COUNT(*) n FROM solicitacoes_comunidade WHERE solicitante_id=?").get(f.member.id).n, 6);
});

test("a gestão muda o limite e pausa por hora ou por dia, para todos ou para uma pessoa", async (t) => {
  const f = await setup(t);
  assert.equal((await f.send(f.member, LIMITES, { grupo: "ORACAO", hora: 20, dia: 50 })).status, 403);
  for (const body of [{ grupo: "ORACAO", hora: 21, dia: 50 }, { grupo: "ORACAO", hora: 5, dia: 2 }, { grupo: "X", pausa: "DIA" }, { grupo: "ORACAO", pausa: "SEMPRE" }, { grupo: "ORACAO", hora: 0, dia: 1 }]) assert.equal((await f.send(f.owner, LIMITES, body)).status, 400, JSON.stringify(body));
  assert.equal((await f.send(f.owner, LIMITES, { grupo: "ORACAO", hora: 1, dia: 1 })).status, 200);
  assert.equal((await f.ask(f.member, "ORACAO")).status, 201); assert.equal((await f.ask(f.member, "ORACAO")).status, 429);
  assert.equal((await f.send(f.owner, LIMITES, { grupo: "VISITA", pausa: "HORA" })).status, 200); assert.ok((await f.ask(f.other, "VISITA")).status >= 400); assert.equal((await f.ask(f.other, "ORACAO")).status, 201);
  const seen = (await f.send(f.other, LIMITES, undefined, "GET")).data; assert.ok(seen.fechados.VISITA); assert.equal(seen.pessoas, undefined, "membro não vê quem está pausado");
  assert.equal((await f.send(f.owner, LIMITES, { grupo: "VISITA", pausa: "" })).status, 200); assert.equal((await f.ask(f.other, "VISITA")).status, 201);
  assert.equal((await f.send(f.owner, LIMITES, { pessoa: f.other.id, pausa: "DIA" })).status, 200); assert.ok((await f.ask(f.other, "OUTROS")).status >= 400); assert.ok((await f.ask(f.other, "VISITA")).status >= 400);
  const foreign = await f.account("MEMBRO", { community: 2 }); assert.equal((await f.send(f.owner, LIMITES, { pessoa: foreign.id, pausa: "DIA" })).status, 404);
  assert.equal((await f.send(f.owner, LIMITES, { pessoa: f.owner.id, pausa: "DIA" })).status, 400);
});

test("comentários em rajada param, e o limite se refaz sozinho", async (t) => {
  const f = await setup(t), post = Number(f.db.prepare("INSERT INTO publicacoes_piloto(comunidade_id,titulo,resumo,conteudo,categoria,visibilidade,status,origem,criado_por,canal_feed) VALUES(1,'Teste','','Texto','COMUNIDADE','COMUNIDADE','PUBLICADA','COMUNIDADE',?,1)").run(f.owner.id).lastInsertRowid);
  let blocked = 0, sent = 0; for (let i = 0; i < 40; i += 1) { const { status } = await f.send(f.member, `/api/pilot/publicacoes/${post}/comentarios`, { conteudo: `Comentário ${i}`, texto: `Comentário ${i}` }); if (status === 429) blocked += 1; else if (status < 300) sent += 1; else assert.fail(String(status)); }
  assert.ok(sent >= 5 && blocked > 0, `${sent}/${blocked}`);
});

test("documentos do ministério: quem participa anexa, quem não participa não vê, e arquivo disfarçado não entra", async (t) => {
  const f = await setup(t), team = Number(f.db.prepare("INSERT INTO ministerios_comunidade(comunidade_id,nome,status,criado_por) VALUES(1,'Mídia de teste','ATIVO',?)").run(f.owner.id).lastInsertRowid), base = `/api/pilot/ministerios/${team}/documentos`;
  f.db.prepare("INSERT INTO ministerio_voluntarios(comunidade_id,ministerio_id,usuario_id,funcao,ativo) VALUES(1,?,?,'Voz',1)").run(team, f.member.id);
  const pdf = new TextEncoder().encode("%PDF-1.4 documento fictício");
  const saved = await f.raw(f.member, base, pdf, "Repertório de domingo.pdf"); assert.equal(saved.status, 201, await saved.clone().text());
  const { id } = await saved.json(), list = await (await f.call(base, { cookie: f.member.cookie })).json(); assert.equal(list.documentos.length, 1); assert.equal(list.documentos[0].nome, "Repertório de domingo.pdf"); assert.equal(list.documentos[0].canDelete, true);
  const file = await f.call(`${base}/${id}`, { cookie: f.member.cookie }); assert.equal(file.status, 200); assert.match(file.headers.get("content-disposition"), /^attachment/); assert.equal(file.headers.get("x-content-type-options"), "nosniff"); assert.deepEqual(new Uint8Array(await file.arrayBuffer()), pdf);
  assert.match((await f.call(`${base}/${id}?ver=1`, { cookie: f.member.cookie })).headers.get("content-disposition"), /^inline/);
  for (const [name, text] of [["virus.pdf", "MZ\u0090 programa"], ["pagina.html", "<script>1</script>"], ["imagem.svg", "<svg onload=1>"], ["foto.png", "<html>"], ["sem-extensao", "%PDF-"], ["planilha.xlsm", "PK\u0003\u0004"]]) assert.equal((await f.raw(f.member, base, new TextEncoder().encode(text), name)).status, 415, name);
  assert.equal((await f.raw(f.member, base, new Uint8Array(), "vazio.pdf")).status, 400);
  let burst = 0; for (let i = 0; i < 6; i += 1) burst = (await f.raw(f.member, base, new Uint8Array(), "vazio.pdf")).status; assert.equal(burst, 429, "envio em rajada para");
  f.db.exec("DELETE FROM controlled_auth_rate_limits");
  for (const [who, expected] of [[f.other, 404], [await f.account("ADMIN_COMUNIDADE", { community: 2, communityOwner: true }), 404]]) {
    assert.equal((await f.call(`${base}/${id}`, { cookie: who.cookie })).status, expected); assert.equal((await f.call(base, { cookie: who.cookie })).status, expected); assert.ok((await f.raw(who, base, pdf, "a.pdf")).status >= 403); assert.ok((await f.call(`${base}/${id}`, { cookie: who.cookie, method: "DELETE" })).status >= 403);
  }
  assert.equal((await f.call(`${base}/${id}`)).status, 401);
  assert.equal((await f.call(`${base}/${id}`, { cookie: f.owner.cookie, method: "DELETE" })).status, 200); assert.equal(f.env.BUCKET.files.size, 0); assert.equal((await f.call(`${base}/${id}`, { cookie: f.member.cookie })).status, 404);
});

test("entrega para o app: o arquivo é só de quem enviou, some em dois minutos e nunca abre como página", async (t) => {
  assert.equal(handoffType("text/html"), "application/octet-stream"); assert.match(plainFileName("Cânticos & avisos.pdf"), /^Canticos[-.\w]*avisos\.pdf$/); assert.match(plainFileName('..\\"x\r\n.pdf'), /^[A-Za-z0-9][A-Za-z0-9._-]*$/);
  const bytes = new TextEncoder().encode("dados").buffer, now = Date.now(), token = putParcel(1, "a.png", "image/png", bytes, now);
  assert.ok(readParcel(1, token, now)); assert.equal(readParcel(2, token, now), null); assert.equal(readParcel(1, token, now + 120_001), null);
  const f = await setup(t), put = await f.raw(f.member, "/api/storage/entrega", new TextEncoder().encode("\x89PNG teste"), "qr-code.png"); assert.equal(put.status, 201, await put.clone().text());
  const { url } = await put.json(), got = await f.call(url, { cookie: f.member.cookie }); assert.equal(got.status, 200); assert.match(got.headers.get("content-disposition"), /attachment.*qr-code\.png/);
  assert.equal((await f.call(url, { cookie: f.other.cookie })).status, 404); assert.ok([401, 404].includes((await f.call(url)).status));
});

test("cor do chat: ida e volta mantém a cor", () => {
  for (const hex of ["#7c3aed", "#000000", "#ffffff", "#0b7a53", "#ff8296", "#123456"]) {
    const back = toHex(toHsl(hex)), read = (value) => [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16));
    assert.ok(read(back).every((part, index) => Math.abs(part - read(hex)[index]) <= 4), `${hex} → ${back}`);
  }
});
