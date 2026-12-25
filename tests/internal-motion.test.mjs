import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync, existsSync } from 'node:fs';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
const read = path => readFileSync(new URL('../'+path, import.meta.url), 'utf8');
const compile = path => ts.transpileModule(read(path), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
function fixture({reduced=false,saver=false,slow=false,hidden=false}={}) {
  const calls=[],listeners=new Map(), activeElement={}; const exports={};
  const media={matches:reduced,addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name)};
  const doc={documentElement:{dataset:{dataSaver:String(saver),network:slow?'slow':'fast'}},visibilityState:hidden?'hidden':'visible',activeElement};
  function element(opts={}) {
    const values=new Map(); return {opts,animate(){},contains:e=>false,closest:()=>opts.form?{}:null,getBoundingClientRect:()=>({width:160,height:80,bottom:80,top:opts.offscreen?2000:10}),getClientRects:()=>[{}],style:{getPropertyValue:k=>values.get(k)||'',setProperty:(k,v)=>values.set(k,v),removeProperty:k=>values.delete(k)},values};
  }
  const window={matchMedia:()=>media,innerHeight:800,getComputedStyle:el=>({transform:el.opts.transform||'none',opacity:'1',position:'static'})};
  function animate(el,frames,options) {const record={el,frames,options,stopped:false};calls.push(record);return {then(fn){record.finish=fn;},cancel(){record.stopped=true;}};}
  vm.runInNewContext(compile('app/lib/internal-motion.ts'),{exports,document:doc,window,require:name=>name==='motion/mini'?{animate}:{useLayoutEffect(){}}});
  const root=elements=>({isConnected:true,getClientRects:()=>[{}],querySelectorAll:()=>elements,querySelector:()=>null});
  return {exports,calls,element,root,media,listeners};
}
test('card entrance animates at most six visible safe surfaces, without delaying navigation',()=>{
 const f=fixture();const surfaces=[f.element({form:true}),f.element({offscreen:true}),f.element({transform:'matrix(1, 0, 0, 1, 2, 2)'}),...Array.from({length:18},()=>f.element())];
 const stop=f.exports.animateInternalEntrance(f.root(surfaces));assert.equal(f.calls.length,6);assert.equal(f.calls[0].el,surfaces[3]);assert.equal(f.calls[0].options.duration,.43);assert.ok(f.calls.at(-1).options.delay<.2);stop();assert.ok(f.calls.every(c=>c.stopped));assert.equal(f.listeners.size,0);
});
test('reduced motion, data saver, slow connections and hidden pages skip animation',()=>{
 for(const options of [{reduced:true},{saver:true},{slow:true},{hidden:true}]){const f=fixture(options);f.exports.animateInternalEntrance(f.root([f.element()]));assert.equal(f.calls.length,0);}
 const f=fixture();f.exports.animateInternalEntrance({...f.root([f.element()]),getClientRects:()=>[]});assert.equal(f.calls.length,0);
});
test('completed entrance restores styles once while a changed motion preference cancels unfinished effects',()=>{
 const f=fixture();const first=f.element(),second=f.element();const stop=f.exports.animateInternalEntrance(f.root([first,second]));first.values.set('transform','none');f.calls[0].finish();assert.equal(first.values.has('transform'),false);first.values.set('transform','scale(1.1)');f.media.matches=true;f.listeners.get('change')();assert.equal(first.values.get('transform'),'scale(1.1)');assert.equal(f.calls[0].stopped,false);assert.equal(f.calls[1].stopped,true);stop();
});
test('internal skeleton is a status with aria-hidden shapes, no fabricated records',()=>{
 const exports={};vm.runInNewContext(compile('app/components/InternalSkeleton.tsx'),{exports,require:()=>jsx});const node=exports.default({label:'Carregando',variant:'list'});assert.equal(node.props.role,'status');assert.equal(node.props['aria-busy'],'true');assert.equal(node.props['data-vinkulo-content-loading'],'true');assert.equal(node.props.children[1].props['aria-hidden'],'true');assert.equal(node.props.children[0].props.children,'Carregando');
});
test('premium styling is limited to authenticated workspaces; public root fallback is unchanged',()=>{
 const css=read('app/internal-motion.css');assert.match(css,/prefers-reduced-motion:reduce/);assert.match(css,/data-data-saver="true"/);assert.match(css,/data-network="slow"/);assert.match(css,/vm-priority-glow 1\.25s ease-in-out 2/);assert.match(read('app/components/WorkspaceDeck.tsx'),/Activity key=\{view\} mode=\{view === active \? "visible" : "hidden"\}/);for(const p of ['app/components/PilotDashboard.tsx','app/components/OwnerWorkspace.tsx','app/components/visitors/VisitorApp.tsx'])assert.match(read(p),/data-motion-experience="premium"/);assert.doesNotMatch(read('app/page.tsx'),/data-motion-experience/);assert.match(read('app/loading.tsx'),/VinkuloLoading/);
});

test('lazy data gets a second reveal only after its skeleton disappears, with bounded observation and cleanup',()=>{
 const source=read('app/lib/internal-motion.ts');assert.match(source,/if \(!surface\.querySelector\("\[data-motion-skeleton\]"\)/);assert.match(source,/if \(surface\.querySelector\("\[data-motion-skeleton\]"\)\) return/);assert.match(source,/setTimeout\(disposeObserver, 8000\)/);assert.match(source,/cancelAnimationFrame\(readyFrame\); disposeObserver\(\); stop\(\)/);
});

test('protected route redirects remain synchronous; skeletons mount only inside the authenticated workspace',()=>{
 for(const p of ['app/painel/loading.tsx','app/proprietario/loading.tsx'])assert.equal(existsSync(new URL('../'+p,import.meta.url)),false);
});
