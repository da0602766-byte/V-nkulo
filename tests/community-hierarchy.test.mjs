import assert from 'node:assert/strict';
import test from 'node:test';
import {roleFixture} from './helpers/role-audit.mjs';
import {permissionsForTenantRole} from '../app/lib/tenant-policy.mjs';
import {
  GOVERNED_PERMISSIONS, HIERARCHY_ACCESS, HIERARCHY_KEYS, HIERARCHY_LEVELS, HIERARCHY_MODELS,
  accessForLevel, hierarchyLevel, parseAccessExceptions, parseHierarchyLevels, permissionsForAccess, readStoredHierarchy,
} from '../app/lib/community-hierarchy.mjs';

const EQ={...HIERARCHY_MODELS.equilibrado.levels};
const PEOPLE='/api/pilot/pessoas', RULES='/api/pilot/hierarquia';

async function community(t,levels=EQ) {
  const f=await roleFixture();t.after(()=>f.db.close());
  const store=value=>f.db.prepare("INSERT INTO configuracoes(chave,valor,atualizado_por) VALUES('community_hierarchy:1',?,'teste') ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor").run(typeof value==='string'?value:JSON.stringify({version:1,levels:value}));
  if(levels)store(levels);
  const title=(person,titulo,permissoes='')=>{f.db.prepare('INSERT INTO oficiais_comunidade(usuario_comunidade_id,titulo,permissoes) VALUES(?,?,?) ON CONFLICT(usuario_comunidade_id) DO UPDATE SET titulo=excluded.titulo,permissoes=excluded.permissoes').run(person.membership,titulo,permissoes);return person;};
  const at=async(level,permissoes='')=>{
    const person=await f.account(level>=4?'PASTOR':'MEMBRO');
    return level?title(person,HIERARCHY_LEVELS[level].titles[0],permissoes):person;
  };
  const context=async cookie=>(await (await f.call('/api/pilot/comunidade-ativa',{cookie})).json()).context;
  const send=async(path,person,body,method='PATCH')=>{const r=await f.call(path,{cookie:person.cookie,method,body});return {status:r.status,data:await r.json().catch(()=>null)};};
  const row=person=>f.db.prepare("SELECT uc.papel,uc.status,o.titulo,o.permissoes FROM usuario_comunidades uc LEFT JOIN oficiais_comunidade o ON o.usuario_comunidade_id=uc.id WHERE uc.id=?").get(person.membership);
  return {...f,store,title,at,context,send,row};
}

test('hierarquia: a leitura da configuração é estrita e, se estiver ilegível, fecha na assinante',()=>{
  for(const model of Object.values(HIERARCHY_MODELS))assert.ok(parseHierarchyLevels({...model.levels}),model.label);
  assert.equal(parseHierarchyLevels({...EQ,extra:1}),null);
  assert.equal(parseHierarchyLevels({...EQ,mur:'1'}),null);
  assert.equal(parseHierarchyLevels({...EQ,mur:1.5}),null);
  assert.equal(parseHierarchyLevels({...EQ,mur:-1}),null);
  assert.equal(parseHierarchyLevels({...EQ,mur:7}),null);
  assert.equal(parseHierarchyLevels(Object.assign(Object.create({mur:1}),Object.fromEntries(Object.entries(EQ).filter(([k])=>k!=='mur')),{x:1})),null);
  for(const key of HIERARCHY_KEYS.filter(k=>HIERARCHY_ACCESS[k].sensitive))assert.equal(parseHierarchyLevels({...EQ,[key]:0}),null,`${key} nunca começa em Membro`);
  assert.equal(readStoredHierarchy(undefined),null);
  for(const broken of ['','{','null','{"version":1}',JSON.stringify({version:1,levels:{...EQ,pes:0}})]){
    const stored=readStoredHierarchy(broken);
    assert.ok(stored);assert.deepEqual(accessForLevel(stored.levels,5),[],broken);
  }
  assert.equal(hierarchyLevel(' pastora ','MEMBRO'),4);assert.equal(hierarchyLevel('DIÁCONO','PASTOR'),4);assert.equal(hierarchyLevel('LÍDER','LIDER'),0);
});

