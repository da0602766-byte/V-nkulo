import "./helpers/offline-checks.mjs";
import assert from 'node:assert/strict';
import test from 'node:test';
import {roleFixture} from './helpers/role-audit.mjs';
import {HIERARCHY_LEVELS,HIERARCHY_MODELS} from '../app/lib/community-hierarchy.mjs';

// Regras de servidor criadas junto com as telas novas. Cada teste tenta também
// o caminho de quem não deveria conseguir.
async function base(t){
  const f=await roleFixture();t.after(()=>f.db.close());
  const send=async(person,method,path,body)=>{const r=await f.call(path,{cookie:person?.cookie||'',method,body});return {status:r.status,data:await r.json().catch(()=>null)};};
  const title=(person,titulo)=>{f.db.prepare('INSERT INTO oficiais_comunidade(usuario_comunidade_id,titulo) VALUES(?,?)').run(person.membership,titulo);return person;};
  const setting=(key,value)=>f.db.prepare('INSERT INTO configuracoes(chave,valor,atualizado_por) VALUES(?,?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor').run(key,JSON.stringify(value),'teste');
  const saved=key=>{const row=f.db.prepare('SELECT valor FROM configuracoes WHERE chave=?').get(key);return row&&JSON.parse(row.valor);};
  const notices=person=>f.db.prepare('SELECT titulo FROM notificacoes_sistema WHERE usuario_id=? ORDER BY id').all(person.id).map(row=>row.titulo);
  return {...f,send,title,setting,saved,notices};
}
const plan=(id,extra={})=>({id,nome:'Plano '+id,descricao:'',valor_centavos:5000,periodicidade:'MENSAL',duracao_dias:null,ativo:true,contratavel:true,destaque:false,personalizado:false,modulos:['events','ministries','visitors','cells','parking','people'],recursos:['feed','requests','reports'],limites:{usuarios:null,administradores:null,cadastros:null,celulas:null,ministerios:null},condicoes:'',...extra});
const subscribe=(f,person,value=plan('gratuito'))=>f.db.prepare("INSERT INTO assinaturas_comunidade(comunidade_id,plano_id,status,contrato,fundamento,aprovado_por) VALUES(1,?,'ATIVA',?,'CONFIRMACAO_EXTERNA',?)").run(value.id,JSON.stringify(value),person.id);

test('células: aprovar põe a pessoa na célula uma única vez, e contatos ficam com quem lidera',async t=>{
  const f=await base(t),leader=await f.account('MEMBRO'),inside=await f.account('MEMBRO'),asks=await f.account('MEMBRO'),outside=await f.account('MEMBRO'),foreign=await f.account('ADMIN_COMUNIDADE',{community:2});
  const row=person=>({id:'u-'+person.id,kind:'COMMUNITY',userId:person.id,name:'Teste',role:'MEMBER'});
  const id=Number(f.db.prepare("INSERT INTO celulas(comunidade_id,nome,responsavel,lider_usuario_id,membros,criado_por,ativo,escopo_confirmado,observacoes) VALUES(1,'Célula A','Líder',?,?,'x@audit.invalid',1,1,'nota da liderança')").run(leader.id,JSON.stringify([row(leader),row(inside),{id:'x-1',kind:'EXTERNAL',name:'Visita',note:'19 99999-0000',role:'MEMBER'}])).lastInsertRowid);
  f.db.prepare('UPDATE usuarios SET telefone=? WHERE id=?').run('5519911112222',inside.id);
  const path='/api/pilot/celulas/'+id,ask={acao:'SOLICITACAO_CRIAR',autorizacaoContato:true,contato:'19 97777-6666',mensagem:'Quero participar'};
  assert.equal((await f.send(asks,'PATCH',path,{...ask,autorizacaoContato:false})).status,400);
  const made=await f.send(asks,'PATCH',path,ask);assert.equal(made.status,201,JSON.stringify(made.data));
  assert.equal((await f.send(asks,'PATCH',path,ask)).status,409,'um pedido por vez');
  assert.equal((await f.send(foreign,'PATCH',path,ask)).status,404);
  const cell=async person=>{const r=await f.send(person,'GET','/api/pilot/celulas');assert.equal(r.status,200);return r.data.celulas.find(item=>item.id===id);};
  const mine=await cell(leader);assert.equal(mine.solicitacoes.length,1);assert.equal(mine.membros.length,3);
  for(const person of [inside,asks,outside]){
    const seen=await cell(person),raw=JSON.stringify(seen);
    assert.deepEqual(seen.solicitacoes,[]);assert.equal(seen.observacoes,null);
    assert.doesNotMatch(raw,/99999-0000|97777-6666|5519911112222|Quero participar|audit\.invalid/);
    assert.equal(seen.membros.length,person===inside?2:0,'só quem participa vê com quem caminha');
  }
  const decide={acao:'SOLICITACAO_DECIDIR',solicitacaoId:made.data.id,status:'APROVADA'};
  for(const person of [asks,inside,outside])assert.equal((await f.send(person,'PATCH',path,decide)).status,403);
  assert.equal((await f.send(asks,'PATCH',path,{acao:'MEMBRO_ADICIONAR_INTERNO',usuarioId:asks.id})).status,403);
  const both=await Promise.all([f.send(leader,'PATCH',path,decide),f.send(leader,'PATCH',path,decide)]);
  assert.deepEqual(both.map(r=>r.status).sort(),[200,409]);
  const members=JSON.parse(f.db.prepare('SELECT membros FROM celulas WHERE id=?').get(id).membros);
  assert.equal(members.filter(item=>item.userId===asks.id).length,1);
  assert.equal((await f.send(leader,'PATCH',path,{acao:'MEMBRO_REMOVER',membroId:'u-'+leader.id})).status,409,'o líder não se remove');
  assert.equal((await f.send(outside,'PATCH',path,{acao:'SOLICITACAO_CANCELAR',solicitacaoId:made.data.id})).status,409,'ninguém cancela o pedido de outra pessoa');
});

