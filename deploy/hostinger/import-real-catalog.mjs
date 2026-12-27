/* Local-only, selective migration from the owner's private Supabase export.
   No network, no data bundled, no credentials printed. */
import { DatabaseSync, backup } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, mkdir, chmod, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { normalizeOfficialPermissions } from '../../app/lib/tenant-policy.mjs';

function check(ok,code){if(!ok)throw new Error(code);}
const str=(v,max=255)=>typeof v==='string'&&v.length>0&&v.length<=max;
const opt=(v,max=255)=>v==null?null:(check(typeof v==='string'&&v.length<=max,'INVALID_FIELD'),v);
const int=v=>Number.isSafeInteger(v)&&v>0;
const date=v=>str(v,64)&&Number.isFinite(Date.parse(v));
const email=v=>typeof v==='string'?v.trim().toLowerCase():'';
const status=new Set(['ATIVO','PENDENTE','SUSPENSO','INATIVO','REMOVIDO']);
const roles=new Set(['MEMBRO','LIDER','PASTOR','ADMIN_COMUNIDADE']);
const profileRoles=new Set(['ACOMPANHANTE','LEITURA','MEMBRO','ADMIN']);
function registration(v,depth=0){
  check(v&&typeof v==='object'&&!Array.isArray(v)&&depth===0,'INVALID_REGISTRATION');
  function scan(x,d){check(d<=8,'INVALID_REGISTRATION');if(x&&typeof x==='object')for(const [k,val] of Object.entries(x)){
    check(!/operacao|token|senha|password|secret|session|sessao|cpf_hash/i.test(k),'CREDENTIAL_FIELD');
    scan(val,d+1);
  }}
  scan(v,0);const json=JSON.stringify(v);check(json.length<=16000,'INVALID_REGISTRATION');return json;
}
export function parseCatalog(raw){
  let b=typeof raw==='string'?JSON.parse(raw):raw;
  if(Array.isArray(b)&&b.length===1)b=b[0];
  if(b?.migration)b=typeof b.migration==='string'?JSON.parse(b.migration):b.migration;
  check(b?.format==='vinkulo-real-catalog-v1','FORMAT');
  const {tenants,profiles,memberships}=b;
  check(Array.isArray(tenants)&&tenants.length===2&&Array.isArray(profiles)&&profiles.length===3&&Array.isArray(memberships)&&memberships.length===3,'SOURCE_COUNT_CHANGED');
  const tids=new Set(),pids=new Set(),emails=new Set(),slugs=new Set(),pairs=new Set();
  for(const t of tenants){
    check(int(t.legacy_d1_id)&&!tids.has(t.legacy_d1_id)&&t.is_demo===false&&str(t.name,250)&&str(t.slug,200)&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(t.slug)&&!slugs.has(t.slug)&&t.status==='ATIVA'&&date(t.created_at),'INVALID_TENANT');
    tids.add(t.legacy_d1_id);slugs.add(t.slug);
  }
  for(const p of profiles){
    const d=p.details;
    check(int(p.legacy_d1_id)&&!pids.has(p.legacy_d1_id)&&str(p.display_name,250)&&str(email(p.email),254)&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email(p.email))&&!emails.has(email(p.email))&&typeof p.active==='boolean'&&date(p.created_at)&&date(p.updated_at)&&d&&profileRoles.has(d.profile_role),'INVALID_PROFILE');
    check(typeof d.permissions==='string'&&d.permissions.length<=4096,'INVALID_PERMISSIONS');
    for(const [k,n] of Object.entries({phone:80,birth_date:40,address:2000,cell:180,ministry:180,notes:5000,parent_name:180,theme:40,church_title:100}))opt(d[k],n);
    registration(d.registration_data??{});
    pids.add(p.legacy_d1_id);emails.add(email(p.email));
  }
  for(const m of memberships){
    const pair=m.legacy_user_id+':'+m.legacy_tenant_id;
    check(pids.has(m.legacy_user_id)&&tids.has(m.legacy_tenant_id)&&roles.has(m.role)&&status.has(m.status)&&date(m.created_at)&&!pairs.has(pair),'INVALID_MEMBERSHIP');pairs.add(pair);
  }
  for(const p of profiles)check(memberships.some(m=>m.legacy_user_id===p.legacy_d1_id),'UNLINKED_PROFILE');
  for(const t of tenants)check(memberships.filter(m=>m.legacy_tenant_id===t.legacy_d1_id&&m.role==='ADMIN_COMUNIDADE'&&m.status==='ATIVO').length===1,'AMBIGUOUS_OWNER');
  return b;
}
function plan(db,approval,b){
  check(approval.format==='vinkulo-hostinger-fresh-v1'&&approval.approved===true&&int(approval.ownerId),'INSTALLATION_NOT_VERIFIED');
  const schema=db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all();
  check(createHash('sha256').update(JSON.stringify(schema)).digest('hex')===approval.schemaHash,'SCHEMA_MISMATCH');
  check(db.prepare('PRAGMA foreign_key_check').all().length===0,'FOREIGN_KEYS');
  const owner=db.prepare('SELECT * FROM usuarios WHERE id=?').get(approval.ownerId);
  check(owner&&owner.ativo===1&&owner.criado_em===approval.createdAt&&owner.senha_hash&&owner.senha_salt&&db.prepare('SELECT 1 FROM identidades_cpf WHERE usuario_id=?').get(owner.id),'OWNER_NOT_VERIFIED');
  for(const [table,n] of [['usuarios',1],['comunidades',0],['usuario_comunidades',0]])check(db.prepare('SELECT count(*) n FROM '+table).get().n===n,'DESTINATION_NOT_EMPTY');
  check(b.profiles.filter(p=>email(p.email)===email(owner.email)).length===1,'OWNER_MATCH_MISSING');
  check(b.profiles.filter(p=>p.details.profile_role==='ADMIN').every(p=>email(p.email)===email(owner.email)),'GLOBAL_ROLE_REVIEW');
  return owner;
}
export async function importCatalog({root,raw,apply=false}){
  const b=parseCatalog(raw),file=join(root,'db.sqlite'),approval=JSON.parse(await readFile(join(root,'production-approved.json'),'utf8'));
  const db=new DatabaseSync(file,{readOnly:!apply});
  const report={communities:b.tenants.length,newUsers:b.profiles.length-1,existingOwner:1,memberships:b.memberships.length,credentialsToRecover:b.profiles.length-1};
  let transaction=false;
  try{
    db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=10000');
    if(!apply){plan(db,approval,b);return {ok:true,mode:'check',...report};}
    db.exec('BEGIN IMMEDIATE');transaction=true;
    const owner=plan(db,approval,b);
    const backupDir=join(root,'backups');await mkdir(backupDir,{recursive:true,mode:0o700});await chmod(backupDir,0o700);
    const snapshot=join(backupDir,'before-real-catalog-'+randomUUID()+'.sqlite');
    const readDb=new DatabaseSync(file,{readOnly:true});
    try{await backup(readDb,snapshot);}finally{readDb.close();}
    await chmod(snapshot,0o600);
    const verification=new DatabaseSync(snapshot,{readOnly:true});
    try{
      check(verification.prepare('PRAGMA quick_check').get().quick_check==='ok','BACKUP_VERIFICATION_FAILED');
      check(verification.prepare('SELECT count(*) n FROM usuarios').get().n===1&&verification.prepare('SELECT count(*) n FROM comunidades').get().n===0,'BACKUP_VERIFICATION_FAILED');
    }finally{verification.close();}
    const ids=new Map(),communityIds=new Map();
    for(const p of b.profiles){
      if(email(p.email)===email(owner.email)){ids.set(p.legacy_d1_id,owner.id);continue;}
      const d=p.details;
      const id=Number(db.prepare(`INSERT INTO usuarios(nome,email,perfil,permissoes,telefone,cadastro_dados,data_nascimento,endereco,celula,ministerio,observacoes,nome_pais,tema_preferido,titulo_eclesiastico,ativo,criado_em,atualizado_em)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(p.display_name,email(p.email),d.profile_role,normalizeOfficialPermissions(d.permissions).join(','),d.phone??null,registration(d.registration_data??{}),d.birth_date??null,d.address??null,d.cell??null,d.ministry??null,d.notes??null,d.parent_name??null,d.theme||'CLARO',d.church_title||'MEMBRO',p.active?1:0,p.created_at,p.updated_at).lastInsertRowid);
      ids.set(p.legacy_d1_id,id);
    }
    for(const t of b.tenants){
      const admin=b.memberships.find(m=>m.legacy_tenant_id===t.legacy_d1_id&&m.role==='ADMIN_COMUNIDADE'&&m.status==='ATIVO');
      const id=Number(db.prepare(`INSERT INTO comunidades(nome,slug,status,ambiente_demo,proprietario_usuario_id,feed_publico_habilitado,selo_pastoral_status,criado_em) VALUES(?,?,?,0,?,0,'PENDENTE',?)`).run(t.name,t.slug,t.status,ids.get(admin.legacy_user_id),t.created_at).lastInsertRowid);
      communityIds.set(t.legacy_d1_id,id);
    }
    for(const m of b.memberships)db.prepare('INSERT INTO usuario_comunidades(usuario_id,comunidade_id,papel,status,criado_em) VALUES(?,?,?,?,?)').run(ids.get(m.legacy_user_id),communityIds.get(m.legacy_tenant_id),m.role,m.status,m.created_at);
    check(db.prepare('PRAGMA foreign_key_check').all().length===0,'FOREIGN_KEYS');
    check(JSON.stringify(db.prepare('SELECT * FROM usuarios WHERE id=?').get(owner.id))===JSON.stringify(owner),'OWNER_CHANGED');
    check(db.prepare('SELECT count(*) n FROM usuarios').get().n===3&&db.prepare('SELECT count(*) n FROM comunidades WHERE ambiente_demo=0').get().n===2&&db.prepare('SELECT count(*) n FROM usuario_comunidades').get().n===3,'DESTINATION_COUNT');
    db.exec('COMMIT');transaction=false;
    return {ok:true,mode:'apply',...report,backupVerified:true,backup:snapshot};
  }finally{
    if(transaction)db.exec('ROLLBACK');
    db.close();
  }
}
async function cli(){
  const [mode,input,root]=process.argv.slice(2);
  check(process.argv.length===5&&['--check','--apply'].includes(mode)&&input?.startsWith('/')&&root?.startsWith('/'),'USAGE');
  process.umask(0o077);
  check((await stat(input)).size<=1024*1024,'INPUT_TOO_LARGE');
  const raw=await readFile(input,'utf8');
  const result=await importCatalog({root,raw,apply:mode==='--apply'});console.log(JSON.stringify(result));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)cli().catch(e=>{
  const codes=new Set(['FORMAT','SOURCE_COUNT_CHANGED','INVALID_TENANT','INVALID_PROFILE','INVALID_PERMISSIONS','INVALID_REGISTRATION','CREDENTIAL_FIELD','INVALID_FIELD','INVALID_MEMBERSHIP','UNLINKED_PROFILE','AMBIGUOUS_OWNER','INSTALLATION_NOT_VERIFIED','SCHEMA_MISMATCH','FOREIGN_KEYS','OWNER_NOT_VERIFIED','DESTINATION_NOT_EMPTY','OWNER_MATCH_MISSING','GLOBAL_ROLE_REVIEW','BACKUP_VERIFICATION_FAILED','OWNER_CHANGED','DESTINATION_COUNT','USAGE','INPUT_TOO_LARGE']);
  console.error('Importação bloqueada: '+(codes.has(e.message)?e.message:'ERRO_DE_ARQUIVO_OU_BANCO')+'. Não exclua nem sobrescreva dados.');
  process.exitCode=1;
});
