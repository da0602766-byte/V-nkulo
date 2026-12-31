import "./helpers/offline-checks.mjs";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { doorPhoto } from "../app/lib/cover-photo.ts";
import { doorSeen, knownRaw, markDoorSeen, parseKnown, saveKnown } from "../app/vk/login/known.ts";
import { createPilotD1, createPilotUser } from "./helpers/sqlite-d1.mjs";

const SECRET = "isolated-door-tests-only", PASSWORD = "Seguro123!", CPF = "52998224725";
const worker = (await import("../dist/server/index.js")).default;
async function setup(t, memberships = [{ comunidadeId: 1, papel: "MEMBRO" }]) {
  const { database: db, d1 } = await createPilotD1();
  t.after(() => db.close());
  const env = { DB: d1, AUTH_SECRET: SECRET, SYSTEM_OWNER_EMAIL: "owner@test.invalid", SYSTEM_OWNER_LOCKED_BEFORE: "2099-01-01", ASSETS: { fetch: async () => new Response("", { status: 404 }) } };
  const id = await createPilotUser(db, { nome: "Marina Souza Prado", email: "marina@test.invalid", senha: PASSWORD, memberships });
  db.prepare("INSERT INTO identidades_cpf(usuario_id,cpf_hash,finais) VALUES (?,?,?)").run(id, createHmac("sha256", SECRET).update(`cpf:v1:${CPF}`).digest("hex"), CPF.slice(-2));
  const login = (senha, headers = {}, cpf = CPF) => worker.fetch(new Request("https://test.invalid/api/auth/login", { method: "POST", headers: { "content-type": "application/json", origin: "https://test.invalid", "cf-connecting-ip": "192.0.2.44", ...headers }, body: JSON.stringify({ cpf, senha }) }), env, { waitUntil(p) { p.catch(() => {}); }, passThroughOnException() {} });
  return { db, id, login };
}

test("nome e comunidade só aparecem depois da senha certa", async (t) => {
  const { db, id, login } = await setup(t), place = db.prepare("SELECT nome FROM comunidades WHERE id=1").get().nome;
  db.prepare("INSERT OR REPLACE INTO configuracoes(chave,valor,atualizado_por) VALUES (?,?,?)").run("community_theme:1", JSON.stringify({ paletteId: "NEUTRO", logoUrl: "", bannerUrl: "", cover: 16 }), id);
  const wrong = await login("errada12345"), body = await wrong.text();
  assert.equal(wrong.status, 401);
  assert.deepEqual(Object.keys(JSON.parse(body)), ["error"]);
  assert.ok(!body.includes("Marina") && !body.includes(place));
  assert.equal(body, await (await login("errada12345", {}, "11144477735")).text(), "CPF que existe e que não existe respondem igual");
  const right = await login(PASSWORD), result = await right.json();
  assert.equal(right.status, 200);
  assert.equal(right.headers.get("cache-control"), "no-store");
  assert.deepEqual(result.pessoa, { nome: "Marina", igreja: { nome: place, logo: "", foto: "", capa: 16 } });
  assert.ok(!JSON.stringify(result).includes(CPF) && !JSON.stringify(result).includes("Prado") && !JSON.stringify(result).includes("@"));
});

test("quem não tem comunidade, ou teve a dela desativada, entra sem expor nada", async (t) => {
  const alone = await setup(t, []);
  assert.deepEqual((await (await alone.login(PASSWORD)).json()).pessoa, { nome: "Marina", igreja: null });
  const closed = await setup(t);
  closed.db.prepare("UPDATE comunidades SET status='SUSPENSA' WHERE id=1").run();
  assert.equal((await (await closed.login(PASSWORD)).json()).pessoa.igreja, null);
});

test("um cookie de comunidade adulterado não escolhe outra igreja", async (t) => {
  const { db, id, login } = await setup(t, [{ comunidadeId: 1, papel: "MEMBRO" }, { comunidadeId: 2, papel: "MEMBRO" }]);
  const mine = db.prepare("SELECT uc.id, c.nome FROM usuario_comunidades uc JOIN comunidades c ON c.id=uc.comunidade_id WHERE uc.usuario_id=? AND uc.status='ATIVO' ORDER BY c.nome").all(id);
  assert.equal(mine.length, 2);
  const encoded = Buffer.from(JSON.stringify({ membershipId: Number(mine[1].id), expiresAt: Date.now() + 1e9 })).toString("base64url"), sign = (secret) => createHmac("sha256", secret).update(encoded).digest("base64url");
  const open = async (signature) => (await (await login(PASSWORD, { cookie: `__Host-vinkulo_community=${encoded}.${signature}` })).json()).pessoa.igreja.nome;
  assert.equal(await open("falsa"), mine[0].nome);
  assert.equal(await open(sign("outro-segredo")), mine[0].nome);
});

test("a porta usa a foto da comunidade e nunca um desenho", () => {
  assert.deepEqual(doorPhoto({ foto: "/api/x", capa: 2 }), { own: "/api/x", spare: "/capas/14.webp" });
  assert.equal(doorPhoto({ capa: 21 }).spare, "/capas/21.webp");
  assert.deepEqual(doorPhoto(null), { own: "", spare: "/capas/14.webp" });
});

test("o aparelho lembra só nome, comunidade e logo, e esquece quando pedem", () => {
  const box = new Map();
  globalThis.window = Object.assign(new EventTarget(), { localStorage: { getItem: (key) => box.get(key) ?? null, setItem: (key, value) => box.set(key, value), removeItem: (key) => box.delete(key) } });
  try {
    saveKnown({ nome: "Marina", igreja: "Vida", logo: "/api/logo", cpf: CPF, senha: PASSWORD });
    assert.deepEqual(JSON.parse(knownRaw()), { nome: "Marina", igreja: "Vida", logo: "/api/logo" });
    assert.deepEqual(parseKnown(knownRaw()), { nome: "Marina", igreja: "Vida", logo: "/api/logo" });
    saveKnown(null);
    assert.equal(knownRaw(), null);
    assert.equal(doorSeen(), false); markDoorSeen(); assert.equal(doorSeen(), true);
    for (const logo of ["https://fora.invalid/x.png", "//fora.invalid/x.png", "/\\fora.invalid", "javascript:alert(1)", 7]) assert.equal(parseKnown(JSON.stringify({ nome: "Ana", logo })).logo, "");
    for (const bad of [null, "", "{", "[]", "7", '{"nome":""}', '{"nome":{"a":1}}']) assert.equal(parseKnown(bad), null);
  } finally { delete globalThis.window; }
});

test("a tela não guarda CPF nem senha e a caixa de lembrar começa vazia", async () => {
  const source = await readFile(new URL("../app/vk/Login.tsx", import.meta.url), "utf8");
  assert.match(source, /saveKnown\(remember && person\?\.nome \? \{ nome: person\.nome, igreja: [^}]+\} : null\)/);
  assert.match(source, /remember = keep \?\? Boolean\(known\)/);
  assert.doesNotMatch(source, /localStorage/);
});
