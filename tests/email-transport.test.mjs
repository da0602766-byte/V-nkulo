import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import ts from 'typescript';

// Carrega app/lib/email.ts isolado, com getRuntimeEnv e fetch controlados.
function carregar(env, fetchImpl) {
  const code = ts.transpileModule(
    readFileSync(new URL('../app/lib/email.ts', import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  const exports = {};
  runInNewContext(code, {
    exports,
    module: { exports },
    require: () => ({ getRuntimeEnv: () => env }),
    fetch: fetchImpl,
    AbortController, setTimeout, clearTimeout, JSON, Error, Promise, String, Object,
  });
  return exports;
}

// Objetos criados dentro da VM pertencem a outro realm: deepEqual compara o
// prototype e recusaria estruturas idênticas. A normalização por JSON evita isso.
const simples = (v) => JSON.parse(JSON.stringify(v));

const CHAVE = 'chave-de-teste-nao-usada-em-producao';
const envResend = { EMAIL_PROVIDER: 'resend', EMAIL_API_KEY: CHAVE, EMAIL_FROM: 'acesso@vinkulo.tech' };
const ok = () => ({ ok: true, status: 200, json: async () => ({ id: 'msg_1' }) });
const mensagem = { to: 'pessoa@exemplo.com', subject: 'Assunto', html: '<p>oi</p>', text: 'oi' };

test('sem configuração, não envia e avisa o motivo em vez de lançar', async () => {
  const { sendEmail, isEmailConfigured } = carregar({}, () => { throw new Error('não deveria chamar a rede'); });
  assert.equal(isEmailConfigured(), false);
  assert.deepEqual(simples(await sendEmail(mensagem)), { ok: false, reason: 'not-configured' });
});

test('configuração incompleta não é tratada como válida', () => {
  assert.equal(carregar({ EMAIL_API_KEY: CHAVE }, () => {}).isEmailConfigured(), false, 'falta remetente');
  assert.equal(carregar({ EMAIL_FROM: 'a@b.c' }, () => {}).isEmailConfigured(), false, 'falta chave');
  assert.equal(carregar({ EMAIL_PROVIDER: 'inventado', EMAIL_API_KEY: CHAVE, EMAIL_FROM: 'a@b.c' }, () => {}).isEmailConfigured(), false, 'provedor desconhecido');
});

test('Resend recebe o corpo no formato esperado e a chave só no cabeçalho', async () => {
  let pedido = null;
  const { sendEmail } = carregar(envResend, (url, init) => { pedido = { url, init }; return ok(); });
  const resultado = await sendEmail(mensagem);
  assert.deepEqual(simples(resultado), { ok: true, provider: 'resend', id: 'msg_1' });
  assert.equal(pedido.url, 'https://api.resend.com/emails');
  assert.equal(pedido.init.headers.authorization, `Bearer ${CHAVE}`);
  const corpo = JSON.parse(pedido.init.body);
  assert.deepEqual(corpo.to, ['pessoa@exemplo.com']);
  assert.match(corpo.from, /acesso@vinkulo\.tech/);
  assert.ok(!pedido.init.body.includes(CHAVE), 'a chave não pode viajar no corpo');
});

test('Brevo usa o endpoint e o formato próprios', async () => {
  let pedido = null;
  const { sendEmail } = carregar({ ...envResend, EMAIL_PROVIDER: 'brevo' }, (url, init) => { pedido = { url, init }; return ok(); });
  assert.equal((await sendEmail(mensagem)).ok, true);
  assert.equal(pedido.url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(pedido.init.headers['api-key'], CHAVE);
  const corpo = JSON.parse(pedido.init.body);
  assert.deepEqual(corpo.to, [{ email: 'pessoa@exemplo.com' }]);
  assert.equal(corpo.htmlContent, '<p>oi</p>');
});

test('recusa do provedor não vaza o destinatário no detalhe', async () => {
  const { sendEmail } = carregar(envResend, () => ({ ok: false, status: 422, json: async () => ({ message: 'pessoa@exemplo.com inválido' }) }));
  const resultado = await sendEmail(mensagem);
  assert.deepEqual(simples(resultado), { ok: false, reason: 'rejected', detail: 'HTTP 422' });
  assert.ok(!JSON.stringify(resultado).includes('pessoa@exemplo.com'));
});

test('falha de rede vira resultado, nunca exceção', async () => {
  const { sendEmail } = carregar(envResend, () => { throw new Error('getaddrinfo ENOTFOUND'); });
  assert.deepEqual(simples(await sendEmail(mensagem)), { ok: false, reason: 'network', detail: 'unreachable' });
});

test('escapeHtml neutraliza marcação vinda do nome do usuário', () => {
  const { escapeHtml } = carregar({}, () => {});
  assert.equal(escapeHtml('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;');
  assert.equal(escapeHtml('Maria "Du" & Cia'), 'Maria &quot;Du&quot; &amp; Cia');
});
