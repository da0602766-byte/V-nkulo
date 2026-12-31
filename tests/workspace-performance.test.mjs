import test from 'node:test';
import assert from 'node:assert/strict';
import {harness,text} from './helpers/workspace-performance.mjs';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';

test('notification visibility bursts share an in-flight read; mutations invalidate it and late responses are ignored',async()=>{
  const h=harness('PilotNotificationCenter',{});h.render();h.flush();h.timers();
  assert.equal(h.requests.length,1);const old=h.requests[0];
  h.event('visibilitychange');h.event('visibilitychange');assert.equal(h.requests.length,1);
  h.event('adote:refresh-notifications');assert.equal(h.requests.length,2);assert.equal(old.options.signal.aborted,true);
  await h.reply(h.requests[1],{notifications:[]});await h.reply(old,{notifications:[{id:1,title:'Obsoleto',read:false,category:'sistema'}]});
  assert.doesNotMatch(text(h.render()),/Obsoleto/);h.event('visibilitychange');const pending=h.requests.at(-1);h.close();await h.reply(pending,{notifications:[]});assert.equal(h.lateUpdates,0);
});

test('workspace preloading downloads code once, obeys data saver and retries failed imports',async()=>{
  const source=readFileSync(new URL('../app/lib/workspace-preload.ts',import.meta.url),'utf8');
  const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const exports={},calls=[],navigator={connection:{saveData:true,effectiveType:'4g'}},document={documentElement:{dataset:{}}};let fail=false;
  runInNewContext(code,{exports,navigator,document,require:name=>{calls.push(name);if(fail)throw Error('Offline');return {};}});
  const flush=()=>new Promise(r=>setImmediate(r));
  exports.preloadWorkspace('ministerios');await flush();assert.equal(calls.length,0);
  navigator.connection.saveData=false;exports.preloadWorkspace('ministerios');exports.preloadWorkspace('ministerios');await flush();assert.equal(calls.length,1);
  document.documentElement.dataset.dataSaver='true';exports.preloadWorkspace('pessoas');await flush();assert.equal(calls.length,1);
  document.documentElement.dataset.dataSaver='false';navigator.connection.effectiveType='2g';exports.preloadWorkspace('pessoas');await flush();assert.equal(calls.length,1);
  navigator.connection.effectiveType='4g';fail=true;exports.preloadWorkspace('pessoas');await flush();fail=false;exports.preloadWorkspace('pessoas');await flush();assert.equal(calls.length,3);
});
