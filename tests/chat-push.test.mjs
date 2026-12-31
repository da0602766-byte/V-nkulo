import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { createPilotD1, createPilotUser } from "./helpers/sqlite-d1.mjs";

async function moduleAt(path, dependencies = {}) {
  const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8");
  const exports = {};
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    exports, require: name => { assert.ok(name in dependencies, name); return dependencies[name]; }, crypto, Response, Date, URL, Math, TextEncoder, Uint8Array,
  });
  return exports;
}

async function fixture(t) {
  const { database, d1 } = await createPilotD1(); t.after(() => database.close());
  let batchStatements = [];
  const batch = d1.batch.bind(d1);
  d1.batch = statements => { batchStatements = statements.map(s => ({ query: s.query, bindings: s.bindings })); return batch(statements); };
  const ids = [];
  for (const name of ["sender", "recipient", "outsider"]) ids.push(await createPilotUser(database, { nome: name, email: `${name}@chat.test`, senha: "Teste12345" }));
  const [sender, recipient, outsider] = ids;
  for (const [index, id] of ids.entries()) {
    database.prepare("INSERT INTO sessoes(usuario_id,token_hash,expira_em) VALUES (?,?,datetime('now','+1 day'))").run(id, `session-${id}`);
    database.prepare("INSERT INTO notificacoes_push_dispositivos(usuario_id,endpoint,p256dh,auth,sessao_token_hash,vinculo_id) VALUES (?,?,'key','auth',?,?)")
      .run(id, `https://fcm.googleapis.com/fcm/send/private-${index}`, `session-${id}`, crypto.randomUUID());
  }
  let access = { user: { id: sender }, context: { comunidadeId: 1, communityAccess: "MEMBER" } }, currentUser = recipient, sessionUser = recipient;
  const wakeups = [], sends = [];
  const authorize = await moduleAt("app/lib/chat-push.ts");
  const retention = await moduleAt("app/lib/chat-retention.ts");
  const chat = await moduleAt("app/api/pilot/chat/route.ts", {
    "../../../../db": { getD1: () => d1 }, "../../../lib/tenant": { requireTenantPermission: async () => access },
    "../../../lib/access-security": await moduleAt("app/lib/access-security.ts", {
      "../../db": { getD1: () => d1 }, "../../db/runtime-env": { getRuntimeEnv: () => ({ AUTH_SECRET: "segredo-ficticio-do-chat" }) }, "./local-auth": {},
    }),
    "../../../lib/send-limits": { overLimit: async () => null },
    "../../../lib/chat-typing": await moduleAt("app/lib/chat-typing.ts", {}),
    "../../../lib/chat-retention": retention, "../../../lib/push-delivery-queue": { scheduleWebPushDelivery: db => wakeups.push(db) },
  });
  const queue = await moduleAt("app/lib/push-delivery-queue.ts", {
    "./owner-notifications": await moduleAt("app/lib/owner-notifications.ts"),
    "./chat-push": authorize, "../../db/runtime-env": { getRuntimeEnv: () => ({}) },
    "./firebase-integration": { readFirebaseConfig: async () => ({}), nativeToken: endpoint => endpoint.startsWith("fcm:") ? endpoint.slice(4) : null,
      sendFcm: async (_config, endpoint, payload) => { sends.push({ endpoint, payload, native: true }); return new Response(null, { status: 200 }); } },
    "./web-push": { getVapidConfiguration: () => ({}), isWebPushConfigured: () => true, isTrustedPushEndpoint: () => true,
      sendWebPush: async (subscription, payload, _config, options) => { sends.push({ endpoint: subscription.endpoint, payload: JSON.parse(payload), options }); return new Response(null, { status: 201 }); } },
  });
  const resolve = await moduleAt("app/api/push-subscriptions/notification/route.ts", {
    "../../../lib/owner-notifications": await moduleAt("app/lib/owner-notifications.ts"),
    "../../../lib/device-notification-content": await moduleAt("app/lib/device-notification-content.ts"),
    "../../../../db": { getD1: () => d1 }, "../../../lib/chat-push": authorize,
    "../../../lib/local-auth": { getSessionUser: async () => currentUser ? { id: currentUser, ativo: true } : null, getCurrentSessionTokenHash: async () => `session-${sessionUser}` },
    "../../../lib/web-push": { safeDestination: value => value.startsWith("/painel?") ? value : "/painel" },
  });
  const post = (message = "Conteúdo privado de teste", targetUserId = recipient) => chat.POST(new Request("https://test.invalid/api/pilot/chat", { method: "POST", body: JSON.stringify({ targetUserId, message }) }));
  const rows = () => database.prepare("SELECT * FROM notificacoes_push_fila").all();
  const notification = () => database.prepare("SELECT * FROM notificacoes_sistema WHERE area='CHAT' ORDER BY id DESC LIMIT 1").get();
  const request = () => resolve.GET(new Request(`https://test.invalid/api/push-subscriptions/notification?id=${notification().id}&binding=${rows()[0].vinculo_id}`));
  return { database, d1, ids, sender, recipient, outsider, chat, queue, authorize, retention, sends, wakeups, post, rows, notification, request, batchStatements: () => batchStatements,
    asChat: user => { access.user.id = user; },
    as: (user, session = user) => { currentUser = user; sessionUser = session; }, feedOnly: () => { access.context.communityAccess = "FEED_ONLY"; } };
}

