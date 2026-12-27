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