test('escalas: avisar sem substituto, desfazer e lembrar respeitam dono, liderança e prazo',async t=>{
  const f=await base(t),leader=await f.account('MEMBRO'),serves=await f.account('MEMBRO'),other=await f.account('MEMBRO'),foreign=await f.account('ADMIN_COMUNIDADE',{community:2});
  const ministry=Number(f.db.prepare("INSERT INTO ministerios_comunidade(comunidade_id,nome,categoria,status,responsavel_usuario_id) VALUES(1,'Som','MIDIA','ATIVO',?)").run(leader.id).lastInsertRowid);
  const volunteer=(person,papel)=>Number(f.db.prepare("INSERT INTO ministerio_voluntarios(comunidade_id,ministerio_id,usuario_id,funcao,papel,ativo) VALUES(1,?,?,'Mesa',?,1)").run(ministry,person.id,papel).lastInsertRowid);
  volunteer(leader,'LIDER');const servesId=volunteer(serves,'VOLUNTARIO'),otherId=volunteer(other,'VOLUNTARIO');
  const schedule=Number(f.db.prepare("INSERT INTO escalas_ministerio(comunidade_id,ministerio_id,titulo,inicia_em,termina_em,status,responsavel_usuario_id) VALUES(1,?,'Culto','2099-01-01T18:00:00Z','2099-01-01T20:00:00Z','PUBLICADA',?)").run(ministry,leader.id).lastInsertRowid);
  const assign=(volunteerId,person,status='PENDENTE')=>Number(f.db.prepare("INSERT INTO escala_designacoes(comunidade_id,escala_id,voluntario_id,usuario_id,funcao,status,ativo) VALUES(1,?,?,?,'Mesa',?,1)").run(schedule,volunteerId,person.id,status).lastInsertRowid);
  const mine=assign(servesId,serves),status=()=>f.db.prepare('SELECT status FROM escala_designacoes WHERE id=?').get(mine).status,path='/api/pilot/escalas/'+schedule;
  assert.equal((await f.send(serves,'PATCH',path,{acao:'RESPONDER',status:'INDISPONIVEL'})).status,400,'a intenção precisa vir explícita');
  assert.equal((await f.send(other,'PATCH',path,{acao:'RESPONDER',status:'INDISPONIVEL',semSubstituto:true})).status,404,'quem não está na escala não responde');
  assert.equal((await f.send(foreign,'PATCH',path,{acao:'LEMBRAR_PENDENTES'})).status,404);
  for(const person of [serves,other])assert.equal((await f.send(person,'PATCH',path,{acao:'LEMBRAR_PENDENTES'})).status,403);
  const sent=await f.send(leader,'PATCH',path,{acao:'LEMBRAR_PENDENTES'});assert.equal(sent.status,200,JSON.stringify(sent.data));assert.equal(sent.data.lembrados,1);
  assert.ok(f.notices(serves).includes('Confirme sua presença'));assert.ok(!f.notices(other).includes('Confirme sua presença'));
  assert.equal((await f.send(leader,'PATCH',path,{acao:'LEMBRAR_PENDENTES'})).status,429,'um lembrete por vez');
  assert.equal((await f.send(serves,'PATCH',path,{acao:'RESPONDER',status:'INDISPONIVEL',semSubstituto:true})).status,200);assert.equal(status(),'INDISPONIVEL');
  assert.equal((await f.send(other,'PATCH',path,{acao:'DESFAZER_RESPOSTA'})).status,409);
  assert.equal((await f.send(serves,'PATCH',path,{acao:'DESFAZER_RESPOSTA'})).status,200);assert.equal(status(),'PENDENTE');
  assert.equal((await f.send(serves,'PATCH',path,{acao:'RESPONDER',status:'INDISPONIVEL',semSubstituto:true})).status,200);
  assign(otherId,other,'CONFIRMADA');
  assert.equal((await f.send(serves,'PATCH',path,{acao:'DESFAZER_RESPOSTA'})).status,409,'outra pessoa já assumiu');assert.equal(status(),'INDISPONIVEL');
  f.db.prepare("UPDATE escalas_ministerio SET termina_em='2020-01-01T20:00:00Z' WHERE id=?").run(schedule);
  assert.equal((await f.send(serves,'PATCH',path,{acao:'DESFAZER_RESPOSTA'})).status,409);assert.equal((await f.send(leader,'PATCH',path,{acao:'LEMBRAR_PENDENTES'})).status,409);
});