test("chat: prévia específica só após autorização; Web/FCM recebem apenas metadados", async t => {
  const f = await fixture(t);
  f.database.prepare("INSERT INTO notificacoes_push_dispositivos(usuario_id,endpoint,p256dh,auth,sessao_token_hash,vinculo_id) VALUES (?,'fcm:native-recipient','key','auth',?,?)")
    .run(f.recipient, `session-${f.recipient}`, crypto.randomUUID());
  const response = await f.post(); assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.message.mensagem, "Conteúdo privado de teste");
  assert.equal(f.notification().entidade_id, body.message.id); assert.equal(f.rows().length, 2);
  assert.ok(f.rows().every(row => row.usuario_id === f.recipient)); assert.equal(f.wakeups.length, 1);
  assert.doesNotMatch(JSON.stringify(f.notification()), /Conteúdo privado/);
  const display = await f.request(); assert.equal(display.status, 200);
  const notice = await display.json(); assert.equal(notice.title, "Mensagem de sender"); assert.equal(notice.body, "Conteúdo privado de teste"); assert.equal(notice.url, "/painel?view=mensagens");
  assert.equal(display.headers.get("cache-control"), "no-store");
  await f.queue.drainPushQueue(f.d1);
  assert.equal(f.sends.length, 2); assert.ok(f.rows().every(row => row.estado === "ACEITO"));
  assert.equal(f.sends.find(item => !item.native).options.urgent, true);
  assert.doesNotMatch(JSON.stringify(f.sends.map(item => item.payload)), /Conteúdo privado|sender|recipient|session-/);
});

test("chat: falha ao enfileirar reverte mensagem e aviso; abrir conversa vazia não notifica", async t => {
  const f = await fixture(t);
  assert.equal((await f.post("")).status, 200); assert.equal(f.rows().length, 0); assert.equal(f.notification(), undefined);
  f.database.exec("CREATE TRIGGER fail_chat_queue BEFORE INSERT ON notificacoes_push_fila BEGIN SELECT RAISE(ABORT,'simulated queue failure'); END;");
  await assert.rejects(f.post(), /simulated queue failure/);
  assert.equal(f.database.prepare("SELECT COUNT(*) n FROM mensagens_privadas").get().n, 0);
  assert.equal(f.notification(), undefined); assert.equal(f.wakeups.length, 0);
});

