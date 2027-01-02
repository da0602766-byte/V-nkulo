import assert from "node:assert/strict";
import test from "node:test";
import { roleFixture } from "./helpers/role-audit.mjs";
import { expandIcs, parseIcs } from "../app/lib/ical.ts";
import { fileLink, fileOf } from "../app/lib/ministry-file-link.ts";

// Nenhum teste sai para a internet.
const asked = [];
let answer = () => new Response("", { status: 404 });
globalThis.fetch = async (input, init) => { const url = new URL(String(input?.url || input)); asked.push({ url, init }); return answer(url); };
const json = async (response, status) => { const text = await response.text(); assert.equal(response.status, status, text); return JSON.parse(text); };
const OUT = "/api/pilot/agenda/fora", TODAY = "/api/pilot/hoje", PLACE = "/api/pilot/comunidades/endereco", LINK = "https://calendar.google.com/calendar/ical/teste%40example.invalid/private-abc123segredo/basic.ics";
const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date()), flat = day.replaceAll("-", "");
const event = (lines) => `BEGIN:VEVENT\r\n${lines.join("\r\n")}\r\nEND:VEVENT\r\n`, ics = (...events) => `BEGIN:VCALENDAR\r\nX-WR-CALNAME:Agenda de casa\r\nX-WR-TIMEZONE:America/Sao_Paulo\r\n${events.join("")}END:VCALENDAR\r\n`;
const dentist = event(["UID:1", "SUMMARY:CONSULTA-PARTICULAR", "LOCATION:Rua Secreta", `DTSTART;TZID=America/Sao_Paulo:${flat}T235000`, `DTEND;TZID=America/Sao_Paulo:${flat}T235500`]);
const calendar = (body = ics(dentist), status = 200) => new Response(body, { status, headers: { "content-type": "text/calendar" } });
const span = `de=${day}T03:00:00.000Z&ate=${new Date(Date.parse(`${day}T03:00:00Z`) + 86400000).toISOString()}`;

test("calendário de fora: só a própria pessoa vê, guardado cifrado, e some com a conta", async () => {
  const f = await roleFixture();
  try {
    answer = () => calendar();
    const owner = await f.account("ADMIN_COMUNIDADE", { owner: true, communityOwner: true }), ana = await f.account("MEMBRO"), rui = await f.account("MEMBRO"), as = (who, path, method, body) => f.call(path, { cookie: who.cookie, method, body });
    for (const method of ["GET", "POST", "PATCH", "DELETE"]) assert.equal((await f.call(`${OUT}?${span}`, { method, ...(method === "GET" ? {} : { body: {} }) })).status, 401, method);
    const { calendario } = await json(await as(ana, OUT, "POST", { link: LINK.replace("https:", "webcal:") }), 201);
    assert.deepEqual([calendario.nome, calendario.tipo, calendario.total], ["Agenda de casa", "GOOGLE", 1]);
    assert.ok(!/cookie|authorization/i.test([...new Headers(asked.at(-1).init.headers).keys()].join())); assert.equal(asked.at(-1).init.redirect, "manual");
    const mine = await (await as(ana, `${OUT}?${span}`)).text();
    assert.ok(mine.includes("CONSULTA-PARTICULAR")); assert.ok(!mine.includes("abc123segredo"), "o link não volta para a tela");
    for (const item of JSON.parse(mine).itens) assert.deepEqual([item.podeEditar, item.podeExcluir, item.camada], [false, false, "FORA"]);
    for (const who of [rui, owner]) {
      for (const path of [`${OUT}?${span}`, `${OUT}?busca=consulta`, TODAY, `/api/pilot/agenda?${span}`]) assert.ok(!(await (await as(who, path)).text()).includes("CONSULTA-PARTICULAR"), path);
      await json(await as(who, OUT, "PATCH", { id: calendario.id, agora: true }), 404); await json(await as(who, OUT, "PATCH", { id: calendario.id, nome: "Meu" }), 404); await json(await as(who, `${OUT}?id=${calendario.id}`, "DELETE"), 404);
    }
    assert.equal((await json(await as(ana, `${OUT}?busca=consulta`), 200)).itens.length, 1);
    const today = await json(await as(ana, TODAY), 200);
    assert.ok(today.dia.itens.some((item) => item.tipo === "fora" && item.titulo === "CONSULTA-PARTICULAR")); assert.equal(today.dia.fora, true);
    const stored = JSON.stringify(f.db.prepare("SELECT * FROM configuracoes").all()) + JSON.stringify(f.db.prepare("SELECT * FROM auditoria_piloto").all());
    for (const secret of ["CONSULTA", "Secreta", "abc123segredo"]) assert.ok(!stored.includes(secret), secret);
    // A linha de uma pessoa copiada para outra não abre.
    f.db.prepare("INSERT INTO configuracoes(chave,valor,atualizado_por) SELECT 'agenda_fora:'||?||':aaaaaaaaaaaa',valor,'x' FROM configuracoes WHERE chave LIKE ?").run(String(rui.id), `agenda_fora:${ana.id}:%`);
    assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM configuracoes WHERE chave=?").get(`agenda_fora:${rui.id}:aaaaaaaaaaaa`).n, 1);
    assert.deepEqual((await json(await as(rui, `${OUT}?${span}`), 200)).calendarios, []);
    await json(await as(ana, OUT, "POST", { link: LINK }), 409);
    const kept = () => f.db.prepare("SELECT COUNT(*) AS n FROM configuracoes WHERE chave LIKE ?");
    assert.equal(kept().get(`agenda_fora:${ana.id}:%`).n, 1);
    const gone = await as(owner, "/api/proprietario", "PATCH", { action: "EXCLUIR_USUARIO_DEFINITIVO", userId: ana.id }); assert.equal(gone.status, 200, await gone.text());
    assert.equal(kept().get(`agenda_fora:${ana.id}:%`).n, 0, "a exclusão da conta leva o calendário junto");
    assert.equal(kept().get(`agenda_fora:${rui.id}:%`).n, 1, "e não mexe no de mais ninguém");
  } finally { f.db.close(); }
});

