import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,readFile,stat,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { initializeFresh } from './bootstrap-fresh.mjs';
import { SqliteD1 } from './sqlite-d1.mjs';
import { createAppServer } from './http-server.mjs';
import { makeAssets } from './static-assets.mjs';
import { fileURLToPath } from 'node:url';
import { request } from 'node:http';

test('fresh install is empty except for the owner and required defaults, refuses overwrite, and permits real owner login',async()=>{
 const root=await mkdtemp(join(tmpdir(),'vinkulo-fresh-'));
 const input={root,name:'Isolated automated test',email:'owner@fresh.invalid',cpf:'52998224725',password:'IsolatedExamplePassword123!',domain:'fresh.invalid'};
 let database,server,background;
 try{
  assert.deepEqual(await initializeFresh(input),{ok:true,mode:'fresh',users:1,communities:0,objectCount:0});
  const envPath=join(root,'producao.env');
  assert.equal((await stat(envPath)).mode&0o777,0o600);
  const settings=Object.fromEntries((await readFile(envPath,'utf8')).trim().split('\n').map(s=>s.split('=')));
  await assert.rejects(initializeFresh(input),{code:'EEXIST'});
  database=new DatabaseSync(join(root,'producao/db.sqlite'));
  assert.equal(database.prepare('SELECT count(*) n FROM usuarios').get().n,1);
  assert.equal(database.prepare('SELECT count(*) n FROM comunidades').get().n,0);
  assert.equal(database.prepare('SELECT count(*) n FROM identidades_cpf').get().n,1);
  assert.equal(database.prepare('PRAGMA foreign_key_check').all().length,0);
  const worker=(await import('../../dist/server/index.js')).default;
  const assets=await makeAssets(fileURLToPath(new URL('../../dist/client/',import.meta.url)));
  ({server,background}=createAppServer({worker,env:{...settings,DB:new SqliteD1(database),ASSETS:{fetch:async(req)=>(await assets(req))??new Response('',{status:404})}},assets,publicOrigin:settings.VINKULO_PUBLIC_ORIGIN,proxyKey:settings.VINKULO_PROXY_KEY}));
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const res=await new Promise((resolve,reject)=>{
   const data=JSON.stringify({cpf:input.cpf,senha:input.password});
   const req=request({hostname:'127.0.0.1',port:server.address().port,path:'/api/auth/proprietario',method:'POST',headers:{Host:input.domain,Origin:settings.VINKULO_PUBLIC_ORIGIN,'X-Vinkulo-Proxy-Key':settings.VINKULO_PROXY_KEY,'X-Vinkulo-Client-IP':'192.0.2.1','Content-Type':'application/json','Content-Length':Buffer.byteLength(data)}},r=>{r.resume();r.on('end',()=>resolve(r));});
   req.on('error',reject);req.end(data);
  });
  assert.equal(res.statusCode,200);
  assert.ok(res.headers['set-cookie']?.some(c=>c.startsWith('__Host-adote_session=')&&c.includes('Secure')));
 }finally{
  if(server)await new Promise(r=>server.close(r));
  if(background)await Promise.allSettled([...background]);
  database?.close();
  await rm(root,{recursive:true,force:true});
 }
});
