import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import ts from 'typescript';

// Carrega a rota de recuperação com todas as dependências substituídas, para
// observar exatamente o que ela envia e para quem.
function carregarRota({ usuario = null, emailConfigurado = true, envio = { ok: true, provider: 'resend' }, env = {}, comContexto = false, atrasoEnvio = 0 } = {}) {
  const registro = { emails: [], notificacoes: [], tokensCriados: 0, invalidacoes: [], pendentes: [] };
  if (comContexto) env = { ...env, executionContext: { waitUntil: (p) => registro.pendentes.push(p) } };
  const code = ts.transpileModule(
    readFileSync(new URL('../app/api/auth/esqueci-senha/route.ts', import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  ).outputText;

  const consulta = (sql) => ({
    bind: () => ({
      first: async () => (/FROM usuarios u/.test(sql) ? usuario : null),
      all: async () => ({ results: /gestao.papel/.test(sql) ? [{ id: 91 }, { id: 92 }] : [] }),
    }),
  });

  const escapeHtml = (v) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const modulos = {
    'lib/cpf': { normalizeCpf: (v) => String(v || '').replace(/\D/g, '') },
    'lib/access-security': { privateHash: async (_, v) => `hash:${v}`, rateLimit: async () => true },
    'lib/local-auth': {
      createResetToken: async () => { registro.tokensCriados += 1; return 'TOKEN-SECRETO-123'; },
      invalidateResetTokens: async (id) => { registro.invalidacoes.push(id); },
      normalizeEmail: (v) => String(v || '').toLowerCase(),
    },
    'lib/pilot-notifications': { notifyUser: async (_db, nota) => { registro.notificacoes.push(nota); } },
    'lib/email': {
      escapeHtml,
      isEmailConfigured: () => emailConfigurado,
      sendEmail: async (m) => { registro.emails.push(m); if (atrasoEnvio) await new Promise((r) => setTimeout(r, atrasoEnvio)); return envio; },
    },
    'db/runtime-env': { getRuntimeEnv: () => env },
    'db': { getD1: () => ({ prepare: consulta }) },
  };
  const exports = {};
  runInNewContext(code, {
    exports, module: { exports },
    require: (caminho) => {
      const chave = Object.keys(modulos).sort((a, b) => b.length - a.length).find((k) => caminho.endsWith(k));
      if (!chave) throw new Error(`módulo não previsto no teste: ${caminho}`);
      return modulos[chave];
    },
    Response, URL, JSON, Promise, String, Number, Object, Array, RegExp, encodeURIComponent, Error,
  });
  return { ...exports, registro };
}

const pedido = (origem = 'https://vinkulo.tech') => new Request(`${origem}/api/auth/esqueci-senha`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ cpf: '12345678901' }),
});
const titular = { id: 7, nome: 'Maria Souza', email: 'maria@exemplo.com' };

test('o link de redefinição vai para o titular, e nenhuma liderança é notificada', async () => {
  const { POST, registro } = carregarRota({ usuario: titular });
  const resposta = await POST(pedido());
  assert.equal(resposta.status, 200);
  assert.equal(registro.emails.length, 1);
  assert.equal(registro.emails[0].to, 'maria@exemplo.com');
  assert.match(registro.emails[0].html, /TOKEN-SECRETO-123/);
  assert.equal(registro.notificacoes.length, 0, 'ninguém além do titular deve ser avisado quando o envio funciona');
});

test('nenhuma notificação carrega o token, nem quando o envio falha', async () => {
  const { POST, registro } = carregarRota({ usuario: titular, envio: { ok: false, reason: 'network' } });
  await POST(pedido());
  assert.equal(registro.notificacoes.length, 2, 'a liderança é avisada da falha');
  for (const nota of registro.notificacoes) {
    const texto = JSON.stringify(nota);
    assert.ok(!texto.includes('TOKEN-SECRETO-123'), 'o token não pode aparecer na notificação');
    assert.ok(!texto.includes('redefinir-senha?token'), 'nenhum link de redefinição na notificação');
    assert.equal(nota.destination, undefined, 'a notificação não leva a liderança ao formulário de redefinição');
  }
});

