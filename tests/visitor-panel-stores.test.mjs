import assert from 'node:assert/strict';
import test from 'node:test';
import {screen,settle,nodes,text} from './helpers/vk-screen.mjs';

const state=(revision=1,over={})=>({provider:'GOOGLE_DRIVE',revision,userId:1,communityId:1,googleAvailable:true,googleConnected:true,googleEmail:null,folderUrl:null,...over});
const doc=(revision=1)=>({format:'vinkulo-personal-visitors',version:1,userId:1,communityId:1,revision,people:[{id:1,nome_completo:'Versão '+revision,ativo:1}],contacts:[],events:[]});
const last=lab=>lab.requests.at(-1);

/** Lista pessoal já aberta a partir do Drive da própria pessoa. */
async function personal(){
  const lab=screen(),{usePersonal}=lab.open('vk/visitors/personal'),hook=lab.mount(usePersonal);
  let args=[1,1,'Pessoa',true,false];
  const view=(...next)=>{if(next.length)args=next;return hook.render(...args);};
  view();await lab.wait(0);
  await last(lab).reply(state());assert.match(last(lab).url,/usuario=1&comunidade=1&dados=1/);
  await last(lab).reply({...state(),document:doc()});
  assert.deepEqual(view().store.people.map(p=>p.nome),['Versão 1']);
  return {lab,hook,view,name:()=>view().store.people[0]?.nome,edit:on=>view(1,1,'Pessoa',true,on)};
}

test('lista pessoal: ao voltar à tela só baixa de novo quando o Drive mudou',async()=>{
  const {lab,name}=await personal(),before=lab.requests.length;
  await lab.focus();assert.equal(lab.requests.length,before+1);
  await last(lab).reply(state());assert.equal(lab.requests.length,before+1,'mesma versão não baixa os dados');
  await lab.focus();await last(lab).reply(state(2));
  assert.equal(lab.requests.length,before+3);assert.match(last(lab).url,/dados=1/);
  await last(lab).reply({...state(2),document:doc(2)});assert.equal(name(),'Versão 2');
});

test('lista pessoal: mudança feita em outro aparelho não passa por cima de um formulário aberto',async()=>{
  const {lab,edit}=await personal();edit(true);
  await lab.focus();await last(lab).reply(state(2));
  let now=edit(true);assert.equal(now.moved,true);assert.equal(now.store.people[0].nome,'Versão 1');
  now=edit(false);assert.equal(now.moved,true);void now.store.reload();await settle();
  await last(lab).reply(state(2));await last(lab).reply({...state(2),document:doc(2)});
  now=edit(false);assert.equal(now.moved,false);assert.equal(now.store.people[0].nome,'Versão 2');
});

test('lista pessoal: resposta atrasada da conta anterior é ignorada e a conferência não se acumula',async()=>{
  const {lab,view}=await personal();
  await lab.focus();const late=last(lab),count=lab.requests.length;
  await lab.focus();await lab.minute();assert.equal(lab.requests.length,count,'uma conferência de cada vez');
  view(2,1,'Outra pessoa',true,false);await lab.wait(0);
  assert.match(last(lab).url,/usuario=2/);
  await late.reply({error:'Sessão encerrada'},403);
  assert.equal(view().store.error,'');
  await last(lab).reply(state(1,{provider:null,userId:2}));
  assert.equal(view().doc,null);assert.deepEqual(view().store.people,[]);
});

test('lista pessoal: falha passageira mantém o que está na tela; acesso encerrado apaga',async()=>{
  const {lab,name,view}=await personal();
  await lab.focus();await last(lab).fail();
  assert.equal(name(),'Versão 1');assert.match(view().store.error,/conexão/);
  await lab.focus();await last(lab).reply({error:'Acesso encerrado'},403);
  assert.equal(name(),undefined);assert.equal(view().storage,null);assert.equal(view().store.ready,false);assert.equal(view().store.error,'Acesso encerrado');
});

test('lista pessoal: fechar a tela descarta respostas que ainda vão chegar',async()=>{
  const lab=screen(),{usePersonal}=lab.open('vk/visitors/personal'),hook=lab.mount(usePersonal),args=[1,1,'Pessoa',true,false];
  hook.render(...args);await lab.wait(0);hook.close();
  await last(lab).reply(state());await last(lab).reply({...state(),document:doc()});
  assert.equal(hook.render(...args).doc,null);
});

