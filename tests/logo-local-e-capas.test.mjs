import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { COMMUNITY_COVERS, parseCommunityTheme } from "../app/lib/community-theme.ts";
import { kmBetween, kmLabel } from "../app/lib/distance.ts";
import { journeyFixture } from "./helpers/role-journey.mjs";

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array(40).fill(7)]);
const UPLOAD = "/api/pilot/uploads", MEDIA = "/api/storage/media/", b64 = (value) => Buffer.from(value).toString("base64url");
function bucket() {
  const files = new Map();
  return { files, async put(key, value, options = {}) { files.set(key, { bytes: new Uint8Array(await new Response(value).arrayBuffer()), ...options }); return { key }; },
    async get(key) { const file = files.get(key); return file ? { body: new Response(file.bytes).body, size: file.bytes.length, httpMetadata: file.httpMetadata, customMetadata: file.customMetadata, httpEtag: '"x"', writeHttpMetadata() {}, arrayBuffer: async () => file.bytes.buffer } : null; },
    async delete(key) { for (const one of [key].flat()) files.delete(one); }, async head(key) { return files.has(key) ? { key } : null; }, async list() { return { objects: [], truncated: false }; } };
}
async function setup(t) {
  const f = await journeyFixture(), realFetch = globalThis.fetch;
  Object.assign(f.env, { BUCKET: bucket(), GOOGLE_CLIENT_ID: "qa", GOOGLE_CLIENT_SECRET: "qa-only", GOOGLE_CREDENTIALS_SECRET: "isolated-drive-only" });
  t.after(() => { globalThis.fetch = realFetch; f.db.close(); });
  const google = { token: 0, reads: 0, down: false };
  let during = () => {};
  const cep = { lookups: 0, down: false };
  globalThis.fetch = async (input) => {
    const url = new URL(String(input?.url || input));
    if (url.host === "oauth2.googleapis.com") { google.token += 1; return google.down ? Response.json({ error: "invalid_grant" }, { status: 400 }) : Response.json({ access_token: "isolated" }); }
    if (url.pathname.startsWith("/drive/v3/files/")) { google.reads += 1; during(); return new Response(PNG, { headers: { "content-type": "image/png" } }); }
    if (url.host === "viacep.com.br") { cep.lookups += 1; if (cep.down) throw new Error("fora"); return /89010100/.test(url.pathname) ? Response.json({ cep: "89010-100", logradouro: "Rua Teste", bairro: "Centro", localidade: "Blumenau", uf: "SC" }) : Response.json({ erro: true }); }
    if (url.host === "cep.awesomeapi.com.br") return Response.json({ lat: "-26.919412", lng: "-49.066187" });
    if (url.host === "brasilapi.com.br") return cep.down ? Response.error() : new Response("{}", { status: 404 });
    throw new Error(`fora do teste: ${url.host}`);
  };
  // Drive da comunidade 1 conectado, com o segredo cifrado como em produção.
  const { admin, outside } = f.accounts, iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await crypto.subtle.importKey("raw", createHash("sha256").update("vinkulo-google:isolated-drive-only").digest(), "AES-GCM", false, ["encrypt"]);
  const secret = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode("refresh-qa"));
  f.db.prepare("INSERT INTO google_connections(usuario_id,google_sub,google_email,refresh_token_ciphertext,refresh_token_iv,drive_enabled) VALUES(?,?,?,?,?,1)").run(admin.id, "sub-qa", "qa@audit.invalid", b64(new Uint8Array(secret)), b64(iv));
  f.db.prepare("INSERT INTO community_drive_storage(comunidade_id,proprietario_usuario_id,pasta_raiz_id,pasta_midias_id,pasta_conversas_id) VALUES(1,?,'r','m','c')").run(admin.id);
  const drive = (scope, file = "qa-image", owner = admin.id) => { const raw = `${scope}:${owner}:${file}`; return `${MEDIA}${b64(raw)}.${createHmac("sha256", "isolated-drive-only").update(raw).digest("base64url")}`; };
  const theme = (id, value) => f.db.prepare("INSERT INTO configuracoes(chave,valor,atualizado_por) VALUES(?,?,'qa') ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor").run(`community_theme:${id}`, JSON.stringify(value));
  const themeOf = (id) => JSON.parse(f.db.prepare("SELECT valor FROM configuracoes WHERE chave=?").get(`community_theme:${id}`).valor);
  const upload = async (cookie, purpose, { bytes = PNG, type = "image/png", resourceId } = {}) => {
    const form = new FormData(); form.set("purpose", purpose); form.set("file", new File([bytes], "logo.png", { type })); if (resourceId) form.set("resourceId", String(resourceId));
    const response = await f.worker.fetch(new Request(`https://audit.invalid${UPLOAD}`, { method: "POST", body: form, headers: { cookie, origin: "https://audit.invalid" } }), f.env, f.context);
    return { status: response.status, data: await response.json() };
  };
  return { ...f, admin, outside, google, cep, drive, theme, themeOf, upload, onRead: (next) => { during = next; } };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

