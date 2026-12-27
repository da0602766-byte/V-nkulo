// Offline restore into a NEW private directory, from a normalized manifest.
// No access to live Sites, R2, Supabase or the production data directory.
import { DatabaseSync } from 'node:sqlite';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, writeFile, realpath, stat } from 'node:fs/promises';
import { dirname, resolve, join, sep, isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Readable } from 'node:stream';
import { FileR2 } from './file-r2.mjs';
import { hashFile } from './verify-backup.mjs';

const digest=/^[a-f0-9]{64}$/;
const plainObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
function validateManifest(m,expectedCount){
  if(!plainObject(m)||m.format!=='vinkulo-r2-export-v1'||!Array.isArray(m.objects)||m.objectCount!==m.objects.length||m.objectCount!==expectedCount)throw new Error('Inventory count or format mismatch');
  const keys=new Set();
  for(const o of m.objects){
    if(!plainObject(o)||typeof o.key!=='string'||o.key.length===0||Buffer.byteLength(o.key)>1024||keys.has(o.key)||typeof o.file!=='string'||!o.file||isAbsolute(o.file)||o.file.includes('\\')||o.file.split('/').some(p=>!p||p==='.'||p==='..')||!Number.isSafeInteger(o.size)||o.size<0||!digest.test(o.sha256)||!plainObject(o.httpMetadata)||!plainObject(o.customMetadata))throw new Error('Invalid object inventory');
    keys.add(o.key);
  }
}
export async function importR2({manifestPath,expectedSha256,expectedCount,outputDir}){
  if(typeof expectedSha256!=='string'||!digest.test(expectedSha256)||!Number.isSafeInteger(expectedCount)||expectedCount<0)throw new Error('Independent inventory count and digest are required');
  const source=await realpath(manifestPath);
  if((await stat(source)).size>64*1024*1024)throw new Error('Manifest exceeds verification limit');
  const manifestBytes=await readFile(source);
  const actual=await hashFile(source);
  if(actual!==expectedSha256)throw new Error('Manifest checksum mismatch');
  // Confirm bytes parsed are identical to verified manifest.
  const {createHash}=await import('node:crypto');
  if(createHash('sha256').update(manifestBytes).digest('hex')!==actual)throw new Error('Manifest changed while reading');
  const m=JSON.parse(manifestBytes.toString('utf8'));
  validateManifest(m,expectedCount);
  const root=dirname(source);
  // Exclusive creation; never reuse a destination containing existing data.
  const out=resolve(outputDir);
  await mkdir(out,{mode:0o700});
  await writeFile(join(out,'.incomplete'),'Inventory has not been approved.\n',{mode:0o600,flag:'wx'});
  const objectDir=join(out,'objects');await mkdir(objectDir,{mode:0o700});
  const db=new DatabaseSync(join(out,'r2.sqlite'));
  let total=0;
  try{
    db.exec('PRAGMA synchronous=FULL; CREATE TABLE objects(object_key TEXT PRIMARY KEY,object_id TEXT NOT NULL UNIQUE,size INTEGER NOT NULL,http_metadata TEXT NOT NULL,custom_metadata TEXT NOT NULL)');
    const r2=new FileR2(db,objectDir);
    for(const o of m.objects){
      const path=await realpath(resolve(root,o.file));
      if(!path.startsWith(root+sep))throw new Error('Object escapes source directory');
      const info=await stat(path);
      if(!info.isFile()||info.size!==o.size||await hashFile(path)!==o.sha256)throw new Error('Source object checksum or size mismatch');
      await r2.put(o.key,Readable.toWeb(createReadStream(path)),{httpMetadata:o.httpMetadata,customMetadata:o.customMetadata});
      const row=db.prepare('SELECT object_id,size,http_metadata,custom_metadata FROM objects WHERE object_key=?').get(o.key);
      if(row.size!==o.size||await hashFile(r2.path(row.object_id))!==o.sha256||row.http_metadata!==JSON.stringify(o.httpMetadata)||row.custom_metadata!==JSON.stringify(o.customMetadata))throw new Error('Restored object verification failed');
      total+=o.size;
    }
    if(db.prepare('SELECT COUNT(*) AS n FROM objects').get().n!==expectedCount)throw new Error('Restored count mismatch');
  }finally{db.close();}
  const report={format:'vinkulo-r2-import-report-v1',ok:true,sourceManifestSha256:actual,count:expectedCount,totalBytes:total};
  await writeFile(join(out,'r2-import-report.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600,flag:'wx'});
  // Marker is intentionally retained: an operator must review the full
  // migration inventory before approving production. This is not a cutover.
  return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length!==6)throw new Error('Usage');
    const report=await importR2({manifestPath:process.argv[2],expectedSha256:process.argv[3],expectedCount:Number(process.argv[4]),outputDir:process.argv[5]});
    console.log(JSON.stringify(report,null,2));
  }catch{console.error('Importação R2 não aprovada. Nenhum dado de produção foi alterado; verifique a cópia e o inventário privado.');process.exitCode=1;}
}
