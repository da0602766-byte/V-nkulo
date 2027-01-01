import "./helpers/offline-checks.mjs";
import assert from 'node:assert/strict';
import test from 'node:test';
import {createPilotUser} from './helpers/sqlite-d1.mjs';
import {roleFixture} from './helpers/role-audit.mjs';

// Entrada na comunidade: conta livre, pedido com escolhas, acompanhamento e
// resposta. Cada teste tenta também o caminho de quem não deveria conseguir.
const CPFS=['52998224725','11144477735','39053344705'];
async function base(t){
  const f=await roleFixture();t.after(()=>f.db.close());
  const send=async(person,method,path,body)=>{const r=await f.call(path,{cookie:person?.cookie||'',method,body});return {status:r.status,data:await r.json().catch(()=>null),cookie:r.headers.getSetCookie().map(x=>x.match(/__Host-adote_session=[^;]+/)?.[0]).find(Boolean)||''};};
  const notices=person=>f.db.prepare('SELECT titulo FROM notificacoes_sistema WHERE usuario_id=? ORDER BY id').all(person.id).map(row=>row.titulo);
  const alone=async()=>{const person=await f.account('MEMBRO',{community:2});f.db.prepare('DELETE FROM usuario_comunidades WHERE usuario_id=?').run(person.id);return person;};
  const ministry=(name,leader,community=1)=>Number(f.db.prepare("INSERT INTO ministerios_comunidade(comunidade_id,nome,categoria,status,responsavel_usuario_id) VALUES(?,?,'LOUVOR','ATIVO',?)").run(community,name,leader?.id||null).lastInsertRowid);
  const cell=(name,leader,extra='Aberta a todos',community=1)=>Number(f.db.prepare("INSERT INTO celulas(comunidade_id,nome,responsavel,lider_usuario_id,membros,criado_por,ativo,escopo_confirmado,descricao_publica) VALUES(?,?,'Líder',?,'[]','x@audit.invalid',1,1,?)").run(community,name,leader.id,extra).lastInsertRowid);
  const asked=person=>f.db.prepare('SELECT id,status FROM solicitacoes_entrada_comunidade WHERE usuario_id=? AND comunidade_id=1').get(person.id);
  const link=person=>f.db.prepare("SELECT papel,status FROM usuario_comunidades WHERE usuario_id=? AND comunidade_id=1").get(person.id);
  const serves=(person,id)=>Boolean(f.db.prepare('SELECT 1 FROM ministerio_voluntarios WHERE usuario_id=? AND ministerio_id=? AND ativo=1').get(person.id,id));
  return {...f,send,notices,alone,ministry,cell,asked,link,serves};
}
const ENTRY='/api/pilot/comunidades/1/solicitacao',ASKS='/api/pilot/ministerios/pedidos',MINE='/api/conta/pedidos';

test('conta livre: cria sem plano, não abre nada por dentro e não conta quem já existe',async t=>{
  const f=await base(t),path='/api/public/conta',body={nome:'Maria de Teste',email:'maria@audit.invalid',cpf:CPFS[0],senha:'SenhaForte9',aceite:true,returnTo:'/comunidades/x?pedir=1'};
  f.env.EMAIL_PROVIDER='';
  for(const wrong of [{nome:'Maria'},{cpf:'11111111111'},{senha:'curta'},{aceite:false},{email:'sem-arroba'}])assert.equal((await f.send(null,'POST',path,{...body,...wrong})).status,400,JSON.stringify(wrong));
  const made=await f.send(null,'POST',path,body);
  assert.equal(made.status,201,JSON.stringify(made.data));assert.equal(made.data.redirect,'/comunidades/x?pedir=1');assert.ok(made.cookie);
  const person={cookie:made.cookie},row=f.db.prepare("SELECT id,perfil,permissoes FROM usuarios WHERE email='maria@audit.invalid'").get();
  assert.equal(row.perfil,'ACOMPANHANTE');assert.equal(f.db.prepare('SELECT COUNT(*) n FROM usuario_comunidades WHERE usuario_id=?').get(row.id).n,0);
  for(const inside of ['/api/pilot/pessoas','/api/pilot/ministerios','/api/pilot/solicitacoes-entrada',ASKS,'/api/pilot/montagem','/api/pilot/recepcao?passeio=1','/api/proprietario'])assert.ok([401,403,404].includes((await f.send(person,'GET',inside)).status),inside);
  const same=[await f.send(null,'POST',path,{...body,email:'outra@audit.invalid'}),await f.send(null,'POST',path,{...body,cpf:CPFS[1]})];
  assert.deepEqual(same.map(item=>item.status),[409,409]);assert.equal(same[0].data.error,same[1].data.error,'a resposta não diz se foi o CPF ou o e-mail');
  assert.equal((await f.send(null,'POST',path,{...body,email:'fora@audit.invalid',cpf:CPFS[2],returnTo:'//mal.invalid'})).data.redirect,'/sem-comunidade','o retorno nunca sai do site');
  const other=await f.worker.fetch(new Request('https://audit.invalid'+path,{method:'POST',headers:{origin:'https://mal.invalid','content-type':'application/json'},body:JSON.stringify(body)}),f.env,f.context);
  assert.equal(other.status,403);
});

