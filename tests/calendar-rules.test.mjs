import assert from 'node:assert/strict';
import test from 'node:test';
import {roleFixture} from './helpers/role-audit.mjs';

const A='/api/pilot/agenda',T=`${A}/tarefas`,L=`${A}/lembretes`,E='/api/pilot/eventos';
const hour=3600000,at=ms=>new Date(Math.round((Date.now()+ms)/60000)*60000).toISOString(),day=24*hour;
const range=()=>`?de=${encodeURIComponent(at(-20*day))}&ate=${encodeURIComponent(at(40*day))}`;
async function fixture(){
  const f=await roleFixture(),owner=await f.account('ADMIN_COMUNIDADE',{communityOwner:true}),leader=await f.account('LIDER'),member=await f.account('MEMBRO'),other=await f.account('MEMBRO');
  const as=async(who,path,method='GET',body)=>{const r=await f.call(path,{cookie:who.cookie,method,body});return{status:r.status,data:await r.json().catch(()=>null)};};
  const notices=(who,like='%')=>f.db.prepare('SELECT titulo,mensagem,destino_rota FROM notificacoes_sistema WHERE usuario_id=? AND titulo LIKE ? ORDER BY id').all(who.id,like);
  // O relógio do servidor roda a cada cinco minutos na hospedagem.
  const clock=async()=>{const jobs=[];await f.worker.scheduled({cron:'*/5 * * * *',scheduledTime:Date.now()},f.env,{waitUntil:p=>jobs.push(p),passThroughOnException(){}});await Promise.allSettled(jobs);};
  return{...f,owner,leader,member,other,as,notices,clock,items:async(who,path=A)=>(await as(who,path+range())).data.itens};
}
const event=(change={})=>({titulo:'Encontro de casais',descricao:'',categoria:'CULTO',iniciaEm:at(3*day),terminaEm:at(3*day+2*hour),local:'Salão',status:'PUBLICADO',publico:false,...change});
const personal=(change={})=>({titulo:'Conversa reservada',descricao:'Assunto delicado',iniciaEm:at(2*day),terminaEm:at(2*day+hour),local:'Sala 1',visibilidade:'PRIVADO',...change});