test("chat: não envia nem exibe depois de leitura, perda de vínculo, mudança de grupo ou preferência desativada", async t => {
  const f = await fixture(t);
  const mutations = [
    ["UPDATE mensagens_privadas SET lida_em=CURRENT_TIMESTAMP", "UPDATE mensagens_privadas SET lida_em=NULL"],
    [`UPDATE usuario_comunidades SET status='INATIVO' WHERE usuario_id=${f.recipient}`, `UPDATE usuario_comunidades SET status='ATIVO' WHERE usuario_id=${f.recipient}`],
    [`UPDATE usuario_comunidades SET papel='LIDER' WHERE usuario_id=${f.recipient}`, `UPDATE usuario_comunidades SET papel='MEMBRO' WHERE usuario_id=${f.recipient}`],
    [`UPDATE usuarios SET ativo=0 WHERE id=${f.sender}`, `UPDATE usuarios SET ativo=1 WHERE id=${f.sender}`],
    ["UPDATE comunidades SET status='ARQUIVADA' WHERE id=1", "UPDATE comunidades SET status='ATIVA' WHERE id=1"],
    [`INSERT INTO configuracoes(chave,valor,atualizado_por) VALUES ('notification_preferences:${f.recipient}','{"mensagens":false}','test')`, `DELETE FROM configuracoes WHERE chave='notification_preferences:${f.recipient}'`],
  ];
  for (const [mutate, restore] of mutations) {
    await f.post(); f.database.exec(mutate);
    assert.equal(await f.authorize.getAuthorizedChatPush(f.d1, f.notification().id, f.recipient), null);
    assert.equal((await f.request()).status, 404);
    f.database.prepare("UPDATE notificacoes_push_fila SET proxima_tentativa_em=0 WHERE estado='PENDENTE'").run();
    await f.queue.drainPushQueue(f.d1);
    assert.equal(f.rows().at(-1).estado, "CANCELADA", mutate); f.database.exec(restore);
  }
  assert.equal(f.sends.length, 0);
});

test("chat: sessão, destinatário, comunidade e vínculo impedem acesso indevido", async t => {
  const f = await fixture(t); await f.post();
  f.as(f.outsider); assert.equal((await f.request()).status, 404);
  f.as(f.recipient, f.sender); assert.equal((await f.request()).status, 404);
  f.as(null); assert.equal((await f.request()).status, 401);
  f.as(f.recipient);
  f.database.prepare("UPDATE notificacoes_push_dispositivos SET vinculo_id=? WHERE usuario_id=?").run(crypto.randomUUID(), f.recipient);
  assert.equal((await f.request()).status, 404);
  f.database.prepare("UPDATE usuario_comunidades SET papel='LIDER' WHERE usuario_id=?").run(f.recipient);
  assert.equal((await f.post()).status, 201, "membro e oficial conversam; o cargo não fecha a conversa");
  f.database.prepare("DELETE FROM usuario_comunidades WHERE usuario_id=?").run(f.recipient);
  assert.equal((await f.post()).status, 404);
  f.feedOnly(); assert.equal((await f.post()).status, 403);
  assert.equal(f.database.prepare("SELECT COUNT(*) n FROM mensagens_privadas").get().n, 2);
});

test("chat: retenção semanal apaga também metadados e fila, sem repetir histórico", async t => {
  const f = await fixture(t); await f.post();
  f.database.exec("UPDATE conversas_privadas SET ciclo_semana='2000-01'");
  assert.equal((await f.request()).status, 404);
  await f.retention.purgeExpiredPrivateMessagesIfDue(f.d1);
  assert.equal(f.database.prepare("SELECT COUNT(*) n FROM mensagens_privadas").get().n, 0);
  assert.equal(f.notification(), undefined); assert.equal(f.rows().length, 0);
  await f.queue.drainPushQueue(f.d1); assert.equal(f.sends.length, 0);
});