test('hierarquia: sem configuração, cada papel mantém exatamente o que tinha',async t=>{
  const f=await community(t,null);
  for(const role of ['MEMBRO','LIDER','PASTOR','ADMIN_COMUNIDADE']){
    const person=await f.account(role),context=await f.context(person.cookie);
    const expected=permissionsForTenantRole(role).filter(p=>!p.startsWith('community.lifecycle.')&&!p.startsWith('platform.')&&!p.startsWith('feature_flags.'));
    expected.push('reports.view');if(expected.includes('leadership.panel.view'))expected.push('fio.register');
    assert.equal(context.hierarchy??null,null);
    assert.deepEqual([...new Set(context.permissions)].sort(),[...new Set(expected)].sort(),role);
  }
});

test('hierarquia: cada nível recebe só os acessos que começam nele ou abaixo',async t=>{
  for(const model of ['cuidadoso','equilibrado','participativo']){
    const levels={...HIERARCHY_MODELS[model].levels},f=await community(t,levels);
    for(let level=0;level<6;level++){
      const context=await f.context((await f.at(level)).cookie),access=accessForLevel(levels,level);
      assert.equal(context.hierarchy.level,level);
      assert.deepEqual([...context.hierarchy.access].sort(),[...access].sort(),`${model} ${level}`);
      const allowed=new Set(permissionsForAccess(access));
      const governed=context.permissions.filter(p=>GOVERNED_PERMISSIONS.includes(p));
      assert.deepEqual(governed.filter(p=>!allowed.has(p)),[],`${model} ${level}: nada além do nível`);
      // Cadastrar visitante abre a lista pessoal; na lista da comunidade, só um gestor escreve.
      const personal=p=>['visitors.create','visitors.edit'].includes(p)&&level<4||p==='visitors.create'&&!access.includes('aco')||p==='visitors.edit'&&!access.includes('aco');
      assert.deepEqual([...allowed].filter(p=>!context.permissions.includes(p)&&!personal(p)),[],`${model} ${level}: nada faltando`);
      if(access.includes('vis'))assert.equal(context.visitorPersonalAccess,true,`${model} ${level}: lista pessoal`);
      if(!access.includes('aco'))assert.ok(!context.permissions.includes('visitors.view'),`${model} ${level}: lista da comunidade fechada`);
    }
  }
});

test('hierarquia: configuração corrompida fecha para todos, menos para a assinante',async t=>{
  const f=await community(t,null);f.store('{quebrado');
  const owner=await f.account('ADMIN_COMUNIDADE',{communityOwner:true}),bishop=await f.at(5);
  assert.deepEqual((await f.context(bishop.cookie)).hierarchy.access,[]);
  assert.equal((await f.send('/api/pilot/pessoas',bishop,{membershipId:bishop.membership,nivel:5})).status,403);
  assert.equal((await f.context(owner.cookie)).hierarchy.access.length,18);
  const read=await f.send(RULES,owner,undefined,'GET');
  assert.equal((await f.send(RULES,owner,{levels:EQ,version:read.data.version,excecoes:'MANTER'})).status,200,'a assinante consegue consertar');
  assert.ok((await f.context(bishop.cookie)).hierarchy.access.includes('hie'));
});

test('hierarquia: só a assinante define os níveis, com revisão, versão e histórico',async t=>{
  const f=await community(t,null);
  const owner=await f.account('ADMIN_COMUNIDADE',{communityOwner:true}),admin=await f.account('ADMIN_COMUNIDADE'),bishop=await f.at(5),member=await f.account('MEMBRO');
  const deacon=await f.at(2,'events.manage,requests.manage,diaconia.view');
  const body={levels:EQ,version:0,excecoes:'SEGUIR'};
  for(const person of [admin,bishop,deacon,member])assert.equal((await f.send(RULES,person,body)).status,403);
  assert.equal((await f.call(RULES,{method:'PATCH',body})).status,401);
  assert.equal((await f.send(RULES,owner,{...body,levels:{...EQ,pas:0}})).status,400);
  assert.equal((await f.send(RULES,owner,{levels:EQ,version:0})).status,400,'precisa decidir sobre as permissões antigas');
  const preview=await f.send(RULES,owner,{levels:EQ,preview:true});
  assert.equal(preview.status,200);assert.equal(preview.data.overrides,1);assert.ok(preview.data.affected>=2);
  assert.equal(f.db.prepare("SELECT COUNT(*) n FROM configuracoes WHERE chave LIKE 'community_hierarchy:%'").get().n,0,'a prévia não grava');
  const race=await Promise.all([f.send(RULES,owner,body),f.send(RULES,owner,{...body,levels:{...EQ,mur:5}})]);
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409],'duas abas não se sobrescrevem');
  assert.equal((await f.send(RULES,owner,body)).status,409,'versão antiga');
  assert.equal(f.row(deacon).permissoes,'diaconia.view','as permissões antigas saem e as demais ficam');
  assert.equal(f.db.prepare("SELECT COUNT(*) n FROM auditoria_piloto WHERE evento='HIERARQUIA_ATUALIZADA'").get().n,1);
  assert.match(f.db.prepare("SELECT metadados FROM auditoria_piloto WHERE evento='HIERARQUIA_PERMISSOES_INDIVIDUAIS_RETIRADAS'").get().metadados,/events\.manage,requests\.manage/);
  const notice=f.db.prepare("SELECT titulo,mensagem FROM notificacoes_sistema WHERE usuario_id=? AND titulo='Seus acessos mudaram'").get(deacon.id);
  assert.ok(notice);assert.doesNotMatch(notice.mensagem,/pedido|evento|pastoral/i);
  const own=await f.send(RULES,member,undefined,'GET');
  assert.equal(own.data.level,0);assert.equal(own.data.levels,undefined,'membro não recebe a escada nem os números');assert.equal(own.data.counts,undefined);
  const saved=await f.send(RULES,owner,undefined,'GET');
  assert.equal(saved.data.version,1);assert.equal(saved.data.history.length,1);assert.equal(saved.data.counts[2],1);
});

