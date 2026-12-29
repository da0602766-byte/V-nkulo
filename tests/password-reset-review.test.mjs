import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';

// Revisão da correção de recuperação de senha, contra SQLite real.
// Reproduz createResetToken exatamente como está em app/lib/local-auth.ts,
// inclusive os pontos em que a execução cede o laço de eventos.

const sha256 = async (v) => createHash('sha256').update(v).digest('hex');
const randomHex = (n) => randomBytes(n).toString('hex');

function abrirBanco() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE redefinicoes_senha (
    id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
    usuario_id INTEGER NOT NULL,
    solicitado_em TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
    token_hash TEXT, expira_em TEXT, usado INTEGER DEFAULT 0 NOT NULL)`);
  // Shim assíncrono como o D1: cada .run() cede o laço, que é onde a
  // intercalação acontece no servidor real.
  return {
    sql: db,
    prepare: (texto) => ({ bind: (...args) => ({ run: async () => { await null; db.prepare(texto).run(...args); } }) }),
    naoUsados: (id) => db.prepare('SELECT COUNT(*) c FROM redefinicoes_senha WHERE usuario_id=? AND usado=0').get(id).c,
  };
}

// Cópia fiel de createResetToken.
async function createResetToken(db, userId) {
  const token = randomHex(32);
  const expires = new Date(Date.now() + 30 * 60000).toISOString();
  await db.prepare("UPDATE redefinicoes_senha SET usado = 1 WHERE usuario_id = ? AND usado = 0 AND (token_hash IS NULL OR token_hash NOT LIKE 'first:%')").bind(userId).run();
  await db.prepare('INSERT INTO redefinicoes_senha (usuario_id, token_hash, expira_em, usado) VALUES (?, ?, ?, 0)').bind(userId, await sha256(token), expires).run();
  return token;
}

// Correção proposta: as duas instruções numa só transação, e o hash
// calculado antes, para não ceder o laço entre elas.
async function createResetTokenCorrigido(db, userId) {
  const token = randomHex(32);
  const expires = new Date(Date.now() + 30 * 60000).toISOString();
  const digest = await sha256(token);
  db.sql.exec('BEGIN IMMEDIATE');
  try {
    db.sql.prepare("UPDATE redefinicoes_senha SET usado = 1 WHERE usuario_id = ? AND usado = 0 AND (token_hash IS NULL OR token_hash NOT LIKE 'first:%')").run(userId);
    db.sql.prepare('INSERT INTO redefinicoes_senha (usuario_id, token_hash, expira_em, usado) VALUES (?, ?, ?, 0)').run(userId, digest, expires);
    db.sql.exec('COMMIT');
  } catch (e) { db.sql.exec('ROLLBACK'); throw e; }
  return token;
}

test('ACHADO 1: dois pedidos simultâneos deixam dois links válidos ao mesmo tempo', async () => {
  const db = abrirBanco();
  await Promise.all([createResetToken(db, 7), createResetToken(db, 7)]);
  assert.equal(db.naoUsados(7), 2,
    'a invalidação de tokens anteriores não é atômica: ambos os pedidos invalidam antes de qualquer inserir');
});

test('a correção proposta mantém um único link válido sob concorrência', async () => {
  const db = abrirBanco();
  await Promise.all([createResetTokenCorrigido(db, 7), createResetTokenCorrigido(db, 7)]);
  assert.equal(db.naoUsados(7), 1, 'com transação, o segundo pedido invalida o primeiro');
});

test('ACHADO 2: recusa do provedor deixa o token válido e sem destinatário', async () => {
  const db = abrirBanco();
  await createResetToken(db, 7);                 // a rota cria o token
  const envio = { ok: false, reason: 'rejected' }; // e só depois tenta enviar
  assert.equal(envio.ok, false);
  assert.equal(db.naoUsados(7), 1,
    'o token segue ativo por 30 minutos embora o e-mail não tenha saído');
});

test('ACHADO 3: o tempo de resposta separa conta existente de inexistente', async () => {
  // A rota aguarda o envio antes de responder. Uma chamada HTTPS a um
  // provedor custa centenas de milissegundos; a conta inexistente devolve
  // logo após a primeira consulta.
  const ATRASO_PROVEDOR = 200;
  const medir = async (existe) => {
    const inicio = process.hrtime.bigint();
    if (existe) {
      const db = abrirBanco();
      await createResetToken(db, 7);
      await new Promise((r) => setTimeout(r, ATRASO_PROVEDOR)); // sendEmail
    }
    return Number(process.hrtime.bigint() - inicio) / 1e6;
  };
  const comConta = await medir(true);
  const semConta = await medir(false);
  assert.ok(comConta - semConta > 100,
    `diferença de ${(comConta - semConta).toFixed(0)} ms revela quais CPFs existem, apesar da mensagem idêntica`);
});