test("calendário de fora: o servidor só alcança Google, Outlook e iCloud", async () => {
  const f = await roleFixture();
  try {
    const ana = await f.account("MEMBRO"), rui = await f.account("MEMBRO"), eva = await f.account("MEMBRO"), people = await Promise.all(Array.from({ length: 5 }, () => f.account("MEMBRO"))), add = (who, body) => f.call(OUT, { cookie: who.cookie, method: "POST", body });
    asked.length = 0;
    const bad = ["http://calendar.google.com/calendar/ical/x/basic.ics", "http://127.0.0.1/a.ics", "https://169.254.169.254/latest/meta-data", "https://localhost/x.ics", "https://calendar.google.com.golpe.invalid/calendar/ical/x/basic.ics", "https://calendar.google.com@golpe.invalid/calendar/ical/x/basic.ics",
      "https://a:b@calendar.google.com/calendar/ical/x/basic.ics", "https://calendar.google.com:8443/calendar/ical/x/basic.ics", "https://calendar.google.com/url?q=https://golpe.invalid/x.ics", "https://calendar.google.com/calendar/ical/../../outro", "https://p1-caldav.icloud.com/outro/2/x", "https://golpe.icloud.com.invalid/published/2/x", "file:///etc/passwd", "webcal://10.0.0.1/a.ics"];
    // Cada conta tem limite próprio; o endereço ruim nunca gera uma busca.
    for (let index = 0; index < bad.length; index += 1) await json(await add(people[Math.floor(index / 3)], { link: bad[index] }), 400);
    assert.equal(asked.length, 0);
    answer = () => new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest" } });
    await json(await add(ana, { link: LINK }), 422);
    assert.deepEqual(asked.map((item) => item.url.hostname), ["calendar.google.com"], "o desvio para fora da lista não é seguido");
    answer = () => new Response("<html>entre</html>"); await json(await add(ana, { link: LINK }), 422);
    answer = () => calendar("BEGIN:VCALENDAR\r\n" + "X".repeat(4 * 1024 * 1024 + 10)); await json(await add(ana, { link: LINK }), 422);
    assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM configuracoes WHERE chave LIKE 'agenda_fora:%'").get().n, 0);
    // Se o serviço cai, a última leitura continua.
    answer = () => calendar(); const { calendario } = await json(await add(rui, { link: LINK }), 201);
    answer = () => new Response("", { status: 404 });
    await json(await f.call(OUT, { cookie: rui.cookie, method: "PATCH", body: { id: calendario.id, agora: true } }), 200);
    assert.equal((await json(await f.call(`${OUT}?${span}`, { cookie: rui.cookie }), 200)).itens.length, 1);
    await json(await f.call(`${OUT}?id=${calendario.id}`, { cookie: rui.cookie, method: "DELETE" }), 200);
    assert.equal((await json(await f.call(`${OUT}?${span}`, { cookie: rui.cookie }), 200)).calendarios.length, 0);
    await json(await add(eva, { arquivo: "isto não é um calendário" }), 400);
    const file = await json(await add(eva, { arquivo: ics(dentist), nome: "<b>Trabalho</b>" }), 201); assert.ok(!/[<>]/.test(file.calendario.nome)); assert.equal(file.calendario.velho, false);
    const status = []; for (let i = 0; i < 4; i += 1) status.push((await add(eva, { arquivo: ics(dentist) })).status); assert.ok(status.includes(429));
  } finally { f.db.close(); }
});

