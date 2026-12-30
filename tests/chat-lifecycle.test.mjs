import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';

const compile = path => ts.transpileModule(readFileSync(new URL(`../${path}`,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
// Uma tela de cada vez: abrir outra conversa desmonta a anterior, como no painel.
function harness() {
  const requests = [], sounds = [], errors = [], listeners = {};
  const document = {visibilityState:'visible',addEventListener(name,fn){(listeners[name]??=new Set()).add(fn);},removeEventListener(name,fn){listeners[name]?.delete(fn);}};
  const fetch = (url,options) => new Promise((resolve,reject)=>requests.push({url,options,resolve,reject,body:options?.body?JSON.parse(options.body):null}));
  const same = (a,b) => a&&b&&a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]));
  function mount(hook,getProps) {
    const slots=[],effects=[],timers=new Map(),intervals=new Map();let cursor=0,timerId=0,alive=true,value;
    const hooks={
      useState(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],next=>{if(alive)slots[i]=typeof next==='function'?next(slots[i]):next;else throw Error('estado depois de sair da tela');}];},
      useRef(initial){const i=cursor++;return slots[i]??={current:initial};},
      useMemo(fn,deps){const i=cursor++;if(!slots[i]||!same(slots[i].deps,deps))slots[i]={value:fn(),deps};return slots[i].value;},
      useCallback(fn,deps){return hooks.useMemo(()=>fn,deps);},
      useEffect(fn,deps){const i=cursor++;if(!slots[i]||!deps||!same(slots[i].deps,deps)){slots[i]?.cleanup?.();slots[i]={deps};effects.push(()=>{slots[i].cleanup=fn();});}},
    };
    const window={setTimeout(fn,ms){timers.set(++timerId,{fn,ms});return timerId;},clearTimeout(id){timers.delete(id);},setInterval(fn,ms){intervals.set(++timerId,{fn,ms});return timerId;},clearInterval(id){intervals.delete(id);}};
    const load=(path,deps)=>{const exports={};runInNewContext(compile(path),{exports,window,document,fetch,Date,Error,Map,Set,Promise,require:name=>{assert.ok(name in deps,name);return deps[name];}});return exports;};
    const api=load('app/vk/api.ts',{});
    const store=load('app/vk/chat/store.ts',{react:hooks,'../api':api,'../say':{sayError:e=>errors.push(e.message)},'../../lib/chat-sounds':{playChatSound:(...a)=>sounds.push(a)},'./model':{asTalk:(id,p)=>({id,participante_id:p.id,participante_nome:p.nome,nao_lidas:0})}});
    const screen={
      render(){cursor=0;value=store[hook](getProps?.());for(const fn of effects.splice(0))fn();for(const[id,t]of timers)if(t.ms===0){timers.delete(id);t.fn();}return value;},
      poll(){for(const t of intervals.values())t.fn();},
      close(){alive=false;slots.forEach(s=>s?.cleanup?.());},
    };
    screen.render();return screen;
  }
  return {requests,sounds,errors,document,mount,visible(state){document.visibilityState=state;for(const fn of listeners.visibilitychange||[])fn();}};
}
const settle=()=>new Promise(r=>setImmediate(()=>setImmediate(r)));
async function reply(request,data,status=200){request.resolve(Response.json(data,{status}));await settle();}
const message=(id,mensagem,mine=true)=>({id,mensagem,remetente_id:mine?7:8,remetente_nome:'x',criado_em:'2026-10-26 12:00:00',entregue_em:null,lida_em:null});
const talk=(h,id,calls={})=>h.mount('useThread',()=>({id,userId:id+100,me:7,onRead:()=>{calls.read=(calls.read||0)+1;},onChange:()=>{calls.change=(calls.change||0)+1;}}));
const asked=(h,id)=>h.requests.filter(r=>r.url.includes(`conversation=${id}&`));
const posts=h=>h.requests.filter(r=>r.options?.method==='POST'), reads=h=>h.requests.filter(r=>r.options?.method==='PATCH'&&!r.body.typing);
const texts=screen=>{const v=screen.render();return [...v.lines,...v.waiting].map(line=>line.mensagem);};
async function ready(h,id,messages=[]){const s=talk(h,id);await reply(asked(h,id).at(-1),{messages});s.render();return s;}

