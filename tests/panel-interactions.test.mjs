import assert from 'node:assert/strict';
import test from 'node:test';
import {screen,settle,nodes,text} from './helpers/vk-screen.mjs';
import {pickShortcuts} from '../app/lib/mobile-shortcuts.ts';

const last=lab=>lab.requests.at(-1);

test('barra do polegar: três atalhos liberados, Criar no meio e Menu no fim',()=>{
  const lab=screen(),{Dock}=lab.open('vk/Frame'),calls=[],area=(id,n)=>({id,t:id,i:'home',n});
  const bar=lab.mount(Dock).render({shortcuts:[area('inicio'),area('solicitacoes',120),area('mensagens')],at:'inicio',go:id=>calls.push(id),onCreate:()=>calls.push('criar'),onMenu:()=>calls.push('menu'),onHold:slot=>calls.push('trocar '+slot),menuCount:2});
  const buttons=nodes(bar).filter(node=>node.type==='button');
  assert.equal(buttons.length,5);assert.equal(buttons[2].props['aria-label'],'Criar');assert.equal(buttons[4].props['aria-label'],'Menu, 2 avisos');
  assert.equal(buttons[0].props['aria-current'],'page');assert.match(text(buttons[1]),/99/);
  buttons.forEach(button=>button.props.onClick());
  let kept=false;buttons[3].props.onContextMenu({preventDefault(){kept=true;}});
  assert.deepEqual(calls,['inicio','solicitacoes','criar','mensagens','menu','trocar 2']);assert.equal(kept,true);
});

test('barra do polegar: a escolha guardada nunca abre área fechada nem repete atalho',()=>{
  const all=['inicio','solicitacoes','mensagens','fio','pessoas'];
  assert.deepEqual(pickShortcuts(null,all),['inicio','solicitacoes','mensagens']);
  assert.deepEqual(pickShortcuts(['pessoas','fio','pessoas','inicio'],all),['pessoas','fio','inicio']);
  assert.deepEqual(pickShortcuts(['pessoas','fio'],['inicio','fio','mensagens']),['fio','inicio','mensagens']);
  assert.deepEqual(pickShortcuts('estragado',['inicio','fio']),['inicio','fio','solicitacoes']);
  for(const saved of [undefined,{},[1,null,{}],['__proto__']])assert.deepEqual(pickShortcuts(saved,all),['inicio','solicitacoes','mensagens']);
});

test('trocar atalho: escolher um que já está na barra troca os dois de lugar',()=>{
  const lab=screen(),{ShortcutSheet}=lab.open('vk/Menus'),saved=[],option=id=>({id,t:id,i:'home'});
  const sheet=lab.mount(ShortcutSheet),view=()=>sheet.render({options:['inicio','fio','mensagens','pessoas'].map(option),current:['inicio','fio','mensagens'],slot:0,save:ids=>saved.push(ids),close(){}});
  const pick=id=>nodes(view()).find(node=>node.props?.role==='radio'&&text(node).endsWith(id)).props.onClick();
  pick('mensagens');pick('pessoas');
  assert.deepEqual(saved,[['mensagens','fio','inicio'],['pessoas','fio','inicio']]);
});

