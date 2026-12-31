import assert from "node:assert/strict";
import test from "node:test";
import { roleFixture } from "./helpers/role-audit.mjs";
import { cut, CENTER } from "../app/lib/image-crop.ts";
import { googlePhoto, localPhoto } from "../app/lib/google-photo.ts";
import { liveNow, nextLive, noticeDue, occurrence, parseService, youtubeLink } from "../app/lib/live-services.ts";

// Nenhum teste sai para a internet: CEP, domínio de e-mail e carta são respondidos aqui.
const letters = [];
globalThis.fetch = async (input, init) => {
  const url = String(input?.url || input);
  if (url.includes("viacep.com.br")) return Response.json(url.includes("99999999") ? { erro: true } : { cep: "01001-000", logradouro: "Praça da Sé", bairro: "Sé", localidade: "São Paulo", uf: "SP" });
  if (url.includes("cloudflare-dns.com")) return Response.json({ Status: 0, Answer: [{ type: 15, data: "10 mx.example." }] });
  if (url.includes("api.resend.com")) { letters.push(JSON.parse(init.body)); return Response.json({ id: "teste" }); }
  throw new Error(`rede fora do teste: ${new URL(url).hostname}`);
};
const LINK = "/api/pilot/solicitacoes/link", LIVE = "/api/pilot/ao-vivo", QUEUE = "/api/pilot/solicitacoes/central?operacional=1&categoria=PENDENTES";
const prayer = { tipo: "ORACAO", tema: "saude", texto: "Peço oração pela saúde da minha mãe.", nome: "Joana Fora", telefone: "", aceite: true };
const json = async (response, status) => { const text = await response.text(); assert.equal(response.status, status, text); return JSON.parse(text); };

test("pedido de fora entra na fila certa, sem conta e sem vazar", async () => {
  const f = await roleFixture();
  try {
    const owner = await f.account("ADMIN_COMUNIDADE", { communityOwner: true }), member = await f.account("MEMBRO");
    const as = (who, path, method = "GET", body) => f.call(path, { cookie: who.cookie, method, body });
    const send = (token, body) => f.call(`/api/public/pedidos/${token}`, { method: "POST", body });
    await json(await f.call(LINK), 401); await json(await as(member, LINK), 403); await json(await as(member, LINK, "POST", { novo: true }), 403);
    const tokenOf = (data) => data.link.path.split("/").pop();
    const old = tokenOf(await json(await as(owner, LINK, "POST", { novo: true }), 200)), token = tokenOf(await json(await as(owner, LINK, "POST", { novo: true }), 200));
    assert.notEqual(old, token);
    await json(await send(old, prayer), 404); await json(await send(`1-${"a".repeat(32)}`, prayer), 404); await json(await send("1", prayer), 404);
    for (const wrong of [{ aceite: false }, { texto: "oi" }, { tipo: "ACONSELHAMENTO" }, { nome: "" }, { telefone: "123" }, { tipo: "VISITA" }, { tipo: "VISITA", telefone: "19998765432", cep: "99999999", numero: "1" }]) await json(await send(token, { ...prayer, ...wrong }), 400);
    const total = () => f.db.prepare("SELECT COUNT(*) AS n FROM solicitacoes_comunidade").get().n, before = total();
    await json(await send(token, { ...prayer, site: "http://robo" }), 201); assert.equal(total(), before, "o robô não grava nada");
    await json(await send(token, prayer), 201);
    await json(await send(token, { ...prayer, texto: "Assunto só para os pastores lerem.", anonimo: true, nome: "Nome Verdadeiro", pastores: true }), 201);
    await json(await send(token, { ...prayer, tipo: "VISITA", tema: "doente", nome: "Carlos Fora", telefone: "(19) 99876-5432", contato: "WHATSAPP", cep: "01001-000", numero: "10", periodo: "TARDE" }), 201);
    assert.equal(total(), before + 3);
    const queue = (await json(await as(owner, QUEUE), 200)).items.filter((item) => item.externo === 1);
    assert.equal(queue.length, 3);
    const visit = queue.find((item) => item.tipo === "VISITA");
    assert.equal(visit.solicitante_nome, "Carlos Fora"); assert.equal(visit.solicitante_telefone, "+5519998765432"); assert.match(visit.descricao, /Praça da Sé, 10/);
    assert.ok(!JSON.stringify(f.db.prepare("SELECT valor FROM configuracoes WHERE chave LIKE 'pedido_externo:%'").all()).includes("Nome Verdadeiro"), "nome de quem pediu anonimato não é guardado");
    const hidden = await as(member, QUEUE); assert.ok(!(await hidden.text()).includes("Carlos Fora"));
    // O aviso não leva nome nem assunto, e a conta técnica não recebe nada nem entra.
    const notices = f.db.prepare("SELECT * FROM notificacoes_sistema WHERE titulo LIKE 'Alguém de fora%'").all();
    assert.ok(notices.length >= 3); assert.ok(notices.every((row) => row.usuario_id !== member.id && !/Carlos|Joana|saúde/i.test(row.titulo + row.mensagem)));
    const ghost = f.db.prepare("SELECT * FROM usuarios WHERE email LIKE '%conta-tecnica.invalid'").get();
    assert.equal(ghost.ativo, 0); assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM usuario_comunidades WHERE usuario_id=?").get(ghost.id).n, 0);
    await json(await as(owner, "/api/pilot/solicitacoes/central", "PATCH", { action: "ASSUMIR_ITEM", itemId: visit.id }), 200);
    assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM notificacoes_sistema WHERE usuario_id=?").get(ghost.id).n, 0);
    // Apagado o pedido, o contato vai junto no próximo movimento.
    f.db.exec("PRAGMA foreign_keys=OFF"); f.db.prepare("DELETE FROM solicitacoes_comunidade WHERE id=?").run(visit.solicitacao_id); f.db.exec("PRAGMA foreign_keys=ON");
    await json(await send(token, prayer), 201);
    assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM configuracoes WHERE chave=?").get(`pedido_externo:${visit.solicitacao_id}`).n, 0);
    await json(await as(owner, LINK, "POST", { ativo: false }), 200); await json(await send(token, prayer), 404);
    const page = await f.call(`/pedir/${token}`); assert.equal(page.headers.get("cache-control"), "no-store"); assert.equal(page.headers.get("referrer-policy"), "no-referrer");
  } finally { f.db.close(); }
});

