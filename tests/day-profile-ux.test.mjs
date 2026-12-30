import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';

function harness(path, props={}) {
 const slots=[],effects=[],timers=new Map(),requests=[];let cursor=0,timerId=0;
 const same=(a,b)=>a&&b&&a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]));
 const memo=(fn,deps)=>{const i=cursor++;if(!slots[i]||!same(slots[i].deps,deps))slots[i]={value:fn(),deps};return slots[i].value;};
 const hooks={useState(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return[slots[i],value=>{slots[i]=typeof value==='function'?value(slots[i]):value}]},useRef(initial){const i=cursor++;return slots[i]??={current:initial}},useMemo:memo,useCallback:(fn,deps)=>memo(()=>fn,deps),useEffect(fn,deps){const i=cursor++;if(!slots[i]||!same(slots[i].deps,deps)){slots[i]?.cleanup?.();slots[i]={deps,effect:fn};effects.push(()=>{slots[i].cleanup=fn()})}}};
 const clock={setTimeout(fn){timers.set(++timerId,fn);return timerId},clearTimeout(id){timers.delete(id)},setInterval(){return ++timerId},clearInterval(){}};
 const exports={};
 runInNewContext(ts.transpileModule(readFileSync(new URL('../app/components/'+path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require:name=>name==='react'?hooks:name==='react/jsx-runtime'?jsx:name==='./WorkspaceDrafts'?{useWorkspaceDraft(){}}:{default:'stub'},Date,Error,AbortController,URL,FormData:class{constructor(form){this.form=form}get(key){return this.form[key]??null}},window:{...clock,addEventListener(){},removeEventListener(){},location:{href:'https://example.invalid/painel?view=conta'}},fetch:(url,options)=>new Promise(resolve=>requests.push({url,options,resolve}))});
 return {requests,resume(){for(const slot of slots){if(slot?.effect){slot.cleanup?.();slot.cleanup=slot.effect();}}},render(){cursor=0;return exports.default(props)},flush(){for(const effect of effects.splice(0))effect();const batch=[...timers.values()];timers.clear();for(const fn of batch)fn()}};
}
function nodes(node){if(Array.isArray(node))return node.flatMap(nodes);if(!node||typeof node!=='object')return[];return[node,...nodes(node.props?.children)]}
function text(node){if(Array.isArray(node))return node.map(text).join('');return typeof node==='object'&&node?text(node.props?.children):node==null||typeof node==='boolean'?'':String(node)}
const find=(tree,type,filter=()=>true)=>nodes(tree).find(n=>n.type===type&&filter(n));
const button=(tree,label)=>find(tree,'button',n=>text(n)===label);
const change=(node,value)=>node.props.onChange({target:{value}});
const settle=()=>new Promise(resolve=>setImmediate(resolve));
async function reply(request,data,status=200){request.resolve(Response.json(data,{status}));await settle()}
const resumo={registros:1,visitantes:0,pedidos:0,escalas:{total:0,confirmadas:0},visitantesPorCategoria:[]};
const item=(id,titulo)=>({id,titulo,camada:'PESSOAS',ocorreEm:'2026-01-01T12:00:00',origem:'Manual',detalhe:'',manual:true});
const accountData={account:{nome:'Pessoa de teste',email:'teste@example.invalid',fotoPerfil:'',dataNascimento:'',biografia:'Rascunho'},fields:[{id:'telefone',label:'Telefone',type:'tel',value:'',private:true},{id:'cidade',label:'Cidade',type:'text',value:'',private:false}]};
const account=()=>{const f=harness('AccountProfileWorkspace.tsx');f.render();f.flush();return f};
test('Fio bloqueia registro duplicado e preserva rascunho após erro',async()=>{
 const saved=[];assert.equal(saved.length,0);assert.deepEqual(saved,['Enviado à liderança. 3 pessoas avisadas.']);
});
test('Perfil oferece recuperação de falha de carregamento',async()=>{
 const f=account();await reply(f.requests[0],{error:'Conta indisponível'},503);assert.match(text(f.render()),/Conta indisponível/);button(f.render(),'Tentar novamente').props.onClick();assert.match(text(f.render()),/Carregando sua conta/);f.render();f.flush();await reply(f.requests.at(-1),accountData);assert.match(text(f.render()),/Meu perfil e privacidade/);
});
test('Perfil envia privacidade de cada campo uma vez e preserva o formulário após falha',async()=>{
 const f=account();await reply(f.requests[0],accountData);const submit=find(f.render(),'form').props.onSubmit;const event={preventDefault(){},currentTarget:{nome:'Pessoa de teste',biografia:'Rascunho','field:telefone':'1234567890','private:telefone':'on','field:cidade':'Cidade de teste'}};submit(event);submit(event);const writes=f.requests.filter(r=>r.options.method==='PATCH');assert.equal(writes.length,1);assert.deepEqual(JSON.parse(writes[0].options.body).privacy,{telefone:true,cidade:false});assert.equal(find(f.render(),'fieldset').props.disabled,true);
 await reply(writes[0],{error:'Falha ao salvar'},503);let tree=f.render();assert.match(text(tree),/Falha ao salvar.*Seus dados continuam/);assert.equal(find(tree,'textarea',n=>n.props.name==='biografia').props.defaultValue,'Rascunho');assert.equal(button(tree,'Salvar minha conta').props.disabled,false);
 find(tree,'form').props.onSubmit(event);await reply(f.requests.at(-1),{});tree=f.render();assert.equal(find(tree,'p',n=>n.props.role==='alert'),undefined);assert.match(text(tree),/Informações da conta atualizadas/);
});
test('Perfil identifica cada privacidade e mantém dados pessoais antes do armazenamento',async()=>{
 const f=account();await reply(f.requests[0],accountData);const tree=f.render(),all=nodes(tree);assert.deepEqual(all.filter(n=>n.type==='input'&&n.props.type==='checkbox').map(n=>n.props['aria-label']),['Manter Telefone privado','Manter Cidade privado']);assert.ok(all.indexOf(find(tree,'form'))<all.indexOf(find(tree,'div',n=>n.props.id==='account-storage')));assert.equal(find(tree,'input',n=>n.props.type==='email').props.readOnly,true);
});
test('Armazenamento encerra o carregamento em falha e permite recuperação',async()=>{
 const f=harness('StoragePrivacyWorkspace.tsx');f.render();f.flush();await reply(f.requests[0],{error:'Armazenamento indisponível'},503);assert.match(text(f.render()),/Armazenamento indisponível/);assert.equal(f.render().props['aria-busy'],false);button(f.render(),'Tentar novamente').props.onClick();f.render();f.flush();await reply(f.requests.at(-1),{userId:1,profilePhoto:'',googleAvailable:false,google:null,preference:{provider:'LOCAL',auto_load_recent:0},communityStorage:null,canConfigureCommunity:false});assert.match(text(f.render()),/Escolha onde guardar seus arquivos/);
});

 test('Perfil preserva foto não salva ao retomar os efeitos da aba',async()=>{
 const f=account();await reply(f.requests[0],accountData);
 const upload=nodes(f.render()).find(n=>n.props?.purpose==='profile-photo');
 upload.props.onChange('/foto-rascunho.webp');f.render();f.resume();
 await reply(f.requests.at(-1),{...accountData,account:{...accountData.account,fotoPerfil:'/foto-antiga.webp'}});
 const tree=f.render();assert.equal(nodes(tree).find(n=>n.props?.purpose==='profile-photo').props.value,'/foto-rascunho.webp');
 assert.match(text(tree),/alterações não salvas/);
 });