const page=(permissions,people=[{id:7,nome_completo:'Ana',ativo:1,telefone:'11999990000'},{id:8,nome_completo:'Beto',ativo:1}])=>({permissions,visitantes:people,celulas:[],categorias:[],responsaveis:[],ministerios:[],campos:[]});
const ALL=['visitors.view','visitors.create','visitors.edit','visitors.deactivate','followups.view','followups.manage'];
async function shared(permissions=ALL){
  const lab=screen(),{useShared}=lab.open('vk/visitors/shared'),hook=lab.mount(useShared),view=()=>hook.render(permissions,'Lista de Clara',true);
  view();await lab.wait(0);await lab.pending('/pagina').reply(page(permissions));
  return {lab,hook,view};
}

test('lista da comunidade: o que se pode fazer acompanha o servidor e o acesso encerrado limpa a tela',async()=>{
  const {lab,view}=await shared();
  assert.equal(view().can.edit,true);assert.equal(view().people.length,2);
  await lab.minute();await last(lab).reply(page(['visitors.view']));
  assert.deepEqual([view().can.edit,view().can.create,view().can.archive,view().can.contact,view().can.history],[false,false,false,false,false]);
  assert.equal(view().people.length,2);
  await lab.minute();await last(lab).reply({error:'Fora do ar'},503);assert.equal(view().people.length,2,'falha passageira não apaga');
  await lab.minute();await last(lab).reply({error:'Sem acesso'},403);
  assert.equal(view().ready,false);assert.deepEqual(view().people,[]);
});

test('lista da comunidade: arquivar espera o desfazer; desfazer não chega ao servidor',async()=>{
  const {lab,view}=await shared(),before=lab.requests.length;
  const undo=await view().change([view().people[0]],'arquivar');
  assert.equal(view().people[0].arquivado,true);undo();
  assert.equal(view().people[0].arquivado,false);await lab.wait();assert.equal(lab.requests.length,before);
  await view().change([view().people[0]],'arquivar');await lab.wait();
  assert.equal(last(lab).method,'DELETE');assert.equal(last(lab).url,'/api/pilot/visitantes/7');
  await last(lab).reply({error:'Sem permissão'},403);
  assert.equal(view().people[0].arquivado,false,'recusa devolve a ficha à lista');assert.ok(lab.said.some(item=>item.erro==='Sem permissão'));
});

test('lista da comunidade: em várias fichas, uma recusa conta o que já foi feito',async()=>{
  const {lab,view}=await shared();
  const work=view().change(view().people,'excluir').then(()=>null,cause=>cause.message);await settle();
  assert.match(last(lab).url,/visitantes\/7\?permanente=1/);await last(lab).reply({ok:true});
  await last(lab).reply({error:'Ficha em uso'},409);await last(lab).reply(page(ALL,[{id:8,nome_completo:'Beto',ativo:1}]));
  assert.equal(await work,'1 de 2 concluídas. Ficha em uso');assert.deepEqual(view().people.map(p=>p.nome),['Beto']);
});

test('Visitantes escolhe a lista certa e nunca troca a pedida por outra',()=>{
  const {chooseList,allows}=screen().open('vk/visitors/model');
  const both={shared:true,personal:true,manager:false},own={shared:false,personal:true,manager:false},boss={shared:true,personal:true,manager:true},none={shared:false,personal:false,manager:false},given={shared:true,personal:false,manager:false};
  const pick=(area,list=null,section=null)=>{const {kind,denied}=chooseList(area,list,section);return denied?'negado:'+kind:kind;};
  assert.equal(pick(both),'personal');assert.equal(pick(boss),'shared');assert.equal(pick(given),'shared');assert.equal(pick(own),'personal');assert.equal(pick(none),'negado:shared');
  assert.equal(pick(own,'compartilhada'),'negado:shared');assert.equal(pick(given,'pessoal'),'negado:personal');assert.equal(pick(both,'compartilhada'),'shared');assert.equal(pick(both,'pessoal','compartilhar'),'shared');
  const can={create:true,edit:false,archive:true,remove:false,contact:false};
  assert.deepEqual(['arquivar','reativar','concluir','excluir'].map(action=>allows(can,action)),[true,false,false,false]);
});

