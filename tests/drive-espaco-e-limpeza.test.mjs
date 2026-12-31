import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { sizeText, spaceOf } from "../app/lib/drive-space.ts";
import { roleFixture } from "./helpers/role-audit.mjs";

const URL_ = "/api/storage/limpeza", ACCOUNT = "conta-ficticia@example.invalid";
const sha = (text) => createHash("sha256").update(text).digest("hex"), GB = 1024 ** 3;
test("espaço: avisa em 90%, reconhece cheio e ilimitado, e não inventa quando falta dado", () => {
  assert.equal(spaceOf({ limit: String(15 * GB), usage: String(2 * GB) }).status, "OK"); assert.equal(spaceOf({ limit: "100", usage: "90" }).status, "QUASE"); assert.equal(spaceOf({ limit: "100", usage: "100" }).status, "CHEIO"); assert.equal(spaceOf({ usage: "9" }).status, "OK");
  for (const bad of [null, {}, { limit: "100" }, { limit: "x", usage: "1" }, { limit: "100", usage: -1 }]) assert.equal(spaceOf(bad).status, "DESCONHECIDO");
  assert.deepEqual([500, 2048, 5.5 * 1024 ** 2, 15 * GB].map(sizeText), ["1 KB", "2 KB", "5,5 MB", "15 GB"]);
});

async function setup(t, copies) {
  const f = await roleFixture(), original = globalThis.fetch, member = await f.account("MEMBRO"), other = await f.account("MEMBRO");
  t.after(() => { globalThis.fetch = original; f.db.close(); });
  Object.assign(f.env, { GOOGLE_CLIENT_ID: "teste", GOOGLE_CLIENT_SECRET: "teste-local" });
  const key = await crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", new TextEncoder().encode("vinkulo-google:" + f.env.AUTH_SECRET)), "AES-GCM", false, ["encrypt"]);
  for (const who of [member, other]) { const iv = crypto.getRandomValues(new Uint8Array(12)), cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode("renovar")); f.db.prepare("INSERT INTO google_connections(usuario_id,google_sub,google_email,refresh_token_ciphertext,refresh_token_iv,scopes,drive_enabled) VALUES(?,?,?,?,?,?,1)").run(who.id, `g-${who.id}`, ACCOUNT, Buffer.from(cipher).toString("base64url"), Buffer.from(iv).toString("base64url"), "https://www.googleapis.com/auth/drive.file"); }
  const files = new Map(), trashed = []; let quota = { limit: String(15 * GB), usage: String(14 * GB) };
  const add = (id, more = {}) => { files.set(id, { id, name: `${id}.jpg`, size: "2048", createdTime: "2026-01-01T10:00:00.000Z", trashed: false, ownedByMe: true, shared: false, mimeType: "image/jpeg", ...more, appProperties: { vinkuloManaged: "true", ...more.appProperties } }); return id; };
  const copy = (id, who = member, more = {}) => { const hash = sha(id); f.db.prepare("INSERT INTO user_file_copies(usuario_id,google_account,content_hash,drive_id,name,mime_type,size,status) VALUES(?,?,?,?,?,'image/jpeg',2048,'READY')").run(who.id, ACCOUNT, hash, id, `${id}.jpg`); return add(id, { ...more, appProperties: { vinkuloCopyHash: hash } }); };
  f.db.exec("BEGIN"); for (let i = 0; i < copies; i += 1) copy(`copia-${String(i).padStart(6, "0")}`); f.db.exec("COMMIT");
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(String(input)), method = options.method || "GET";
    if (url.href === "https://oauth2.googleapis.com/token") return Response.json({ access_token: "acesso-teste" });
    assert.equal(url.hostname, "www.googleapis.com"); assert.notEqual(method, "DELETE", "nada é apagado de vez");
    if (url.pathname.endsWith("/about")) return Response.json({ storageQuota: quota });
    if (url.pathname === "/drive/v3/files") { const all = [...files.values()].filter((file) => !file.trashed), from = Number(url.searchParams.get("pageToken") || 0), size = Number(url.searchParams.get("pageSize")); return Response.json({ files: all.slice(from, from + size), ...(from + size < all.length ? { nextPageToken: String(from + size) } : {}) }); }
    const file = files.get(decodeURIComponent(url.pathname.split("/").at(-1))); if (!file) return new Response(null, { status: 404 });
    if (method === "PATCH") { assert.deepEqual(JSON.parse(options.body), { trashed: true }); file.trashed = true; trashed.push(file.id); return Response.json({ id: file.id, trashed: true }); }
    if (url.searchParams.get("alt") === "media") return new Response(file.content || "x");
    return Response.json({ ...file, permissions: [{ type: "user", role: "owner" }], capabilities: { canEdit: true } });
  };
  const call = async (body, who = member, path = URL_) => { const response = await f.call(path, { cookie: who.cookie, method: body ? "POST" : "GET", body: body || undefined }); return { status: response.status, data: await response.json() }; };
  return { ...f, member, other, files, trashed, add, copy, call, setQuota: (next) => { quota = next; } };
}