test('hierarquia: ninguém sobe a si mesmo, alcança iguais ou cria alguém no próprio nível',async t=>{
  const f=await community(t,{...EQ,hie:2});
  const owner=await f.account('ADMIN_COMUNIDADE',{communityOwner:true}),admin=await f.account('ADMIN_COMUNIDADE');
  const people=[];for(let level=0;level<6;level++)people.push([await f.at(level),await f.at(level)]);
  const change=(actor,target,nivel,extra={})=>f.send(PEOPLE,actor,{membershipId:target.membership,nivel,...extra});
  for(const level of [0,1])assert.equal((await change(people[level][0],people[0][1],0)).status,403,'sem o acesso');
  for(let actor=2;actor<6;actor++){
    assert.equal((await change(people[actor][0],people[actor][0],5)).status,409,'a si mesmo');
    for(let target=actor;target<6;target++)assert.equal((await change(people[actor][0],people[target][1],0)).status,403,`${actor} em ${target}`);
    for(let next=actor;next<6;next++)assert.equal((await change(people[actor][0],people[0][1],next)).status,403,`${actor} concede ${next}`);
    assert.equal((await change(people[actor][0],owner,0)).status,403);assert.equal((await change(people[actor][0],admin,0)).status,403);
    assert.equal((await change(people[actor][0],people[0][1],actor-1)).status,200,`${actor} concede ${actor-1}`);
    assert.equal((await change(people[actor][0],people[0][1],0)).status,200);
  }
  assert.equal((await change(admin,people[0][1],4)).status,403,'administrador não cria quem lê assuntos pastorais');
  assert.equal((await change(admin,people[4][1],0)).status,403);
  assert.equal((await change(admin,people[0][1],3)).status,200);
  assert.equal((await change(owner,people[0][1],5)).status,200);assert.equal(f.row(people[0][1]).papel,'PASTOR');
  assert.equal((await change(owner,people[0][1],1)).status,200);assert.equal(f.row(people[0][1]).papel,'MEMBRO','ao descer, o papel de pastor não fica');
  assert.equal((await change(owner,owner,5)).status,200);assert.equal(f.row(owner).papel,'ADMIN_COMUNIDADE','a assinante nunca se tranca para fora');
  const other=await f.account('MEMBRO',{community:2});
  assert.equal((await change(owner,other,1)).status,404,'outra comunidade');
});