test('conta livre: insistir no mesmo CPF trava, e o dobro não cria duas contas',async t=>{
  const f=await base(t),path='/api/public/conta',body={nome:'José de Teste',email:'jose@audit.invalid',cpf:CPFS[0],senha:'SenhaForte9',aceite:true};
  f.env.EMAIL_PROVIDER='';
  const both=await Promise.all([f.send(null,'POST',path,body),f.send(null,'POST',path,body)]);
  assert.deepEqual(both.map(item=>item.status).sort(),[201,409]);assert.equal(f.db.prepare("SELECT COUNT(*) n FROM usuarios WHERE email='jose@audit.invalid'").get().n,1);
  let last=0;for(let i=0;i<8;i++)last=(await f.send(null,'POST',path,body)).status;
  assert.equal(last,429);
});

test('pedido: só aceita o que a comunidade oferece, avisa a liderança e pode ser acompanhado e cancelado',async t=>{
  const f=await base(t),owner=await f.account('ADMIN_COMUNIDADE',{communityOwner:true}),person=await f.alone(),other=await f.alone();
  const team=f.ministry('Som',owner),foreign=f.ministry('De fora',null,2),open=f.cell('Aberta',owner),hidden=f.cell('Fechada',owner,'');
  assert.equal((await f.send(null,'GET',ENTRY)).status,401);
  const options=(await f.send(person,'GET',ENTRY)).data;
  assert.ok(options.ministerios.some(item=>item.id===team));assert.ok(!options.ministerios.some(item=>item.id===foreign));
  assert.ok(options.celulas.some(item=>item.id===open));assert.ok(!options.celulas.some(item=>item.id===hidden),'célula sem página pública não aparece');
  assert.doesNotMatch(JSON.stringify(options),/audit\.invalid|endereco|lider/);
  for(const desejo of [{ministerios:[foreign]},{celula:hidden},{nivel:6},{nivel:-1},{ministerios:[1,2,3,4,5]},{ministerios:'x'}])assert.equal((await f.send(person,'POST',ENTRY,{mensagem:'oi',desejo})).status,400,JSON.stringify(desejo));
  const sent=await f.send(person,'POST',ENTRY,{mensagem:'Oi',desejo:{nivel:3,ministerios:[team,team],celula:open}});
  assert.ok(sent.status<300,JSON.stringify(sent.data));assert.ok(f.notices(owner).some(title=>/Nova solicitação/.test(title)));
  const mine=(await f.send(person,'GET',MINE)).data.entradas;
  assert.equal(mine.length,1);assert.equal(mine[0].estado,'PENDENTE');assert.equal(mine[0].desejo.nivel,3);assert.deepEqual(mine[0].desejo.ministerios.map(item=>item.nome),['Som']);
  assert.deepEqual((await f.send(other,'GET',MINE)).data.entradas,[],'ninguém vê o pedido de outra pessoa');
  await f.send(other,'DELETE',ENTRY,{});assert.equal(f.asked(person).status,'PENDENTE','ninguém cancela o pedido de outra pessoa');
  assert.ok((await f.send(person,'DELETE',ENTRY,{})).status<300);
  assert.deepEqual((await f.send(person,'GET',MINE)).data.entradas,[]);assert.equal(f.db.prepare("SELECT COUNT(*) n FROM configuracoes WHERE chave LIKE 'entry_wish:%'").get().n,0);
  f.db.prepare("INSERT INTO configuracoes(chave,valor,atualizado_por) VALUES('community_entry:1',?,'x')").run(JSON.stringify({nivel:false,ministerios:false,celula:false,boas:''}));
  const closed=(await f.send(person,'GET',ENTRY)).data;assert.deepEqual([closed.nivel,closed.ministerios,closed.celulas],[false,[],[]]);
  assert.equal((await f.send(person,'POST',ENTRY,{desejo:{nivel:2}})).status,400,'o que não foi perguntado não entra');
});