test('convites: o nível segue a escada de quem convida, e o e-mail nunca volta inteiro',async t=>{
  const f=await base(t),owner=await f.account('ADMIN_COMUNIDADE',{communityOwner:true}),admin=await f.account('ADMIN_COMUNIDADE'),member=await f.account('MEMBRO');
  const invite=(person,email,extra={})=>f.send(person,'POST','/api/pilot/convites',{email,...extra});
  assert.equal((await invite(admin,'a@convite.invalid',{nivel:2})).status,403,'sem hierarquia salva, só a assinante dá nível');
  f.setting('community_hierarchy:1',{version:1,levels:HIERARCHY_MODELS.equilibrado.levels});
  assert.equal((await invite(member,'b@convite.invalid')).status,403);
  for(const nivel of [-1,1.5,6,'x'])assert.equal((await invite(owner,'c@convite.invalid',{nivel})).status,400,String(nivel));
  assert.equal((await invite(admin,'d@convite.invalid',{nivel:5})).status,403,'administrador não convida para um nível pastoral');
  assert.equal((await invite(admin,'d@convite.invalid',{papel:'ADMIN_COMUNIDADE'})).status,403);
  const made=await invite(owner,'pessoa@convite.invalid',{nivel:3});assert.equal(made.status,201,JSON.stringify(made.data));
  assert.equal(f.saved('invite_level:'+made.data.id),3);
  const list=await f.send(admin,'GET','/api/pilot/convites'),item=list.data.invites.find(row=>row.id===made.data.id);
  assert.equal(item.nivel,3);assert.doesNotMatch(JSON.stringify(list.data),/pessoa@|token/i);
  assert.equal((await f.send(member,'GET','/api/pilot/convites')).status,403);
  const foreign=await f.account('ADMIN_COMUNIDADE',{community:2});
  assert.equal((await f.send(foreign,'PATCH','/api/pilot/convites',{id:made.data.id})).status,404,'outra comunidade não revoga');
  assert.equal((await f.send(admin,'PATCH','/api/pilot/convites',{id:made.data.id})).status,200);
});

test('página pública: só quem cuida da aparência muda, e o que foi escondido some de fora',async t=>{
  const f=await base(t),admin=await f.account('ADMIN_COMUNIDADE',{communityOwner:true}),member=await f.account('MEMBRO'),path='/api/pilot/pagina-publica';
  const page={eventos:false,celulas:false,contato:false,telefone:'(19) 98888-7777',horarios:'Domingos, 9h'};
  for(const method of ['GET','PATCH'])assert.equal((await f.send(member,method,path,method==='PATCH'?page:undefined)).status,403);
  assert.equal((await f.send(admin,'PATCH',path,{...page,contato:true,telefone:''})).status,400);
  assert.equal((await f.send(admin,'PATCH',path,{...page,horarios:'x'.repeat(61)})).status,400);
  assert.equal((await f.send(admin,'PATCH',path,{...page,eventos:'sim'})).status,400);
  assert.equal((await f.send(admin,'PATCH',path,page)).status,200);
  const slug=f.db.prepare('SELECT slug FROM comunidades WHERE id=1').get().slug;
  const seen=async()=>(await (await f.call('/comunidades/'+slug)).text());
  assert.doesNotMatch(await seen(),/98888-?7777/,'telefone guardado mas desligado não vai para a página');
  f.db.prepare("UPDATE configuracoes SET valor='{estragado' WHERE chave='public_page:1'").run();
  assert.equal((await f.send(admin,'GET',path)).data.pagina.eventos,false,'configuração ilegível fecha tudo');
});

