// Compatibility layer for the application's D1 binding. No seeding or migrations.
import { DatabaseSync } from 'node:sqlite';
import { statSync } from 'node:fs';
import { performance } from 'node:perf_hooks';

function value(v) {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  if (ArrayBuffer.isView(v)) return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  if (Array.isArray(v) && v.every(n => Number.isInteger(n) && n >= 0 && n <= 255)) return Uint8Array.from(v);
  if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'bigint') return v;
  throw new TypeError('Unsupported SQLite binding');
}
function resultValue(v) {
  if (v instanceof Uint8Array) return Array.from(v);
  return v;
}
function rowValues(row) {
  return Object.fromEntries(Object.entries(row).map(([k,v]) => [k,resultValue(v)]));
}

export class SqliteD1 {
  constructor(database) { this.database = database; }
  prepare(query) { return new Prepared(this, query); }
  async exec(sql) {
    const start = performance.now();
    this.database.exec(sql);
    return { count: 0, duration: performance.now()-start };
  }
  async batch(statements) {
    // Intentionally no await inside the transaction: concurrent HTTP requests
    // must not be able to interleave on this SQLite connection.
    for (const s of statements) if (!(s instanceof Prepared) || s.owner !== this) throw new TypeError('Foreign statement');
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const out = statements.map(s => s.execute('all'));
      this.database.exec('COMMIT');
      return out;
    } catch (e) {
      this.database.exec('ROLLBACK');
      throw e;
    }
  }
}

class Prepared {
  constructor(owner, query, bindings=[]) {
    this.owner=owner; this.query=query; this.bindings=bindings;
  }
  bind(...args) { return new Prepared(this.owner,this.query,args.map(value)); }
  execute(mode, opt={}) {
    const db=this.owner.database, start=performance.now();
    const s=db.prepare(this.query);
    const before=db.prepare('SELECT total_changes() AS n').get().n;
    const columns=s.columns().map(c=>c.name);
    let results=[], last_row_id=0;
    if(mode==='raw') {
      s.setReturnArrays(true);
      const rows=s.all(...this.bindings).map(row=>row.map(resultValue));
      return opt.columnNames ? [columns,...rows] : rows;
    }
    if(mode==='first') {
      const row=s.get(...this.bindings);
      if(!row) return null;
      if(opt.column!==undefined) {
        if(!Object.hasOwn(row,opt.column)) throw new Error('Column not found');
        return resultValue(row[opt.column]);
      }
      return rowValues(row);
    }
    if(columns.length) results=s.all(...this.bindings).map(rowValues);
    else { const r=s.run(...this.bindings); last_row_id=Number(r.lastInsertRowid); }
    const delta=db.prepare('SELECT total_changes() AS n, last_insert_rowid() AS id').get();
    const changes=Number(delta.n-before);
    if(changes && !last_row_id) last_row_id=Number(delta.id);
    return {success:true,results,meta:{duration:performance.now()-start,changes,last_row_id,
      changed_db:changes>0,rows_read:results.length,rows_written:changes,size_after:0}};
  }
  async all() { return this.execute('all'); }
  async run() { return this.execute('run'); }
  async first(column) { return this.execute('first',{column}); }
  async raw(options={}) { return this.execute('raw',options); }
}

export function openExistingDatabase(path, {readOnly=false}={}) {
  const info=statSync(path);
  if(!info.isFile() || info.size===0) throw new Error('Missing or empty database');
  const db=new DatabaseSync(path,{readOnly,enableForeignKeyConstraints:true});
  db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON');
  return db;
}
