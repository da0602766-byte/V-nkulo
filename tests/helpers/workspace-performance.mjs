import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';

export const settle=()=>new Promise(resolve=>setImmediate(resolve));
export const nodes=node=>Array.isArray(node)?node.flatMap(nodes):node&&typeof node==='object'?[node,...nodes(node.props?.children)]:[];
export const text=node=>Array.isArray(node)?node.map(text).join(''):node&&typeof node==='object'?text(node.props?.children):node==null||typeof node==='boolean'?'':String(node);
export function harness(file,props,revision){
  const read=path=>revision?execFileSync('git',['show',`${revision}:${path}`],{encoding:'utf8',maxBuffer:4e6}):readFileSync(new URL('../../'+path,import.meta.url),'utf8');
  const slots=[],effects=[],requests=[],timers=new Map(),listeners=new Map();let cursor=0,id=0,closed=false,lateUpdates=0;
  const same=(a,b)=>a&&b&&a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]));
  const memo=(fn,deps)=>{const i=cursor++;if(!slots[i]||!same(slots[i].deps,deps))slots[i]={value:fn(),deps};return slots[i].value;};
  const hooks={Fragment:jsx.Fragment,Suspense:'suspense',lazy:()=> 'lazy',useId:()=> 'test',
    useState(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return[slots[i],v=>{if(closed)lateUpdates++;slots[i]=typeof v==='function'?v(slots[i]):v;}];},
    useRef(initial){const i=cursor++;return slots[i]??={current:initial};},useMemo:memo,useCallback:(fn,deps)=>memo(()=>fn,deps),
    useEffect(fn,deps){const i=cursor++;if(!slots[i]||!same(slots[i].deps,deps)){slots[i]?.cleanup?.();slots[i]={deps};effects.push(()=>{slots[i].cleanup=fn();});}}};
  const clock={setTimeout(fn){timers.set(++id,fn);return id;},clearTimeout(i){timers.delete(i);},setInterval(){return ++id;},clearInterval(){},requestAnimationFrame(){return ++id;},cancelAnimationFrame(){}};
  const events={addEventListener(n,fn){if(!listeners.has(n))listeners.set(n,new Set());listeners.get(n).add(fn);},removeEventListener(n,fn){listeners.get(n)?.delete(fn);}};
  const location={origin:'https://test.invalid',search:'',href:'https://test.invalid/painel'};
  const history={state:null,pushState(a,b,u){location.href=String(u);location.search=new URL(u).search;},replaceState(a,b,u){this.pushState(a,b,u);}};
  const document={visibilityState:'visible',documentElement:{dataset:{}},querySelector:()=>null,body:{style:{}},...events};
  const fetch=(url,options)=>new Promise((resolve,reject)=>requests.push({url:String(url),options,resolve,reject}));
  const api=(url)=>new Promise((resolve,reject)=>requests.push({url,api:true,resolve,reject}));
  const context={performance,URL,URLSearchParams,AbortController,Date,Error,console,...clock,document,location,history,fetch,
    FormData:class{constructor(form){this.form=form;}entries(){return Object.entries(this.form.values||{});}get(key){return this.form.values?.[key];}getAll(key){return this.form.values?.[key]||[];}},
    window:{...clock,...events,location,history,matchMedia:()=>({matches:false,...events})}};
  const exports={};
  const compile=path=>ts.transpileModule(read(path),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  const localModules=new Map();
  const require=name=>{
    // The headless harness has no browser layout; visual effects are tested separately.
      if(name.endsWith('/internal-motion'))return {useInternalEntrance:()=>{}};
      if(name==='react')return hooks;if(name==='react/jsx-runtime')return jsx;if(name==='next/dynamic')return {default:()=> 'dynamic'};
    if(name==='react-dom')return {createPortal:node=>node};
    if(name.endsWith('/chat-sounds'))return {CHAT_SOUND_EVENT:'chat-sounds',chatSoundsEnabled:()=>true};
    if(name.endsWith('/device-notification-sync'))return {showUnreadDeviceNotifications:async()=>{}};
    if(name.endsWith('/web-push-client'))return {isWebPushSupported:()=>false};
    if(name.endsWith('/androidNativeBridge'))return {isNativeNotificationBridgeAvailable:()=>false};
    if(name==='./useBrowserStorage')return {useBrowserStorage:()=>[[],()=>{}]};
    if(name.endsWith('/ministry-look')||name.endsWith('/ministry-refresh')||name.endsWith('/ministry-recurrence')||name.endsWith('/schedule-resources')){
      if(!localModules.has(name)){const value={};runInNewContext(compile('app/lib/'+name.split('/').at(-1)+'.ts'),{exports:value});localModules.set(name,value);}return localModules.get(name);
    }
    if(name.endsWith('/directory-search'))return {matchesDirectorySearch:()=>true};
    if(name==='./data')return {api,person:p=>p,category:c=>c};
    if(name==='./Views')return {I:{},Icon:'icon',Header:'header',Pessoas:'people'};
    if(name==='./WorkspaceControls')return {useVisitorPreference:()=>[false,()=>{}]};
    if(name==='./PersonForms')return {PersonForm:'person-form',PersonDetails:'person-details',ContactForm:'contact-form'};
    return {default:name};
  };
  runInNewContext(compile('app/components/'+file+'.tsx'),{...context,exports,require});
  return {requests,location,get lateUpdates(){return lateUpdates;},render(){cursor=0;return exports.default(props);},flush(){effects.splice(0).forEach(fn=>fn());},timers(){const batch=[...timers.values()];timers.clear();batch.forEach(fn=>fn());},event(n){listeners.get(n)?.forEach(fn=>fn({preventDefault(){}}));},close(){closed=true;slots.forEach(slot=>slot?.cleanup?.());},
    async reply(request,body,status=200){request.resolve(request.api?body:Response.json(body,{status}));await settle();}};
}
