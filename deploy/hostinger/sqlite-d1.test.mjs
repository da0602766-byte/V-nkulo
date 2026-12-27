import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SqliteD1, openExistingDatabase } from './sqlite-d1.mjs';
import { inspectSnapshot, hashFile } from './verify-backup.mjs';
test('D1 reads, binds BLOBs, returns rows and preserves atomic batch rollback',async()=>{
  const db=new DatabaseSync(':memory:');
  try {
    db.exec('CREATE TABLE rows(id INTEGER PRIMARY KEY, value TEXT UNIQUE, payload BLOB)');
    const d1=new SqliteD1(db);
    const r=await d1.prepare('INSERT INTO rows(value,payload) VALUES(?,?)').bind('x',new Uint8Array([1,2])).run();
    assert.equal(r.meta.last_row_id,1);
    assert.deepEqual(await d1.prepare('SELECT payload FROM rows').first('payload'),[1,2]);
    assert.deepEqual(await d1.prepare('SELECT id,value FROM rows WHERE id=-1').raw({columnNames:true}),[['id','value']]);
    const batch=await d1.batch([d1.prepare("INSERT INTO rows(value) VALUES('y') RETURNING id"),d1.prepare('SELECT COUNT(*) AS n FROM rows')]);
    assert.equal(batch[0].results[0].id,2);
    assert.equal(batch[1].results[0].n,2);
    await assert.rejects(d1.batch([d1.prepare("INSERT INTO rows(value) VALUES('z')"),d1.prepare("INSERT INTO rows(value) VALUES('x')")]));
    assert.equal(await d1.prepare('SELECT COUNT(*) AS n FROM rows').first('n'),2);
  } finally {db.close();}
});
test('inspection preserves source bytes and does not reveal records; missing database fails closed',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'vinkulo-production-test-'));
  try {
    const file=join(dir,'fixture.sqlite');
    assert.throws(()=>openExistingDatabase(file));
    const db=new DatabaseSync(file);
    db.exec("CREATE TABLE usuarios(id INTEGER PRIMARY KEY,credential TEXT); INSERT INTO usuarios VALUES(1,'DO-NOT-PRINT'); CREATE TABLE comunidades(id INTEGER PRIMARY KEY); CREATE TABLE usuario_comunidades(id INTEGER PRIMARY KEY); CREATE TABLE configuracoes(id INTEGER PRIMARY KEY); CREATE INDEX idx ON usuarios(credential);");
    db.close();
    const before=await hashFile(file);
    const report=await inspectSnapshot(file);
    assert.equal(report.ok,true); assert.equal(report.indices,1); assert.equal(report.sha256,before); assert.equal(await hashFile(file),before);
    assert.equal(JSON.stringify(report).includes('DO-NOT-PRINT'),false);
  } finally {rmSync(dir,{recursive:true,force:true});}
});