test("chat no D1 real: batch devolve RETURNING, isola envios concorrentes e reverte falha na fila", async t => {
  const f = await fixture(t);
  const created = await (await f.post()).json(), statements = f.batchStatements();
  const mf = new Miniflare(convertV4MiniflareOptions({ modules: true, compatibilityDate: "2026-05-15", cf: false, d1Databases: ["DB"], script: "export default { fetch(){ return new Response('test'); } };" }));
  t.after(() => mf.dispose());
  const db = await mf.getD1Database("DB");
  const definitions = [
    "CREATE TABLE usuarios(id INTEGER PRIMARY KEY, ativo INTEGER)",
    "CREATE TABLE conversas_privadas(id INTEGER PRIMARY KEY, atualizado_em TEXT)",
    "CREATE TABLE mensagens_privadas(id INTEGER PRIMARY KEY AUTOINCREMENT, conversa_id INTEGER, remetente_id INTEGER, mensagem TEXT, criado_em TEXT DEFAULT CURRENT_TIMESTAMP)",
    "CREATE TABLE notificacoes_sistema(id INTEGER PRIMARY KEY AUTOINCREMENT,tipo TEXT,titulo TEXT,mensagem TEXT,area TEXT,entidade_id INTEGER,usuario_id INTEGER,comunidade_id INTEGER,remetente_usuario_id INTEGER,destino_rota TEXT,criado_por TEXT)",
    "CREATE TABLE notificacoes_push_fila(id INTEGER PRIMARY KEY AUTOINCREMENT,notificacao_id INTEGER,dispositivo_id INTEGER,usuario_id INTEGER,vinculo_id TEXT,UNIQUE(notificacao_id,vinculo_id))",
    "CREATE TABLE notificacoes_push_dispositivos(id INTEGER PRIMARY KEY,usuario_id INTEGER,sessao_token_hash TEXT,vinculo_id TEXT,expiracao_em TEXT)",
    "CREATE TABLE sessoes(usuario_id INTEGER,token_hash TEXT,expira_em TEXT)",
  ];
  await db.batch(definitions.map(sql => db.prepare(sql)));
  await db.batch([
    db.prepare("INSERT INTO usuarios VALUES (?,1)").bind(f.recipient),
    db.prepare("INSERT INTO conversas_privadas VALUES (?,CURRENT_TIMESTAMP)").bind(created.conversationId),
    db.prepare("INSERT INTO sessoes VALUES (?,'test-session',datetime('now','+1 day'))").bind(f.recipient),
    db.prepare("INSERT INTO notificacoes_push_dispositivos VALUES (1,?,'test-session','test-binding',NULL)").bind(f.recipient),
  ]);
  const send = () => db.batch(statements.map(s => db.prepare(s.query).bind(...s.bindings)));
  const results = await Promise.all([send(), send()]);
  assert.deepEqual(results.map(r => r[0].results[0].id).sort(), [1, 2]);
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM notificacoes_push_fila").first()).n, 2);
  assert.equal((await db.prepare("SELECT COUNT(DISTINCT entidade_id) n FROM notificacoes_sistema").first()).n, 2);
  await db.prepare("CREATE TRIGGER reject_queue BEFORE INSERT ON notificacoes_push_fila BEGIN SELECT RAISE(ABORT,'simulated-failure'); END").run();
  await assert.rejects(send(), /simulated-failure/);
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM mensagens_privadas").first()).n, 2);
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM notificacoes_sistema").first()).n, 2);
});


test('chat: perfil ADMIN legado não muda o grupo nem a autorização da prévia',async t=>{
  const f=await fixture(t);
  f.database.prepare("UPDATE usuarios SET perfil='ADMIN' WHERE id=?").run(f.sender);
  assert.equal((await f.post()).status,201);
  assert.ok(await f.authorize.getAuthorizedChatPush(f.d1,f.notification().id,f.recipient));
  f.database.prepare("UPDATE usuario_comunidades SET papel='LIDER' WHERE usuario_id=?").run(f.recipient);
  assert.equal(await f.authorize.getAuthorizedChatPush(f.d1,f.notification().id,f.recipient),null);
});