const post={id:10,titulo:'Culto',conteudo:'Bem-vindos',status:'PUBLICADA',visibilidade:'COMUNIDADE',criado_por:2,autor_nome:'Clara',criado_em:'2026-12-30 10:00:00',categoria:'AVISO',reacoes_json:'{"AMEM":2}',minhas_reacoes_json:'[]',links_json:'[]',total_comentarios:0};
test('reação: aparece na hora, não duplica com dois toques e volta atrás quando falha',async()=>{
  const lab=screen(),{default:Post}=lab.open('vk/central/Post'),card=lab.mount(Post);
  const view=()=>card.render({post,now:Date.parse('2026-12-30T12:00:00Z'),communityName:'Vida',userId:1,moderator:false,canChat:false,fresh:false,readOnly:false,onEdit(){},onChanged:async()=>{}});
  const amen=()=>nodes(view()).find(node=>node.type==='button'&&'aria-pressed' in (node.props||{}));
  assert.equal(amen().props['aria-pressed'],false);
  amen().props.onClick({});amen().props.onClick({});
  assert.equal(amen().props['aria-pressed'],true);assert.equal(lab.requests.length,1);
  assert.deepEqual([last(lab).method,last(lab).body],['POST',{tipo:'AMEM'}]);
  await last(lab).reply({error:'Sem conexão'},503);
  assert.equal(amen().props['aria-pressed'],false);assert.equal(lab.said.at(-1).erro,'Sem conexão');
  amen().props.onClick({});await last(lab).reply({contagens:{AMEM:3},minhas:['AMEM']});assert.equal(amen().props['aria-pressed'],true);
  amen().props.onClick({});assert.equal(last(lab).method,'DELETE');await last(lab).reply({contagens:{AMEM:2},minhas:[]});assert.equal(amen().props['aria-pressed'],false);
});

test('botões e a barra de deslizar enviam uma vez só e liberam nova tentativa depois do erro',async()=>{
  const lab=screen(),{Btn,Slide}=lab.open('vk/ui');let runs=0,fail=true,free;
  const work=()=>{runs+=1;return new Promise((resolve,reject)=>{free=()=>fail?reject(new Error('Sem conexão')):resolve();});};
  const button=lab.mount(Btn),press=()=>button.render({run:work,children:'Enviar'}).props.onClick({});
  press();press();press();assert.equal(runs,1);free();await settle();
  assert.equal(lab.said.at(-1).erro,'Sem conexão');fail=false;press();assert.equal(runs,2);free();await lab.wait();

  runs=0;fail=true;const slide=lab.mount(Slide),bar=disabled=>slide.render({onDone:work,children:'Deslize para contratar',disabled});
  const node={clientWidth:300,style:{setProperty(){}},classList:{add(){},remove(){}}},enter={key:'Enter',target:node,currentTarget:node,preventDefault(){}};
  const first=bar(false);first.props.ref.current=node;
  bar(true).props.onKeyDown(enter);await lab.wait();assert.equal(runs,0,'fechada não envia');
  const ready=bar(false);ready.props.onKeyDown(enter);ready.props.onKeyDown(enter);await lab.wait();assert.equal(runs,1);
  free();await settle();fail=false;bar(false).props.onKeyDown(enter);await lab.wait();assert.equal(runs,2);
});

test('pedido de contratação: só envia completo, guarda o que foi escrito e limpa os dados sensíveis no fim',async()=>{
  const lab=screen({href:'https://vinkulo.test/log1'}),{default:Request}=lab.open('vk/signup/Request'),{Field,Consent}=lab.open('vk/signup/parts'),{Slide}=lab.open('vk/ui');
  Object.assign(lab.document,{getElementById:()=>({querySelector:()=>null,querySelectorAll:()=>[],classList:{add(){},remove(){}},scrollIntoView(){},offsetWidth:0})});lab.window.scrollTo=()=>{};
  const form=lab.mount(Request),view=()=>form.render(),find=(type,test=()=>true)=>nodes(view()).find(node=>node.type===type&&test(node));
  const write=(label,value)=>find(Field,node=>node.props.label.startsWith(label)).props.onChange({target:{value}});
  const onward=label=>nodes(view()).find(node=>text(node)===label&&node.props?.onClick).props.onClick();
  onward('Começar');onward('Continuar');assert.ok(find(Field,node=>/^Celular/.test(node.props.label)),'sem nome e telefone não avança');
  write('Nome completo','Maria de Souza');write('Celular','11999990000');onward('Continuar');
  assert.equal(await find(Slide).props.onDone(),false);assert.equal(lab.requests.length,0);
  write('Data','1990-05-10');write('CPF','52998224725');find(Consent).props.go(true);
  let sending=find(Slide).props.onDone();assert.equal(last(lab).url,'/api/public/log1');assert.equal(last(lab).body.aceite,true);
  await last(lab).reply({error:'Muitas tentativas'},429);assert.equal(await sending,false);
  assert.match(find(Field,node=>node.props.label==='CPF').props.value,/529/);
  sending=find(Slide).props.onDone();await last(lab).reply({protocolo:'VK-1'});assert.equal(await sending,true);
  assert.equal(find(Slide),undefined);assert.match(JSON.stringify(nodes(view()).map(text)),/VK-1/);
});