test("limpeza com 3.000 cópias: lista só as pessoais, em partes, com nome, tamanho e data", async (t) => {
  const f = await setup(t, 3000); let cursor = "", pages = 0; const seen = new Set(), started = performance.now();
  do { const { status, data } = await f.call(null, f.member, `${URL_}${cursor ? `?cursor=${cursor}` : ""}`); assert.equal(status, 200, JSON.stringify(data)); for (const item of data.arquivos) { assert.ok(item.nome && item.tamanho && item.data); assert.ok(!seen.has(item.id)); seen.add(item.id); } assert.equal(data.espaco.status, "QUASE"); cursor = data.next || ""; pages += 1; if (pages % 15 === 0) f.db.exec("DELETE FROM controlled_auth_rate_limits"); } while (cursor);
  assert.equal(seen.size, 3000); assert.ok(pages >= 25); assert.ok(performance.now() - started < 30_000);
});

test("limpeza: comunidade, compartilhado, outra conta e listas de Visitantes ficam protegidos", async (t) => {
  const f = await setup(t, 0), mine = f.copy("minha-foto-antiga"), shared = f.copy("foto-compartilhada", f.member, { shared: true }), theirs = f.copy("foto-de-outra-pessoa", f.other), exported = f.copy("exportacao-lista", f.member, { name: "meus-visitantes-2026-05-01.json" });
  const feed = f.add("capa-da-comunidade"), archive = f.add("lista-da-comunidade", { appProperties: { visitorCommunity: "1" } }), forged = f.add("marca-sem-registro", { appProperties: { vinkuloCopyHash: sha("inventada") } }), guest = f.add("arquivo-de-terceiro", { ownedByMe: false });
  const marks = { personalVisitorOwner: String(f.member.id), personalVisitorCommunity: "1" }, old = f.add("versao-antiga-1", { appProperties: marks }), only = f.add("lista-pessoal-atual", { createdTime: "2026-02-01T10:00:00.000Z", appProperties: marks, content: "{}" });
  const everything = [mine, shared, theirs, exported, feed, archive, forged, guest, old, only];
  const list = (await f.call()).data; assert.deepEqual(list.arquivos.map((item) => item.id), [mine]); assert.deepEqual(list.protegidos, { COMUNIDADE: 2, VISITANTES: 3, COMPARTILHADO: 1 });
  for (const body of [{ ids: [mine] }, { ids: [mine], confirmar: "true" }, { ids: [], confirmar: true }, { ids: ["../../x"], confirmar: true }, { ids: Array(51).fill(mine), confirmar: true }]) assert.equal((await f.call(body)).status, 400);
  assert.equal(f.trashed.length, 0, "sem confirmar nada sai do lugar");
  const done = await f.call({ ids: everything, confirmar: true }); assert.equal(done.status, 200); assert.deepEqual(done.data.movidos, [mine]); assert.equal(done.data.mantidos.length, everything.length - 1); assert.deepEqual(f.trashed, [mine]);
  assert.equal(f.db.prepare("SELECT COUNT(*) n FROM user_file_copies WHERE drive_id=?").get(mine).n, 0, "guardar de novo cria uma cópia nova"); assert.equal(f.db.prepare("SELECT COUNT(*) n FROM user_file_copies").get().n, 3);
});