test('sem provedor de e-mail, nenhum token chega a ser criado', async () => {
  const { POST, registro } = carregarRota({ usuario: titular, emailConfigurado: false });
  const corpo = await (await POST(pedido())).json();
  assert.equal(registro.tokensCriados, 0, 'não faz sentido emitir um token que ninguém receberá');
  assert.equal(registro.emails.length, 0);
  assert.equal(registro.notificacoes.length, 2);
  assert.match(corpo.message, /não está disponível/);
});

test('conta inexistente devolve a mesma resposta e não dispara nada', async () => {
  const comConta = await (await carregarRota({ usuario: titular }).POST(pedido())).json();
  const { POST, registro } = carregarRota({ usuario: null });
  const semConta = await (await POST(pedido())).json();
  assert.deepEqual(semConta, comConta, 'a resposta não pode revelar se o CPF existe');
  assert.equal(registro.emails.length, 0);
  assert.equal(registro.notificacoes.length, 0);
});

test('a URL do link ignora o Host da requisição quando a origem está configurada', async () => {
  const { POST, registro } = carregarRota({ usuario: titular, env: { VINKULO_PUBLIC_ORIGIN: 'https://vinkulo.tech' } });
  await POST(pedido('https://atacante.invalido'));
  assert.match(registro.emails[0].text, /^https:\/\/vinkulo\.tech\/redefinir-senha\?token=/m);
  assert.ok(!registro.emails[0].html.includes('atacante.invalido'), 'o Host enviado pelo cliente não pode definir o destino do link');
});

test('o nome do usuário é escapado no corpo em HTML', async () => {
  const { POST, registro } = carregarRota({ usuario: { ...titular, nome: '<img src=x onerror=alert(1)>' } });
  await POST(pedido());
  assert.ok(!registro.emails[0].html.includes('<img'), 'marcação vinda do cadastro não pode ser renderizada');
  assert.match(registro.emails[0].html, /&lt;img/);
});

// ---- cobertura dos achados da revisão ----

const esperar = async (registro) => { await Promise.all(registro.pendentes); };

test('revisão 3: a resposta não espera o envio, então o tempo não denuncia a conta', async () => {
  const ATRASO = 150; // o custo típico de uma chamada HTTPS ao provedor
  const cronometrar = async (opcoes) => {
    const { POST, registro } = carregarRota(opcoes);
    const inicio = process.hrtime.bigint();
    const resposta = await POST(pedido());
    const ms = Number(process.hrtime.bigint() - inicio) / 1e6;
    assert.equal(resposta.status, 200);
    return { ms, registro };
  };
  const comConta = await cronometrar({ usuario: titular, comContexto: true, atrasoEnvio: ATRASO });
  const semConta = await cronometrar({ usuario: null, comContexto: true, atrasoEnvio: ATRASO });

  assert.ok(comConta.ms < ATRASO / 2,
    `a resposta saiu em ${comConta.ms.toFixed(0)} ms, sem aguardar os ${ATRASO} ms do provedor`);
  assert.ok(Math.abs(comConta.ms - semConta.ms) < ATRASO / 2,
    `conta existente (${comConta.ms.toFixed(0)} ms) e inexistente (${semConta.ms.toFixed(0)} ms) respondem em tempos próximos`);
  assert.equal(comConta.registro.pendentes.length, 1, 'a entrega seguiu em segundo plano');
  await esperar(comConta.registro);
  assert.equal(comConta.registro.emails[0].to, 'maria@exemplo.com', 'e concluiu depois da resposta');
});

test('revisão 2: recusa definitiva do provedor invalida o token', async () => {
  const { POST, registro } = carregarRota({ usuario: titular, envio: { ok: false, reason: 'rejected', detail: 'HTTP 422' }, comContexto: true });
  await POST(pedido());
  await esperar(registro);
  assert.deepEqual(registro.invalidacoes, [7], 'o token não pode seguir válido sem destinatário');
  assert.equal(registro.notificacoes.length, 2, 'a liderança é avisada da falha, sem o link');
});

test('revisão 2: falha de rede preserva o token, porque a entrega é ambígua', async () => {
  const { POST, registro } = carregarRota({ usuario: titular, envio: { ok: false, reason: 'network', detail: 'timeout' }, comContexto: true });
  await POST(pedido());
  await esperar(registro);
  assert.deepEqual(registro.invalidacoes, [], 'invalidar quebraria um link que pode ter chegado');
});