test("leitura do calendário: repetições, exceções, fusos e arquivo malfeito", () => {
  const now = Date.parse("2027-01-02T12:00:00Z"), list = (...events) => expandIcs(parseIcs(ics(...events), now).itens, Date.parse("2027-01-01T00:00:00Z"), Date.parse("2027-02-01T00:00:00Z")).map((item) => `${item.inicio.slice(5, 16)} ${item.titulo}`);
  assert.deepEqual(list(event(["UID:a", "SUMMARY:Aula", "DTSTART;TZID=America/Sao_Paulo:20200107T190000", "DURATION:PT1H", "RRULE:FREQ=WEEKLY;BYDAY=TU", "EXDATE;TZID=America/Sao_Paulo:20270112T190000"])), ["01-05T22:00 Aula", "01-19T22:00 Aula", "01-26T22:00 Aula"]);
  assert.deepEqual(list(event(["UID:b", "SUMMARY:Ensaio", "DTSTART:20270104T120000Z", "RRULE:FREQ=WEEKLY;COUNT=3"]), event(["UID:b", "SUMMARY:Ensaio novo", "RECURRENCE-ID:20270111T120000Z", "DTSTART:20270112T150000Z"]), event(["UID:b", "STATUS:CANCELLED", "RECURRENCE-ID:20270118T120000Z", "DTSTART:20270118T120000Z"])), ["01-04T12:00 Ensaio", "01-12T15:00 Ensaio novo"]);
  assert.deepEqual(list(event(["UID:c", "SUMMARY:Última sexta", "DTSTART:20260130T220000Z", "RRULE:FREQ=MONTHLY;BYDAY=-1FR"])), ["01-29T22:00 Última sexta"]);
  assert.deepEqual(list(event(["UID:d", "SUMMARY:Aniversário", "DTSTART;VALUE=DATE:19900115", "RRULE:FREQ=YEARLY"])), ["01-15T03:00 Aniversário"]);
  assert.deepEqual(list(event(["UID:e", "SUMMARY:<img src=x>", "DTSTART:20270103T120000Z"])), ["01-03T12:00 img src=x"]);
  assert.equal(parseIcs("<html>"), null);
  const began = Date.now(), heavy = Array.from({ length: 1500 }, (_, index) => event([`UID:z${index}`, "SUMMARY:x", "DTSTART:19700101T120000Z", "RRULE:FREQ=DAILY;COUNT=99999999"]));
  list(...heavy); assert.ok(Date.now() - began < 3000, "um calendário malfeito não prende o servidor");
});

