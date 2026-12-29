// Production-runtime candidate. Never creates a database, catalog or key.
// Activation requires a verified migration or an explicit fresh installation.
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { approvedSchema } from './approved-schema.mjs';
import { openExistingDatabase,SqliteD1 } from './sqlite-d1.mjs';
import { FileR2 } from './file-r2.mjs';
import { makeAssets } from './static-assets.mjs';
import { createAppServer } from './http-server.mjs';

const required=['AUTH_SECRET','GOOGLE_CREDENTIALS_SECRET','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','SYSTEM_OWNER_EMAIL','SYSTEM_OWNER_LOCKED_BEFORE','VAPID_PRIVATE_KEY','VAPID_PUBLIC_KEY','VAPID_SUBJECT'];
// Opcionais: chegam a aplicacao quando definidas e nao impedem a partida quando ausentes.
// Sem esta lista, toda variavel fora de `required` era descartada em silencio ao montar o
// objeto `env` abaixo, o que ja mantinha a integracao de pagamento sem credenciais.
const optional=['MERCADO_PAGO_ACCESS_TOKEN','MERCADO_PAGO_WEBHOOK_SECRET','EMAIL_PROVIDER','EMAIL_API_KEY','EMAIL_FROM','EMAIL_FROM_NAME','VINKULO_PUBLIC_ORIGIN'];
async function main(){
  const root=process.env.VINKULO_DATA_DIR;
  if(!root||!root.startsWith('/'))throw new Error('Data directory required');
  const approval=JSON.parse(await readFile(join(root,'production-approved.json'),'utf8'));
  const fresh=approval.format==='vinkulo-hostinger-fresh-v1';
  if(approval.approved!==true||!/^[a-f0-9]{64}$/.test(approval.schemaHash??'')||(!fresh&&(approval.format!=='vinkulo-hostinger-v1'||!/^[a-f0-9]{64}$/.test(approval.sourceSnapshotSha256??''))))throw new Error('Installation approval missing');
  const keys=fresh?required.filter(k=>!['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET'].includes(k)):required;
  for(const key of keys)if(!process.env[key])throw new Error('Missing configuration');
  if(Boolean(process.env.GOOGLE_CLIENT_ID)!==Boolean(process.env.GOOGLE_CLIENT_SECRET))throw new Error('Incomplete Google integration configuration');
  if(!process.env.VINKULO_PUBLIC_ORIGIN||!process.env.VINKULO_PROXY_KEY)throw new Error('Missing proxy configuration');
  const dataPath=join(root,'db.sqlite'),catalogPath=join(root,'r2.sqlite'),objects=join(root,'objects');
  if(!(await stat(objects)).isDirectory())throw new Error('Missing objects');
  const db=openExistingDatabase(dataPath);
  const schema=db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all();
  if(!approvedSchema(schema,approval.schemaHash))throw new Error('Schema approval mismatch');
  if(db.prepare('PRAGMA foreign_key_check').all().length)throw new Error('Foreign key check failed');
  if(!['usuarios','comunidades','usuario_comunidades','configuracoes'].every(n=>schema.some(x=>x.type==='table'&&x.name===n)))throw new Error('Required tables absent');
  if(fresh){
    const owner=db.prepare('SELECT u.email,u.ativo,u.criado_em,u.senha_hash,u.senha_salt,i.cpf_hash FROM usuarios u JOIN identidades_cpf i ON i.usuario_id=u.id WHERE u.id=?').get(approval.ownerId);
    if(!owner||!owner.ativo||owner.email.toLowerCase()!==process.env.SYSTEM_OWNER_EMAIL.toLowerCase()||owner.criado_em!==approval.createdAt||Date.parse(owner.criado_em)>Date.parse(process.env.SYSTEM_OWNER_LOCKED_BEFORE)||!owner.senha_hash||!owner.senha_salt||!owner.cpf_hash)throw new Error('Invalid fresh owner installation');
  }
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL');
  const bucket=FileR2.open(catalogPath,objects);
  bucket.catalog.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL');
  const worker=(await import('../../dist/server/index.js')).default;
  const sharp=(await import('sharp')).default;
  const assets=await makeAssets(fileURLToPath(new URL('../../dist/client/',import.meta.url)));
  const ims={input(stream){return{transform({width}){return{output({format,quality}){return{async response(){
    const types={'image/webp':'webp','image/avif':'avif','image/jpeg':'jpeg'};
    if(!types[format])throw new Error('Unsupported image format');
    const input=Buffer.from(await new Response(stream).arrayBuffer());
    let transformer=sharp(input,{limitInputPixels:40_000_000});
    if(width)transformer=transformer.resize({width,withoutEnlargement:true});
    const result=await transformer.toFormat(types[format],{quality}).toBuffer();
    return new Response(result,{headers:{'Content-Type':format}});
  }}}}}}}};
  const env={...Object.fromEntries([...required,...optional].filter(k=>process.env[k]).map(k=>[k,process.env[k]])),DB:new SqliteD1(db),BUCKET:bucket,ASSETS:{fetch:async(req)=>(await assets(req))??new Response('',{status:404})},IMAGES:ims};
  const {server,scheduled,background}=createAppServer({worker,env,publicOrigin:process.env.VINKULO_PUBLIC_ORIGIN,proxyKey:process.env.VINKULO_PROXY_KEY,assets});
  let running=false;
  const timer=setInterval(async()=>{if(running)return;running=true;try{await scheduled();}finally{running=false;}},5*60*1000);
  timer.unref();
  server.listen(4175,'0.0.0.0',()=>console.log('Vínkulo production runtime listening inside container'));
  let stopping=false;
  async function stop(){
    if(stopping)return;stopping=true;clearInterval(timer);
    server.close(async()=>{await Promise.allSettled([...background]);bucket.catalog.close();db.close();process.exit(0);});
    setTimeout(()=>process.exit(1),30000).unref();
  }
  process.on('SIGTERM',stop);process.on('SIGINT',stop);
}
main().catch(()=>{console.error('Production startup blocked: verified installation, database, object catalog, secrets and proxy configuration are required.');process.exitCode=1;});