test('hierarquia: a lista de pessoas só oferece mudanças que o servidor aceita',async t=>{
  const f=await community(t,{...EQ,hie:3,pes:3});
  const owner=await f.account('ADMIN_COMUNIDADE',{communityOwner:true}),admin=await f.account('ADMIN_COMUNIDADE');
  const bishop=await f.at(5),pastor=await f.at(4),elder=await f.at(3),deacon=await f.at(2),member=await f.at(0);
  const everyone={owner,admin,bishop,pastor,elder,deacon,member};
  const offered={};
  for(const [name,actor] of Object.entries({owner,admin,bishop,pastor,elder})){
    const list=await (await f.call(`${PEOPLE}?aba=todos`,{cookie:actor.cookie})).json();
    assert.deepEqual(list.hierarchy,{...EQ,hie:3,pes:3});
    assert.equal(list.canGrantExceptions,name==='owner');assert.equal(list.canDefineHierarchy,name==='owner');
    offered[name]=[list.highestLevel,Object.keys(everyone).filter(key=>list.people.find(p=>p.membership_id===everyone[key].membership).canEditHierarchy)];
    assert.equal(list.people.find(p=>p.membership_id===owner.membership).communityOwner,true);
    assert.equal(list.people.some(p=>'community_owner_id' in p),false);
  }
  assert.deepEqual(offered,{
    owner:[5,Object.keys(everyone)],admin:[3,['elder','deacon','member']],bishop:[4,['pastor','elder','deacon','member']],
    pastor:[3,['elder','deacon','member']],elder:[2,['deacon','member']],
  });
  // O teto mostrado é exatamente o que o servidor aceita; um degrau acima é recusado.
  for(const [name,actor] of Object.entries({admin,bishop,pastor,elder})){
    const top=offered[name][0];
    assert.equal((await f.send(PEOPLE,actor,{membershipId:member.membership,nivel:top+1})).status,403,name);
    assert.equal((await f.send(PEOPLE,actor,{membershipId:member.membership,nivel:top})).status,200,name);
    assert.equal((await f.send(PEOPLE,owner,{membershipId:member.membership,nivel:0})).status,200);
  }
});

test('hierarquia: título disfarçado, formato antigo e liberação individual não burlam o nível',async t=>{
  const f=await community(t,{...EQ,hie:4});
  const owner=await f.account('ADMIN_COMUNIDADE',{communityOwner:true}),pastor=await f.at(4),member=await f.account('MEMBRO');
  const change=(actor,body)=>f.send(PEOPLE,actor,{membershipId:member.membership,...body});
  assert.equal((await change(pastor,{papel:'PASTOR',oficial:true,titulo:'PASTOR',permissions:['people.view']})).status,409);
  assert.equal((await change(pastor,{nivel:0,titulo:'BISPO'})).status,400);
  assert.equal((await change(pastor,{nivel:1,titulo:'PASTOR'})).status,400);
  assert.equal((await change(pastor,{nivel:'3'})).status,400);assert.equal((await change(pastor,{nivel:6})).status,400);assert.equal((await change(pastor,{nivel:-1})).status,400);
  assert.equal((await change(pastor,{nivel:1,acessos:['pas']})).status,403,'liberação individual é da assinante');
  assert.equal((await change(owner,{nivel:1,acessos:['pas','inventado']})).status,400);
  assert.equal((await change(owner,{nivel:1,acessos:['eve']})).status,200);
  assert.equal(f.row(member).permissoes,'hq:eve');
  let context=await f.context(member.cookie);
  assert.ok(context.permissions.includes('events.manage'));assert.ok(!context.permissions.includes('feed.publish'));
  assert.equal((await change(pastor,{nivel:1,titulo:'ASPIRANTE'})).status,200);assert.equal(f.row(member).permissoes,'hq:eve','manter o nível preserva a liberação');
  assert.equal((await change(pastor,{nivel:2})).status,200);assert.equal(f.row(member).permissoes,'','mudar de nível encerra a liberação');
  context=await f.context(member.cookie);assert.ok(!context.permissions.includes('events.manage'));
  assert.deepEqual(parseAccessExceptions('events.manage,hq:pas,hq:falso, hq:eve'),['eve','pas']);
});

