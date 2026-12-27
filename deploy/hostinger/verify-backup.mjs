// Read-only inspection of a provider-supplied SQLite snapshot. No restore,
// mutation, or logs containing records, credentials or personal data.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { openExistingDatabase } from './sqlite-d1.mjs';
import { pathToFileURL } from 'node:url';
const quote=name=>'"'+name.replaceAll('"','""')+'"';

export async function hashFile(path) {
  const hash=createHash('sha256');
  for await(const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}
export async function inspectSnapshot(path) {
  const sha256=await hashFile(path);
  const db=openExistingDatabase(path,{readOnly:true});
  try {
    db.exec('PRAGMA query_only=ON; BEGIN');
    const integrity=db.prepare('PRAGMA integrity_check').all();
    const fk=db.prepare('PRAGMA foreign_key_check').all();
    const schema=db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all();
    const tables=schema.filter(x=>x.type==='table').map(x=>({
      name:x.name, rows:db.prepare('SELECT COUNT(*) AS n FROM '+quote(x.name)).get().n,
    }));
    const schemaHash=createHash('sha256').update(JSON.stringify(schema)).digest('hex');
    const required=['usuarios','comunidades','usuario_comunidades','configuracoes'];
    const missing=required.filter(n=>!tables.some(t=>t.name===n));
    const ok=integrity.length===1 && Object.values(integrity[0])[0]==='ok' && fk.length===0 && missing.length===0;
    return {ok,sha256,schemaHash,integrity:ok?'ok':'review-required',foreignKeyViolations:fk.length,
      missingRequiredTables:missing,tables,indices:schema.filter(x=>x.type==='index').length,
      triggers:schema.filter(x=>x.type==='trigger').length,views:schema.filter(x=>x.type==='view').length};
  } finally { db.close(); }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    if(process.argv.length!==3) throw new Error('Usage: node verify-backup.mjs /path/backup.sqlite');
    const report=await inspectSnapshot(process.argv[2]);
    console.log(JSON.stringify(report,null,2));
    if(!report.ok) process.exitCode=1;
  } catch { console.error('Não foi possível validar o snapshot. Confira formato, caminho e acesso; nenhum registro foi exibido.'); process.exitCode=1; }
}
