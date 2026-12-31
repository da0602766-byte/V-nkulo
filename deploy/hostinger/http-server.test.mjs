import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer } from './http-server.mjs';
test('HTTP bridge denies spoofed proxy, preserves canonical origin, cookies and trusted IP',async()=>{
  const key='test-key-not-production-000000000000000000';
  const {server}=createAppServer({publicOrigin:'https://vinkulo.invalid',proxyKey:key,env:{},worker:{fetch:async(req)=>{
    const h=new Headers();h.append('Set-Cookie','a=1; Secure');h.append('Set-Cookie','b=2; Secure');
    return new Response(JSON.stringify({url:req.url,ip:req.headers.get('cf-connecting-ip'),key:req.headers.get('x-vinkulo-proxy-key')}),{headers:h});
  }}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const local='http://127.0.0.1:'+server.address().port;
  try{
    assert.equal((await fetch(local+'/')).status,403);
    // Node fetch may override Host, so use the native HTTP client for this test.
    const {request}=await import('node:http');
    const received=await new Promise((resolve,reject)=>{
      const r=request(local+'/test',{headers:{Host:'vinkulo.invalid','X-Vinkulo-Proxy-Key':key,'X-Vinkulo-Client-IP':'192.0.2.10','CF-Connecting-IP':'198.51.100.1'}},res=>{
        let body='';res.on('data',c=>body+=c);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:JSON.parse(body)}));});
      r.on('error',reject);r.end();
    });
    assert.equal(received.status,200);
    assert.deepEqual(received.body,{url:'https://vinkulo.invalid/test',ip:'192.0.2.10',key:null});
    assert.deepEqual(received.headers['set-cookie'],['a=1; Secure','b=2; Secure']);
  }finally{await new Promise(resolve=>server.close(resolve));}
});
test('a visitor leaving before a slow file answers never takes the server down',async()=>{
  const key='test-key-not-production-000000000000000000',{request}=await import('node:http');
  let released,fail;const asked=new Promise(resolve=>{released=resolve;});
  const crashes=[],note=(error)=>crashes.push(error);process.on('uncaughtException',note);
  const {server}=createAppServer({publicOrigin:'https://vinkulo.invalid',proxyKey:key,env:{},worker:{fetch:async()=>{
    released();await new Promise(resolve=>setTimeout(resolve,120));
    return new Response(new ReadableStream({start(controller){controller.enqueue(new Uint8Array(4096));fail=()=>controller.error(new DOMException('late','TimeoutError'));}}));
  }}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const headers={Host:'vinkulo.invalid','X-Vinkulo-Proxy-Key':key,'X-Vinkulo-Client-IP':'192.0.2.10'};
  try{
    const early=request('http://127.0.0.1:'+server.address().port+'/media',{headers});early.on('error',()=>{});early.end();
    await asked;early.destroy();
    await new Promise(resolve=>setTimeout(resolve,200));
    try{fail();}catch{/* a leitura já foi encerrada */}
    await new Promise(resolve=>setTimeout(resolve,60));
    assert.deepEqual(crashes,[]);
    const status=await new Promise((resolve,reject)=>{const r=request('http://127.0.0.1:'+server.address().port+'/__health',res=>{res.resume();resolve(res.statusCode);});r.on('error',reject);r.end();});
    assert.equal(status,200);
  }finally{process.off('uncaughtException',note);await new Promise(resolve=>server.close(resolve));}
});