test('histórico e resumo da Gestão: só administração lê, sem assunto de cuidado',async t=>{
  const f=await base(t),owner=await f.account('ADMIN_COMUNIDADE',{communityOwner:true}),admin=await f.account('ADMIN_COMUNIDADE'),pastor=await f.account('PASTOR'),member=await f.account('MEMBRO');
  const event=(name,meta={},community=1)=>f.db.prepare("INSERT INTO auditoria_piloto(comunidade_id,usuario_id,evento,resultado,metadados) VALUES(?,?,?,'SUCESSO',?)").run(community,owner.id,name,JSON.stringify(meta));
  event('CONVITE_REVOGADO');event('SOLICITACAO_CRIADA',{titulo:'Pedido sigiloso'});event('VISITANTE_ATUALIZADO',{nome:'Visitante sigiloso'});event('MINISTERIO_V472_EXCLUIDO',{nome:'De outra comunidade'},2);
  for(const person of [pastor,member])assert.equal((await f.send(person,'GET','/api/pilot/historico')).status,403);
  assert.equal((await f.send(null,'GET','/api/pilot/historico')).status,401);
  for(const person of [owner,admin]){const r=await f.send(person,'GET','/api/pilot/historico');assert.equal(r.status,200);const raw=JSON.stringify(r.data);assert.match(raw,/revogou um convite/);assert.doesNotMatch(raw,/sigilos|outra comunidade|SOLICITACAO_CRIADA/i);}
  assert.equal((await f.send(admin,'GET','/api/pilot/historico?antes=-1')).status,400);
  const plain=await f.send(member,'GET','/api/pilot/gestao');assert.equal(plain.status,200);
  for(const key of ['entradas','convites','lideres','destaque','estacionamento','continuidade'])assert.equal(plain.data[key],null,key);
  assert.equal(plain.data.semResponsavel,0);
});

test('continuidade: a comunidade desiste do próprio pedido e nunca do de outra',async t=>{
  const f=await base(t),owner=await f.account('ADMIN_COMUNIDADE',{communityOwner:true}),member=await f.account('MEMBRO'),foreign=await f.account('ADMIN_COMUNIDADE',{communityOwner:true,community:2}),path='/api/pilot/continuidade';
  const made=await f.send(owner,'POST',path,{type:'DESATIVACAO',category:'OUTRO',reason:'Pausa de férias',description:'A comunidade vai parar durante as férias.',confirmation:'SOLICITAR',password:'AuditOnly123!'});
  assert.equal(made.status,201,JSON.stringify(made.data));const cancel={action:'CANCELAR',requestId:made.data.id};
  assert.equal((await f.send(member,'POST',path,cancel)).status,403);assert.equal((await f.send(foreign,'POST',path,cancel)).status,404);
  assert.equal((await f.send(owner,'POST',path,cancel)).status,200);assert.equal((await f.send(owner,'POST',path,cancel)).status,404,'só uma vez');
  assert.equal((await f.send(owner,'POST',path,{action:'APROVAR',requestId:made.data.id})).status,403);
});

