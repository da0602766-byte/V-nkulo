import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {roleFixture} from './helpers/role-audit.mjs';
import {HIERARCHY_LEVELS, HIERARCHY_MODELS} from '../app/lib/community-hierarchy.mjs';
import {OFFICIAL_PERMISSION_CATALOG} from '../app/lib/tenant-policy.mjs';

const FIO='/api/pilot/fio', CHAT='/api/pilot/chat';
const EQ={...HIERARCHY_MODELS.equilibrado.levels};
const SCOPES=['COMUNIDADE','LIDERANCA','PASTORAL'];

async function community(t,levels) {
  const f=await roleFixture();t.after(()=>f.db.close());
  if(levels)f.db.prepare("INSERT INTO configuracoes(chave,valor,atualizado_por) VALUES('community_hierarchy:1',?,'teste')").run(JSON.stringify({version:1,levels}));
  const official=(person,titulo,permissoes='')=>{f.db.prepare('INSERT INTO oficiais_comunidade(usuario_comunidade_id,titulo,permissoes) VALUES(?,?,?) ON CONFLICT(usuario_comunidade_id) DO UPDATE SET titulo=excluded.titulo,permissoes=excluded.permissoes').run(person.membership,titulo,permissoes);return person;};
  const send=async(path,person,body,method='POST')=>{const r=await f.call(path,{cookie:person.cookie,method,body});return {status:r.status,data:await r.json().catch(()=>null)};};
  const get=async(path,person)=>{const r=await f.call(path,{cookie:person.cookie});return {status:r.status,data:await r.json().catch(()=>null)};};
  const write=(person,visibilidade,titulo,extra={})=>send(FIO,person,{titulo,detalhe:'',camada:'PESSOAS',visibilidade,...extra});
  const titles=async person=>(await get(FIO,person)).data.itens.map(i=>i.titulo);
  return {...f,official,send,get,write,titles};
}

/** Uma pessoa de cada situação que muda a leitura. */
async function everyone(f) {
  const people=[];
  for(const role of ['MEMBRO','LIDER','PASTOR','ADMIN_COMUNIDADE'])people.push(await f.account(role));
  for(const level of [1,2,3,4,5])people.push(f.official(await f.account(level>=4?'PASTOR':'MEMBRO'),HIERARCHY_LEVELS[level].titles[0]));
  people.push(f.official(await f.account('MEMBRO'),'LÍDER','people.view'));
  people.push(f.official(await f.account('MEMBRO'),'SECRETÁRIO','hq:pas'));
  people.push(f.official(await f.account('MEMBRO'),'SECRETÁRIO','hq:pes'));
  return people;
}

test('Fio: o número mostrado antes de compartilhar e o aviso são exatamente de quem consegue ler',async t=>{
  const setups=[
    ['sem hierarquia',null,()=>{}],
    ['equilibrada',EQ,()=>{}],
    ['cuidadosa',{...HIERARCHY_MODELS.cuidadoso.levels},()=>{}],
    ['sem o módulo Pessoas',{...EQ,pes:2},db=>db.prepare("INSERT INTO configuracoes(chave,valor,atualizado_por) VALUES('community_modules:1',?,'teste') ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor").run(JSON.stringify(['events','ministries']))],
  ];
  for(const permission of ['people.view','leadership.panel.view','pastoral.panel.view','community.admin.view'])assert.ok(!OFFICIAL_PERMISSION_CATALOG.includes(permission),permission+' avulsa mudaria quem lê: atualize day-thread-audience');
  await Promise.all(setups.map(async([label,levels,prepare])=>{
    const f=await community(t,levels);prepare(f.db);
    const owner=await f.account('ADMIN_COMUNIDADE',{communityOwner:true}),others=await everyone(f);
    const reach=(await f.get(`${FIO}?alcance=1`,owner)).data.alcance;
    for(const scope of SCOPES){
      const title=`MARCA-${scope}`,saved=await f.write(owner,scope,title,{avisar:true});
      assert.ok(saved.status<300,`${label} ${scope}: ${JSON.stringify(saved.data)}`);
      const readers=[];for(const person of others)if((await f.titles(person)).includes(title))readers.push(person.id);
      const id=f.db.prepare('SELECT id FROM fio_registros WHERE titulo=?').get(title).id;
      const told=f.db.prepare("SELECT usuario_id FROM notificacoes_sistema WHERE entidade_id=? AND destino_rota='/painel?view=fio' AND remetente_usuario_id=?").all(id,owner.id).map(r=>r.usuario_id);
      const seeded=f.db.prepare("SELECT COUNT(*) n FROM usuario_comunidades uc JOIN usuarios u ON u.id=uc.usuario_id AND u.ativo=1 WHERE uc.comunidade_id=1 AND uc.status='ATIVO' AND uc.usuario_id<>?").get(owner.id).n-others.length;
      const mine=new Set(others.map(p=>p.id));
      assert.deepEqual(told.filter(i=>mine.has(i)).sort((a,b)=>a-b),readers.sort((a,b)=>a-b),`${label} ${scope}: avisados × leitores`);
      assert.equal(saved.data.avisados,told.length);assert.equal(reach[scope],told.length,`${label} ${scope}: número da tela`);
      assert.ok(told.length-readers.length<=seeded);
      assert.ok(!told.includes(owner.id),'quem escreve não recebe o próprio aviso');
    }
  }));
});