test('resposta: o nível pedido não vale sozinho, e cada ministério é decidido por quem cuida dele',async t=>{
  const f=await base(t),owner=await f.account('ADMIN_COMUNIDADE',{communityOwner:true}),leader=await f.account('MEMBRO'),plain=await f.account('MEMBRO'),foreign=await f.account('ADMIN_COMUNIDADE',{community:2}),person=await f.alone();
  const sound=f.ministry('Som',leader),media=f.ministry('Mídia',null),open=f.cell('Aberta',leader);
  await f.send(person,'POST',ENTRY,{mensagem:'Oi',desejo:{nivel:5,ministerios:[sound,media],celula:open}});
  const id=f.asked(person).id,path='/api/pilot/solicitacoes-entrada/'+id;
  const list=(await f.send(owner,'GET','/api/pilot/solicitacoes-entrada')).data,row=list.solicitacoes.find(item=>item.id===id);
  assert.equal(list.nivelMaximo,5);assert.equal(row.desejo.nivel,5);assert.ok(row.desejo.ministerios.every(item=>item.decide));
  for(const who of [plain,leader,person])assert.ok([401,403].includes((await f.send(who,'PATCH',path,{acao:'APROVAR'})).status));
  assert.ok([403,404].includes((await f.send(foreign,'PATCH',path,{acao:'APROVAR'})).status));
  for(const nivel of [6,-1,1.5,'x'])assert.equal((await f.send(owner,'PATCH',path,{acao:'APROVAR',nivel})).status,400,String(nivel));
  const both=await Promise.all([f.send(owner,'PATCH',path,{acao:'APROVAR',ministerios:{[media]:'A'}}),f.send(owner,'PATCH',path,{acao:'APROVAR',ministerios:{[media]:'A'}})]);
  assert.deepEqual(both.map(item=>item.status).sort(),[200,409],JSON.stringify(both.map(item=>item.data)));
  assert.equal(f.link(person).papel,'MEMBRO','pedir Bispo não dá poder');assert.equal(f.db.prepare('SELECT COUNT(*) n FROM oficiais_comunidade oc JOIN usuario_comunidades uc ON uc.id=oc.usuario_comunidade_id WHERE uc.usuario_id=?').get(person.id).n,0);
  assert.ok(f.serves(person,media));assert.ok(!f.serves(person,sound),'quem não respondeu deixa para a liderança da equipe');
  assert.ok(f.notices(leader).includes('Alguém quer servir com vocês'));assert.ok(f.notices(leader).includes('Nova solicitação na célula'));
  assert.equal(f.db.prepare("SELECT COUNT(*) n FROM celula_solicitacoes WHERE usuario_id=? AND status='PENDENTE'").get(person.id).n,1);
  assert.equal((await f.send(person,'GET',MINE)).data.entradas[0].estado,'APROVADA');
});