test("pedido de fora respeita o limite por aparelho", async () => {
  const f = await roleFixture();
  try {
    const status = [];
    for (let i = 0; i < 32; i += 1) status.push((await f.worker.fetch(new Request(`https://audit.invalid/api/public/pedidos/1-${"b".repeat(32)}`, { method: "POST", headers: { origin: "https://audit.invalid", "content-type": "application/json", "cf-connecting-ip": "192.0.2.250" }, body: JSON.stringify(prayer) }), f.env, f.context)).status);
    assert.deepEqual(status, [...Array(30).fill(404), 429, 429], "a rede inteira tem freio; quem pede tem o seu próprio limite");
  } finally { f.db.close(); }
});

test("culto ao vivo: só a gestão muda e cada horário avisa uma vez", async () => {
  const f = await roleFixture();
  try {
    const owner = await f.account("ADMIN_COMUNIDADE", { communityOwner: true }), member = await f.account("MEMBRO");
    const patch = (who, body) => f.call(LIVE, { cookie: who.cookie, method: "PATCH", body });
    const local = new Date(Date.now() - 3 * 3600e3 - 5 * 60e3), item = { titulo: "Culto da família", repete: true, dia: local.getUTCDay(), hora: local.toISOString().slice(11, 16), duracao: 120, link: "youtube.com/@igreja.teste" };
    await json(await patch(member, { item }), 403); await json(await f.call(`${LIVE}?gestao=1`, { cookie: member.cookie }), 403);
    for (const link of ["javascript:alert(1)", "https://evil.example/watch?v=aaaaaaaaaaa", "https://youtube.com.evil.example/@igreja"]) await json(await patch(owner, { item: { ...item, link } }), 400);
    const saved = await json(await patch(owner, { item }), 200); assert.equal(saved.itens[0].link, "https://www.youtube.com/@igreja.teste/live");
    const tick = async () => { const jobs = []; f.worker.scheduled({}, f.env, { waitUntil: (job) => jobs.push(job), passThroughOnException() {} }); await Promise.all(jobs); };
    await tick(); await tick();
    const notices = f.db.prepare("SELECT usuario_id,destino_rota FROM notificacoes_sistema WHERE titulo='Ao vivo: Culto da família'").all();
    for (const who of [owner, member]) assert.equal(notices.filter((row) => row.usuario_id === who.id).length, 1);
    assert.ok(notices.every((row) => row.destino_rota === "/painel?view=inicio"));
    const off = await json(await patch(owner, { item: { ...saved.itens[0], ativo: false } }), 200); assert.equal(off.itens[0].ativo, false);
    assert.deepEqual((await json(await f.call(LIVE, { cookie: member.cookie }), 200)).itens, []);
    assert.deepEqual((await json(await patch(owner, { remover: saved.itens[0].id }), 200)).itens, []);
  } finally { f.db.close(); }
});

