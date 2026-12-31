import assert from 'node:assert/strict';
import test from 'node:test';
import { roleFixture } from './helpers/role-audit.mjs';
import {weeklyDates, compareLoad, movePeriod, wallClock} from '../app/lib/ministry-recurrence.ts';

test('repetição semanal mantém relógio local, virada de ano e duração', () => {
  const dates=weeklyDates('2030-12-30T23:00','2030-12-31T01:30',8);
  assert.equal(dates.length,8);
  assert.equal(wallClock(new Date(dates[1].terminaEm)),'2031-01-07T01:30');
  assert.deepEqual(movePeriod('2030-12-30T23:00','2030-12-31T01:30',1,new Date('2031-01-05T12:00')),['2031-01-06T23:00','2031-01-07T01:30']);
  for(const n of [0,9,1.1])assert.deepEqual(weeklyDates('2030-01-01','2030-01-02',n),[]);
  for(const end of ['2030-01-01','2030-01-09',''])assert.deepEqual(weeklyDates('2030-01-01',end,2),[]);
});

test('sugestões desempatam pelo nome após ordenar por escalas ativas',()=>{
  const names=[['Alice',3],['Pedro',1],['Bia',1]].map(([nome,escalas_ativas])=>({nome,escalas_ativas}));
  assert.deepEqual(names.sort(compareLoad).map(x=>x.nome),['Bia','Pedro','Alice']);
});

async function setup(t) {
  const f=await roleFixture();
  t.after(()=>f.db.close());
  const admin=await f.account('ADMIN_COMUNIDADE',{communityOwner:true});
  const member=await f.account('MEMBRO');
  const other=await f.account('ADMIN_COMUNIDADE',{community:2,communityOwner:true});
  const ministry=Number(f.db.prepare(`INSERT INTO ministerios_comunidade(comunidade_id,nome,categoria,responsavel_usuario_id)
    VALUES(1,'Louvor QA','LOUVOR',?)`).run(admin.id).lastInsertRowid);
  const id=Number(f.db.prepare(`INSERT INTO ministerio_voluntarios(comunidade_id,ministerio_id,usuario_id,funcao,limite_escalas)
    VALUES(1,?,?,'Vocal',2)`).run(ministry,member.id).lastInsertRowid);
  const days=n=>new Date(Date.now()+n*86400000).toISOString();
  const dates=weeklyDates(days(12),days(12.1),3);
  const data={modo:'RAPIDA',ministerioId:ministry,titulo:'Ensaio semanal',...dates[0],status:'PUBLICADA',
    responsavelUsuarioId:member.id,designacoes:[{voluntarioId:id,funcao:'Vocal'}],
    checklist:[{tarefa:'Ensaio',voluntarioId:id}],fioEtapas:[{titulo:'Abertura'}]};
  const post=(fields={},who=admin)=>f.call('/api/pilot/escalas',{cookie:who.cookie,method:'POST',body:{...data,...fields}});
  const create=async fields=>{
    const response=await post(fields);
    const result=await response.json();
    assert.equal(response.status,201,JSON.stringify(result));return result.id;
  };
  const notices=()=>f.db.prepare("SELECT * FROM notificacoes_sistema WHERE usuario_id=? AND titulo='Nova escala ministerial'").all(member.id);
  return {f,admin,member,other,ministry,data,dates,days,post,create,notices};
}

test('escala rápida exige gestão, equipe, responsável, prazo e responsáveis das tarefas válidos',async t=>{
  const {post,other,member,days}=await setup(t);
  for(const actor of [member,other])assert.equal((await post({},actor)).status,403);
  for(const fields of [{responsavelUsuarioId:null},{designacoes:[],checklist:[]},{status:'AGENDADA',publicarEm:days(15)},
    {checklist:[{tarefa:'Ensaio',voluntarioId:999}]}])assert.equal((await post(fields)).status,400);
});

test('rascunho não avisa a equipe, impede cópia repetida e preserva o Fio e o checklist',async t=>{
  const {f,post,create,notices}=await setup(t);
  const fields={status:'RASCUNHO'};
  const id=await create(fields);
  assert.equal((await post({...fields,designacoes:[],checklist:[]})).status,409);
  assert.equal(notices().length,0);
  assert.equal(JSON.parse(f.db.prepare('SELECT fio_etapas FROM escalas_ministerio WHERE id=?').get(id).fio_etapas)[0].titulo,'Abertura');
  assert.ok(f.db.prepare('SELECT designacao_id FROM ministerio_checklist_itens WHERE escala_id=?').get(id).designacao_id);
});

test('lote respeita limite futuro e conflito, preservando as duas datas já publicadas',async t=>{
  const {f,post,create,dates}=await setup(t);
  await create(dates[0]);
  assert.equal((await post({titulo:'Outro encontro'})).status,409);
  await create(dates[1]);
  const third=await post(dates[2]);
  assert.equal(third.status,409);
  assert.match((await third.json()).error,/limite/);
  assert.equal(f.db.prepare("SELECT count(*) n FROM escalas_ministerio WHERE status='PUBLICADA'").get().n,2);
});