const sheetMock=()=>({'vk/Sheet.tsx':{default:'folha',sheetsOpen:()=>0,closeSheets(){}}});
test('meus contatos: falha ao salvar mantém a folha e o que foi digitado; só o sucesso confirma',async()=>{
  const lab=screen({mocks:sheetMock()}),{ContactSheet}=lab.open('vk/people/Me'),sheet=lab.mount(ContactSheet),saved=[];let closed=0;
  const me={id:1,nome:'Ana',telefone:'1999990000',data_nascimento:'1990-02-03',endereco:'Rua A'};
  const view=()=>sheet.render({me,onSaved:change=>saved.push(change),onClose:()=>closed++}),phone=()=>nodes(view()).find(node=>node.props?.type==='tel');
  assert.equal(view().props.foot.props.disabled,true,'sem mudança não há o que salvar');
  phone().props.onChange({target:{value:'19 98888-7777'}});
  const button=lab.mount(lab.open('vk/ui').Btn),save=()=>button.render(view().props.foot.props).props.onClick({});
  save();save();await settle();
  assert.equal(lab.requests.length,1);assert.deepEqual([last(lab).method,last(lab).body.telefone,last(lab).body.endereco],['PATCH','19 98888-7777','Rua A']);
  await last(lab).reply({error:'Telefone inválido.'},400);await settle();
  assert.equal(lab.said.at(-1).erro,'Telefone inválido.');assert.equal(phone().props.value,'19 98888-7777');assert.deepEqual([saved.length,closed],[0,0]);
  save();await last(lab).reply({updated:true,profile:{telefone:'5519988887777'}});await lab.wait();
  assert.deepEqual(saved,[{telefone:'5519988887777'}]);assert.equal(closed,1);assert.equal(lab.said.at(-1).t,'Contatos atualizados');
});

test('ministérios: a entrada lê só o necessário, a falha guarda a lista e a saída descarta respostas',async()=>{
  const lab=screen(),{useMinistries}=lab.open('vk/ministry/store'),store=lab.mount(useMinistries);
  store.render(0);await lab.wait();
  assert.deepEqual(lab.requests.map(r=>r.url),['/api/pilot/ministerios','/api/pilot/escalas']);
  await lab.requests[0].reply({ministerios:[{id:1,nome:'Louvor'}]});await lab.requests[1].reply({escalas:[]});
  assert.equal(store.render(0).ministries[0].nome,'Louvor');
  store.render(1);await lab.wait();
  const details=lab.pending('/recursos'),teams=lab.pending('/equipes');assert.ok(details&&teams);
  await details.reply({error:'Falha temporária'},503);
  assert.equal(store.render(1).error,'Falha temporária');assert.equal(store.render(1).ministries[0].nome,'Louvor');
  void store.render(1).load(['resources']);await lab.pending('/recursos').reply({checklist:[],bibliotecaItens:[]});
  assert.equal(store.render(1).error,'');assert.deepEqual(store.render(1).checks,[]);
  await teams.reply({equipes:[{id:9}]});assert.equal(store.render(1).teams.length,1);
  assert.deepEqual(store.render(2).teams,[],'as equipes do ministério anterior não aparecem no seguinte');
  store.close();
});

test('pessoas: a resposta de uma busca antiga nunca substitui a atual',async()=>{
  const lab=screen(),{usePeople}=lab.open('vk/people/store'),list=lab.mount(usePeople),person=(id,nome)=>({membership_id:id,id,nome});
  list.render();await lab.wait();await lab.requests[0].reply({me:null,people:[person(1,'Todos')]});
  list.render().setTerm('an');list.render();await lab.wait();const old=last(lab);
  list.render().setTerm('ana');list.render();await lab.wait();
  await last(lab).reply({me:null,people:[person(2,'Ana')]});await old.reply({me:null,people:[person(3,'Antiga')]});
  assert.deepEqual(list.render().people.map(p=>p.nome),['Ana']);list.close();
});