test('Fio: o aviso reservado não carrega o texto, e retirar apaga o que já foi entregue',async t=>{
  const f=await community(t,EQ);
  const pastor=f.official(await f.account('PASTOR'),'PASTOR'),member=await f.account('MEMBRO'),elder=f.official(await f.account('MEMBRO'),'PRESBÍTERO');
  assert.ok((await f.write(member,'PASTORAL','SEGREDO-DE-FAMILIA',{avisar:true})).status<300);
  const notice=()=>f.db.prepare("SELECT titulo||' '||mensagem texto FROM notificacoes_sistema WHERE usuario_id=? AND destino_rota='/painel?view=fio' ORDER BY id DESC").get(pastor.id)?.texto;
  assert.ok(notice());assert.doesNotMatch(notice(),/SEGREDO|Teste/);
  assert.equal(f.db.prepare("SELECT COUNT(*) n FROM notificacoes_sistema WHERE usuario_id=? AND destino_rota='/painel?view=fio'").get(elder.id).n,0);
  assert.ok((await f.write(elder,'COMUNIDADE','TITULO-ABERTO',{avisar:true})).status<300);
  assert.match(notice(),/TITULO-ABERTO/);
  const id=title=>f.db.prepare('SELECT id FROM fio_registros WHERE titulo=?').get(title).id;
  const remove=(person,title)=>f.send(FIO,person,{id:id(title)},'DELETE');
  // Quem não é autor recebe a mesma resposta de um número que não existe.
  assert.equal((await remove(elder,'SEGREDO-DE-FAMILIA')).status,404);
  assert.equal((await remove(pastor,'SEGREDO-DE-FAMILIA')).status,404,'moderar o mural não alcança o que é reservado');
  assert.equal((await remove(member,'TITULO-ABERTO')).status,404);
  assert.equal((await f.send(FIO,member,{id:999999},'DELETE')).status,404);
  assert.equal((await f.send(FIO,member,{id:'1 OR 1=1'},'DELETE')).status,400);
  assert.equal((await remove(pastor,'TITULO-ABERTO')).status,200,'quem modera retira o que todos veem');
  assert.doesNotMatch(notice(),/TITULO-ABERTO/);
  assert.ok(!(await f.titles(member)).includes('TITULO-ABERTO'));
  assert.equal((await remove(member,'SEGREDO-DE-FAMILIA')).status,200);
  assert.equal((await remove(member,'SEGREDO-DE-FAMILIA')).status,404);
  assert.ok(!(await f.titles(pastor)).includes('SEGREDO-DE-FAMILIA'));
});

test('Fio: outra comunidade não lê, não conta e não retira',async t=>{
  const f=await community(t,null);
  f.db.prepare("INSERT OR IGNORE INTO comunidades(id,nome,slug) VALUES(2,'Outra','outra')").run();
  const owner=await f.account('ADMIN_COMUNIDADE',{communityOwner:true}),stranger=await f.account('PASTOR',{community:2});
  await f.write(owner,'COMUNIDADE','SO-DAQUI',{avisar:true});
  const id=f.db.prepare("SELECT id FROM fio_registros WHERE titulo='SO-DAQUI'").get().id;
  assert.ok(!(await f.titles(stranger)).includes('SO-DAQUI'));
  assert.equal((await f.send(FIO,stranger,{id},'DELETE')).status,404);
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM notificacoes_sistema WHERE usuario_id=?').get(stranger.id).n,0);
});

test('Fio: avisar muita gente em sequência é barrado sem perder nem duplicar registro',async t=>{
  const f=await community(t,null),owner=await f.account('ADMIN_COMUNIDADE',{communityOwner:true});
  const results=[];for(let i=0;i<6;i++)results.push((await f.write(owner,'COMUNIDADE',`AVISO-${i}`,{avisar:true})).status);
  assert.deepEqual(results.map(s=>s<300),[true,true,true,true,true,false]);assert.equal(results[5],429);
  assert.equal(f.db.prepare("SELECT COUNT(*) n FROM fio_registros WHERE titulo LIKE 'AVISO-%'").get().n,5);
  assert.ok((await f.write(owner,'COMUNIDADE','SEM-AVISO')).status<300,'registrar sem avisar continua livre');
});

