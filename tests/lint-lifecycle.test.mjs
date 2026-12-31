import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';

const compile=file=>ts.transpileModule(readFileSync(new URL('../app/'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const settle=()=>new Promise(resolve=>setImmediate(resolve));

function harness(file,initialProps={},exportName='default'){
  const slots=[],effects=[],requests=[],timers=new Map(),intervals=new Map(),listeners=new Map();
  let cursor=0,timerId=0,props=initialProps,closed=false,lateUpdates=0;
  const same=(a,b)=>a&&b&&a.length===b.length&&a.every((value,i)=>Object.is(value,b[i]));
  const memo=(factory,deps)=>{const i=cursor++;if(!slots[i]||!same(slots[i].deps,deps))slots[i]={value:factory(),deps};return slots[i].value;};
  const hooks={Fragment:jsx.Fragment,Suspense:'suspense',lazy:()=> 'lazy',useId:()=> 'test-dialog',
    useState(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],value=>{if(closed)lateUpdates++;slots[i]=typeof value==='function'?value(slots[i]):value;}];},
    useRef(initial){const i=cursor++;return slots[i]??={current:initial};},useMemo:memo,useCallback:(fn,deps)=>memo(()=>fn,deps),
    useEffect(fn,deps){const i=cursor++;if(!slots[i]||!same(slots[i].deps,deps)){slots[i]?.cleanup?.();slots[i]={deps};effects.push(()=>{slots[i].cleanup=fn();});}}};
  const clock={setTimeout(fn){timers.set(++timerId,fn);return timerId;},clearTimeout(id){timers.delete(id);},setInterval(fn){intervals.set(++timerId,fn);return timerId;},clearInterval(id){intervals.delete(id);}};
  const events={addEventListener(name,fn){let set=listeners.get(name);if(!set)listeners.set(name,set=new Set());set.add(fn);},removeEventListener(name,fn){listeners.get(name)?.delete(fn);}};
  const document={activeElement:null,body:{style:{}},visibilityState:'visible'};
  const location={search:'',href:'https://vinkulo.test/painel/visitantes',origin:'https://vinkulo.test'};
  const api=(url)=>new Promise((resolve,reject)=>requests.push({url,resolve,reject}));
  const views={I:{},Icon:'icon',Dialog:'dialog',Header:'header',Pessoas:'people',fmt:String,btnSec:'secondary',btnPri:'primary'};
  const data={api,answer:String,age:()=>0,person:p=>p,category:c=>c};
  const exports={};
  runInNewContext(compile('components/'+file+'.tsx'),{exports,URL,URLSearchParams,AbortController,Date,Error,...clock,document,location,window:{...clock,...events,location},
    fetch:(url,options)=>new Promise(resolve=>requests.push({url,options,resolve})),
    require(name){
      // The headless harness has no browser layout; visual effects are tested separately.
      if(name.endsWith('/internal-motion'))return {useInternalEntrance:()=>{}};
      if(name==='react')return hooks;if(name==='react/jsx-runtime')return jsx;if(name==='react-dom')return {createPortal:node=>node};
      if(name==='next/navigation')return {usePathname:()=>'/login'};
      if(name==='./data')return data;if(name==='./Views'||name==='./Dialog')return views;
      if(name==='./PersonForms')return {PersonForm:'person-form',PersonDetails:'person-details',ContactForm:'contact-form'};
      if(name==='./WorkspaceControls')return {useVisitorPreference:()=>[false,()=>{}]};
      if(name.endsWith('/visitor-care'))return {visitorIntegrationGaps:()=>[]};
      return {default:name};
    }});
  return {requests,document,location,listeners,get lateUpdates(){return lateUpdates;},render(next=props){props=next;cursor=0;return exports[exportName](props);},
    flush(){for(const fn of effects.splice(0))fn();},timers(){const batch=[...timers.values()];timers.clear();for(const fn of batch)fn();},
    tick(){for(const fn of intervals.values())fn();},event(name,event={}){for(const fn of listeners.get(name)||[])fn(event);},close(){closed=true;slots.forEach(slot=>slot?.cleanup?.());},
    async reply(request,value){request.resolve(value);await settle();}};
}

test('document navigation preserves local paths, query and fragment on the current origin',()=>{
  const exports={},visited=[],origin='https://vinkulo.test';
  runInNewContext(compile('lib/document-navigation.ts'),{exports,URL,Event,window:{dispatchEvent(){},location:{origin,assign:url=>visited.push(url)}}});
  for(const route of ['/painel/visitantes?novo=1','/painel?view=inicio#publicacao-7','/proprietario?tab=editorial','/api/auth/google/start?purpose=drive&returnTo=%2Fpainel']){
    exports.navigateDocument(route);assert.equal(visited.at(-1),origin+route);
  }
  for(const route of ['javascript:alert(1)','https://other.test/painel','//other.test','https://user:pass@vinkulo.test/painel'])assert.throws(()=>exports.navigateDocument(route),/inválido/);
  assert.equal(visited.length,4);
});

test('dialog cleanup closes its original node and restores the original focus',()=>{
  const h=harness('ActionDialog',{title:'Confirmar',children:'Teste',onClose(){}}),calls=[];
  h.document.activeElement={focus:()=>calls.push('focus')};
  const tree=h.render();tree.props.ref.current={showModal:()=>calls.push('open'),close:()=>calls.push('close-original')};h.flush();
  tree.props.ref.current={close:()=>calls.push('close-replacement')};h.close();
  assert.deepEqual(calls,['open','close-original','focus']);
});
