import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { roleFixture } from "./helpers/role-audit.mjs";
import { noticeFromRoute, noticeRoute, officialNotice, stepRoute, usefulDestination } from "../app/lib/notice-step.ts";

const NOTICES = "/api/proprietario/avisos", BELL = "/api/pilot/notificacoes";
const json = async (response, status = 200) => { const text = await response.text(); assert.equal(response.status, status, text); return JSON.parse(text); };
const author = "VÍNKULO 11111111-2222-4333-8444-555555555555";
const row = (extra = {}) => ({ tipo: "INFO", area: "MENU", titulo: "Novidade", mensagem: "Texto", destino_rota: stepRoute("LER"), criado_por: author, comunidade_id: null, ...extra });

test("o passo vale só para recado do Vínkulo e a assinatura só para quem responde por ela", () => {
  assert.deepEqual(officialNotice(row({ destino_rota: stepRoute("ASSINATURA") }), [3, 7]), { step: "ASSINATURA", pending: true, communities: [3, 7] });
  assert.deepEqual(officialNotice(row({ destino_rota: stepRoute("ASSINATURA"), comunidade_id: 7 }), [3, 7]).communities, [7]);
  assert.deepEqual(officialNotice(row({ destino_rota: stepRoute("ASSINATURA"), comunidade_id: 9 }), [3, 7]), { step: "LER", pending: false, communities: [] });
  assert.deepEqual(officialNotice(row({ destino_rota: stepRoute("ASSINATURA") }), []), { step: "LER", pending: false, communities: [] });
  assert.equal(officialNotice(row({ tipo: "IMPORTANTE" }), []).pending, true);
  // Enviado antes desta regra.
  const old = { destino_rota: "/painel?view=inicio", titulo: "Hora de renovar o plano", mensagem: "O plano da sua comunidade está perto de vencer." };
  assert.equal(officialNotice(row(old), [1]).step, "ASSINATURA");
  assert.equal(officialNotice(row({ ...old, titulo: "Tem novidade", mensagem: "Abra o menu." }), [1]).step, "LER");
  for (const fake of ["VÍNKULO", "VÍNKULO Silva", "Ana", "", null]) assert.equal(officialNotice(row({ criado_por: fake }), [1]), null);
  assert.equal(officialNotice(row({ area: "ESCALAS" }), [1]), null);
});

test("aviso sem lugar próprio abre a mensagem", () => {
  for (const dead of ["", "/painel", "/painel?view=inicio", "/painel?view=avisos", stepRoute("RESPOSTA"), "https://golpe.invalid", "//golpe.invalid", "javascript:alert(1)"]) assert.equal(usefulDestination(dead), "", dead);
  for (const live of ["/painel?view=inicio#publicacao-4", "/painel?view=ministerios&ministry=2&schedule=5", "/painel/visitantes?anotacao=1", "/comunidades"]) assert.equal(usefulDestination(live), live);
  assert.equal(noticeFromRoute(new URL(noticeRoute(42), "https://x.test").searchParams), 42);
  for (const bad of ["aviso=0", "aviso=-1", "aviso=1.5", "aviso=abc", ""]) assert.equal(noticeFromRoute(new URLSearchParams(bad)), 0);
});

