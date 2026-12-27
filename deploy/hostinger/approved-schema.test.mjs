import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { ensureEventVotingTables } from '../../app/lib/event-voting.ts';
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