test('resposta: recusar não cria nada e continua visível só para quem pediu',async t=>{
  const f=await base(t),owner=await f.account('ADMIN_COMUNIDADE',{communityOwner:true}),person=await f.alone(),sound=f.ministry('Som',owner);
  await f.send(person,'POST',ENTRY,{mensagem:'Segredo meu',desejo:{ministerios:[sound]}});
  const id=f.asked(person).id;
  const race=await Promise.all([f.send(owner,'PATCH','/api/pilot/solicitacoes-entrada/'+id,{acao:'RECUSAR'}),f.send(owner,'PATCH','/api/pilot/solicitacoes-entrada/'+id,{acao:'APROVAR'})]);
  assert.deepEqual(race.map(item=>item.status).sort(),[200,409]);
  const refused=f.asked(person).status==='RECUSADA';
  assert.equal(Boolean(f.link(person)),!refused,'só quem foi aceito ganha vínculo');assert.equal(f.db.prepare("SELECT COUNT(*) n FROM configuracoes WHERE chave LIKE 'ministry_ask:%'").get().n,refused?0:1);
  f.db.prepare("UPDATE solicitacoes_entrada_comunidade SET status='RECUSADA',analisado_em=datetime('now','-3 days') WHERE id=?").run(id);
  const seen=(await f.send(owner,'GET','/api/pilot/solicitacoes-entrada')).data.solicitacoes;
  assert.ok(!seen.some(item=>item.id===id),'a gestão deixa de ver depois de um dia');assert.equal(f.db.prepare('SELECT mensagem FROM solicitacoes_entrada_comunidade WHERE id=?').get(id).mensagem,'','a mensagem é apagada');
  assert.equal((await f.send(person,'GET',MINE)).data.entradas[0].estado,'RECUSADA');
  f.db.prepare("UPDATE solicitacoes_entrada_comunidade SET analisado_em=datetime('now','-40 days') WHERE id=?").run(id);
  await f.send(owner,'GET','/api/pilot/solicitacoes-entrada');assert.equal(f.asked(person),undefined);
});

test('servir: quem é da comunidade pede, só a liderança da equipe responde, e uma vez',async t=>{
  const f=await base(t),leader=await f.account('MEMBRO'),otherLeader=await f.account('MEMBRO'),person=await f.account('MEMBRO'),foreign=await f.account('ADMIN_COMUNIDADE',{community:2});
  const sound=f.ministry('Som',leader),media=f.ministry('Mídia',otherLeader),away=f.ministry('De fora',foreign,2);
  assert.equal((await f.send(person,'POST',ASKS,{ministerio:away})).status,404);
  assert.equal((await f.send(person,'POST',ASKS,{ministerio:sound})).status,201);assert.equal((await f.send(person,'POST',ASKS,{ministerio:sound})).status,409);
  assert.ok(f.notices(leader).includes('Alguém quer servir com vocês'));assert.ok(!f.notices(otherLeader).includes('Alguém quer servir com vocês'));
  const answer={ministerio:sound,usuario:person.id,aceitar:true};
  for(const who of [person,otherLeader,foreign])assert.equal((await f.send(who,'PATCH',ASKS,answer)).status,403);
  assert.equal((await f.send(otherLeader,'GET',ASKS)).data.recebidos.length,0);assert.equal((await f.send(leader,'GET',ASKS)).data.recebidos.length,1);
  assert.equal((await f.send(leader,'PATCH',ASKS,{...answer,usuario:otherLeader.id})).status,409,'não dá para pôr quem não pediu');
  const both=await Promise.all([f.send(leader,'PATCH',ASKS,answer),f.send(leader,'PATCH',ASKS,answer)]);
  assert.deepEqual(both.map(item=>item.status).sort(),[200,409]);assert.ok(f.serves(person,sound));
  assert.equal((await f.send(person,'POST',ASKS,{ministerio:media})).status,201);
  assert.equal((await f.send(otherLeader,'PATCH',ASKS,{ministerio:media,usuario:person.id,aceitar:false})).status,200);assert.ok(!f.serves(person,media));
  assert.equal((await f.send(person,'GET',ASKS)).data.equipes.find(item=>item.id===media).pedido,'RECUSADO');
  assert.equal((await f.send(person,'POST',ASKS,{ministerio:media})).status,201);assert.equal((await f.send(person,'DELETE',ASKS,{ministerio:media})).status,200);assert.equal((await f.send(person,'DELETE',ASKS,{ministerio:media})).status,409);
});

test('célula pública: o pedido avisa quem lidera, e a pessoa pode desistir do dela',async t=>{
  const f=await base(t),leader=await f.account('MEMBRO'),person=await f.alone(),other=await f.alone(),open=f.cell('Aberta',leader);
  const sent=await f.send(person,'POST',`/api/public/celulas/${open}/solicitar`,{nome:'Pessoa',contato:'19 99999-0000',mensagem:''});
  assert.ok(sent.status<300,JSON.stringify(sent.data));assert.ok(f.notices(leader).includes('Nova solicitação na célula'));
  const mine=(await f.send(person,'GET',MINE)).data.celulas;assert.equal(mine.length,1);
  assert.equal((await f.send(other,'DELETE',MINE,{celula:mine[0].id})).status,409);assert.equal((await f.send(person,'DELETE',MINE,{celula:mine[0].id})).status,200);
});