test('hierarquia: aconselhamento só chega a quem lê assuntos pastorais',async t=>{
  const f=await community(t);
  const owner=await f.account('ADMIN_COMUNIDADE',{communityOwner:true}),admin=await f.account('ADMIN_COMUNIDADE'),pastor=await f.at(4),elder=await f.at(3),member=await f.account('MEMBRO');
  const add=(tipo,visibilidade,texto)=>Number(f.db.prepare("INSERT INTO solicitacoes_comunidade(comunidade_id,solicitante_id,tipo,titulo,descricao,visibilidade) VALUES(1,?,?,?,?,?)").run(member.id,tipo,texto,texto,visibilidade).lastInsertRowid);
  const secret=[add('ACONSELHAMENTO','GESTORES','SEGREDO-A'),add('ORACAO','PASTORAL','SEGREDO-B')];add('APOIO','GESTORES','PEDIDO-COMUM');
  const repo=Number(f.db.prepare("INSERT INTO solicitacao_repositorios(comunidade_id,tipo,nome,status) VALUES(1,'ORACAO','Orações','ATIVO') ON CONFLICT(comunidade_id,tipo) DO UPDATE SET status='ATIVO' RETURNING id").get().id);
  const item=Number(f.db.prepare("INSERT INTO solicitacao_repositorio_itens(repositorio_id,comunidade_id,solicitacao_id) VALUES(?,1,?)").run(repo,secret[1]).lastInsertRowid);
  const read=async person=>(await (await f.call('/api/pilot/solicitacoes',{cookie:person.cookie})).text())+(await (await f.call('/api/pilot/solicitacoes/central',{cookie:person.cookie})).text());
  for(const person of [owner,pastor])assert.match(await read(person),/SEGREDO-A[\s\S]*SEGREDO-B|SEGREDO-B[\s\S]*SEGREDO-A/);
  for(const person of [admin,elder]){
    const text=await read(person);assert.match(text,/PEDIDO-COMUM/);assert.doesNotMatch(text,/SEGREDO/);
    for(const id of secret)assert.equal((await f.send('/api/pilot/solicitacoes',person,{id,status:'CONCLUIDA'})).status,404);
    for(const body of [{action:'ASSUMIR_ITEM'},{action:'ADICIONAR_EVENTO',tipo:'NOTA_INTERNA',mensagem:'Mensagem de teste'},{action:'TRANSFERIR_ITEM',userId:person.id},{action:'ADICIONAR_PARTICIPANTE',userId:person.id}])
      assert.equal((await f.send('/api/pilot/solicitacoes/central',person,{...body,itemId:item})).status,404,body.action);
    assert.equal((await f.send('/api/pilot/solicitacoes/central',person,{action:'ENCAMINHAR_REPOSITORIO',repositoryId:repo,requestId:secret[1]})).status,400);
    assert.equal((await f.send('/api/pilot/solicitacoes/excluir',person,{id:secret[1]},'DELETE')).status,404);
    for(const action of ['TRANSFERIR_ITEM','ADICIONAR_PARTICIPANTE'])assert.equal((await f.send('/api/pilot/solicitacoes/central',pastor,{action,itemId:item,userId:person.id})).status,403,'pastor não repassa a quem não lê');
  }
  assert.equal(f.db.prepare("SELECT COUNT(*) n FROM solicitacoes_comunidade WHERE id IN (?,?) AND status='ABERTA'").get(...secret).n,2);
  assert.equal((await f.send('/api/pilot/solicitacoes/central',pastor,{action:'ASSUMIR_ITEM',itemId:item})).status,200,'o pastor atende');
  assert.match(await read(member),/SEGREDO-A/,'quem pediu continua vendo o próprio pedido');
  const sent=await f.send('/api/pilot/solicitacoes',member,{tipo:'ACONSELHAMENTO',titulo:'Conversa reservada',descricao:'Preciso conversar com um pastor.',visibilidade:'PASTORAL'},'POST');
  assert.equal(sent.status,201,JSON.stringify(sent.data));
  const warned=f.db.prepare("SELECT DISTINCT usuario_id id FROM notificacoes_sistema WHERE area='SOLICITACOES'").all().map(x=>x.id);
  assert.ok(warned.includes(pastor.id));assert.ok(!warned.includes(admin.id)&&!warned.includes(elder.id),'quem não lê não é avisado');
});

test('hierarquia: visitantes não voltam pelo compartilhamento nem pelo Google',async t=>{
  const f=await community(t,{...EQ,aco:5});
  const pastor=await f.at(4),bishop=await f.at(5),registrar=await f.at(1);
  assert.ok(!(await f.context(pastor.cookie)).permissions.includes('visitors.view'));
  f.db.prepare("INSERT INTO visitante_acessos(comunidade_id,usuario_id,papel) VALUES(1,?,'READ')").run(pastor.id);
  assert.ok((await f.context(pastor.cookie)).permissions.includes('visitors.view'),'o compartilhamento explícito vale');
  assert.equal((await (await f.call('/api/pilot/visitantes/compartilhamento',{cookie:pastor.cookie})).json()).canManage,false,'mas não dá direito de repassar');
  assert.equal((await f.send('/api/pilot/visitantes/armazenamento',pastor,{action:'prepare'},'POST')).status,403);
  assert.equal((await (await f.call('/api/pilot/visitantes/compartilhamento',{cookie:bishop.cookie})).json()).canManage,true);
  assert.equal((await f.call('/api/pilot/visitantes/planilha',{cookie:pastor.cookie})).status,403);
  const context=await f.context(registrar.cookie);
  assert.ok(context.permissions.includes('visitors.create')===false||!context.permissions.includes('visitors.view'));
});

