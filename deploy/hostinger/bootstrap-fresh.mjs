// Explicit fresh installation only. Never reads or alters the original Site,
// existing DB, existing environment configuration, or existing object store.
import { DatabaseSync } from 'node:sqlite';
import { createHash, createHmac, randomBytes, pbkdf2Sync, createECDH } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile, chown, chmod } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createInterface } from 'node:readline/promises';

const baseline=new Set(['feature_flags','notificacoes_push_controle','planos_plataforma','platform_reset_control','politicas_editoriais_ia']);
const quote=s=>'"'+s.replaceAll('"','""')+'"';
function count(db,table){return db.prepare('SELECT COUNT(*) AS n FROM '+quote(table)).get().n;}
function validCpf(cpf){
  if(!/^\d{11}$/.test(cpf)||/^(\d)\1+$/.test(cpf))return false;
  for(const length of [9,10]){
    let sum=0;for(let i=0;i<length;i++)sum+=Number(cpf[i])*(length+1-i);
    const remainder=sum%11;if(Number(cpf[length])!==(remainder<2?0:11-remainder))return false;
  }
  return true;
}
function validate({name,email,cpf,password,domain}){
  if(typeof name!=='string'||name.trim().length<2||name.length>150||/[\r\n\0]/.test(name))throw new Error('Nome inválido');
  if(typeof email!=='string'||email.length>254||! /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email))throw new Error('E-mail inválido');
  if(!validCpf(cpf))throw new Error('CPF inválido');
  if(typeof password!=='string'||password.length<12||password.length>256||!/[A-Za-z]/.test(password)||!/\d/.test(password))throw new Error('Senha precisa de 12 caracteres, letras e número');
  if(typeof domain!=='string'||domain.length>253||! /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(domain))throw new Error('Domínio inválido');
}
export async function initializeFresh({root,name,email,cpf,password,domain,migrationsDir=fileURLToPath(new URL('../../drizzle/',import.meta.url)),runtimeUid=null}){
  validate({name,email,cpf,password,domain});
  const data=join(resolve(root),'producao');
  // Exclusive mkdir: refuses any existing data directory.
  await mkdir(data,{mode:0o700});
  const objects=join(data,'objects');await mkdir(objects,{mode:0o700});
  const dbPath=join(data,'db.sqlite'),catalogPath=join(data,'r2.sqlite');
  const envPath=join(root,'producao.env'),nginxPath=join(root,'producao-nginx-interno.conf');
  const secret=randomBytes(32).toString('hex'),googleSecret=randomBytes(32).toString('hex'),proxyKey=randomBytes(32).toString('hex');
  const timestamp=new Date().toISOString();
  const db=new DatabaseSync(dbPath);
  let schemaHash,ownerId;
  try{
    db.exec('PRAGMA foreign_keys=OFF; PRAGMA synchronous=FULL');
    const migrations=(await readdir(migrationsDir)).filter(n=>/^\d{4}_.+\.sql$/.test(n)).sort();
    if(migrations.length<100)throw new Error('Expected migration inventory is missing');
    for(const file of migrations)db.exec(await readFile(join(migrationsDir,file),'utf8'));
    if(count(db,'usuarios')!==0)throw new Error('Unexpected user seed; review required');
    if(db.prepare('SELECT COUNT(*) AS n FROM comunidades WHERE ambiente_demo<>1 OR ambiente_demo IS NULL').get().n!==0)throw new Error('Unexpected non-demo communities; review required');
    const demos=db.prepare('SELECT id FROM comunidades WHERE ambiente_demo=1').all();
    db.exec('PRAGMA foreign_keys=ON; BEGIN IMMEDIATE');
    try{
      for(const row of demos)db.prepare('DELETE FROM configuracoes WHERE chave=?').run('community_theme:'+row.id);
      db.exec("DELETE FROM comunidades WHERE ambiente_demo=1; DELETE FROM rascunhos_editoriais_ia WHERE hash_semantico LIKE 'demo-%'; DELETE FROM auditoria_piloto;");
      const tables=db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
      for(const {name:table} of tables)if(!baseline.has(table)&&count(db,table)!==0)throw new Error('Unexpected seed rows; review required');
      const salt=randomBytes(16),passwordHash=pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex');
      const result=db.prepare("INSERT INTO usuarios(nome,email,perfil,permissoes,senha_hash,senha_salt,ativo,criado_em,atualizado_em) VALUES(?,?,'ADMIN','',?,?,1,?,?)").run(name.trim(),email.toLowerCase(),passwordHash,salt.toString('hex'),timestamp,timestamp);
      ownerId=Number(result.lastInsertRowid);
      db.prepare('INSERT INTO identidades_cpf(usuario_id,cpf_hash,finais) VALUES(?,?,?)').run(ownerId,createHmac('sha256',secret).update('cpf:v1:'+cpf).digest('hex'),cpf.slice(-2));
      if(db.prepare('PRAGMA foreign_key_check').all().length||count(db,'usuarios')!==1||count(db,'comunidades')!==0)throw new Error('Initial configuration verification failed');
      db.exec('COMMIT');
    }catch(e){db.exec('ROLLBACK');throw e;}
    const schema=db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all();
    schemaHash=createHash('sha256').update(JSON.stringify(schema)).digest('hex');
  }finally{db.close();}
  const catalog=new DatabaseSync(catalogPath);
  try{catalog.exec('CREATE TABLE objects(object_key TEXT PRIMARY KEY,object_id TEXT NOT NULL UNIQUE,size INTEGER NOT NULL,http_metadata TEXT NOT NULL,custom_metadata TEXT NOT NULL)');}finally{catalog.close();}
  const identity=createECDH('prime256v1');identity.generateKeys();
  const privateKey=identity.getPrivateKey();const padded=Buffer.alloc(32);privateKey.copy(padded,32-privateKey.length);
  const settings={AUTH_SECRET:secret,GOOGLE_CREDENTIALS_SECRET:googleSecret,SYSTEM_OWNER_EMAIL:email.toLowerCase(),SYSTEM_OWNER_LOCKED_BEFORE:timestamp,VAPID_PUBLIC_KEY:identity.getPublicKey().toString('base64url'),VAPID_PRIVATE_KEY:padded.toString('base64url'),VAPID_SUBJECT:'mailto:'+email.toLowerCase(),VINKULO_PUBLIC_ORIGIN:'https://'+domain,VINKULO_PROXY_KEY:proxyKey};
  await writeFile(envPath,Object.entries(settings).map(([k,v])=>k+'='+v).join('\n')+'\n',{flag:'wx',mode:0o600});
  // Private reverse proxy on host loopback; no public port or TLS changes yet.
  const nginx='server {\n  listen 127.0.0.1:8081;\n  server_name '+domain+';\n  server_tokens off;\n  location / {\n    proxy_pass http://127.0.0.1:4175;\n    proxy_http_version 1.1;\n    proxy_set_header Host '+domain+';\n    proxy_set_header X-Vinkulo-Proxy-Key '+proxyKey+';\n    proxy_set_header X-Vinkulo-Client-IP $remote_addr;\n    proxy_buffering off;\n    proxy_buffer_size 32k;\n    proxy_buffers 8 32k;\n    proxy_busy_buffers_size 64k;\n    client_max_body_size 8m;\n  }\n}\n';
  await writeFile(nginxPath,nginx,{flag:'wx',mode:0o600});
  const markerPath=join(data,'production-approved.json');
  const approval={format:'vinkulo-hostinger-fresh-v1',approved:true,schemaHash,ownerId,createdAt:timestamp};
  await writeFile(markerPath,JSON.stringify(approval,null,2)+'\n',{flag:'wx',mode:0o600});
  for(const f of [dbPath,catalogPath,markerPath])await chmod(f,0o600);
  if(runtimeUid!==null){
    for(const f of [data,objects,dbPath,catalogPath,markerPath])await chown(f,runtimeUid,runtimeUid);
  }
  return {ok:true,mode:'fresh',users:1,communities:0,objectCount:0};
}