test('perder o acesso com um formulário aberto fecha o formulário, e recuperar não o reabre',async()=>{
  let permissions=ALL;
  const people=[{id:'7',nome:'Ana',arquivado:false,raw:{}}];
  const lab=screen({mocks:{
    'vk/visitors/shared.ts':{useShared:()=>({kind:'shared',name:'Lista',ready:true,people,categories:[],can:{create:permissions.includes('visitors.create'),edit:permissions.includes('visitors.edit'),archive:true,remove:true,contact:permissions.includes('followups.manage'),history:true},drive:'',setDrive(){},reload(){}})},
    'vk/visitors/personal.ts':{usePersonal:()=>({store:{can:{},people:[]},doc:null,moved:false})},
  }});
  const {default:Visitors}=lab.open('vk/visitors/Visitors'),{default:Form}=lab.open('vk/visitors/Form'),{default:List}=lab.open('vk/visitors/List');
  const panel=lab.mount(Visitors),view=()=>panel.render({communityId:1,userId:1,userName:'Clara',permissions,area:{shared:true,personal:false,manager:true,listName:'Lista'}});
  const part=type=>nodes(view()).find(node=>node.type===type);
  part(List).props.onEdit(people[0]);assert.ok(part(Form));
  permissions=['visitors.view'];assert.equal(part(Form),undefined);
  permissions=ALL;assert.equal(part(Form),undefined,'o rascunho antigo não volta');
  part(List).props.onNew();assert.ok(part(Form));permissions=['visitors.view','visitors.edit'];assert.equal(part(Form),undefined);
});

test('histórico de contatos: resposta da pessoa anterior não aparece na ficha atual',async()=>{
  const lab=screen(),record=lab.open('vk/visitors/Record'),calls=[];
  const history=person=>new Promise(resolve=>calls.push({id:person.id,answer:async name=>{resolve({list:[{id:1,tipo:'EMAIL',resultado:name,criado_em:'2026-10-26 10:00:00'}],next:null});await settle();}}));
  const store={history,can:{history:true,contact:true}},panel=lab.mount(record.History),view=id=>text(panel.render({store,person:{id,nome:'Pessoa '+id},onContact(){}}));
  view('1');view('2');assert.deepEqual(calls.map(call=>call.id),['1','2']);
  await calls[0].answer('Conversa da primeira');assert.doesNotMatch(view('2'),/primeira/);
  await calls[1].answer('Conversa da segunda');assert.match(view('2'),/Conversa da segunda/);
  lab.mount(record.History).render({store:{history,can:{history:false}},person:{id:'3'}});assert.equal(calls.length,2,'sem permissão nem consulta');
});

const google=(authorized,config=null)=>({config,google:{authorized,available:true,email:null},communityId:1,userId:9});
async function sheet(search,pending,authorized=true){
  const lab=screen({href:'https://vinkulo.test/painel?view=visitantes'+search}),{Google}=lab.open('vk/visitors/Transfer');
  if(pending)lab.session.set('vinkulo:sheet-setup:1:9',JSON.stringify(pending));
  const panel=lab.mount(Google),view=()=>panel.render({});view();await last(lab).reply(google(authorized));view();
  return {lab,view,posts:()=>lab.requests.filter(request=>request.method==='POST')};
}
test('Google Planilhas: a volta autorizada conecta uma única vez e limpa o endereço',async()=>{
  const {lab,view,posts}=await sheet('&sheetSetup=authorized&google=connected',{url:'https://docs.google.com/spreadsheets/d/abc',at:Date.now()});
  assert.equal(posts().length,1);assert.deepEqual(posts()[0].body,{action:'connect',url:'https://docs.google.com/spreadsheets/d/abc'});
  assert.equal(lab.addresses.at(-1),'/painel?view=visitantes');assert.equal(lab.session.size,0);
  await posts()[0].reply({...google(true,{spreadsheet_id:'abc',habilitada:1,versao:1,versao_sincronizada:1,linhas:4,sincronizado_em:'2026-12-30',ultimo_erro:null})});view();
  assert.equal(posts().length,1);assert.ok(lab.said.some(item=>item.t==='Planilha atualizada'));
});
test('Google Planilhas: recusar, demorar ou autorizar pela metade não envia nenhuma ficha',async()=>{
  const recent={url:'https://docs.google.com/spreadsheets/d/abc',at:Date.now()};
  for(const [search,pending,authorized] of [['&sheetSetup=error&googleErro=Cancelado',recent,true],['&sheetSetup=authorized',{...recent,at:Date.now()-16*60_000},true],['&sheetSetup=authorized',recent,false],['',recent,true]]){
    const {posts}=await sheet(search,pending,authorized);assert.equal(posts().length,0,search);
  }
});