test('Calendário: rascunho e compromisso particular não aparecem na lista, na busca nem por link',async()=>{
  const f=await fixture();try{
    const draft=await f.as(f.owner,E,'POST',event({titulo:'Ideia ainda secreta',status:'RASCUNHO'}));assert.equal(draft.status,201);
    const own=await f.as(f.owner,A,'POST',personal());assert.equal(own.status,201);
    for(const id of [`evento-${draft.data.id}`,`pessoal-${own.data.id}`]){
      assert.equal((await f.items(f.owner)).some(item=>item.id===id),true);
      assert.equal((await f.items(f.member)).some(item=>item.id===id),false);
      assert.equal((await f.as(f.owner,`${A}?item=${id}`)).data.itens.length,1);
      assert.equal((await f.as(f.member,`${A}?item=${id}`)).data.itens.length,0);
    }
    assert.equal((await f.as(f.member,`${A}?tudo=1&busca=secreta`)).data.itens.length,0);
    assert.equal((await f.as(f.owner,`${A}?tudo=1&busca=conversa`)).data.itens.length,1);
    assert.equal((await f.as(f.member,`${A}?id=${own.data.id}`,'DELETE')).status>=400,true);
    assert.equal((await f.as(f.member,`${E}?id=${draft.data.id}`)).data.eventos.length,0);
  }finally{f.db.close();}
});
test('Calendário: compromisso público passa pela aprovação, avisa uma vez e não leva a observação',async()=>{
  const f=await fixture();try{
    const asked=await f.as(f.leader,A,'POST',personal({titulo:'Café com novos membros',visibilidade:'PUBLICO'}));assert.equal(asked.status,201);assert.equal(asked.data.aprovacaoStatus,'PENDENTE');
    const id=asked.data.id,shown=async who=>(await f.items(who)).find(item=>item.id===`pessoal-${id}`);
    assert.equal(await shown(f.member),undefined);assert.equal((await shown(f.owner)).aprovacaoStatus,'PENDENTE');
    for(const who of [f.member,f.leader])assert.equal((await f.as(who,A,'PATCH',{id,acao:'APROVAR'})).status,403);
    assert.equal((await f.as(f.owner,A,'PATCH',{id,acao:'APROVAR'})).status,200);
    assert.equal((await f.as(f.owner,A,'PATCH',{id,acao:'APROVAR'})).status,404);
    assert.equal((await shown(f.member)).titulo,'Café com novos membros');assert.doesNotMatch(JSON.stringify(await f.as(f.member,A+range())),/delicado/,'a observação fica só com quem criou');
    assert.equal(f.notices(f.member,'%Café com novos membros%').length,1);
    const second=await f.as(f.leader,A,'POST',personal({titulo:'Passeio',visibilidade:'PUBLICO',iniciaEm:at(5*day),terminaEm:at(5*day+hour)}));
    assert.equal((await f.as(f.owner,A,'PATCH',{id:second.data.id,acao:'RECUSAR'})).status,200);
    const kept=(await f.items(f.leader)).find(item=>item.id===`pessoal-${second.data.id}`);assert.equal(kept.visibilidade,'PRIVADO');
    assert.equal((await f.items(f.member)).some(item=>item.titulo==='Passeio'),false);
  }finally{f.db.close();}
});
test('Calendário: tarefa da liderança chega só à liderança e só quem criou ou administra exclui',async()=>{
  const f=await fixture();try{
    f.db.prepare("INSERT INTO ministerios_comunidade(comunidade_id,nome,categoria,responsavel_usuario_id,status,criado_por) VALUES(1,'Louvor','LOUVOR',?,'ATIVO',?)").run(f.leader.id,f.owner.id);
    const task=await f.as(f.owner,T,'POST',{titulo:'Fechar a lista',status:'PLANEJADO',prioridade:'P1',visibilidade:'COMUNIDADE',iniciaEm:null,terminaEm:null});assert.equal(task.status,201);
    const id=`tarefa-${task.data.id}`;
    assert.equal((await f.items(f.leader,T)).some(item=>item.id===id),true);assert.equal((await f.items(f.member,T)).some(item=>item.id===id),false);
    for(const who of [f.leader,f.member])assert.equal((await f.as(who,`${T}?id=${task.data.id}`,'DELETE')).status>=400,true);
    assert.equal((await f.as(f.owner,`${T}?id=${task.data.id}`,'DELETE')).status,200);
    assert.equal(f.db.prepare('SELECT COUNT(*) n FROM agenda_tarefas WHERE id=?').get(task.data.id).n,0);
  }finally{f.db.close();}
});
test('Calendário: evento com enquete nasce completo, guarda os votos na edição e avisa quem ia',async()=>{
  const f=await fixture();try{
    const enquete={pergunta:'Qual turno?',opcoes:['Manhã','Tarde']},made=await f.as(f.owner,E,'POST',event({enquete}));assert.equal(made.status,201,'a primeira enquete não pode falhar');
    const path=`${E}/${made.data.id}`;
    assert.equal((await f.as(f.member,`${path}/confirmacao`,'POST',{status:'CONFIRMADO'})).status<300,true);assert.equal((await f.as(f.member,`${path}/votacao`,'POST',{opcao:1})).status,200);
    assert.equal((await f.as(f.member,`${path}/votacao`,'POST',{opcao:7})).status,400);
    for(const body of [event({titulo:'Tomado'}),{acao:'CANCELAR'},{acao:'AVISAR'}])assert.equal((await f.as(f.member,path,'PATCH',body)).status,403);
    assert.equal((await f.as(f.owner,path,'PATCH',{acao:'AVISAR'})).data.avisados>0,true);assert.equal((await f.as(f.owner,path,'PATCH',{acao:'AVISAR'})).data.avisados,0,'o anúncio sai uma vez só');
    assert.equal(f.notices(f.member,'Novo evento:%').length,1);assert.equal(f.notices(f.owner,'Novo evento:%').length,0);
    assert.equal((await f.as(f.owner,path,'PATCH',event({enquete,iniciaEm:at(4*day),terminaEm:at(4*day+hour)}))).status,200);
    const kept=(await f.as(f.member,`${E}?id=${made.data.id}`)).data.eventos[0];assert.equal(kept.enquete.total_votos,1);assert.equal(kept.enquete.minha_opcao,1);assert.equal(kept.inscritos.length,0,'membro não recebe a lista de inscritos');
    assert.equal(f.notices(f.member,'Mudou:%').length,1);assert.equal(f.notices(f.other,'Mudou:%').length,0);
    assert.equal((await f.as(f.owner,path,'PATCH',{acao:'CANCELAR'})).status,200);assert.equal(f.notices(f.member,'Evento cancelado:%').length,1);
    const id=`evento-${made.data.id}`;assert.equal((await f.items(f.member)).find(item=>item.id===id)?.status,'CANCELADO');assert.equal((await f.items(f.other)).some(item=>item.id===id),false);
  }finally{f.db.close();}
});
test('Lembretes: cada pessoa mexe só nos seus, chegam uma vez e nunca revelam item alheio',async()=>{
  const f=await fixture();try{
    assert.equal((await f.call(L)).status,401);
    const mine=await f.as(f.member,A,'POST',personal({titulo:'Dentista',iniciaEm:at(12*60000),terminaEm:at(60*60000)})),secret=await f.as(f.owner,A,'POST',personal({iniciaEm:at(12*60000),terminaEm:at(60*60000)}));
    for(const body of [{id:'usuario-1',minutos:15},{id:`pessoal-${mine.data.id}`,minutos:7},{opcao:'admin',ligado:true},{opcao:'man',ligado:'sim'}])assert.equal((await f.as(f.member,L,'PUT',body)).status,400);
    for(const id of [mine.data.id,secret.data.id])assert.equal((await f.as(f.member,L,'PUT',{id:`pessoal-${id}`,minutos:15})).status,200);
    assert.deepEqual((await f.as(f.member,L)).data.lista.map(item=>item.titulo),['Dentista']);assert.deepEqual((await f.as(f.owner,L)).data.itens,{});
    await f.clock();await f.clock();
    assert.equal(f.notices(f.member,'Dentista em%').length,1);assert.match(f.notices(f.member,'Dentista%')[0].destino_rota,/^\/painel\?view=eventos&item=pessoal-\d+$/);
    assert.equal(f.db.prepare("SELECT COUNT(*) n FROM notificacoes_sistema WHERE usuario_id=? AND (titulo LIKE '%Conversa reservada%' OR mensagem LIKE '%Conversa reservada%')").get(f.member.id).n,0);
  }finally{f.db.close();}
});
test('Reserva de vagas: evento criado sem reserva não oferece vaga',async()=>{
  const f=await fixture();try{
    const start=at(3*day),closed=await f.as(f.owner,E,'POST',event({titulo:'Sem vagas',iniciaEm:start,terminaEm:at(3*day+hour),reservasAbremEm:new Date(Date.parse(start)-60000).toISOString()})),open=await f.as(f.owner,E,'POST',event({titulo:'Com vagas'}));
    assert.equal(closed.status,201);assert.equal(open.status,201);
    const offered=(await f.as(f.member,'/api/pilot/estacionamento/disponibilidade')).data?.eventos?.map(item=>item.titulo)||[];
    assert.equal(offered.includes('Sem vagas'),false);assert.equal(offered.includes('Com vagas'),true);
  }finally{f.db.close();}
});