test("horários do culto: agora, próximo e virada da meia-noite", () => {
  const base = parseService({ id: "abcdefgh12", titulo: "Culto de domingo", repete: true, dia: 0, hora: "19:00", duracao: 120, link: "https://youtu.be/dQw4w9WgXcQ?t=5" });
  assert.equal(base.link, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  const at = (text) => Date.parse(`${text}-03:00`); // 2027-01-03 é domingo
  assert.equal(liveNow([base], at("2027-01-03T18:59:00")), null); assert.equal(liveNow([base], at("2027-01-03T19:30:00")).start, at("2027-01-03T19:00:00"));
  assert.equal(nextLive([base], at("2027-01-03T21:00:00")).start, at("2027-01-10T19:00:00"));
  const vigil = { ...base, dia: 5, hora: "23:00", duracao: 180 }; assert.ok(liveNow([vigil], at("2027-01-02T01:30:00")));
  const once = { ...base, repete: false, data: "2027-01-06" }; assert.equal(occurrence(once, at("2027-01-06T21:00:00")), null);
  const moment = occurrence(base, at("2027-01-03T18:58:00")); assert.ok(noticeDue(moment, at("2027-01-03T18:58:00"))); assert.ok(!noticeDue(moment, at("2027-01-03T18:50:00"))); assert.ok(!noticeDue(moment, at("2027-01-03T19:16:00")));
  for (const wrong of [{ data: "2027-02-31", repete: false }, { hora: "25:00" }, { dia: 9 }, { duracao: 1 }, { titulo: "" }]) assert.ok("error" in parseService({ ...base, ...wrong }));
  for (const url of ["https://user:x@youtube.com/@abc", "https://youtube.com:8443/@abc", "https://youtube.com/redirect?q=x", "ftp://youtube.com/@abc", "", null]) assert.equal(youtubeLink(url), null);
});

test("fotos acima de 1 MB chegam à rota; o teto da rota continua valendo", async () => {
  const f = await roleFixture();
  try {
    const owner = await f.account("ADMIN_COMUNIDADE", { communityOwner: true }), stored = [];
    f.env.BUCKET = { async put(key, value) { stored.push([key, value.byteLength]); } };
    const send = async (size, cookie = owner.cookie) => {
      const bytes = new Uint8Array(size); bytes.set([82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80]);
      const form = new FormData(); form.set("purpose", "post-image"); form.set("file", new File([bytes], "foto.webp", { type: "image/webp" }));
      const sample = new Request("https://audit.invalid/api/pilot/uploads", { method: "POST", body: form }), body = await sample.arrayBuffer();
      return f.worker.fetch(new Request(sample.url, { method: "POST", headers: { cookie, origin: "https://audit.invalid", "content-type": sample.headers.get("content-type"), "content-length": String(body.byteLength), "cf-connecting-ip": "192.0.2.9" }, body }), f.env, f.context);
    };
    await json(await send(4 * 1024 * 1024), 200); assert.equal(stored[0][1], 4 * 1024 * 1024);
    await json(await send(7.5 * 1024 * 1024), 413); await json(await send(1024 * 1024, ""), 401); assert.equal(stored.length, 1);
  } finally { f.db.close(); }
});

test("foto do Google: só o endereço de perfil passa", () => {
  const good = "https://lh3.googleusercontent.com/a/ACg8ocExemploDeFoto_123=s96-c";
  assert.equal(googlePhoto(good).href, good); assert.match(localPhoto(good), /^\/api\/conta\/foto-google\?u=/);
  for (const url of ["https://lh3.googleusercontent.com.evil.example/a/ACg8ocExemplo", "http://lh3.googleusercontent.com/a/ACg8ocExemplo", "https://169.254.169.254/a/ACg8ocExemplo", "https://lh3.googleusercontent.com/a/../x", "https://x@lh3.googleusercontent.com/a/ACg8ocExemplo", "", null]) assert.equal(googlePhoto(url), null);
});

test("enquadrar a foto nunca sai dela", () => {
  const size = { w: 1200, h: 1600 };
  assert.deepEqual(cut(CENTER, size, 1), { x: 0, y: 200, w: 1200, h: 1200 });
  for (const frame of [{ x: -3, y: 9, zoom: .1 }, { x: 1, y: 0, zoom: 99 }, { x: .2, y: .8, zoom: 2.5 }]) for (const ratio of [1, 16 / 9, 4 / 5]) {
    const part = cut(frame, size, ratio); assert.ok(part.x >= 0 && part.y >= 0 && part.x + part.w <= size.w && part.y + part.h <= size.h, JSON.stringify(part));
  }
});

test("conta nova só entra depois de confirmar o e-mail; as antigas seguem entrando", async () => {
  const f = await roleFixture();
  try {
    Object.assign(f.env, { EMAIL_PROVIDER: "resend", EMAIL_API_KEY: "teste-local", EMAIL_FROM: "nao-responda@audit.invalid", EMAIL_FROM_NAME: "Vinkulo", VINKULO_PUBLIC_ORIGIN: "https://audit.invalid" });
    const owner = await f.account("ADMIN_COMUNIDADE", { communityOwner: true }); // conta antiga: entrou sem confirmar
    f.db.prepare("INSERT INTO ministerios_comunidade(comunidade_id,nome,categoria,responsavel_usuario_id,status,criado_por) VALUES(1,'Louvor','LOUVOR',?,'ATIVO',?)").run(owner.id, owner.id);
    const now = Date.now(), { token } = await json(await f.call("/api/pilot/cadastros-membros", { cookie: owner.cookie, method: "POST", body: { title: "Cadastro", opensAt: new Date(now - 60000).toISOString(), closesAt: new Date(now + 3600e3).toISOString() } }), 201);
    const { communities } = await json(await f.call(`/api/public/cadastro-membro/${token}`), 200), community = communities[0];
    const join = async (change = {}) => {
      const form = new FormData(), data = { fullName: "Teste Confirmar Silva", email: "teste.confirma@gmail.com", cpf: "529.982.247-25", senha: "Senha12345", cep: "01001000", birthDate: "1990-01-01", communityId: community.id, anointing: community.anointings[0].id, ministryId: community.ministries[0].id, acceptedTerms: "true", ...change };
      for (const [key, value] of Object.entries(data)) form.set(key, value);
      return f.worker.fetch(new Request(`https://audit.invalid/api/public/cadastro-membro/${token}`, { method: "POST", headers: { origin: "https://audit.invalid", "cf-connecting-ip": `192.0.2.${100 + Math.floor(Math.random() * 90)}` }, body: form }), f.env, f.context);
    };
    await json(await join({ cpf: "111.111.111-11" }), 400); await json(await join({ email: "x@yopmail.com" }), 400); await json(await join({ cep: "99999999" }), 400);
    assert.equal((await json(await join(), 201)).confirmar, true); await json(await join({ email: "outra.pessoa@gmail.com" }), 409);
    const login = () => f.call("/api/auth/login", { method: "POST", body: { cpf: "52998224725", senha: "Senha12345" } });
    const waiting = await login(); assert.equal(waiting.status, 403); assert.equal(waiting.headers.getSetCookie().length, 0);
    const secret = decodeURIComponent(letters.at(-1).text.match(/token=(\S+)/)[1]);
    assert.ok(!JSON.stringify(f.db.prepare("SELECT valor FROM configuracoes").all()).includes(secret.split("-")[1]), "só o resumo do código é guardado");
    const confirm = (value) => f.call("/api/auth/confirmar-email", { method: "POST", body: { token: value } });
    await json(await confirm(`1-${"a".repeat(64)}`), 410); await json(await confirm(secret), 200); await json(await confirm(secret), 410);
    assert.equal((await login()).status, 200);
  } finally { f.db.close(); }
});
