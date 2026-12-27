// Local, private R2-compatible storage. Objects are never addressed by raw
// user-controlled filesystem paths. The catalog must be restored separately.
import { randomUUID } from 'node:crypto';
import { constants, createWriteStream, createReadStream, openSync, closeSync, fstatSync } from 'node:fs';
import { open, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { openExistingDatabase } from './sqlite-d1.mjs';

const safeObject=/^[0-9a-f-]{36}$/;
const validKey=key=>{if(typeof key!=='string'||!key.length||Buffer.byteLength(key)>1024) throw new TypeError('Invalid object key');return key;};
const json=value=>JSON.stringify(value??{});
function decodeCursor(cursor){
  if(!cursor) return '';
  if(typeof cursor!=='string'||cursor.length>4096) throw new TypeError('Invalid cursor');
  return Buffer.from(cursor,'base64url').toString('utf8');
}
async function removePrivateFile(path){try{await unlink(path)}catch(e){if(e.code!=='ENOENT')throw e;}}

export class FileR2 {
  constructor(catalog,objectsDirectory) {this.catalog=catalog;this.directory=objectsDirectory;}
  static open(catalogPath,objectsDirectory){
    const catalog=openExistingDatabase(catalogPath);
    try {
      catalog.prepare('SELECT object_key, object_id, size, http_metadata, custom_metadata FROM objects LIMIT 0').all();
      return new FileR2(catalog,objectsDirectory);
    } catch(e){catalog.close();throw e;}
  }
  path(id){if(!safeObject.test(id))throw new Error('Invalid catalog object identifier');return join(this.directory,id);}
  async put(key,value,options={}){
    validKey(key);
    const id=randomUUID(),tmp=join(this.directory,'.tmp-'+id),target=this.path(id);
    const input=value instanceof Blob?Readable.fromWeb(value.stream()):
      value instanceof ReadableStream?Readable.fromWeb(value):
      Readable.from([value instanceof ArrayBuffer?new Uint8Array(value):value]);
    let committed=false, oldId;
    try {
      await pipeline(input,createWriteStream(tmp,{flags:'wx',mode:0o600}));
      const file=await open(tmp,constants.O_RDONLY|constants.O_NOFOLLOW);
      let size;
      try{size=(await file.stat()).size;await file.sync();}finally{await file.close();}
      await rename(tmp,target);
      const directory=await open(this.directory,'r');
      try{await directory.sync();}finally{await directory.close();}
      // No await during catalog updates; serialized within this process.
      this.catalog.exec('BEGIN IMMEDIATE');
      try{
        oldId=this.catalog.prepare('SELECT object_id FROM objects WHERE object_key=?').get(key)?.object_id;
        this.catalog.prepare('INSERT INTO objects(object_key,object_id,size,http_metadata,custom_metadata) VALUES(?,?,?,?,?) ON CONFLICT(object_key) DO UPDATE SET object_id=excluded.object_id,size=excluded.size,http_metadata=excluded.http_metadata,custom_metadata=excluded.custom_metadata').run(key,id,size,json(options.httpMetadata),json(options.customMetadata));
        this.catalog.exec('COMMIT');
        committed=true;
      }catch(e){this.catalog.exec('ROLLBACK');throw e;}
      if(oldId)await removePrivateFile(this.path(oldId));
      return {key,size,httpMetadata:options.httpMetadata??{},customMetadata:options.customMetadata??{}};
    }finally{
      await removePrivateFile(tmp);
      if(!committed)await removePrivateFile(target);
    }
  }
  async get(key){
    const row=this.catalog.prepare('SELECT object_id,size,http_metadata,custom_metadata FROM objects WHERE object_key=?').get(validKey(key));
    if(!row)return null;
    const fd=openSync(this.path(row.object_id),constants.O_RDONLY|constants.O_NOFOLLOW);
    try{
      const info=fstatSync(fd);
      if(!info.isFile()||info.size!==row.size)throw new Error('Object integrity mismatch');
      const httpMetadata=JSON.parse(row.http_metadata),customMetadata=JSON.parse(row.custom_metadata);
      return {key,size:row.size,body:Readable.toWeb(createReadStream(null,{fd,autoClose:true})),httpMetadata,customMetadata};
    }catch(e){closeSync(fd);throw e;}
  }
  async delete(key){
    validKey(key);
    const old=this.catalog.prepare('SELECT object_id FROM objects WHERE object_key=?').get(key);
    this.catalog.prepare('DELETE FROM objects WHERE object_key=?').run(key);
    if(old)await removePrivateFile(this.path(old.object_id));
  }
  async list({cursor,limit=1000}={}){
    if(!Number.isInteger(limit)||limit<1||limit>1000)throw new TypeError('Invalid limit');
    const rows=this.catalog.prepare('SELECT object_key,size,http_metadata,custom_metadata FROM objects WHERE object_key>? ORDER BY object_key LIMIT ?').all(decodeCursor(cursor),limit+1);
    const truncated=rows.length>limit;
    const page=rows.slice(0,limit);
    return {objects:page.map(row=>({key:row.object_key,size:row.size,httpMetadata:JSON.parse(row.http_metadata),customMetadata:JSON.parse(row.custom_metadata)})),truncated,cursor:truncated?Buffer.from(page.at(-1).object_key,'utf8').toString('base64url'):undefined};
  }
}
