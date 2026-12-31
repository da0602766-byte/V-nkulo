import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
import ts from 'typescript';

function moduleAt(path, require, extras={}) {
 const exports={};runInNewContext(ts.transpileModule(readFileSync(new URL('../'+path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require,...extras});return exports;
}
const search=moduleAt('app/lib/directory-search.ts');
test('Busca encontra bairro e liderança sem exigir acentos ou caixa',()=>{
 assert.equal(search.matchesDirectorySearch(' sao jose ','São José'),true);
 assert.equal(search.matchesDirectorySearch('JOAO',null,'João'),true);
 assert.equal(search.matchesDirectorySearch('  ',null),true);
 assert.equal(search.matchesDirectorySearch('jose','Centro'),false);
});