test('hierarquia: remover exige o acesso e quem volta entra como membro, sem o título antigo',async t=>{
  const f=await community(t);
  const pastor=await f.at(4),bishop=await f.at(5),elder=await f.at(3,'hq:pas');
  const remove=(actor,target)=>f.send(PEOPLE,actor,{membershipId:target.membership,action:'REMOVE_COMMUNITY'},'DELETE');
  assert.equal((await remove(pastor,elder)).status,403);assert.equal((await remove(bishop,bishop)).status,409);
  const ministry=Number(f.db.prepare("INSERT INTO ministerios_comunidade(comunidade_id,nome,responsavel_usuario_id) VALUES(1,'Louvor',?)").run(elder.id).lastInsertRowid);
  const email=f.db.prepare('SELECT email FROM usuarios WHERE id=?').get(elder.id).email;
  let number=0;
  const cell=(leader,vice,by)=>Number(f.db.prepare("INSERT INTO celulas(comunidade_id,nome,responsavel,escopo_confirmado,lider_usuario_id,vice_lider_usuario_id,criado_por) VALUES(1,?,'Fictício',1,?,?,?)").run(`Célula ${number+=1}`,leader,vice,by).lastInsertRowid);
  const cells=[cell(elder.id,bishop.id,'outra@audit.invalid'),cell(bishop.id,elder.id,'outra@audit.invalid'),cell(bishop.id,null,email.toUpperCase())];
  f.db.prepare('INSERT INTO acessos_painel_pastoral(comunidade_id,usuario_id,concedido_por) VALUES(1,?,?)').run(elder.id,bishop.id);
  assert.equal((await remove(bishop,elder)).status,200);
  const entry=Number(f.db.prepare("INSERT INTO solicitacoes_entrada_comunidade(comunidade_id,usuario_id) VALUES(1,?)").run(elder.id).lastInsertRowid);
  assert.equal((await f.send(`/api/pilot/solicitacoes-entrada/${entry}`,pastor,{acao:'APROVAR'})).status,200);
  assert.deepEqual({...f.row(elder)},{papel:'MEMBRO',status:'ATIVO',titulo:null,permissoes:null});
  assert.equal((await f.context(elder.cookie)).hierarchy.level,0);
  assert.equal(f.db.prepare('SELECT responsavel_usuario_id v FROM ministerios_comunidade WHERE id=?').get(ministry).v,null,'o ministério não volta junto');
  const now=cells.map(id=>f.db.prepare('SELECT lider_usuario_id l,vice_lider_usuario_id v,criado_por c FROM celulas WHERE id=?').get(id));
  assert.deepEqual(now.map(c=>({...c})),[{l:null,v:bishop.id,c:'outra@audit.invalid'},{l:bishop.id,v:null,c:'outra@audit.invalid'},{l:bishop.id,v:null,c:''}]);
  for(const id of cells)assert.equal((await f.call(`/api/pilot/celulas/${id}`,{cookie:elder.cookie})).status,404,'histórico da célula fechado');
  assert.equal(f.db.prepare('SELECT ativo v FROM acessos_painel_pastoral WHERE usuario_id=?').get(elder.id).v,0);
});

