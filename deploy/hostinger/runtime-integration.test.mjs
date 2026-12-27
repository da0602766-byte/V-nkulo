// Integration smoke test only: no production database, secrets or network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { request } from 'node:http';
import { createPilotD1,createPilotUser } from '../../tests/helpers/sqlite-d1.mjs';
import { SqliteD1 } from './sqlite-d1.mjs';
import { createAppServer } from './http-server.mjs';
import { makeAssets } from './static-assets.mjs';
import { fileURLToPath } from 'node:url';

test('compiled Worker serves the landing, login session and static assets through the production bridge',async()=>{
  const {database}=await createPilotD1();
  const secret='isolated-runtime-integration-not-a-production-key';
  const email='owner@compatibility.invalid',cpf='52998224725',password='IsolatedExamplePassword123!';
  const owner=await createPilotUser(database,{nome:'Isolated compatibility test',email,senha:password,memberships:[]});
  database.prepare('INSERT INTO identidades_cpf(usuario_id,cpf_hash,finais) VALUES(?,?,?)').run(owner,createHmac('sha256',secret).update('cpf:v1:'+cpf).digest('hex'),'25');
  const worker=(await import('../../dist/server/index.js')).default;
  const assets=await makeAssets(fileURLToPath(new URL('../../dist/client/',import.meta.url)));
  const env={DB:new SqliteD1(database),AUTH_SECRET:secret,SYSTEM_OWNER_EMAIL:email,SYSTEM_OWNER_LOCKED_BEFORE:'2099-01-01',ASSETS:{fetch:async(req)=>(await assets(req))??new Response('',{status:404})}};
  const key='isolated-proxy-key-123456789012345678901234567890';
  const {server,background}=createAppServer({worker,env,assets,publicOrigin:'https://compatibility.invalid',proxyKey:key});
  // Any attempt at a public external integration during this isolated test fails.
  const previousFetch=globalThis.fetch;
  globalThis.fetch=async()=>{throw new Error('External fetch blocked in isolated test');};
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  function call(path,payload){
    return new Promise((resolve,reject)=>{
      const data=payload?JSON.stringify(payload):null;
      const req=request({hostname:'127.0.0.1',port:server.address().port,path,method:data?'POST':'GET',headers:{Host:'compatibility.invalid','X-Vinkulo-Proxy-Key':key,'X-Vinkulo-Client-IP':'192.0.2.1',...(data?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data),Origin:'https://compatibility.invalid'}:{})}},res=>{
        res.resume();res.on('end',()=>resolve({status:res.statusCode,cookies:res.headers['set-cookie']??[]}));
      });
      req.on('error',reject);req.end(data);
    });
  }
  try{
    assert.equal((await call('/')).status,200);
    const login=await call('/api/auth/proprietario',{cpf,senha:password});
    assert.equal(login.status,200);
    assert.ok(login.cookies.some(s=>s.startsWith('__Host-adote_session=')&&s.includes('Secure')));
    assert.equal((await call('/vinkulo-logo.png')).status,200);
  }finally{await new Promise(r=>server.close(r));await Promise.allSettled([...background]);globalThis.fetch=previousFetch;database.close();}
});