test('folha: abre com o foco nela, fecha com Esc e devolve o foco a quem abriu',()=>{
  const calls=[],lab=screen({mocks:{'vk/layer.ts':{vkLayer:()=>({append(){}})},'lib/internal-motion.ts':{motionAllowed:()=>false}}});
  const {default:Sheet}=lab.open('vk/Sheet'),sheet=lab.mount(props=>{const tree=Sheet(props);for(const node of nodes(tree))if(node.props?.ref&&!node.props.ref.current)node.props.ref.current={focus:()=>calls.push('folha'),querySelectorAll:()=>[],scrollTo(){}};return tree;});
  lab.document.activeElement={isConnected:true,focus:()=>calls.push('quem abriu')};
  const props={t:'Ajuda',children:'texto',onClose:()=>calls.push('fechar')};
  sheet.render(props);assert.equal(lab.document.body.style.overflow,'hidden');
  const esc={type:'keydown',key:'Escape',preventDefault(){},stopPropagation(){}};
  lab.window.dispatchEvent(esc);sheet.render({...props,busy:true});lab.window.dispatchEvent(esc);
  sheet.close();assert.deepEqual(calls,['folha','fechar','quem abriu'],'enquanto envia, Esc não fecha');
  assert.notEqual(lab.document.body.style.overflow,'hidden');
});

const replyAll=async(lab,from,{items=[],status=200}={})=>{for(const request of lab.requests.slice(from)){
  const data=status>=400?{error:'Calendário indisponível'}:/\/fora/.test(request.url)?{calendarios:[],itens:[]}:/tarefas/.test(request.url)?{itens:[],responsaveis:[],usuarioId:1,lidera:false,limitado:false}:/lembretes/.test(request.url)?{itens:{},lista:[],man:true,conf:true,mud:true}:/eventos/.test(request.url)?{eventos:[]}:{itens:items,limitado:false};
  await request.reply(data,status);}await settle();};
const entry=(id,titulo)=>({id:`agenda-${id}`,camada:'PESSOAL',origemId:id,titulo,descricao:'',local:'',iniciaEm:'2026-12-30T15:00:00.000Z',terminaEm:'2026-12-30T16:00:00.000Z',status:'PLANEJADO',visibilidade:'PRIVADO',versao:1});

test('calendário: a falha passageira guarda o que está na tela; o acesso retirado apaga na hora',async()=>{
  const lab=screen(),{useCalendar}=lab.open('vk/calendar/store'),store=lab.mount(useCalendar),view=()=>store.render('2026-12-30',null,false);
  view();await lab.wait();await replyAll(lab,0,{items:[entry(1,'Consulta particular')]});
  assert.deepEqual(Array.from(view().items,item=>item.id),['agenda-1']);
  let from=lab.requests.length;void view().refresh();await replyAll(lab,from,{status:503});
  assert.equal(view().error,'Calendário indisponível');assert.equal(view().items.length,1);
  from=lab.requests.length;void view().refresh();await replyAll(lab,from,{status:403});
  assert.deepEqual([view().items.length,view().all.length,view().ready],[0,0,false]);
  store.close();
});

test('calendário: trocar de mês cancela a leitura anterior e ignora a resposta atrasada',async()=>{
  const lab=screen(),{useCalendar}=lab.open('vk/calendar/store'),store=lab.mount(useCalendar);
  store.render('2026-12-30',null,false);await lab.wait();const old=lab.requests.length;assert.ok(old>=4);
  store.render('2026-06-15',null,false);await lab.wait();
  await replyAll(lab,old,{items:[entry(2,'Junho')]});
  for(const request of lab.requests.slice(0,old))await request.reply({itens:[entry(3,'Dezembro')],eventos:[]});
  assert.deepEqual(Array.from(store.render('2026-06-15',null,false).items,item=>item.id),['agenda-2']);store.close();
});