test("chat: aviso usa última recebida não lida, mesmo após resposta própria, e respeita preferência", async t => {
  const f=await fixture(t);
  const sent=await (await f.post("Mensagem recebida para a prévia")).json();
  f.asChat(f.recipient);
  await f.post("Minha resposta não deve virar aviso",f.sender);
  const get=async()=>await (await f.chat.GET(new Request("https://test.invalid/api/pilot/chat"))).json();
  let payload=await get();
  assert.equal(payload.conversations[0].ultima_mensagem,"Minha resposta não deve virar aviso");
  assert.equal(payload.conversations[0].ultima_recebida,"Mensagem recebida para a prévia");
  assert.equal(payload.conversations[0].ultima_recebida_id,sent.message.id);
  assert.equal(payload.messageNotificationsEnabled,true);
  f.database.prepare("INSERT INTO configuracoes(chave,valor,atualizado_por) VALUES (?,?,'test')").run('notification_preferences:'+f.recipient,JSON.stringify({mensagens:false}));
  assert.equal((await get()).messageNotificationsEnabled,false);
  await f.chat.PATCH(new Request("https://test.invalid/api/pilot/chat",{method:"PATCH",body:JSON.stringify({conversationId:sent.conversationId})}));
  payload=await get();assert.equal(payload.conversations[0].ultima_recebida_id,null);assert.equal(payload.conversations[0].ultima_recebida,null);
});

test("chat: envio em massa é contido por pessoa, sem criar conversa nem aviso", async t => {
  const f = await fixture(t);
  assert.equal((await f.post("primeira")).status, 201);
  f.database.prepare("UPDATE controlled_auth_rate_limits SET tentativas = 240").run();
  const before = f.database.prepare("SELECT (SELECT COUNT(*) FROM conversas_privadas) c, (SELECT COUNT(*) FROM mensagens_privadas) m, (SELECT COUNT(*) FROM notificacoes_sistema) n").get();
  const blocked = await f.post("em massa", f.outsider);
  assert.equal(blocked.status, 429); assert.equal(blocked.headers.get("retry-after"), "900");
  assert.deepEqual(f.database.prepare("SELECT (SELECT COUNT(*) FROM conversas_privadas) c, (SELECT COUNT(*) FROM mensagens_privadas) m, (SELECT COUNT(*) FROM notificacoes_sistema) n").get(), before);
  f.asChat(f.recipient);
  assert.equal((await f.post("outra pessoa não é afetada", f.sender)).status, 201);
});

test("chat: conversa longa mostra as mensagens mais recentes em ordem", async t => {
  const f = await fixture(t);
  const { conversationId } = await (await f.post("começo")).json();
  const insert = f.database.prepare("INSERT INTO mensagens_privadas (conversa_id, remetente_id, mensagem) VALUES (?, ?, ?)");
  for (let n = 1; n <= 520; n += 1) insert.run(conversationId, f.sender, `mensagem ${n}`);
  const { messages } = await (await f.chat.GET(new Request(`https://test.invalid/api/pilot/chat?conversation=${conversationId}&messagesOnly=1`))).json();
  assert.equal(messages.length, 500);
  assert.equal(messages.at(-1).mensagem, "mensagem 520");
  assert.equal(messages[0].mensagem, "mensagem 21");
});