test("logo nova fica no servidor, sem Drive, e abre para quem não entrou", async (t) => {
  const f = await setup(t);
  const sent = await f.upload(f.admin.cookie, "community-logo");
  assert.equal(sent.status, 200, JSON.stringify(sent.data));
  assert.equal(sent.data.storage, "SERVER"); assert.match(sent.data.url, /^\/api\/pilot\/uploads\/images\/community-logo\/1\/[\w-]+\.png$/);
  assert.equal(f.google.token, 0, "não chama o Google");
  const seen = await f.call(sent.data.url);
  assert.equal(seen.status, 200); assert.match(seen.headers.get("content-type"), /image\/png/);
});

test("logo só entra de quem administra, com conteúdo de imagem de verdade e com limite", async (t) => {
  const f = await setup(t);
  assert.equal((await f.upload("", "community-logo")).status, 401);
  assert.equal((await f.upload(f.accounts.member.cookie, "community-logo")).status, 403);
  assert.equal((await f.upload(f.admin.cookie, "community-logo", { bytes: new TextEncoder().encode("<svg onload=alert(1)>aaaaaaaa") })).status, 415);
  // Tentar mandar para outra comunidade pelo resourceId não funciona: vai para a própria.
  const other = await f.upload(f.outside.cookie, "community-logo", { resourceId: 1 });
  assert.match(other.data.url, /community-logo\/2\//);
  // Só o dono do sistema escolhe a comunidade, pela Central de Aparência.
  const system = await f.account("ADMIN_COMUNIDADE", { owner: true });
  assert.match((await f.upload(system.cookie, "community-logo", { resourceId: 2 })).data.url, /community-logo\/2\//);
  assert.equal((await f.upload(system.cookie, "community-logo", { resourceId: 999 })).status, 409);
  f.db.prepare("INSERT INTO configuracoes(chave,valor,atualizado_por) VALUES('community_images:1',?,'qa')").run(JSON.stringify(Array.from({ length: 80 }, (_, i) => ({ k: `images/x/${i}`, em: Date.now() }))));
  assert.equal((await f.upload(f.admin.cookie, "community-logo")).status, 429);
});

test("logo antiga do Drive aparece para o visitante e passa para o servidor na primeira vez", async (t) => {
  const f = await setup(t), url = f.drive("community-1");
  f.theme(1, { logoUrl: url, bannerUrl: "" });
  const first = await f.call(url);
  assert.equal(first.status, 200); assert.deepEqual(new Uint8Array(await first.arrayBuffer()), PNG);
  const moved = f.themeOf(1).logoUrl;
  assert.match(moved, /^\/api\/pilot\/uploads\/images\/community-logo\/1\//);
  assert.equal((await f.call(moved)).status, 200);
  const reads = f.google.reads;
  assert.equal((await f.call(url)).status, 404, "o endereço antigo deixa de ser público");
  assert.equal(f.google.reads, reads);
});

test("visitante não alcança o que não é logo nem capa de comunidade ativa", async (t) => {
  const f = await setup(t), logo = f.drive("community-1"), wall = f.drive("community-1", "wall"), form = f.drive(`registration-1-${f.admin.id}`), face = f.drive("profile");
  const closed = async (url, why) => { assert.equal((await f.call(url)).status, 404, why); assert.equal(f.google.reads, 0, why); };
  await closed(logo, "imagem solta");
  f.theme(1, { logoUrl: "", bannerUrl: "", wallpaperUrl: wall }); await closed(wall, "papel de parede");
  f.theme(1, { logoUrl: form, bannerUrl: face }); await closed(form, "foto de cadastro"); await closed(face, "foto de perfil");
  // Outra comunidade não torna pública uma imagem da comunidade 1 colando o endereço no próprio tema.
  f.theme(1, { logoUrl: "", bannerUrl: "" }); f.theme(2, { logoUrl: logo, bannerUrl: "" }); await closed(logo, "tema alheio");
  // Endereço assinado para outro dono de Drive também não vale.
  const foreign = f.drive("community-1", "qa-image", f.outside.id); f.theme(1, { logoUrl: foreign, bannerUrl: "" }); await closed(foreign, "Drive que não é o da comunidade");
  f.theme(1, { logoUrl: logo, bannerUrl: "" }); f.db.prepare("UPDATE comunidades SET status='SUSPENSA' WHERE id=1").run(); await closed(logo, "comunidade fora do ar");
  assert.equal((await f.call(`${logo}x`)).status, 400, "assinatura alterada");
});

test("trocar a logo durante a passagem mantém a escolha da pessoa", async (t) => {
  const f = await setup(t), url = f.drive("community-1");
  f.theme(1, { logoUrl: url, bannerUrl: "" });
  f.onRead(() => f.theme(1, { logoUrl: "/api/pilot/uploads/images/community-logo/1/nova.png", bannerUrl: "" }));
  assert.equal((await f.call(url)).status, 200);
  assert.equal(f.themeOf(1).logoUrl, "/api/pilot/uploads/images/community-logo/1/nova.png");
});

test("Drive desconectado não vira uma enxurrada de chamadas ao Google", async (t) => {
  const f = await setup(t), url = f.drive("community-1");
  f.theme(1, { logoUrl: url, bannerUrl: "" }); f.google.down = true;
  for (let i = 0; i < 5; i += 1) assert.ok((await f.call(url)).status >= 400);
  assert.ok(f.google.token <= 1, `${f.google.token} chamadas`);
});

test("imagem trocada sai depois de um dia; a que está em uso fica", async (t) => {
  const f = await setup(t), old = (await f.upload(f.admin.cookie, "community-logo")).data.url, kept = (await f.upload(f.admin.cookie, "community-banner")).data.url;
  f.theme(1, { logoUrl: "", bannerUrl: kept });
  const keyOf = (url) => url.slice(UPLOAD.length + 1);
  await f.upload(f.admin.cookie, "community-logo");
  assert.ok(f.env.BUCKET.files.has(keyOf(old)), "no mesmo dia ainda dá para desfazer");
  const row = f.db.prepare("SELECT valor FROM configuracoes WHERE chave='community_images:1'").get();
  f.db.prepare("UPDATE configuracoes SET valor=? WHERE chave='community_images:1'").run(JSON.stringify(JSON.parse(row.valor).map((item) => ({ ...item, em: item.em - 90_000_000 }))));
  await f.upload(f.admin.cookie, "community-logo"); await settle();
  assert.ok(!f.env.BUCKET.files.has(keyOf(old))); assert.ok(f.env.BUCKET.files.has(keyOf(kept)));
});

const PERFIL = { nome: "Comunidade QA local", descricao: "Uma comunidade fictícia usada só no teste.", cidade: "Blumenau, Sc" };
test("CEP vira cidade e posição aproximada, sem mostrar o CEP ao público", async (t) => {
  const f = await setup(t), save = (body, who = "admin") => f.as(who, "/api/pilot/comunidades", "PATCH", { ...PERFIL, ...body });
  assert.equal((await save({ cep: "89010-100" }, "member")).status, 403);
  assert.equal((await save({ cep: "00000-001" })).status, 400);
  const done = await save({ cep: "89010-100" }); assert.equal(done.status, 200, await done.clone().text());
  assert.equal((await done.json()).cidade, "Blumenau, SC");
  const place = JSON.parse(f.db.prepare("SELECT valor FROM configuracoes WHERE chave='community_place:1'").get().valor);
  assert.deepEqual(place.ponto, [-26.919412, -49.066187]);
  const mine = JSON.stringify(await (await f.as("admin", "/api/pilot/comunidades?scope=current")).json()); assert.match(mine, /89010100/);
  const theirs = JSON.stringify(await (await f.as("member", "/api/pilot/comunidades?scope=current")).json()); assert.doesNotMatch(theirs, /89010100|26\.9194/);
  const page = JSON.stringify(await (await f.call("/api/public/comunidades")).json());
  assert.doesNotMatch(page, /89010100|89010-100|26\.9194|49\.0661/); assert.match(page, /-26\.92/);
  // Salvar a página pública com a mesma cidade não apaga o lugar; escrever outra cidade apaga.
  await save({ cidade: "Blumenau, SC" }); assert.ok(f.db.prepare("SELECT 1 FROM configuracoes WHERE chave='community_place:1'").get());
  await save({ cidade: "Gaspar - sc" }); assert.equal(f.db.prepare("SELECT 1 FROM configuracoes WHERE chave='community_place:1'").get(), undefined);
  assert.equal(f.db.prepare("SELECT cidade_publica c FROM comunidades WHERE id=1").get().c, "Gaspar, SC");
});

test("consulta pública de CEP só devolve posição quando pedida, e o serviço fora do ar não muda nada", async (t) => {
  const f = await setup(t);
  assert.equal((await (await f.call("/api/public/cep/89010100")).json()).ponto, undefined);
  assert.deepEqual((await (await f.call("/api/public/cep/89010100?ponto=1")).json()).ponto, [-26.919412, -49.066187]);
  f.cep.down = true;
  assert.equal((await f.as("admin", "/api/pilot/comunidades", "PATCH", { ...PERFIL, cep: "13010-000" })).status, 503);
  assert.equal(f.db.prepare("SELECT 1 FROM configuracoes WHERE chave='community_place:1'").get(), undefined);
});

test("cada foto de louvor existe nos dois tamanhos, leve, e tem nome na Gestão", async () => {
  const names = await readFile(new URL("../app/vk/central/covers.tsx", import.meta.url), "utf8");
  const photos = COMMUNITY_COVERS.filter((id) => id > 12);
  assert.equal(photos.length, 12);
  for (const id of COMMUNITY_COVERS) assert.match(names, new RegExp(`\\{ id: ${id}, t: "`), `capa ${id} sem nome`);
  for (const id of photos) for (const [end, limit] of [["", 450_000], ["-p", 60_000]]) {
    const bytes = await readFile(new URL(`../public/capas/${id}${end}.webp`, import.meta.url));
    assert.equal(bytes.toString("latin1", 8, 12), "WEBP"); assert.ok(bytes.length < limit, `${id}${end}: ${bytes.length}`);
  }
  assert.equal(parseCommunityTheme({ cover: 18 }).cover, 18);
  assert.equal(parseCommunityTheme({ cover: 25 }).cover, 0);
});

test("distância em linha reta, com texto honesto", () => {
  const km = kmBetween([-26.92, -49.07], [-27.59, -48.55]);
  assert.ok(km > 85 && km < 100, String(km));
  assert.deepEqual([kmLabel(0.4), kmLabel(3.2), kmLabel(1240)], ["Pertinho", "A 3 km", "A 1200 km"]);
});

test("a localização do aparelho pode ser pedida só pelo próprio site", async (t) => {
  const f = await setup(t);
  assert.match((await f.call("/comunidades")).headers.get("permissions-policy"), /geolocation=\(self\)/);
});