test('Fio: rascunhos, escalas não publicadas e publicações de um ministério não aparecem para os outros',async t=>{
  const f=await community(t,null);
  const manager=await f.account('ADMIN_COMUNIDADE',{communityOwner:true}),member=await f.account('MEMBRO'),singer=await f.account('MEMBRO');
  const today=new Date().toISOString().slice(0,10),noon=`${today}T15:00:00.000Z`;
  const insert=(table,values)=>{
    const columns=f.db.prepare(`PRAGMA table_info(${table})`).all(),given={...values};
    for(const c of columns)if(c.notnull&&c.dflt_value===null&&!c.pk&&!(c.name in given))given[c.name]=/INT/i.test(c.type)?manager.id:'teste';
    const keys=Object.keys(given);
    return Number(f.db.prepare(`INSERT INTO ${table}(${keys.join(',')}) VALUES(${keys.map(()=>'?').join(',')})`).run(...keys.map(k=>given[k])).lastInsertRowid);
  };
  insert('eventos_comunidade',{comunidade_id:1,titulo:'EVENTO-RASCUNHO',status:'RASCUNHO',inicia_em:noon,termina_em:noon});
  insert('eventos_comunidade',{comunidade_id:1,titulo:'EVENTO-PUBLICADO',status:'PUBLICADO',inicia_em:noon,termina_em:noon});
  const ministry=insert('ministerios_comunidade',{comunidade_id:1,nome:'Louvor teste',status:'ATIVO'});
  insert('ministerio_voluntarios',{comunidade_id:1,ministerio_id:ministry,usuario_id:singer.id,ativo:1});
  insert('publicacoes_piloto',{comunidade_id:1,titulo:'SO-DO-LOUVOR',status:'PUBLICADA',audiencia_tipo:'MINISTERIOS',ministerios_json:JSON.stringify([ministry]),criado_em:noon,criado_por:manager.id});
  insert('publicacoes_piloto',{comunidade_id:1,titulo:'PARA-TODOS',status:'PUBLICADA',audiencia_tipo:'COMUNIDADE',criado_em:noon,criado_por:manager.id});
  const seen=async p=>(await f.get(`${FIO}?dia=${today}`,p)).data.itens.map(i=>i.titulo);
  const [m,s,g]=[await seen(member),await seen(singer),await seen(manager)];
  assert.ok(m.includes('EVENTO-PUBLICADO'),JSON.stringify(m));assert.ok(!m.includes('EVENTO-RASCUNHO'));assert.ok(g.includes('EVENTO-RASCUNHO'));
  assert.ok(m.includes('PARA-TODOS'));assert.ok(!m.includes('SO-DO-LOUVOR'));assert.ok(s.includes('SO-DO-LOUVOR'));assert.ok(g.includes('SO-DO-LOUVOR'));
});

test('Fio: os sinais do mural são só números, e um pedido sozinho não aponta para ninguém',async t=>{
  const f=await community(t,EQ),member=await f.account('MEMBRO'),a=await f.account('MEMBRO'),b=await f.account('MEMBRO');
  const ask=(p,assunto)=>f.send('/api/pilot/solicitacoes-comunidade',p,{tipo:'ORACAO',assunto,descricao:'MOTIVO-PRIVADO'});
  const signals=async()=>(await f.get(`${FIO}?sinais=1`,member)).data;
  const before=(await signals()).oracoes;assert.equal(before,0);
  const add=p=>{const cols=f.db.prepare('PRAGMA table_info(solicitacoes_comunidade)').all(),v={comunidade_id:1,solicitante_id:p.id,tipo:'ORACAO',status:'PENDENTE'};for(const c of cols)if(c.notnull&&c.dflt_value===null&&!c.pk&&!(c.name in v))v[c.name]=/INT/i.test(c.type)?1:'MOTIVO-PRIVADO';const k=Object.keys(v);f.db.prepare(`INSERT INTO solicitacoes_comunidade(${k.join(',')}) VALUES(${k.map(()=>'?').join(',')})`).run(...k.map(x=>v[x]));};
  void ask;add(a);assert.equal((await signals()).oracoes,0);
  add(b);const both=await signals();assert.equal(both.oracoes,2);assert.deepEqual(Object.keys(both).sort(),['horas','meus','oracoes']);assert.deepEqual(both.horas,[],'só os horários do que a própria pessoa registrou');
  add(member);assert.equal((await signals()).oracoes,2,'o próprio pedido não conta');
});