const call = (chat, method, body, query = "") => chat[method](new Request(`https://test.invalid/api/pilot/chat${query}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) }));

test("chat: oficial pausa mensagens de membros no servidor, sem cortar quem já teve resposta", async t => {
  const f = await fixture(t);
  f.database.prepare("UPDATE usuario_comunidades SET papel='PASTOR' WHERE usuario_id=?").run(f.recipient);
  assert.equal((await call(f.chat, "PATCH", { acceptMembers: false })).status, 403, "a escolha é da liderança");
  f.asChat(f.recipient);
  assert.equal((await call(f.chat, "PATCH", { acceptMembers: "não" })).status, 400);
  assert.equal((await call(f.chat, "PATCH", { acceptMembers: false })).status, 200);
  let mine = await (await call(f.chat, "GET")).json();
  assert.equal(mine.canPauseMembers, true); assert.equal(mine.acceptsMembers, false);

  f.asChat(f.sender);
  const total = () => f.database.prepare("SELECT (SELECT COUNT(*) FROM conversas_privadas) c, (SELECT COUNT(*) FROM mensagens_privadas) m, (SELECT COUNT(*) FROM notificacoes_sistema) n").get();
  const before = total();
  assert.equal((await f.post("oi")).status, 403);
  assert.deepEqual(total(), before, "nada é gravado nem avisado");
  assert.equal((await f.post("entre membros continua", f.outsider)).status, 201);

  // Outro oficial não é membro: a pausa não vale para ele.
  f.database.prepare("UPDATE usuario_comunidades SET papel='LIDER' WHERE usuario_id=?").run(f.outsider);
  f.asChat(f.outsider);
  assert.equal((await f.post("de líder para pastor")).status, 201);

  // Quem recebeu resposta nesta semana ainda pode escrever.
  f.asChat(f.recipient);
  assert.equal((await f.post("Tudo bem?", f.sender)).status, 201);
  f.asChat(f.sender);
  const talk = (await (await call(f.chat, "GET")).json()).conversations.find(item => item.participante_id === f.recipient);
  assert.equal(talk.pausado, false); assert.ok(!("pausa" in talk) && !("respondeu" in talk), "a escolha da outra pessoa não vaza");
  assert.equal((await f.post("Tudo!")).status, 201);

  // Quem deixou de ser oficial não fica inalcançável por uma escolha antiga.
  f.database.prepare("DELETE FROM mensagens_privadas").run();
  assert.equal((await f.post("de novo")).status, 403);
  f.database.prepare("UPDATE usuario_comunidades SET papel='MEMBRO' WHERE usuario_id=?").run(f.recipient);
  assert.equal((await f.post("de novo")).status, 201);
});

test("chat: digitando só aparece para a outra pessoa da conversa e não grava nada", async t => {
  const f = await fixture(t);
  const { conversationId } = await (await f.post("começo")).json();
  const seen = async user => { f.asChat(user); const response = await call(f.chat, "GET", null, `?conversation=${conversationId}&messagesOnly=1`); return response.status === 200 ? (await response.json()).typing : response.status; };
  const read = () => f.database.prepare("SELECT lida_em FROM mensagens_privadas").get().lida_em;
  assert.equal(await seen(f.recipient), false);
  assert.equal((await call(f.chat, "PATCH", { conversationId, typing: true })).status, 200);
  assert.equal(read(), null, "escrever não confirma leitura");
  assert.equal(await seen(f.sender), true); assert.equal(await seen(f.recipient), false);
  assert.equal(await seen(f.outsider), 404);
  assert.equal((await call(f.chat, "PATCH", { conversationId, typing: true })).status, 404);
  f.asChat(f.recipient); await f.post("pronto", f.sender);
  assert.equal(await seen(f.sender), false, "enviar encerra o aviso");
});

test("chat: última atividade é uma troca, quem esconde a própria não vê a dos outros", async t => {
  const f = await fixture(t);
  await f.post("oi");
  const put = f.database.prepare("INSERT OR REPLACE INTO presencas_comunidade(usuario_id,comunidade_id,ultima_atividade,exibir_ultima_atividade) VALUES (?,1,datetime('now','-2 hours'),?)");
  const last = async () => (await (await call(f.chat, "GET")).json()).conversations[0].last_seen;
  put.run(f.recipient, 1); put.run(f.sender, 1); assert.ok(await last());
  put.run(f.sender, 0); assert.equal(await last(), null);
  put.run(f.sender, 1); put.run(f.recipient, 0); assert.equal(await last(), null);
});
