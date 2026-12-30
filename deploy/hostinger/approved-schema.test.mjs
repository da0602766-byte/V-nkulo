import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { ensureEventVotingTables } from '../../app/lib/event-voting.ts';
import { readFile } from 'node:fs/promises';
import { approvedSchema } from './approved-schema.mjs';

test('only the exact voting tables may be added after installation', async () => {
  const db = new DatabaseSync(':memory:');
  const schema = () => db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all();
  db.exec('CREATE TABLE controle(id INTEGER PRIMARY KEY)');
  const before = createHash('sha256').update(JSON.stringify(schema())).digest('hex');
  assert.ok(approvedSchema(schema(), before));
  await ensureEventVotingTables(db);
  assert.ok(approvedSchema(schema(), before));
  assert.equal(approvedSchema(schema().slice(0,-1), before), false);
  db.exec('CREATE INDEX extra ON controle(id)');
  assert.equal(approvedSchema(schema(), before), false);
  db.exec('DROP INDEX extra; ALTER TABLE eventos_enquetes ADD COLUMN extra TEXT');
  assert.equal(approvedSchema(schema(), before), false);
  db.close();
});

// parking-shop-orders.ts imports the runtime, so take the statements from the source:
// any change to them must fail here before it can stop a production restart.
async function shopStatements() {
  const source = await readFile(new URL('../../app/lib/parking-shop-orders.ts', import.meta.url), 'utf8');
  const states = /const activeStates = "([^"]+)"/.exec(source)[1];
  const installer = source.slice(source.indexOf('export async function ensureParkingShop'), source.indexOf('export async function parkingShopIsPaid'));
  return [...installer.matchAll(/db\.prepare\(`(CREATE[\s\S]*?)`\)/g)].map(item => item[1].replace(/\r\n/g, '\n').replace('${activeStates}', states));
}

test('opening the parking shop never blocks the next restart', async () => {
  const statements = await shopStatements();
  assert.equal(statements.length, 3);
  const db = new DatabaseSync(':memory:');
  const schema = () => db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all();
  const hash = () => createHash('sha256').update(JSON.stringify(schema())).digest('hex');
  db.exec('CREATE TABLE controle(id INTEGER PRIMARY KEY)');
  const before = hash();
  db.exec(statements[0]);
  assert.equal(approvedSchema(schema(), before), false, 'a partial shop is drift');
  statements.slice(1).forEach(statement => db.exec(statement));
  assert.ok(approvedSchema(schema(), before));
  const withShop = hash();
  await ensureEventVotingTables(db);
  assert.ok(approvedSchema(schema(), before), 'both groups after the approval');
  assert.ok(approvedSchema(schema(), withShop), 'shop already approved, voting added later');
  db.exec('CREATE TRIGGER espia AFTER INSERT ON estacionamento_loja_pedidos BEGIN SELECT 1; END');
  assert.equal(approvedSchema(schema(), before), false);
  db.exec('DROP TRIGGER espia; ALTER TABLE estacionamento_loja_pedidos ADD COLUMN extra TEXT');
  assert.equal(approvedSchema(schema(), before), false);
  db.close();
});