test("painel da Central: cada um vê a própria reserva e o próprio dia", async () => {
  const f = await roleFixture();
  try {
    const owner = await f.account("ADMIN_COMUNIDADE", { communityOwner: true }), ana = await f.account("MEMBRO"), rui = await f.account("MEMBRO"), at = (hour) => `${day}T${hour}:00-03:00`, id = (result) => Number(result.lastInsertRowid);
    f.db.prepare("INSERT INTO agenda_compromissos(comunidade_id,usuario_id,titulo,inicia_em,termina_em) VALUES(1,?,'SO-DA-ANA',?,?)").run(ana.id, at("23:50"), at("23:55"));
    const sector = id(f.db.prepare("INSERT INTO estacionamento_setores(comunidade_id,nome) VALUES(1,'Setor teste')").run()), space = id(f.db.prepare("INSERT INTO estacionamento_vagas(comunidade_id,setor_id,codigo) VALUES(1,?,'T7')").run(sector));
    f.db.prepare("INSERT INTO estacionamento_reservas(comunidade_id,vaga_id,usuario_id,nome_completo,email,documento_hash,documento_mascarado,inicio_em,fim_em,codigo,status) VALUES(1,?,?,'NOME-PRIVADO','x@example.invalid','h','***',?,?,'VK-T7','RECUSADA')").run(space, ana.id, at("23:50"), new Date(Date.now() + 2 * 86400000).toISOString());
    f.db.prepare("INSERT INTO configuracoes(chave,valor,atualizado_por) VALUES('public_page:1',?,'x') ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor").run(JSON.stringify({ horarios: "Domingos, 9h e 18h" }));
    const read = async (who) => json(await f.call(TODAY, { cookie: who.cookie }), 200), mine = await read(ana);
    assert.deepEqual(mine.dia.itens.map((item) => item.titulo), ["SO-DA-ANA"]); assert.equal(mine.horarios, "Domingos, 9h e 18h"); assert.equal(mine.reserva?.status, "RECUSADA"); assert.equal(mine.reserva.vaga, "T7");
    for (const who of [rui, owner]) { const other = await read(who); assert.equal(other.reserva, null); assert.ok(!JSON.stringify(other).includes("SO-DA-ANA")); }
    assert.ok(!/NOME-PRIVADO|VK-T7|@/.test(JSON.stringify(mine)), "nome, e-mail e código ficam no estacionamento");
  } finally { f.db.close(); }
});

test("endereço da igreja só para quem planeja, e o som só sai da Apple e do YouTube", async () => {
  const f = await roleFixture();
  try {
    answer = (url) => url.hostname === "viacep.com.br" ? Response.json({ cep: "01001-000", logradouro: "Praça da Sé", bairro: "Sé", localidade: "São Paulo", uf: "SP" }) : new Response("", { status: 404 });
    const owner = await f.account("ADMIN_COMUNIDADE", { communityOwner: true }), ana = await f.account("MEMBRO");
    f.db.prepare("INSERT INTO configuracoes(chave,valor,atualizado_por) VALUES('community_place:1',?,'x') ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor").run(JSON.stringify({ cep: "01001000", bairro: "Sé", cidade: "São Paulo", estado: "SP", ponto: null }));
    await json(await f.call(PLACE), 401); assert.equal((await json(await f.call(PLACE, { cookie: ana.cookie }), 200)).endereco, "");
    const { endereco } = await json(await f.call(PLACE, { cookie: owner.cookie }), 200);
    assert.match(endereco, /Sé/); assert.ok(!/01001/.test(endereco), "o CEP não vai junto");
    const policy = (await f.call("/login")).headers.get("content-security-policy") || "";
    assert.match(policy, /media-src 'self' https:\/\/audio-ssl\.itunes\.apple\.com(;|$)/); assert.match(policy, /frame-src 'self' https:\/\/www\.youtube-nocookie\.com(;|$)/);
  } finally { f.db.close(); }
});

