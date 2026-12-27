import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,mkdirSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {FileR2} from './file-r2.mjs';
import {importR2} from './import-r2.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
test('offline import validates binary contents, metadata and empty objects; refuses overwrites',async()=>{
  const root=mkdtempSync(join(tmpdir(),'vinkulo-import-r2-'));
  try{
    const src=join(root,'source');mkdirSync(src);
    const data=Buffer.from([0,1,255]);writeFileSync(join(src,'one'),data);writeFileSync(join(src,'empty'),Buffer.alloc(0));
    const objects=[{key:'files/../logical',file:'one',size:3,sha256:sha(data),httpMetadata:{contentType:'application/octet-stream'},customMetadata:{note:'test'}},{key:'empty',file:'empty',size:0,sha256:sha(''),httpMetadata:{},customMetadata:{}}];
    const m=JSON.stringify({format:'vinkulo-r2-export-v1',objectCount:2,objects});
    const manifestPath=join(src,'manifest.json');writeFileSync(manifestPath,m);
    const outputDir=join(root,'result');
    const args={manifestPath,expectedSha256:sha(m),expectedCount:2,outputDir};
    const report=await importR2(args);assert.equal(report.count,2);assert.equal(report.totalBytes,3);
    const r2=FileR2.open(join(outputDir,'r2.sqlite'),join(outputDir,'objects'));
    try{
      const object=await r2.get('files/../logical');assert.deepEqual(Buffer.from(await new Response(object.body).arrayBuffer()),data);assert.equal(object.customMetadata.note,'test');
      const empty=await r2.get('empty');assert.equal((await new Response(empty.body).arrayBuffer()).byteLength,0);
    }finally{r2.catalog.close();}
    await assert.rejects(importR2(args));assert.equal(existsSync(join(outputDir,'r2-import-report.json')),true);
    await assert.rejects(importR2({...args,outputDir:join(root,'wrong-count'),expectedCount:3}));assert.equal(existsSync(join(root,'wrong-count')),false);
    writeFileSync(join(src,'one'),Buffer.from([1,2,3]));
    const failed=join(root,'altered');await assert.rejects(importR2({...args,outputDir:failed}));
    assert.equal(existsSync(join(failed,'r2-import-report.json')),false);
  }finally{rmSync(root,{recursive:true,force:true});}
});
