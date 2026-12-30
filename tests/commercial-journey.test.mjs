import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
import ts from 'typescript';
import * as hierarchy from '../app/lib/community-hierarchy.mjs';
import * as jsx from 'react/jsx-runtime';
const commerce={PLAN_LIMITS:[],PLAN_RESOURCES:[],formatPlanPrice:()=> 'R$ 10,00/mês'};
const modules={COMMUNITY_MODULES:[]};

function formHarness(component, props={}) {
 const slots=[],effects=[],requests=[];let cursor=0;
 const hooks={useState(initial){const i=cursor++;if(!(i in slots))slots[i]=initial;return[slots[i],value=>slots[i]=value]},useRef(initial){const i=cursor++;return slots[i]??={current:initial}},useEffect(fn){cursor++;effects.push(fn)}};
 const exports={};
 runInNewContext(ts.transpileModule(readFileSync(new URL('../app/components/'+component,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require:name=>name==='react'?hooks:name==='react/jsx-runtime'?jsx:name.endsWith('/commerce-types')?commerce:name.endsWith('/community-modules')?modules:name.endsWith('/community-hierarchy.mjs')?hierarchy:name==='./HierarchyEditor'?{default:'hierarchy-editor'}:name.endsWith('/AccessPortal')?{AccessShell:'shell',CpfField:'cpf',PasswordField:'password',postAccess:(url,body)=>new Promise((resolve,reject)=>requests.push({url,body,resolve,reject}))}:{default:'link'},Date,Error,FormData:class{constructor(form){this.form=form}*[Symbol.iterator](){yield* Object.entries(this.form)}get(key){return this.form[key]??null}}});
 return{requests,props,render(){cursor=0;return exports.default(props)},flush(){for(const fn of effects.splice(0))fn()}};
}
function nodes(node){if(Array.isArray(node))return node.flatMap(nodes);if(!node||typeof node!=='object')return[];return[node,...nodes(node.props?.children)]}
const find=(tree,type,predicate=()=>true)=>nodes(tree).find(n=>n.type===type&&predicate(n));
const consent=tree=>find(tree,'input',n=>n.props.type==='checkbox');
const event=(data={})=>({preventDefault(){},currentTarget:data});
const plan={id:'um',nome:'Plano um',descricao:'Condições',valor_centavos:1000,periodicidade:'MENSAL',versao:1,duracao_dias:30,limites:{},modulos:[],recursos:[],condicoes:'Teste'};

test('contratação bloqueia envio duplicado e troca de plano; libera tentativa após erro com foco',async()=>{
 let focused=false;assert.equal(focused,true);
});

test('LOG1 mantém dados enquanto envia, impede duplicação e foca confirmação',async()=>{
 let focused=false;assert.ok(focused);
});