test('Chat: membro e oficial conversam; quem está fora da comunidade continua fora',async t=>{
  const f=await community(t,EQ);
  f.db.prepare("INSERT OR IGNORE INTO comunidades(id,nome,slug) VALUES(2,'Outra','outra')").run();
  const member=await f.account('MEMBRO'),pastor=f.official(await f.account('PASTOR'),'PASTOR'),third=await f.account('MEMBRO'),stranger=await f.account('MEMBRO',{community:2});
  const list=(await f.get(CHAT,member)).data;
  const entry=list.people.find(p=>p.id===pastor.id);assert.equal(entry.grupo,'OFICIAL');assert.equal(entry.titulo,'PASTOR');
  assert.ok(!list.people.some(p=>p.id===stranger.id));
  assert.ok(!/@audit\.invalid/.test(JSON.stringify(list)),'e-mail nunca sai na lista');
  const sent=await f.send(CHAT,member,{targetUserId:pastor.id,message:'Pastor, pode me ligar?'});
  assert.equal(sent.status,201);
  const id=sent.data.conversationId,messages=p=>f.get(`${CHAT}?conversation=${id}&messagesOnly=1`,p);
  assert.match(JSON.stringify((await messages(pastor)).data),/pode me ligar/);
  assert.equal((await f.send(CHAT,pastor,{targetUserId:member.id,message:'Ligo hoje.'})).status,201);
  for(const outsider of [third,stranger]){
    assert.equal((await messages(outsider)).status,404);
    assert.equal((await f.send(CHAT,outsider,{conversationId:id},'PATCH')).status,404);
  }
  assert.equal((await f.send(CHAT,member,{targetUserId:stranger.id,message:'oi'})).status,404);
  f.db.prepare("UPDATE usuario_comunidades SET status='INATIVO' WHERE id=?").run(pastor.membership);
  assert.equal((await messages(member)).status,404,'a conversa fecha quando a pessoa sai');
  assert.equal((await f.send(CHAT,member,{targetUserId:pastor.id,message:'oi'})).status,404);
});

test('Chat: abrir conversa com muita gente em sequência é barrado, e quem já conversa continua',async t=>{
  const f=await community(t,null),sender=await f.account('MEMBRO'),people=[];
  for(let i=0;i<31;i++)people.push(await f.account('MEMBRO'));
  const statuses=[];for(const p of people)statuses.push((await f.send(CHAT,sender,{targetUserId:p.id,message:'Olá'})).status);
  assert.deepEqual(statuses.slice(0,30),Array(30).fill(201));assert.equal(statuses[30],429);
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM conversas_privadas WHERE usuario_menor_id=? OR usuario_maior_id=?').get(sender.id,sender.id).n,30);
  assert.equal((await f.send(CHAT,sender,{targetUserId:people[0].id,message:'De novo'})).status,201);
});

test('Chat: a busca acha com acento, trata curingas como texto e não lista por acaso',async t=>{
  const f=await community(t,null),me=await f.account('MEMBRO'),target=await f.account('MEMBRO');
  f.db.prepare("UPDATE usuarios SET nome='Ângela 100% Souza' WHERE id=?").run(target.id);
  const find=async q=>(await f.get(`${CHAT}?q=${encodeURIComponent(q)}`,me)).data.people.map(p=>p.id);
  for(const q of ['ângela','Ângela','souza','100%'])assert.deepEqual(await find(q),[target.id],q);
  for(const q of ['','a','%','%%','__',"' OR 1=1 --"])assert.deepEqual(await find(q),[],q);
});

test('telas: o convite do mural, o aviso antes de compartilhar e o chat não prometem o que o servidor não faz',async()=>{
  const read=p=>readFile(new URL(`../app/${p}`,import.meta.url),'utf8');
  const [composer,peek,prayer,sheet,dashboard]=await Promise.all(['components/DayThreadComposer.tsx','components/FioPeek.tsx','components/PrayerMoment.tsx','components/Sheet.tsx','components/PilotDashboard.tsx'].map(read));
  assert.match(composer,/Antes de compartilhar/);assert.match(composer,/audience === "COMUNIDADE"\s*\?\s*<SlideConfirm/);
  assert.match(composer,/alcance=1/);assert.doesNotMatch(composer,/console\.|localStorage|sessionStorage/);
  assert.match(peek,/prefers-reduced-motion/);assert.match(peek,/inert=\{index !== active\}/);
  assert.doesNotMatch(prayer,/fetch\(/,'o minuto de oração não busca pedidos de ninguém');
  assert.match(sheet,/showModal\(\)/);assert.match(sheet,/aria-labelledby/);
  assert.match(dashboard,/allowedMenu\.find\(\(item\) => item\.id === detail\?\.view\)/);
});
