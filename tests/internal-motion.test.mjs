import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync, existsSync } from 'node:fs';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
const read = path => readFileSync(new URL('../'+path, import.meta.url), 'utf8');
const compile = path => ts.transpileModule(read(path), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
function fixture({reduced=false,saver=false,slow=false,hidden=false,width=390,preference="auto"}={}) {
  const calls=[],listeners=new Map(),windowListeners=new Map(),activeElement={}; const exports={};
  const media={matches:reduced,addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name)};
  const doc={documentElement:{dataset:{dataSaver:String(saver),network:slow?'slow':'fast',vinkuloMotion:preference}},visibilityState:hidden?'hidden':'visible',activeElement};
  function element(opts={}) {
    const values=new Map(); return {opts,animate(){},contains:e=>false,closest:()=>opts.form?{}:null,getBoundingClientRect:()=>({width:160,height:80,bottom:80,top:opts.offscreen?2000:10}),getClientRects:()=>[{}],style:{getPropertyValue:k=>values.get(k)||'',setProperty:(k,v)=>values.set(k,v),removeProperty:k=>values.delete(k)},values};
  }
  const window={addEventListener:(name,fn)=>windowListeners.set(name,fn),removeEventListener:name=>windowListeners.delete(name),matchMedia:()=>media,innerHeight:800,innerWidth:width,getComputedStyle:el=>({transform:el.opts.transform||'none',opacity:'1',position:'static'})};
  function animate(el,frames,options) {const record={el,frames,options,stopped:false};calls.push(record);return {then(fn){record.finish=fn;},cancel(){record.stopped=true;}};}
  const preferences={};vm.runInNewContext(compile('app/lib/motion-preference.ts'),{exports:preferences,document:doc,window});
  vm.runInNewContext(compile('app/lib/internal-motion.ts'),{exports,document:doc,window,require:name=>name==='motion/mini'?{animate}:name==='./motion-preference'?preferences:{useLayoutEffect(){}}});
  const root=elements=>({isConnected:true,getClientRects:()=>[{}],querySelectorAll:()=>elements,querySelector:()=>null});
  return {exports,calls,element,root,media,listeners,windowListeners,doc};
}
test('card entrance animates at most six visible safe surfaces, without delaying navigation',()=>{
 const f=fixture();const surfaces=[f.element({form:true}),f.element({offscreen:true}),f.element({transform:'matrix(1, 0, 0, 1, 2, 2)'}),...Array.from({length:18},()=>f.element())];
 const stop=f.exports.animateInternalEntrance(f.root(surfaces));assert.equal(f.calls.length,6);assert.equal(f.calls[0].el,surfaces[3]);assert.equal(f.calls[0].options.duration,.43);assert.ok(f.calls.at(-1).options.delay<.2);stop();assert.ok(f.calls.every(c=>c.stopped));assert.equal(f.listeners.size,0);assert.equal(f.windowListeners.size,0);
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

test('large desktop screens get a more visible reveal with up to eight cards and bounded stagger',()=>{
 const f=fixture({width:1440});const surfaces=Array.from({length:18},()=>f.element());const stop=f.exports.animateInternalEntrance(f.root(surfaces));assert.equal(f.calls.length,8);assert.equal(f.calls[0].options.duration,.48);assert.equal(f.calls[0].frames.transform[0],'translateY(23px) scale(.92)');assert.ok(f.calls.at(-1).options.delay<.25);stop();
 const reduced=fixture({width:1440,reduced:true});reduced.exports.animateInternalEntrance(reduced.root([reduced.element()]));assert.equal(reduced.calls.length,0);
});
test('desktop equivalents cover sidebar badges, portal panels, menus and keyboard feedback without changing mobile dock',()=>{
 const css=read('app/internal-motion.css');const desktop=css.slice(css.indexOf('@media (min-width:821px)'),css.indexOf('@keyframes vm-rail-in'));
 for(const selector of ['.pilot-sidebar-badge','.pilot-sidebar-toggle','.pilot-user-popover','.pilot-notification-panel','.chat-dock','.secretary-tabs','.event-card-expanded',':focus-within'])assert.ok(desktop.includes(selector),selector);
 assert.doesNotMatch(read('app/lib/internal-motion.ts'),/central-nav > button\[aria-current\]/);assert.match(css,/@media \(max-width:820px\)/);assert.match(css,/\.pilot-mobile-badge/);
 for(const p of ['app/components/PilotNotificationCenter.tsx','app/components/PrivateChatDock.tsx','app/components/visitors/PersonalVisitorApp.tsx'])assert.match(read(p),/data-motion-experience="premium"/);
 assert.match(read('app/components/visitors/PersonalVisitorApp.tsx'),/useInternalEntrance\(motionRoot/);
 assert.match(read('app/components/visitors/VisitorLoading.tsx'),/data-motion-skeleton/);
 const dashboard=read('app/components/PilotDashboard.tsx');assert.match(dashboard,/agendaAlerts > 0 && <b key=\{agendaAlerts\} className="pilot-sidebar-badge"/);assert.match(dashboard,/unreadNotifications\.pedidos > 0 && <b key=\{unreadNotifications\.pedidos\} className="pilot-sidebar-badge"/);
});

test('explicit full preference uses desktop animations even when OS and economy suppress auto',()=>{
 const f=fixture({preference:'full',reduced:true,saver:true,slow:true,width:1905});
 const stop=f.exports.animateInternalEntrance(f.root([f.element()]));assert.equal(f.calls.length,1);assert.equal(f.calls[0].options.duration,.48);
 f.media.matches=true;f.listeners.get('change')();assert.equal(f.calls[0].stopped,false);
 f.doc.documentElement.dataset.vinkuloMotion='reduced';f.windowListeners.get('vinkulo:motion-preference')();assert.equal(f.calls[0].stopped,true);stop();
 const manual=fixture({preference:'reduced'});assert.equal(manual.exports.motionAllowed(),false);
 const hidden=fixture({preference:'full',hidden:true});assert.equal(hidden.exports.motionAllowed(),false);
});
test('the device choice is explicit, bootstrap persisted, and CSS suppression excludes full premium surfaces only',()=>{
 const css=read('app/internal-motion.css'),global=read('app/globals.css');
 assert.match(css,/html:not\(\[data-vinkulo-motion="full"\]\)/);
 assert.match(css,/html\[data-vinkulo-motion="reduced"\]/);
 assert.match(global,/:where\(:not\(html\[data-vinkulo-motion="full"\] :is\(\[data-motion-experience="premium"\]/);
 for(const f of ['app/owner-console.css','app/components/visitors/visitors-page.css','app/components/notification-center.css','app/private-chat.css'])assert.match(read(f),/data-vinkulo-motion="full"/);
 assert.match(read('app/layout.tsx'),/THEME_BOOTSTRAP_SCRIPT \+ MOTION_BOOTSTRAP_SCRIPT/);
 assert.match(read('app/components/PilotDashboard.tsx'),/<MotionActivationNotice \/>/);
 const setting=read('app/components/MotionPreferenceControl.tsx');assert.match(setting,/Ativar animações intensas/);assert.match(setting,/value="reduced"/);
 assert.match(read('app/lib/internal-motion.ts'),/addEventListener\(MOTION_EVENT, preferenceChanged\)/);
});