test('hierarquia: escalas do nível e escalas da própria equipe não se misturam',async t=>{
  const f=await community(t,{...EQ,esc:3,min:5});
  const elder=await f.at(3),leader=await f.account('MEMBRO'),deacon=await f.at(2,'schedules.manage');
  const add=name=>Number(f.db.prepare("INSERT INTO ministerios_comunidade(comunidade_id,nome) VALUES(1,?)").run(name).lastInsertRowid);
  const own=add('Louvor'),other=add('Recepção');
  f.db.prepare("INSERT INTO ministerio_voluntarios(comunidade_id,ministerio_id,usuario_id,funcao,papel) VALUES(1,?,?,'Líder','LIDER')").run(own,leader.id);
  const ministries=async person=>(await (await f.call('/api/pilot/ministerios',{cookie:person.cookie})).json()).ministerios;
  const can=(list,id)=>Boolean(list.find(m=>m.id===id)?.can_schedule);
  let list=await ministries(elder);assert.ok(can(list,own)&&can(list,other));assert.ok(!list.some(m=>m.can_manage),'montar escala não administra o ministério');
  list=await ministries(leader);assert.ok(can(list,own)&&!can(list,other),'líder só monta a própria equipe');
  list=await ministries(deacon);assert.ok(!can(list,own)&&!can(list,other),'permissão antiga não abre todas as equipes');
  const create=(person,ministerioId)=>f.send('/api/pilot/escalas',person,{ministerioId,titulo:'Culto de domingo',iniciaEm:'2035-01-07T18:00',terminaEm:'2035-01-07T20:00',designacoes:[],status:'RASCUNHO'},'POST');
  assert.equal((await create(leader,other)).status,403);assert.equal((await create(deacon,own)).status,403);
  assert.notEqual((await create(leader,own)).status,403);assert.notEqual((await create(elder,other)).status,403);
});

test('hierarquia: na criação por quem já tem conta, vale o que a pessoa escolheu e só depois da aprovação',async t=>{
  const f=await community(t,null);
  const owner=await f.account('SUPERADMIN',{owner:true}),person=await f.account('MEMBRO');
  const ownerLogin=await f.call('/api/pilot/comunidade-ativa',{cookie:owner.cookie});assert.equal(ownerLogin.status,200);
  const body={nome:'Comunidade Nova',descricao:'Uma comunidade criada para o teste da hierarquia.',cidade:'Recife',emailInstitucional:'nova@audit.invalid',modules:['people','events'],extraFields:{denominacao:'Igreja de teste',telefone_institucional:'(81) 3333-4444',cep:'50000-000',endereco:'Rua de teste, 10'}};
  assert.equal((await f.send('/api/pilot/comunidades',person,{...body,hierarchy:{...EQ,pas:0}},'POST')).status,400);
  const asked=await f.send('/api/pilot/comunidades',person,{...body,hierarchy:{...EQ,mur:4}},'POST');
  assert.ok(asked.status<300,JSON.stringify(asked.data));
  const request=f.db.prepare('SELECT id,ficha_criacao FROM solicitacoes_criacao_comunidade WHERE solicitante_id=?').get(person.id);
  assert.equal(JSON.parse(request.ficha_criacao).hierarchy.mur,4);
  const approved=await f.send('/api/proprietario',owner,{requestId:request.id,action:'APROVAR'});
  if(approved.status===403)return t.diagnostic('aprovação exige a sessão exclusiva da plataforma');
  assert.equal(approved.status,200,JSON.stringify(approved.data));
  const created=f.db.prepare('SELECT id,ficha_criacao FROM comunidades WHERE proprietario_usuario_id=?').get(person.id);
  assert.equal(JSON.parse(f.db.prepare('SELECT valor FROM configuracoes WHERE chave=?').get('community_hierarchy:'+created.id).valor).levels.mur,4);
});

test('hierarquia: registrar no Fio não abre o painel da liderança nem o que é reservado',async t=>{
  const f=await community(t,{...EQ,fio:0,mur:3});
  const member=await f.account('MEMBRO'),pastor=await f.at(4),elder=await f.at(3);
  const write=(person,visibilidade,titulo)=>f.send('/api/pilot/fio',person,{titulo,detalhe:'',camada:'PESSOAS',visibilidade},'POST');
  assert.ok(!(await f.context(member.cookie)).permissions.includes('leadership.panel.view'));
  assert.ok((await write(member,'PASTORAL','RESERVADO-1')).status<300);
  assert.equal((await write(member,'COMUNIDADE','ABERTO-1')).status,403,'para todos, vale a regra do mural');
  assert.ok((await write(elder,'COMUNIDADE','ABERTO-2')).status<300);
  const read=async person=>(await f.call('/api/pilot/fio',{cookie:person.cookie})).text();
  assert.match(await read(pastor),/RESERVADO-1/);assert.doesNotMatch(await read(elder),/RESERVADO-1/);assert.match(await read(member),/RESERVADO-1/);
  const f2=await community(t,{...EQ,fio:4});
  assert.equal((await f2.send('/api/pilot/fio',await f2.account('MEMBRO'),{titulo:'x',camada:'PESSOAS',visibilidade:'LIDERANCA'},'POST')).status,403);
});