async function hidden(prompt){
  if(!process.stdin.isTTY)throw new Error('Interactive private terminal required');
  process.stdout.write(prompt);process.stdin.setRawMode(true);
  return new Promise((resolve,reject)=>{
    let answer='';
    function cleanup(){process.stdin.off('data',read);process.stdin.setRawMode(false);process.stdin.pause();process.stdout.write('\n');}
    function read(buf){
      for(const ch of buf.toString('utf8')){
        if(ch==='\u0003'||ch==='\u0004'){cleanup();reject(new Error('Cancelled'));return;}
        if(ch==='\r'||ch==='\n'){cleanup();resolve(answer);return;}
        if(ch==='\u007f'||ch==='\b'){answer=answer.slice(0,-1);continue;}
        if(ch>=' '&&ch!=='\u001b')answer+=ch;
      }
    }
    process.stdin.on('data',read);
    process.stdin.resume();
  });
}
async function cli(){
  if(process.argv.length!==4||process.argv[2]!=='--fresh'||!process.stdin.isTTY||!process.stdout.isTTY)throw new Error('Use --fresh in a private interactive terminal');
  const rl=createInterface({input:process.stdin,output:process.stdout});
  let name,email,domain;
  try{
    console.log('NOVA INSTALAÇÃO: não transfere dados ou credenciais do Sites; não modifica o site original.');
    if((await rl.question('Digite NOVA INSTALACAO para confirmar: ')).trim()!=='NOVA INSTALACAO')throw new Error('Cancelled');
    name=(await rl.question('Nome do proprietário: ')).trim();
    email=(await rl.question('E-mail do proprietário: ')).trim().toLowerCase();
    domain=(await rl.question('Domínio definitivo (sem https://): ')).trim().toLowerCase();
  }finally{rl.close();}
  let cpf;
  for(;;){
    cpf=(await hidden('CPF do proprietário (oculto): ')).replace(/\D/g,'');
    if(validCpf(cpf))break;
    console.error('CPF inválido. Digite os 11 números do seu CPF novamente.');
  }
  let password;
  for(;;){
    password=await hidden('Nova senha forte (oculta; 12 ou mais caracteres, letras e número): ');
    if(password.length<12||password.length>256||!/[A-Za-z]/.test(password)||!/\d/.test(password)){
      console.error('Senha não atende aos requisitos. Tente outra senha.');
      continue;
    }
    if(password===await hidden('Confirme a senha (oculta): '))break;
    console.error('As senhas não coincidem. Digite a senha e a confirmação novamente.');
  }
  const result=await initializeFresh({root:process.argv[3],name,email,cpf,password,domain,runtimeUid:process.getuid?.()===0?1000:null});
  console.log(JSON.stringify(result));
  console.log('Banco novo e configuração privada criados. Não foi aberto acesso público. Não envie os arquivos privados.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)cli().catch(error=>{
  // Only fixed, non-sensitive messages may be emitted in a terminal capture.
  const messages=new Map([
    ['Nome inválido','Nome inválido.'],
    ['E-mail inválido','E-mail inválido.'],
    ['CPF inválido','CPF inválido.'],
    ['Senha precisa de 12 caracteres, letras e número','Senha fora dos requisitos.'],
    ['Domínio inválido','Domínio inválido.'],
    ['Cancelled','Instalação cancelada.'],
    ['Use --fresh in a private interactive terminal','Use um console interativo privado.']
  ]);
  const codes={EEXIST:'O destino ou um arquivo de configuração já existe.',EACCES:'Permissão insuficiente na pasta de persistência.',EPERM:'Operação não permitida na pasta de persistência.',ENOENT:'Pasta ou arquivo necessário não encontrado.',ENOSPC:'Espaço em disco insuficiente.'};
  console.error('Inicialização não concluída: '+(messages.get(error?.message)||codes[error?.code]||'Falha na inicialização ou verificação do banco. Não execute limpeza automática.'));
  process.exitCode=1;
});
