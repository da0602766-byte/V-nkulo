import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const MAX_BODY=8*1024*1024;
const omit=new Set(['connection','keep-alive','proxy-authenticate','proxy-authorization','te','trailer','transfer-encoding','upgrade','content-length','cf-connecting-ip','x-vinkulo-proxy-key','x-vinkulo-client-ip','x-forwarded-for','x-forwarded-proto','x-real-ip']);
function same(a,b){
  if(typeof a!=='string'||typeof b!=='string')return false;
  const x=Buffer.from(a),y=Buffer.from(b);
  return x.length===y.length&&timingSafeEqual(x,y);
}
function fail(res,status){if(!res.headersSent){res.writeHead(status,{'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8'});res.end('Solicitação indisponível.');}else res.destroy();}
async function readBody(req,limit){
  let size=0;const chunks=[];
  for await(const chunk of req){
    size+=chunk.length;
    if(size>limit)throw Object.assign(new Error('limit'),{status:413});
    chunks.push(chunk);
  }
  return Buffer.concat(chunks,size);
}
export function createAppServer({worker,env,publicOrigin,proxyKey,assets}) {
  const origin=new URL(publicOrigin);
  if(origin.protocol!=='https:'||origin.pathname!=='/'||origin.search||origin.hash||origin.username||origin.password||typeof proxyKey!=='string'||proxyKey.length<32)throw new Error('Invalid production origin or proxy key');
  const background=new Set();
  const ctx={waitUntil(p){const job=Promise.resolve(p).catch(()=>console.error('Background task failed'));background.add(job);job.finally(()=>background.delete(job));},passThroughOnException(){}};
  const server=createServer({maxHeaderSize:32768,requestTimeout:30000,headersTimeout:15000},async(req,res)=>{
    try{
      if(req.url==='/__health'&&req.method==='GET'){res.writeHead(200,{'Cache-Control':'no-store'});res.end('ok');return;}
      if(!same(req.headers['x-vinkulo-proxy-key'],proxyKey))return fail(res,403);
      const clientIp=req.headers['x-vinkulo-client-ip'];
      if(typeof clientIp!=='string'||!isIP(clientIp)||req.headers.host!==origin.host)return fail(res,403);
      if(!req.url?.startsWith('/')||req.url.startsWith('//'))return fail(res,400);
      const url=new URL(req.url,origin);
      if(url.origin!==origin.origin)return fail(res,400);
      const headers=new Headers();
      for(let i=0;i<req.rawHeaders.length;i+=2){
        const key=req.rawHeaders[i];
        if(!omit.has(key.toLowerCase()))headers.append(key,req.rawHeaders[i+1]);
      }
      headers.set('cf-connecting-ip',clientIp);
      headers.set('x-forwarded-proto','https');
      const length=Number(req.headers['content-length']??0);
      const limit=url.pathname==='/api/storage/copies' ? 20*1024*1024+65536 : MAX_BODY;
      if(!Number.isFinite(length)||length>limit)return fail(res,413);
      const body=['GET','HEAD'].includes(req.method)?undefined:await readBody(req,limit);
      if(body!==undefined)headers.set('content-length',String(body.length));
      const request=new Request(url,{method:req.method,headers,...(body===undefined?{}:{body})});
      let response;
      if(assets&&['GET','HEAD'].includes(req.method)&&!url.pathname.startsWith('/api/'))response=await assets(request);
      if(!response)response=await worker.fetch(request,env,ctx);
      res.statusCode=response.status;
      for(const [name,value] of response.headers){
        if(name==='set-cookie'||omit.has(name))continue;
        res.setHeader(name,value);
      }
      const cookies=response.headers.getSetCookie();
      if(cookies.length)res.setHeader('Set-Cookie',cookies);
      if(req.method==='HEAD'||!response.body){await response.body?.cancel();res.end();return;}
      const source=Readable.fromWeb(response.body);
      // Quem fecha a página antes da resposta deixa a leitura sem dono: sem isto, o tempo esgotado do Drive derruba o servidor.
      source.on('error',()=>{});
      if(res.destroyed){source.destroy();return;}
      await pipeline(source,res);
    }catch(e){if(!res.destroyed)fail(res,e.status===413?413:500);}
  });
  async function scheduled(){
    try{await worker.scheduled?.({scheduledTime:Date.now(),cron:'*/5 * * * *'},env,ctx);}
    catch{console.error('Scheduled task failed');}
    await Promise.allSettled([...background]);
  }
  return {server,scheduled,background};
}
