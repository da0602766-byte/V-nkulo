import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './recuperar-senha.mjs';

const root = new URL('../../', import.meta.url).pathname;

// Reprodução literal de hashPassword/verifyPassword de app/lib/local-auth.ts.
function hexToBytes(v){const b=new Uint8Array(v.length/2);for(let i=0;i<b.length;i++)b[i]=Number.parseInt(v.slice(i*2,i*2+2),16);return b;}
function bytesToHex(b){return Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');}
async function appHash(password, salt, iterations) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: hexToBytes(salt), iterations }, material, 256);
  return bytesToHex(new Uint8Array(bits));
}

test('o script de recuperação usa a mesma contagem de iterações da aplicação', async () => {
  const auth = await readFile(join(root, 'app/lib/local-auth.ts'), 'utf8');
  const script = await readFile(join(root, 'deploy/hostinger/recuperar-senha.mjs'), 'utf8');
  const fromApp = auth.match(/PASSWORD_ITERATIONS\s*=\s*([\d_]+)/)?.[1];
  const fromScript = script.match(/ITERATIONS\s*=\s*([\d_]+)/)?.[1];
  assert.ok(fromApp, 'PASSWORD_ITERATIONS não encontrado em app/lib/local-auth.ts');
  assert.ok(fromScript, 'ITERATIONS não encontrado em recuperar-senha.mjs');
  assert.equal(
    Number(fromScript.replaceAll('_', '')),
    Number(fromApp.replaceAll('_', '')),
    'recuperar-senha.mjs saiu de sincronia com PASSWORD_ITERATIONS: a senha redefinida por ele não seria aceita no login',
  );
});

test('o hash gerado pelo script é aceito pela verificação da aplicação', async () => {
  const auth = await readFile(join(root, 'app/lib/local-auth.ts'), 'utf8');
  const iterations = Number(auth.match(/PASSWORD_ITERATIONS\s*=\s*([\d_]+)/)[1].replaceAll('_', ''));
  const { salt, hash } = await hashPassword('NovaSenha123');
  assert.equal(salt.length, 32, 'salt deve ter 16 bytes em hexadecimal');
  assert.equal(hash.length, 64, 'hash deve ter 32 bytes em hexadecimal');
  assert.equal(await appHash('NovaSenha123', salt, iterations), hash);
  assert.notEqual(await appHash('SenhaErrada99', salt, iterations), hash);
});