test("arquivo de uma música: endereço só da rota protegida, nome limpo e fora do link público", async () => {
  const id = "0f8fad5b-d9cb-469f-a165-70867728950e", link = fileLink("vinkulo.tech", 7, id, "Cifra \u202e do coração 🎵.pdf");
  assert.ok(link.startsWith(`https://vinkulo.tech/api/pilot/ministerios/7/documentos/${id}?ver=1#`)); assert.ok(!/\u202e/.test(fileOf(link))); assert.match(fileOf(link), /coração.*\.pdf$/); assert.ok(fileLink("vinkulo.tech", 7, id, "ç".repeat(300)).length < 800);
  assert.equal(fileOf(fileLink("vinkulo.tech", 7, id, "Partitura completa para coral com quatro vozes e arranjo.pdf")), "Partitura completa para coral com quatro voz….pdf");
  for (const other of ["https://vinkulo.tech/outro#Cifra.pdf", `https://vinkulo.tech/api/pilot/ministerios/7/documentos/${id}/x#a`, "javascript:alert(1)", "", "https://vinkulo.tech/api/pilot/ministerios/7/documentos/../../x#a"]) assert.equal(fileOf(other), "", other);
  assert.equal(fileOf(`https://vinkulo.tech/api/pilot/ministerios/7/documentos/${id}#%E0%A4%A`), "", "nome quebrado não derruba a tela");
  const f = await roleFixture();
  try {
    const owner = await f.account("ADMIN_COMUNIDADE", { communityOwner: true }), singer = await f.account("MEMBRO"), outsider = await f.account("MEMBRO"), elsewhere = await f.account("ADMIN_COMUNIDADE", { community: 2, communityOwner: true }), files = new Map();
    f.env.BUCKET = { async put(key, value) { files.set(key, new Uint8Array(value)); }, async get(key) { return files.has(key) ? { body: new Response(files.get(key)).body } : null; }, async delete(key) { files.delete(key); } };
    const team = Number(f.db.prepare("INSERT INTO ministerios_comunidade(comunidade_id,nome,categoria,status) VALUES(1,'Louvor de teste','LOUVOR','ATIVO')").run().lastInsertRowid), base = `/api/pilot/ministerios/${team}/documentos`;
    f.db.prepare("INSERT INTO ministerio_voluntarios(comunidade_id,ministerio_id,usuario_id,funcao,ativo) VALUES(1,?,?,'Voz',1)").run(team, singer.id);
    const put = (who) => f.worker.fetch(new Request(`https://audit.invalid${base}`, { method: "PUT", headers: { cookie: who.cookie, origin: "https://audit.invalid", "content-type": "application/octet-stream", "x-vinkulo-name": "Cifra.pdf", "x-vinkulo-quiet": "1", "cf-connecting-ip": "192.0.2.77" }, body: "%PDF-1.4 teste" }), f.env, f.context);
    const notices = () => f.db.prepare("SELECT COUNT(*) AS n FROM notificacoes_sistema WHERE titulo='Documento novo no ministério'").get().n;
    const saved = await json(await put(owner), 201); assert.equal(notices(), 0, "o aviso vai com a escala"); await json(await put(outsider), 404);
    const url = new URL(fileLink("audit.invalid", team, saved.id, "Cifra.pdf")), open = (who) => f.call(url.pathname + url.search, who ? { cookie: who.cookie } : {});
    assert.equal((await open(singer)).status, 200); assert.equal((await open()).status, 401); for (const who of [outsider, elsewhere]) assert.equal((await open(who)).status, 404);
    const library = await f.call("/api/pilot/ministerios/recursos", { cookie: owner.cookie, method: "POST", body: { acao: "SALVAR_LINKS_REUTILIZAVEIS", ministerioId: team, item: "Canção", links: [{ id: "1", tipo: "PERSONALIZADO", titulo: "Canção", url: url.href }] } });
    const stored = f.db.prepare("SELECT url FROM ministerio_links_reutilizaveis WHERE ministerio_id=?").get(team);
    assert.ok(library.ok, await library.text()); assert.equal(fileOf(stored.url), "Cifra.pdf", "o nome do arquivo continua junto depois de guardado");
  } finally { f.db.close(); }
});
