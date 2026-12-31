import {existsSync,readFileSync,statSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';

const app=fileURLToPath(new URL('../../app/',import.meta.url)),nodeRequire=createRequire(import.meta.url),compiled=new Map();
const find=base=>['','.ts','.tsx','.mjs','/index.ts','/index.tsx'].map(end=>base+end).find(file=>existsSync(file)&&statSync(file).isFile());
function compile(file){
  if(!compiled.has(file))compiled.set(file,ts.transpileModule(readFileSync(file,'utf8'),{fileName:file.replace(/\.mjs$/,'.ts'),compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText);
  return compiled.get(file);
}
export const settle=async()=>{for(let i=0;i<12;i++)await new Promise(resolve=>setImmediate(resolve));};
export const nodes=node=>Array.isArray(node)?node.flatMap(nodes):node&&typeof node==='object'?[node,...Object.entries(node.props||{}).flatMap(([name,value])=>name==='children'||value&&typeof value==='object'&&(Array.isArray(value)||value.props)?nodes(value):[])]:[];
export const text=node=>Array.isArray(node)?node.map(text).join(''):node&&typeof node==='object'?text(node.props?.children):node==null||typeof node==='boolean'?'':String(node);

/** Roda telas e estados do app/vk sem navegador: os módulos do projeto são os
 * verdadeiros; só React, rede, relógio e janela são de mentira. `mocks` troca um
 * módulo pelo caminho dentro de app/. */
export function screen({href='https://vinkulo.test/painel?view=visitantes',mocks={}}={}){
  const requests=[],timers=new Map(),intervals=new Map(),listeners=new Map(),session=new Map(),addresses=[],said=[];
  let timerId=0,current=null;
  const same=(a,b)=>a&&b&&a.length===b.length&&a.every((value,i)=>Object.is(value,b[i]));
  const slot=make=>{const i=current.cursor++;return current.slots[i]??=make();};
  const memo=(factory,deps)=>{const box=slot(()=>({}));if(!('value' in box)||!same(box.deps,deps)){box.value=factory();box.deps=deps;}return box.value;};
  const react={Fragment:jsx.Fragment,Suspense:'suspense',StrictMode:'strict',lazy:()=>'lazy',memo:part=>part,createContext:value=>({value,Provider:'provider'}),useContext:context=>context.value,useId:()=>'id',startTransition:run=>run(),
    useState(initial){const owner=current,box=slot(()=>({value:typeof initial==='function'?initial():initial}));return [box.value,box.set??=next=>{const value=typeof next==='function'?next(box.value):next;if(!Object.is(value,box.value)){box.value=value;owner.dirty=true;}}];},
    useRef:initial=>slot(()=>({current:initial})),useMemo:memo,useCallback:(run,deps)=>memo(()=>run,deps),useSyncExternalStore:(subscribe,read)=>{react.useEffect(()=>subscribe(()=>{}),[subscribe]);return read();},
    useEffect(run,deps){const owner=current,box=slot(()=>({}));if(!box.ready||!same(box.deps,deps)){box.ready=true;box.deps=deps;owner.effects.push(()=>{box.stop?.();box.stop=run();});}}};
  react.useLayoutEffect=react.useEffect;react.default=react;
  const location=new URL(href);
  const window={location,innerWidth:390,innerHeight:844,
    history:{state:null,replaceState(state,_,url){this.state=state;location.href=new URL(url,location).href;addresses.push(location.pathname+location.search);},pushState(state,_,url){this.replaceState(state,_,url);}},
    setTimeout(run,wait){timers.set(++timerId,{run,wait});return timerId;},clearTimeout:id=>timers.delete(id),setInterval(run){intervals.set(++timerId,run);return timerId;},clearInterval:id=>intervals.delete(id),
    addEventListener(name,run){if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(run);},removeEventListener:(name,run)=>listeners.get(name)?.delete(run),
    dispatchEvent(event){for(const run of [...listeners.get(event.type)||[]])run(event);return !event.defaultPrevented;},
    matchMedia:()=>({matches:false,addEventListener(){},removeEventListener(){}}),requestAnimationFrame:run=>window.setTimeout(run,16),cancelAnimationFrame:id=>timers.delete(id)};
  const document={visibilityState:'visible',activeElement:null,documentElement:{dataset:{}},body:{style:{}},querySelector:()=>null,addEventListener:window.addEventListener,removeEventListener:window.removeEventListener};
  const store={getItem:key=>session.get(key)??null,setItem:(key,value)=>session.set(key,String(value)),removeItem:key=>session.delete(key)};
  const fetch=(url,options={})=>new Promise((resolve,reject)=>{options.signal?.addEventListener('abort',()=>reject(new DOMException('Cancelado','AbortError')));requests.push({url:String(url),method:options.method||'GET',body:options.body?JSON.parse(options.body):undefined,
    reply:async(value,status=200)=>{resolve(Response.json(value,{status}));await settle();},fail:async()=>{reject(new TypeError('offline'));await settle();}});});
  const globals={window,document,location,fetch,setTimeout:window.setTimeout,clearTimeout:window.clearTimeout,setInterval:window.setInterval,clearInterval:window.clearInterval,requestAnimationFrame:window.requestAnimationFrame,cancelAnimationFrame:window.cancelAnimationFrame,sessionStorage:store,localStorage:store,navigator:{onLine:true,userAgent:'teste'},CustomEvent:class{constructor(type,init){this.type=type;Object.assign(this,init);}preventDefault(){this.defaultPrevented=true;}}};
  const fakes={'vk/say.ts':{say:value=>said.push(value),sayError:cause=>said.push({erro:cause.message})},'vk/sound.ts':{snd(){}},...mocks};
  const cache=new Map();
  function load(file){
    const name=path.relative(app,file).replaceAll('\\','/');
    if(name in fakes)return fakes[name];
    if(cache.has(file))return cache.get(file).exports;
    const unit={exports:{}};cache.set(file,unit);
    const require=request=>{
      if(request==='react')return react;if(request==='react/jsx-runtime')return jsx;if(request==='react-dom')return {createPortal:node=>node};
      if(/\.css$/.test(request))return {};
      if(!request.startsWith('.'))return nodeRequire(request);
      const target=find(path.resolve(path.dirname(file),request));if(!target)throw Error(`${name}: ${request} não existe`);
      return load(target);
    };
    new Function('exports','module','require',...Object.keys(globals),compile(file))(unit.exports,unit,require,...Object.values(globals));
    return unit.exports;
  }
  const open=file=>load(find(path.join(app,file))||assertFile(file));
  /** Monta um componente ou um hook; `render` repete até o estado assentar. */
  function mount(run){
    const self={slots:[],effects:[],cursor:0,dirty:false};
    const flush=()=>{for(const effect of self.effects.splice(0))effect();};
    return {render(...args){let result;for(let i=0;;i++){if(i>30)throw Error('A tela não assenta');self.dirty=false;self.cursor=0;const before=current;current=self;try{result=run(...args);}finally{current=before;}flush();if(!self.dirty)return result;}},
      close(){for(const box of self.slots)box?.stop?.();}};
  }
  return {open,mount,requests,timers,said,session,addresses,location,window,document,
    /** Conclui as esperas pendentes; `max` deixa as mais longas para depois. */
    async wait(max=Infinity){const due=[...timers].filter(([,timer])=>timer.wait<=max);for(const [id,timer] of due){timers.delete(id);timer.run();}await settle();},
    async minute(){for(const run of [...intervals.values()])run();await settle();},
    async focus(){window.dispatchEvent({type:'focus'});await settle();},
    pending:url=>requests.filter(request=>request.url.includes(url)&&!request.done).at(-1)};
}
function assertFile(file){throw Error(`app/${file} não existe`);}
