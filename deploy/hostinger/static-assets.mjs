import { realpath, stat, open } from 'node:fs/promises';
import { constants } from 'node:fs';
import { resolve, sep, extname } from 'node:path';
import { Readable } from 'node:stream';

const mime={'.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.html':'text/html; charset=utf-8','.json':'application/json','.xml':'application/xml','.txt':'text/plain; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.ico':'image/x-icon','.woff':'font/woff','.woff2':'font/woff2','.apk':'application/vnd.android.package-archive','.webmanifest':'application/manifest+json'};
export async function makeAssets(directory){
  const root=await realpath(directory);
  return async(request)=>{
    if(!['GET','HEAD'].includes(request.method))return null;
    let path;
    try{path=decodeURIComponent(new URL(request.url).pathname);}catch{return null;}
    if(path==='/'||path.includes('\\')||path.includes('\0')||path.split('/').some(p=>p.startsWith('.')||p==='_headers'||p==='_redirects'))return null;
    const target=resolve(root,'.'+path);
    if(!target.startsWith(root+sep))return null;
    let actual,info;
    try{actual=await realpath(target);if(!actual.startsWith(root+sep))return null;info=await stat(actual);}catch(e){if(e.code==='ENOENT'||e.code==='ENOTDIR')return null;throw e;}
    if(!info.isFile())return null;
    const headers=new Headers({'Content-Type':mime[extname(actual).toLowerCase()]??'application/octet-stream','X-Content-Type-Options':'nosniff','Cache-Control':path.startsWith('/assets/')?'public, max-age=3600':'no-cache'});
    if(request.method==='HEAD')return new Response(null,{headers});
    const handle=await open(actual,constants.O_RDONLY|constants.O_NOFOLLOW);
    return new Response(Readable.toWeb(handle.createReadStream({autoClose:true})),{headers});
  };
}