test('construção: só a dona reabre e escreve o recado; a apresentação espera a primeira montagem',async t=>{
  const f=await base(t),owner=await f.account('ADMIN_COMUNIDADE',{communityOwner:true}),admin=await f.account('ADMIN_COMUNIDADE'),member=await f.account('MEMBRO'),path='/api/pilot/montagem',plan={id:'gratuito',nome:'Plano',descricao:'',valor_centavos:0,periodicidade:'MENSAL',duracao_dias:null,ativo:true,contratavel:true,destaque:false,personalizado:false,modulos:['events','ministries','visitors','cells','parking','people'],recursos:['feed','requests','reports'],limites:{usuarios:null,administradores:null,cadastros:null,celulas:null,ministerios:null}};
  f.db.prepare("INSERT INTO assinaturas_comunidade(comunidade_id,plano_id,status,contrato,fundamento,aprovado_por) VALUES(1,?,'ATIVA',?,'CONFIRMACAO_EXTERNA',?)").run(plan.id,JSON.stringify(plan),owner.id);
  const entrada={nivel:true,ministerios:false,celula:true,boas:'Que bom ter você aqui.'};
  for(const who of [admin,member])assert.equal((await f.send(who,'POST',path,{acao:'INICIAR'})).status,403);
  assert.equal((await f.send(owner,'POST',path,{acao:'ENTRADA',entrada})).status,409,'só com a construção aberta');
  assert.equal((await f.send(owner,'POST',path,{acao:'INICIAR'})).status,201);
  assert.ok((await f.send(member,'GET','/api/pilot/recepcao?passeio=1')).data.nome,'reabrir não atrapalha quem entra');
  for(const wrong of [{...entrada,boas:'x'.repeat(281)},{...entrada,nivel:'sim'},null])assert.equal((await f.send(owner,'POST',path,{acao:'ENTRADA',entrada:wrong})).status,400);
  assert.equal((await f.send(owner,'POST',path,{acao:'ENTRADA',entrada})).status,200);
  assert.equal((await f.send(member,'GET','/api/pilot/recepcao?passeio=1')).data.boas,entrada.boas);
  f.db.prepare("UPDATE configuracoes SET valor='{\"feito\":[],\"encontros\":[]}' WHERE chave='community_setup:1'").run();
  assert.equal((await f.send(member,'GET','/api/pilot/recepcao?passeio=1')).data.pronto,false);
  assert.equal((await f.send(owner,'POST',path,{acao:'CONCLUIR'})).status,200);
  const tour=(await f.send(member,'GET','/api/pilot/recepcao?passeio=1')).data;assert.ok(tour.nome);assert.doesNotMatch(JSON.stringify(tour),/audit\.invalid/);
});

test('Google: conta livre sem e-mail provado não é tomada por quem entra com o Google',async t=>{
  const f=await base(t);
  const {default:fs}=await import('node:fs'),source=fs.readFileSync('app/api/auth/google/callback/route.ts','utf8');
  assert.match(source,/!known && await emailUnproven\(row\.id\)/);
  const id=await createPilotUser(f.db,{nome:'Alvo',email:'alvo@audit.invalid',senha:'AuditOnly123!',perfil:'ACOMPANHANTE',memberships:[]});
  const sql=/`(SELECT 1 FROM usuarios u[\s\S]*?)`/.exec(fs.readFileSync('app/lib/email-confirmation.ts','utf8'))[1].replace('${FREE_ACCOUNT}','CONTA_LIVRE').replace('${CONFIRM_PREFIX}','email_confirmar:'),risky=()=>Boolean(f.db.prepare(sql).get(id));
  assert.equal(risky(),false,'contas por convite seguem como antes');
  f.db.prepare('UPDATE usuarios SET cadastro_dados=? WHERE id=?').run(JSON.stringify({origem:'CONTA_LIVRE',semConfirmacao:true}),id);assert.equal(risky(),true);
  f.db.prepare('UPDATE usuarios SET cadastro_dados=? WHERE id=?').run(JSON.stringify({origem:'CONTA_LIVRE'}),id);assert.equal(risky(),false,'e-mail confirmado libera');
  f.db.prepare("INSERT INTO configuracoes(chave,valor,atualizado_por) VALUES(?,'{}','x')").run('email_confirmar:'+id);assert.equal(risky(),true);
});