test('resposta atrasada de outra conversa não troca as mensagens atuais',async()=>{
  const h=harness(),ana=talk(h,11);ana.close();const bia=talk(h,22);
  await reply(asked(h,22)[0],{messages:[message(2,'Mensagem de Bia')]});
  await reply(asked(h,11)[0],{messages:[message(1,'Mensagem de Ana')]});
  assert.deepEqual(texts(bia),['Mensagem de Bia']);bia.close();
});
test('envio concluído ou com falha depois de trocar de conversa não aparece na nova',async()=>{
  const h=harness(),ana=await ready(h,11);ana.render().send('Enviada para Ana');ana.render().send('Falha de Ana');await settle();ana.close();
  const bia=await ready(h,22);
  await reply(posts(h)[0],{message:message(8,'Enviada para Ana')});posts(h)[1].reject(Error('Falha antiga de Ana'));await settle();
  assert.deepEqual(texts(bia),[]);assert.deepEqual(h.errors,[]);bia.close();
});
test('busca iniciada antes de um envio não apaga a mensagem confirmada',async()=>{
  const h=harness(),s=await ready(h,11);s.poll();const poll=asked(h,11).at(-1);
  s.render().send('Mensagem confirmada');await settle();
  await reply(posts(h)[0],{message:message(9,'Mensagem confirmada')});await reply(poll,{messages:[]});
  assert.deepEqual(texts(s),['Mensagem confirmada']);s.close();
});
test('rede lenta não acumula buscas da mesma conversa',async()=>{
  const h=harness(),s=await ready(h,11);s.poll();s.poll();s.poll();assert.equal(asked(h,11).length,2);s.close();
});
test('mensagens saem na ordem em que foram escritas, uma de cada vez',async()=>{
  const h=harness(),s=await ready(h,11);s.render().send('primeira');s.render().send('segunda');await settle();
  assert.equal(posts(h).length,1);assert.deepEqual(texts(s),['primeira','segunda']);
  await reply(posts(h)[0],{message:message(1,'primeira')});assert.equal(posts(h)[1].body.message,'segunda');
  await reply(posts(h)[1],{message:message(2,'segunda')});assert.deepEqual(texts(s),['primeira','segunda']);assert.equal(s.render().waiting.length,0);s.close();
});
test('a mensagem mantém a mesma linha do envio à confirmação e às buscas seguintes',async()=>{
  const h=harness(),s=await ready(h,11);s.render().send('oi');const {key}=s.render().waiting[0];await settle();
  await reply(posts(h)[0],{message:message(5,'oi')});assert.equal(s.render().lines[0].key,key);
  s.poll();await reply(asked(h,11).at(-1),{messages:[message(5,'oi')]});assert.equal(s.render().lines[0].key,key);s.close();
});
test('reenviar mensagem com falha mantém o destinatário e remove a pendência',async()=>{
  const h=harness(),s=await ready(h,11);s.render().send('Tentar novamente');await settle();
  await reply(posts(h)[0],{error:'Rede indisponível'},503);
  const line=s.render().waiting[0];assert.equal(line.state,'failed');assert.deepEqual(h.errors,['Rede indisponível']);assert.deepEqual(h.sounds,[]);
  s.render().retry(line);await settle();assert.equal(posts(h)[1].body.targetUserId,111);
  await reply(posts(h)[1],{message:message(11,'Tentar novamente')});
  assert.equal(s.render().waiting.length,0);assert.deepEqual(texts(s),['Tentar novamente']);assert.deepEqual(h.sounds,[['sent',11]]);s.close();
});
test('leitura só é confirmada com a tela à vista e quando há algo por ler',async()=>{
  const h=harness(),s=await ready(h,11,[message(1,'minha')]);assert.equal(reads(h).length,0,'nada por ler');
  h.document.visibilityState='hidden';const before=h.requests.length;s.poll();assert.equal(h.requests.length,before,'escondida não busca');
  h.document.visibilityState='visible';s.poll();h.document.visibilityState='hidden';
  await reply(asked(h,11).at(-1),{messages:[message(1,'minha'),message(2,'dela',false)]});assert.equal(reads(h).length,0,'saiu antes da resposta');
  h.visible('visible');await reply(asked(h,11).at(-1),{messages:[message(1,'minha'),message(2,'dela',false)]});
  assert.equal(reads(h).length,1);assert.equal(reads(h)[0].body.conversationId,11);s.close();
});
test('abrir o histórico é silencioso e só mensagem nova recebida toca',async()=>{
  const h=harness(),s=await ready(h,11,[message(20,'Histórico',false)]);assert.deepEqual(h.sounds,[]);
  s.poll();await reply(asked(h,11).at(-1),{messages:[message(20,'Histórico',false),message(21,'Nova',false)]});
  assert.deepEqual(h.sounds,[['received',21]]);s.close();
});
test('conversa apagada na limpeza da semana é avisada, e queda de rede mantém o que já estava na tela',async()=>{
  const h=harness(),s=await ready(h,11,[message(1,'oi')]);
  s.poll();asked(h,11).at(-1).reject(Error('sem rede'));await settle();assert.deepEqual(texts(s),['oi']);assert.equal(s.render().error,'');
  s.poll();await reply(asked(h,11).at(-1),{error:'Conversa não encontrada.'},404);assert.equal(s.render().gone,true);s.close();
});
test('digitando avisa o servidor no máximo uma vez a cada poucos segundos',async()=>{
  const h=harness(),s=await ready(h,11);for(let i=0;i<8;i++)s.render().tell();
  assert.equal(h.requests.filter(r=>r.body?.typing).length,1);s.close();
});