test('a redefinição preserva criado_em, perfil e as sessões dos demais', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'vinkulo-rec-'));
  const path = join(dir, 'db.sqlite');
  try {
    const db = new DatabaseSync(path);
    db.exec(`
      CREATE TABLE usuarios (id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT, email TEXT, perfil TEXT,
        senha_hash TEXT, senha_salt TEXT, tentativas_login INTEGER DEFAULT 0, bloqueado_ate TEXT,
        ativo INTEGER DEFAULT 1, criado_em TEXT, atualizado_em TEXT);
      CREATE TABLE sessoes (id INTEGER PRIMARY KEY AUTOINCREMENT, usuario_id INTEGER, token_hash TEXT, expira_em TEXT);
      INSERT INTO usuarios (nome,email,perfil,senha_hash,senha_salt,tentativas_login,bloqueado_ate,ativo,criado_em)
        VALUES ('Titular','dono@exemplo.test','ADMIN','antigo','antigo',4,'2099-01-01',1,'2026-12-27 00:30:00');
      INSERT INTO usuarios (nome,email,perfil,ativo,criado_em) VALUES ('Outro','outro@exemplo.test','ACOMPANHANTE',1,'2026-12-27 00:30:00');
      INSERT INTO sessoes (usuario_id,token_hash,expira_em) VALUES (1,'a','2027-01-10'),(1,'b','2027-01-10'),(2,'c','2027-01-10');
    `);
    db.close();

    const { spawnSync } = await import('node:child_process');
    const run = spawnSync(process.execPath, [
      join(root, 'deploy/hostinger/recuperar-senha.mjs'),
      '--email', 'dono@exemplo.test', '--senha', 'NovaSenha123', '--db', path, '--confirmar',
    ], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);

    const check = new DatabaseSync(path);
    const user = check.prepare('SELECT * FROM usuarios WHERE id=1').get();
    assert.equal(user.criado_em, '2026-12-27 00:30:00', 'criado_em mudou: o titular perderia a condição de proprietário');
    assert.equal(user.perfil, 'ADMIN');
    assert.equal(user.email, 'dono@exemplo.test');
    assert.equal(user.ativo, 1);
    assert.equal(user.tentativas_login, 0);
    assert.equal(user.bloqueado_ate, null);
    assert.equal(user.senha_hash.length, 64);
    assert.equal(check.prepare('SELECT count(*) t FROM sessoes WHERE usuario_id=1').get().t, 0);
    assert.equal(check.prepare('SELECT count(*) t FROM sessoes WHERE usuario_id=2').get().t, 1, 'sessões de outro usuário foram encerradas');
    assert.equal(check.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    check.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('sem --confirmar o script não altera nada', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'vinkulo-rec-'));
  const path = join(dir, 'db.sqlite');
  try {
    const db = new DatabaseSync(path);
    db.exec(`CREATE TABLE usuarios (id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT, email TEXT, perfil TEXT,
      senha_hash TEXT, senha_salt TEXT, tentativas_login INTEGER DEFAULT 0, bloqueado_ate TEXT,
      ativo INTEGER DEFAULT 1, criado_em TEXT, atualizado_em TEXT);
      CREATE TABLE sessoes (id INTEGER PRIMARY KEY AUTOINCREMENT, usuario_id INTEGER, token_hash TEXT, expira_em TEXT);
      INSERT INTO usuarios (nome,email,perfil,senha_hash,senha_salt,ativo,criado_em)
        VALUES ('Titular','dono@exemplo.test','ADMIN','antigo','antigo',1,'2026-12-27 00:30:00');`);
    db.close();

    const { spawnSync } = await import('node:child_process');
    const run = spawnSync(process.execPath, [
      join(root, 'deploy/hostinger/recuperar-senha.mjs'),
      '--email', 'dono@exemplo.test', '--senha', 'NovaSenha123', '--db', path,
    ], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);

    const check = new DatabaseSync(path);
    assert.equal(check.prepare('SELECT senha_hash FROM usuarios WHERE id=1').get().senha_hash, 'antigo');
    check.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('o script recusa senha fraca, conta ausente e conta inativa', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'vinkulo-rec-'));
  const path = join(dir, 'db.sqlite');
  try {
    const db = new DatabaseSync(path);
    db.exec(`CREATE TABLE usuarios (id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT, email TEXT, perfil TEXT,
      senha_hash TEXT, senha_salt TEXT, tentativas_login INTEGER DEFAULT 0, bloqueado_ate TEXT,
      ativo INTEGER DEFAULT 1, criado_em TEXT, atualizado_em TEXT);
      CREATE TABLE sessoes (id INTEGER PRIMARY KEY AUTOINCREMENT, usuario_id INTEGER, token_hash TEXT, expira_em TEXT);
      INSERT INTO usuarios (nome,email,perfil,ativo,criado_em) VALUES ('Inativo','off@exemplo.test','ACOMPANHANTE',0,'2026-12-27 00:30:00');`);
    db.close();
    const { spawnSync } = await import('node:child_process');
    const call = (args) => spawnSync(process.execPath, [join(root, 'deploy/hostinger/recuperar-senha.mjs'), ...args, '--db', path, '--confirmar'], { encoding: 'utf8' });

    assert.equal(call(['--email', 'off@exemplo.test', '--senha', 'curta']).status, 1, 'senha fraca deveria ser recusada');
    assert.equal(call(['--email', 'off@exemplo.test', '--senha', 'semnumeros']).status, 1, 'senha sem número deveria ser recusada');
    assert.equal(call(['--email', 'nao@existe.test', '--senha', 'NovaSenha123']).status, 1, 'conta ausente deveria ser recusada');
    assert.equal(call(['--email', 'off@exemplo.test', '--senha', 'NovaSenha123']).status, 1, 'conta inativa deveria ser recusada');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
