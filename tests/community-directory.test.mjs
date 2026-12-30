import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';

function moduleAt(path, require, extras={}) {
 const exports={};runInNewContext(ts.transpileModule(readFileSync(new URL('../'+path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require,...extras});return exports;
}
const search=moduleAt('app/lib/directory-search.ts');
const types=moduleAt('app/components/cells/types.ts');
function hooks(){const values=[];let cursor=0;return {reset(){cursor=0},useState(initial){const i=cursor++;if(!(i in values))values[i]=typeof initial==='function'?initial():initial;return[values[i],value=>{values[i]=typeof value==='function'?value(values[i]):value}]}};}
const data=[{id:1,nome:'Esperança',endereco_publico:'São José',lider_nome:'João',rede:'Famílias',dias_reuniao:['QUA'],status:'participo'},{id:2,nome:'Renovação',endereco_publico:'Centro',lider_nome:'Maria',rede:'Jovens',dias_reuniao:['SAB'],status:'aberta'}];
test('Busca encontra bairro e liderança sem exigir acentos ou caixa',()=>{
 assert.equal(search.matchesDirectorySearch(' sao jose ','São José'),true);
 assert.equal(search.matchesDirectorySearch('JOAO',null,'João'),true);
 assert.equal(search.matchesDirectorySearch('  ',null),true);
 assert.equal(search.matchesDirectorySearch('jose','Centro'),false);
});
const settle=()=>new Promise(resolve=>setImmediate(resolve));