test("recado chega inteiro, fica pendente depois de lido e só sai quando a pessoa resolve", async () => {
  const f = await roleFixture();
  try {
    const system = await f.account("ADMIN_COMUNIDADE", { owner: true }), church = await f.account("ADMIN_COMUNIDADE", { communityOwner: true }), member = await f.account("MEMBRO");
    const owner = (path, method, body) => f.call(path, { cookie: system.cookie, method, body }), as = (who, path, method, body) => f.call(path, { cookie: who.cookie, method, body });
    const total = (await json(await owner(`${NOTICES}?publico=TODOS&comunidadeId=1`))).total, base = { publico: "TODOS", comunidadeId: 1, total };
    await json(await owner(NOTICES, "POST", { ...base, titulo: "Golpe", texto: "Texto qualquer", passo: "https://golpe.invalid" }), 400);
    const long = "O plano vence na sexta. ".repeat(12).trim();
    await json(await owner(NOTICES, "POST", { ...base, titulo: "Renovação", texto: long, passo: "ASSINATURA" }));
    await json(await owner(NOTICES, "POST", { ...base, titulo: "Recado simples", texto: "Só para ler." }));
    const bell = async (who) => (await json(await as(who, BELL))).notifications, find = (list, title) => list.find((item) => item.title === title);
    const mine = find(await bell(church), "Renovação"), theirs = find(await bell(member), "Renovação");
    assert.equal(mine.message, long); assert.equal(mine.destination, "");
    assert.deepEqual(mine.official, { step: "ASSINATURA", pending: true, communities: [1] });
    assert.deepEqual(theirs.official, { step: "LER", pending: false, communities: [] }, "quem não responde pelo plano só lê");
    assert.ok(!JSON.stringify(mine).includes("VÍNKULO "), "o identificador interno não sai");

    await json(await as(church, BELL, "PATCH", { todas: true }));
    await json(await as(church, BELL, "DELETE", { lidas: true }));
    let left = await bell(church);
    assert.ok(find(left, "Renovação").read); assert.equal(find(left, "Recado simples"), undefined, "a limpeza leva só o que já foi resolvido");
    await json(await as(member, BELL, "DELETE", { id: mine.id }), 409);
    assert.ok(find(await bell(church), "Renovação"), "uma pessoa não resolve pela outra");
    await json(await as(church, BELL, "DELETE", { id: mine.id }));
    left = await bell(church); assert.equal(find(left, "Renovação"), undefined);
  } finally { f.db.close(); }
});

test("a resposta ao recado chega ao proprietário e o retorno abre como mensagem", async () => {
  const f = await roleFixture();
  try {
    const system = await f.account("ADMIN_COMUNIDADE", { owner: true }), church = await f.account("ADMIN_COMUNIDADE", { communityOwner: true });
    const form = new FormData(); for (const [name, value] of Object.entries({ tipo: "RESPOSTA", categoria: "OUTRO", mensagem: "Sobre “Renovação”: Sim", pagina: "/painel?view=avisos" })) form.set(name, value);
    const sent = await f.worker.fetch(new Request("https://audit.invalid/api/feedback", { method: "POST", headers: { cookie: church.cookie, origin: "https://audit.invalid", "cf-connecting-ip": "192.0.2.77" }, body: form }), f.env, f.context);
    const { id } = await json(sent);
    await json(await f.call("/api/proprietario", { cookie: system.cookie, method: "PATCH", body: { action: "FEEDBACK_RESPONDER", feedbackId: id, resposta: "Renovamos para você." } }));
    const back = (await json(await f.call(BELL, { cookie: church.cookie }))).notifications.find((item) => item.message === "Renovamos para você.");
    assert.equal(back.destination, ""); assert.deepEqual(back.official, { step: "LER", pending: false, communities: [] });
  } finally { f.db.close(); }
});

test("o sino mostra a mensagem, as pendências reais e não fecha sem abrir nada", () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8"), list = read("app/vk/Avisos.tsx"), message = read("app/vk/Recado.tsx"), panel = read("app/components/PilotDashboard.tsx");
  assert.match(list, /item\.destination && !item\.official\) onOpen\(item\); else setReading\(item\.id\)/);
  assert.match(list, /today\?\.plano/); assert.match(list, /duty\?\.pendente/);
  assert.match(message, /\{item\.message \|\|/); assert.doesNotMatch(message, /dangerouslySetInnerHTML/);
  assert.match(panel, /noticeFromRoute\(searchParams\)/);
  assert.match(read("app/api/push-subscriptions/notification/route.ts"), /noticeRoute\(id\)/);
});
