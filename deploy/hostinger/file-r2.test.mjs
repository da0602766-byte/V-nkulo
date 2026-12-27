import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileR2 } from './file-r2.mjs';
test('isolated object keys, metadata, replacement, list and deletion',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'vinkulo-r2-test-'));
  const objects=join(dir,'objects'); mkdirSync(objects);
  const db=new DatabaseSync(join(dir,'catalog.sqlite'));
  db.exec('CREATE TABLE objects(object_key TEXT PRIMARY KEY,object_id TEXT NOT NULL UNIQUE,size INTEGER NOT NULL,http_metadata TEXT NOT NULL,custom_metadata TEXT NOT NULL)');
  const r2=new FileR2(db,objects);
  try{
    await r2.put('../private/key',new Uint8Array([1,2]),{httpMetadata:{contentType:'application/octet-stream'},customMetadata:{moduleId:'test'}});
    let obj=await r2.get('../private/key');
    assert.deepEqual([...new Uint8Array(await new Response(obj.body).arrayBuffer())],[1,2]);
    assert.equal(obj.customMetadata.moduleId,'test');
    await r2.put('other',new Blob(['b']));
    const page=await r2.list({limit:1});
    assert.equal(page.truncated,true);
    assert.equal((await r2.list({cursor:page.cursor,limit:1})).objects[0].key,'other');
    await r2.put('../private/key',new Uint8Array([3]));
    obj=await r2.get('../private/key');
    assert.deepEqual([...new Uint8Array(await new Response(obj.body).arrayBuffer())],[3]);
    await r2.delete('../private/key');
    assert.equal(await r2.get('../private/key'),null);
    assert.equal(readdirSync(objects).length,1);
    assert.ok(readdirSync(objects).every(n=>/^[0-9a-f-]{36}$/.test(n)));
  }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});