test("versão antiga da lista pessoal só sai quando a atual abre inteira", async (t) => {
  const f = await setup(t, 0), { emptyPersonalVisitors } = await import("../app/lib/personal-visitors.ts"), doc = { ...emptyPersonalVisitors(f.member.id, 1), revision: 2 }, text = JSON.stringify(doc), marks = { personalVisitorOwner: String(f.member.id), personalVisitorCommunity: "1" };
  f.add("pasta-da-lista-1", { mimeType: "application/vnd.google-apps.folder" }); const old = f.add("versao-antiga-1", { appProperties: marks }), now = f.add("versao-atual-2", { createdTime: "2026-02-01T10:00:00.000Z", appProperties: marks, content: text }), later = f.add("versao-em-envio-3", { createdTime: "2026-02-02T10:00:00.000Z", appProperties: marks });
  f.db.prepare("INSERT INTO visitante_pessoal_storage(usuario_id,comunidade_id,provider,pasta_id,arquivo_id,hash,revisao) VALUES(?,1,'GOOGLE_DRIVE','pasta-da-lista-1',?,?,2)").run(f.member.id, now, sha(text));
  const list = (await f.call()).data; assert.deepEqual(list.arquivos.map((item) => [item.id, item.tipo]), [[old, "VERSAO"]]);
  // A atual foi estragada fora do Vínkulo: a antiga volta a ser a única cópia boa.
  f.files.get(now).content = "{}"; assert.equal((await f.call()).data.arquivos.length, 0); assert.deepEqual((await f.call({ ids: [old, now, later], confirmar: true })).data.movidos, []);
  f.files.get(now).content = text; assert.deepEqual((await f.call({ ids: [old, now, later], confirmar: true })).data.movidos, [old]);
});

test("Drive cheio: a cópia não é registrada como salva e a pessoa recebe o motivo", async (t) => {
  const f = await setup(t, 0), google = globalThis.fetch;
  globalThis.fetch = async (input, options) => { const url = String(input); if (url.includes("/generateIds")) return Response.json({ ids: ["reservado-000001"] }); if (url.includes("uploadType=resumable")) return Response.json({ error: { errors: [{ reason: "storageQuotaExceeded" }], message: "detalhe interno" } }, { status: 403 }); return google(input, options); };
  const form = new FormData(); form.set("file", new File(["foto"], "foto.jpg", { type: "image/jpeg" }));
  const response = await f.worker.fetch(new Request("https://audit.invalid/api/storage/copies", { method: "PUT", headers: { cookie: f.member.cookie, origin: "https://audit.invalid", "cf-connecting-ip": "192.0.2.8" }, body: form }), f.env, f.context), data = await response.json();
  assert.equal(response.status, 507); assert.equal(data.cheio, true); assert.match(data.error, /cheio/); assert.doesNotMatch(JSON.stringify(data), /detalhe interno|acesso-teste/);
  assert.equal(f.db.prepare("SELECT status FROM user_file_copies").get().status, "PENDING");
  f.setQuota({ limit: "100", usage: "100" }); assert.equal((await f.call(null, f.member, `${URL_}?parte=espaco`)).data.espaco.status, "CHEIO");
  assert.equal((await f.call(null, { cookie: "" })).status, 401); f.db.prepare("UPDATE google_connections SET revoked_at=CURRENT_TIMESTAMP").run(); assert.equal((await f.call()).status, 409);
});
