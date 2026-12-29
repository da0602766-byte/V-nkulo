#!/usr/bin/env node
// Redefine a senha de uma conta diretamente no banco de produção.
//
// Existe para o caso em que o titular — em especial o proprietário global —
// perde a senha e a recuperação pela aplicação não tem como entregar o link
// (ver P0-3 em VINKULO_AUDITORIA_HOSTINGER.md).
//
// Uso, dentro do contêiner ou com o caminho do banco apontado:
//   node recuperar-senha.mjs --email <endereco> --senha <nova-senha>
//   node recuperar-senha.mjs --email <endereco> --senha <nova-senha> --confirmar
//
// Sem --confirmar apenas relata o que faria. Preserva criado_em, email,
// perfil, permissoes e ativo: mexer em criado_em tiraria do titular a
// condição de proprietário global, que depende de criado_em <=
// SYSTEM_OWNER_LOCKED_BEFORE.

import { DatabaseSync } from 'node:sqlite';
import { pbkdf2, randomBytes } from 'node:crypto';
import { promisify } from 'node:util';

const ITERATIONS = 100_000;   // precisa acompanhar PASSWORD_ITERATIONS em app/lib/local-auth.ts
const KEY_BYTES = 32;
const SALT_BYTES = 16;
const derive = promisify(pbkdf2);

function arg(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? null : process.argv[index + 1] ?? null;
}

function validatePassword(password) {
  if (password.length < 8) return 'A senha precisa ter pelo menos 8 caracteres.';
  if (password.length > 256) return 'A senha pode ter no máximo 256 caracteres.';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password))
    return 'Use letras e pelo menos um número na senha.';
  return null;
}

export async function hashPassword(password, salt = randomBytes(SALT_BYTES).toString('hex')) {
  const bits = await derive(password, Buffer.from(salt, 'hex'), ITERATIONS, KEY_BYTES, 'sha256');
  return { salt, hash: bits.toString('hex') };
}

async function main() {
  const email = (arg('email') || '').trim().toLowerCase();
  const senha = arg('senha') || '';
  const dbPath = arg('db') || '/data/db.sqlite';
  const confirmar = process.argv.includes('--confirmar');

  if (!email || !senha) {
    console.error('Uso: node recuperar-senha.mjs --email <endereco> --senha <nova-senha> [--db <caminho>] [--confirmar]');
    process.exitCode = 1;
    return;
  }
  const invalid = validatePassword(senha);
  if (invalid) {
    console.error(`Senha recusada: ${invalid}`);
    process.exitCode = 1;
    return;
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys=ON');

  const user = db.prepare(
    'SELECT id, email, perfil, ativo, criado_em FROM usuarios WHERE lower(trim(email)) = ? LIMIT 1',
  ).get(email);

  if (!user) {
    console.error('Nenhuma conta com esse endereço.');
    process.exitCode = 1;
    db.close();
    return;
  }
  if (!user.ativo) {
    console.error(`Conta ${user.id} está inativa; reative-a antes de redefinir a senha.`);
    process.exitCode = 1;
    db.close();
    return;
  }

  const sessoes = db.prepare('SELECT count(*) AS total FROM sessoes WHERE usuario_id = ?').get(user.id).total;
  console.log(`Conta ......... id ${user.id}, perfil ${user.perfil}`);
  console.log(`criado_em ..... ${user.criado_em}  (preservado)`);
  console.log(`Sessões ....... ${sessoes} serão encerradas`);

  if (!confirmar) {
    console.log('\nNada foi alterado. Repita com --confirmar para aplicar.');
    db.close();
    return;
  }

  const { salt, hash } = await hashPassword(senha);
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      'UPDATE usuarios SET senha_hash = ?, senha_salt = ?, tentativas_login = 0, bloqueado_ate = NULL, atualizado_em = CURRENT_TIMESTAMP WHERE id = ?',
    ).run(hash, salt, user.id);
    db.prepare('DELETE FROM sessoes WHERE usuario_id = ?').run(user.id);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  const check = db.prepare('SELECT length(senha_hash) AS h, length(senha_salt) AS s, criado_em FROM usuarios WHERE id = ?').get(user.id);
  console.log(`\nSenha redefinida. hash ${check.h} caracteres, salt ${check.s}, criado_em ${check.criado_em}.`);
  if (check.criado_em !== user.criado_em) {
    console.error('ATENÇÃO: criado_em mudou. Restaure o backup e investigue.');
    process.exitCode = 1;
  }
  db.close();
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((error) => { console.error(error); process.exitCode = 1; });