test('relógio do Worker libera só o que venceu e registra um único aviso sem consulta da tela',async t=>{
  const {f,create,dates,days,notices}=await setup(t);
  const scheduled={status:'AGENDADA',publicarEm:days(5)};
  const id=await create(scheduled), later=await create({...scheduled,...dates[1]});
  assert.equal(notices().length,0);
  f.db.prepare("UPDATE escalas_ministerio SET publicar_em=datetime('now','-1 minute') WHERE id=?").run(id);
  for(let i=0;i<2;i++){
    const work=[];
    f.worker.scheduled({},f.env,{waitUntil:p=>work.push(p)});
    await Promise.all(work);
  }
  const state=i=>f.db.prepare('SELECT status FROM escalas_ministerio WHERE id=?').get(i).status;
  assert.equal(state(id),'PUBLICADA');assert.equal(state(later),'AGENDADA');
  assert.equal(notices().length,1);
});

test('o catálogo conta agendadas, a edição preserva a liberação e o cancelamento devolve a vaga',async t=>{
  const {create,f,admin,days,data}=await setup(t);
  const fields={status:'AGENDADA',publicarEm:days(1)};
  const id=await create(fields);
  const count=async()=>{
    const catalog=await (await f.call('/api/pilot/ministerios',{cookie:admin.cookie})).json();
    return catalog.ministerios[0].voluntarios[0].escalas_ativas;
  };
  assert.equal(await count(),1);
  const edit=body=>f.call('/api/pilot/escalas/'+id,{cookie:admin.cookie,method:'PATCH',body});
  const updated=await edit({...data,...fields,acao:'ATUALIZAR',titulo:'Novo título'});
  assert.equal(updated.status,200,await updated.text());
  assert.equal(f.db.prepare('SELECT publicar_em FROM escalas_ministerio WHERE id=?').get(id).publicar_em,fields.publicarEm);
  assert.equal((await edit({acao:'CANCELAR'})).status,200);
  assert.equal(await count(),0);
});

test('publicar rascunho revalida o limite depois de outras escalas e não envia avisos em caso de recusa',async t=>{
  const {create,f,admin,dates,notices}=await setup(t);
  const draft=await create({status:'RASCUNHO'});
  await create(dates[1]);await create(dates[2]);
  const before=notices().length;
  const response=await f.call('/api/pilot/escalas/'+draft,{cookie:admin.cookie,method:'PATCH',body:{acao:'PUBLICAR'}});
  assert.equal(response.status,409);
  assert.equal(f.db.prepare('SELECT status FROM escalas_ministerio WHERE id=?').get(draft).status,'RASCUNHO');
  assert.equal(notices().length,before);
});

test('a capa do ministério persiste no catálogo, troca de referência e pode ser removida pelo gestor',async t=>{
  const {f,admin,member,other,ministry}=await setup(t);
  const edit=(user,bannerUrl)=>f.call('/api/pilot/ministerios/'+ministry,{cookie:user.cookie,method:'PATCH',
    body:{acao:'ATUALIZAR',nome:'Louvor QA',categoria:'LOUVOR',responsavelUsuarioId:admin.id,bannerUrl}});
  const cover=async()=>(await (await f.call('/api/pilot/ministerios',{cookie:admin.cookie})).json()).ministerios.find(m=>m.id===ministry).banner_url;
  for(const url of ['/api/pilot/uploads/images/ministry-banner/ministry-'+ministry+'/123e4567-e89b-12d3-a456-426614174000.webp','/api/storage/media/qa2','']){
    const response=await edit(admin,url);
    assert.equal(response.status,200,await response.text());
    assert.equal(await cover(),url);
    for(const actor of [member,other])assert.ok([403,404].includes((await edit(actor,'')).status));
    assert.equal(await cover(),url);
  }
});

test('capa vai para o servidor mesmo sem Drive, e a anterior só sai quando a pessoa salva',async t=>{
  const {f,admin,member,ministry}=await setup(t),saved=new Map();
  f.env.BUCKET={async put(key,value){saved.set(key,value);},async get(){return null;},async delete(){}};
  f.db.prepare("UPDATE ministerios_comunidade SET banner_url='/api/storage/media/qa1' WHERE id=?").run(ministry);
  const form=new FormData();
  form.set('purpose','ministry-banner');form.set('resourceId',String(ministry));
  form.set('file',new File([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64')],'pixel.png',{type:'image/png'}));
  const send=actor=>f.worker.fetch(new Request('https://audit.invalid/api/pilot/uploads',{method:'POST',
    headers:{cookie:actor.cookie,origin:'https://audit.invalid'},body:form}),f.env,f.context);
  assert.equal((await send(member)).status,403);
  assert.equal(saved.size,0);
  const response=await send(admin);
  assert.equal(response.status,200);
  assert.match((await response.json()).url,new RegExp('^/api/pilot/uploads/images/ministry-banner/ministry-'+ministry+'/'));
  assert.equal(saved.size,1);
  assert.equal(f.db.prepare('SELECT banner_url FROM ministerios_comunidade WHERE id=?').get(ministry).banner_url,'/api/storage/media/qa1');
});