const list=(talks=[],people=[])=>({people,conversations:talks,currentUserId:7});
test('abrir contato reaproveita a conversa da semana e só cria quando não existe',async()=>{
  const h=harness(),s=h.mount('useInbox');await reply(h.requests[0],list([{id:11,participante_id:111,nao_lidas:0}],[{id:33,nome:'Carla'}]));
  assert.equal(await s.render().talkWith(111),11);assert.equal(posts(h).length,0);
  const opening=s.render().talkWith({id:33,nome:'Carla'});posts(h)[0].reject(Error('Sem conexão'));await assert.rejects(opening,/Sem conexão/);
  const again=s.render().talkWith({id:33,nome:'Carla'});await reply(posts(h)[1],{conversationId:44});
  assert.equal(await again,44);assert.equal(s.render().talks[0].participante_nome,'Carla','aparece na hora');s.close();
});
test('lista: resposta antiga não desfaz a leitura feita agora',async()=>{
  const h=harness(),s=h.mount('useInbox'),talks=[{id:11,participante_id:111,nao_lidas:3}];await reply(h.requests[0],list(talks));
  s.poll();s.render().clear(11);await reply(h.requests[1],list(talks));
  assert.equal(s.render().talks[0].nao_lidas,0);s.close();
});
test('receber mensagens de membros volta atrás quando o servidor recusa',async()=>{
  const h=harness(),s=h.mount('useInbox');await reply(h.requests[0],{...list(),canPauseMembers:true,acceptsMembers:true});
  const saving=s.render().setAccepts(false);assert.equal(s.render().accepts,false);
  await reply(h.requests.at(-1),{error:'Essa escolha é da liderança.'},403);assert.equal(await saving,false);assert.equal(s.render().accepts,true);s.close();
});