test('assinatura: plano e passagem do projeto são só da assinante, com senha e aceite',async t=>{
  const f=await base(t),owner=await f.account('ADMIN_COMUNIDADE',{communityOwner:true}),admin=await f.account('ADMIN_COMUNIDADE'),second=await f.account('ADMIN_COMUNIDADE'),member=await f.account('MEMBRO'),path='/api/pilot/assinatura',senha='AuditOnly123!';
  subscribe(f,owner);
  for(const person of [admin,member]){assert.equal((await f.send(person,'GET',path)).status,403);for(const acao of ['PEDIR_PLANO','CANCELAR_PEDIDO','PASSAR','CANCELAR_PASSAGEM'])assert.equal((await f.send(person,'POST',path,{acao,usuarioId:person.id,senha,planoId:'gratuito'})).status,403,acao);}
  assert.equal((await f.send(owner,'GET',path)).data.papel,'RESPONSAVEL');
  const pass=(usuarioId,extra={})=>f.send(owner,'POST',path,{acao:'PASSAR',usuarioId,senha,...extra});
  assert.equal((await pass(admin.id,{senha:'errada'})).status,401);assert.equal((await pass(member.id)).status,409);assert.equal((await pass(owner.id)).status,400);
  assert.equal((await pass(admin.id)).status,201);assert.equal((await pass(second.id)).status,409,'uma passagem por vez');
  const guest=await f.send(admin,'GET',path);assert.equal(guest.data.papel,'CONVIDADO');assert.deepEqual(Object.keys(guest.data).sort(),['convite','papel'],'o convidado não vê plano nem pagamento');
  assert.equal((await f.send(second,'POST',path,{acao:'ACEITAR',aceite:true,senha})).status,404);
  assert.equal((await f.send(admin,'POST',path,{acao:'ACEITAR',senha})).status,400);assert.equal((await f.send(admin,'POST',path,{acao:'ACEITAR',aceite:true,senha:'errada'})).status,401);
  const holder=()=>f.db.prepare('SELECT proprietario_usuario_id id FROM comunidades WHERE id=1').get().id;assert.equal(holder(),owner.id);
  const old=f.saved('owner_transfer:1');f.setting('owner_transfer:1',{...old,ate:'2020-01-01T00:00:00.000Z'});
  assert.equal((await f.send(admin,'POST',path,{acao:'ACEITAR',aceite:true,senha})).status,404,'convite vencido');assert.equal(holder(),owner.id);
  f.setting('owner_transfer:1',old);
  const both=await Promise.all([1,2].map(()=>f.send(admin,'POST',path,{acao:'ACEITAR',aceite:true,senha})));
  assert.equal(both.filter(r=>r.status===200).length,1,JSON.stringify(both));assert.equal(holder(),admin.id);
  assert.equal((await f.send(owner,'POST',path,{acao:'PASSAR',usuarioId:owner.id,senha})).status,403,'quem passou deixa de decidir');
  assert.equal(f.db.prepare('SELECT papel FROM usuario_comunidades WHERE id=?').get(owner.membership).papel,'ADMIN_COMUNIDADE');
});

test('montagem: só a assinante com plano ativo escolhe áreas, e nunca além do plano',async t=>{
  const f=await base(t),owner=await f.account('ADMIN_COMUNIDADE',{communityOwner:true}),admin=await f.account('ADMIN_COMUNIDADE'),path='/api/pilot/montagem';
  assert.equal((await f.send(owner,'GET',path)).status,409,'sem plano ativo');
  subscribe(f,owner,plan('gratuito',{modulos:['events','people']}));
  assert.equal((await f.send(admin,'GET',path)).status,403);assert.equal((await f.send(admin,'POST',path,{acao:'AREAS',modulos:['events']})).status,403);
  assert.equal((await f.send(owner,'POST',path,{acao:'AREAS',modulos:[]})).status,400);
  const kept=await f.send(owner,'POST',path,{acao:'AREAS',modulos:['events','parking','inventado']});
  if(kept.status===200)assert.ok(!kept.data.modulos.includes('parking')&&!kept.data.modulos.includes('inventado'));else assert.equal(kept.status,400);
  assert.equal((await f.send(owner,'POST',path,{acao:'ENCONTROS',encontros:[{dia:0,hora:'09:00'}]})).status,409,'a montagem já terminou');
  f.setting('community_setup:1',{feito:[],encontros:[]});
  assert.equal((await f.send(owner,'POST',path,{acao:'ENCONTROS',encontros:[{dia:9,hora:'25:00'}]})).status,400);
  for(let i=0;i<2;i++)assert.equal((await f.send(owner,'POST',path,{acao:'ENCONTROS',encontros:[{dia:0,hora:'09:00'}]})).status,200);
  assert.equal(f.db.prepare("SELECT COUNT(*) n FROM eventos_comunidade WHERE comunidade_id=1 AND titulo='Encontro de domingo'").get().n,8,'repetir não duplica');
  assert.equal((await f.send(owner,'POST',path,{acao:'CONCLUIR'})).status,200);assert.equal(f.saved('community_setup:1'),undefined);
});

test('pedido de acesso: nível inválido é recusado e a resposta não revela quem já pediu',async t=>{
  const f=await base(t),body={nome:'Maria de Teste',telefone:'19988887777',nascimento:'1990-05-10',cpf:'52998224725',aceite:true,nivel:2},path='/api/public/log1';
  for(const nivel of [-1,6,1.5,'bispo'])assert.equal((await f.send(null,'POST',path,{...body,cpf:'11144477735',nivel})).status,400,String(nivel));
  const first=await f.send(null,'POST',path,body),again=await f.send(null,'POST',path,{...body,nome:'Outro Nome',nivel:5});
  assert.equal(first.status,202,JSON.stringify(first.data));assert.match(first.data.protocolo,/^[A-Z0-9_-]{16}$/);assert.deepEqual(again,first,'mesma resposta para o mesmo CPF');
  const row=f.db.prepare('SELECT * FROM solicitacoes_log1').all();assert.equal(row.length,1);assert.doesNotMatch(JSON.stringify(row),/52998224725/);assert.equal(f.saved('request_level:'+row[0].id),2,'o segundo envio não muda o nível');
  assert.equal(f.db.prepare("SELECT COUNT(*) n FROM usuarios WHERE nome='Maria de Teste'").get().n,0);
});

test('ficha: subir de nível avisa só a própria pessoa e administrar é decisão da assinante',async t=>{
  const f=await base(t),owner=await f.account('ADMIN_COMUNIDADE',{communityOwner:true}),admin=await f.account('ADMIN_COMUNIDADE'),person=await f.account('MEMBRO'),other=await f.account('MEMBRO');
  f.setting('community_hierarchy:1',{version:1,levels:HIERARCHY_MODELS.equilibrado.levels});
  const change=(actor,body)=>f.send(actor,'PATCH','/api/pilot/pessoas',{membershipId:person.membership,...body});
  assert.equal((await change(owner,{nivel:2})).status,200);
  assert.ok(f.notices(person).some(text=>text.includes(HIERARCHY_LEVELS[2].label)));assert.ok(!f.notices(other).some(text=>/Agora você|Você agora/.test(text)));
  const role=()=>f.db.prepare('SELECT papel FROM usuario_comunidades WHERE id=?').get(person.membership).papel;
  await change(admin,{nivel:2,administra:true});assert.equal(role(),'MEMBRO','administrador não cria administrador');
  await change(person,{nivel:5,administra:true});assert.equal(role(),'MEMBRO');
  assert.equal((await change(owner,{nivel:2,administra:true})).status,200);assert.equal(role(),'ADMIN_COMUNIDADE');
});

test('comunidades: pedir entrada, desistir e pedir de novo mexem só no próprio pedido',async t=>{
  const f=await base(t),person=await f.account('MEMBRO'),other=await f.account('MEMBRO'),there=await f.account('ADMIN_COMUNIDADE',{community:2}),here=await f.account('ADMIN_COMUNIDADE'),path='/api/pilot/comunidades/2/solicitacao';
  assert.equal((await f.send(null,'POST',path,{})).status,401);
  assert.equal((await f.send(person,'POST',path,{mensagem:'Moro perto'})).status,201);assert.equal((await f.send(person,'POST',path,{})).status,409);
  assert.equal((await f.send(other,'DELETE',path)).status,409,'quem não pediu não apaga');
  const id=f.db.prepare('SELECT id FROM solicitacoes_entrada_comunidade WHERE usuario_id=?').get(person.id).id,answer='/api/pilot/solicitacoes-entrada/'+id;
  assert.equal((await f.send(here,'PATCH',answer,{acao:'APROVAR'})).status,404,'outra comunidade não aprova');assert.equal((await f.send(person,'PATCH',answer,{acao:'APROVAR'})).status,403);
  assert.equal((await f.send(person,'DELETE',path)).status,200);assert.equal((await f.send(there,'PATCH',answer,{acao:'APROVAR'})).status,404,'pedido cancelado não é aprovado depois');
  assert.equal((await f.send(person,'POST',path,{})).status,201);
  const row=f.db.prepare('SELECT id FROM solicitacoes_entrada_comunidade WHERE usuario_id=?').get(person.id);
  assert.equal((await f.send(there,'PATCH','/api/pilot/solicitacoes-entrada/'+row.id,{acao:'APROVAR'})).status,200);
  assert.equal((await f.send(person,'DELETE',path)).status,409);
  assert.equal(f.db.prepare("SELECT papel FROM usuario_comunidades WHERE usuario_id=? AND comunidade_id=2 AND status='ATIVO'").get(person.id).papel,'MEMBRO');
});
