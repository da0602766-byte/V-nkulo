import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,rm,stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { initializeFresh } from './bootstrap-fresh.mjs';
import { importCatalog } from './import-real-catalog.mjs';
const now='2026-01-01T00:00:00Z';
const details=role=>({profile_role:role,permissions:'',registration_data:{},theme:'CLARO',church_title:'MEMBRO'});
const example=()=>({format:'vinkulo-real-catalog-v1',
 tenants:[{legacy_d1_id:40,name:'Fixture one',slug:'fixture-one',status:'ATIVA',is_demo:false,created_at:now},{legacy_d1_id:41,name:'Fixture two',slug:'fixture-two',status:'ATIVA',is_demo:false,created_at:now}],
 profiles:[{legacy_d1_id:71,display_name:'Fixture owner',email:'owner@fresh.invalid',active:true,created_at:now,updated_at:now,details:details('ADMIN')},{legacy_d1_id:72,display_name:'Fixture two',email:'two@fresh.invalid',active:true,created_at:now,updated_at:now,details:details('ACOMPANHANTE')},{legacy_d1_id:73,display_name:'Fixture three',email:'three@fresh.invalid',active:true,created_at:now,updated_at:now,details:details('LEITURA')}],
 memberships:[{legacy_user_id:71,legacy_tenant_id:40,role:'ADMIN_COMUNIDADE',status:'ATIVO',created_at:now},{legacy_user_id:72,legacy_tenant_id:41,role:'ADMIN_COMUNIDADE',status:'ATIVO',created_at:now},{legacy_user_id:73,legacy_tenant_id:41,role:'MEMBRO',status:'ATIVO',created_at:now}]});
test('catalog migration validates, creates verified backup, preserves owner, excludes demos and refuses reimport',async()=>{
 const base=await mkdtemp(join(tmpdir(),'catalog-test-'));
 try{
  await initializeFresh({root:base,name:'Fixture owner unchanged',email:'owner@fresh.invalid',cpf:'52998224725',password:'IsolatedFixturePassword12!',domain:'fresh.invalid'});
  const root=join(base,'producao'),raw=example();
  const original=new DatabaseSync(join(root,'db.sqlite'));const owner=original.prepare('SELECT * FROM usuarios').get();original.close();
  const demo=example();demo.tenants[0].is_demo=true;
  await assert.rejects(importCatalog({root,raw:demo}),/INVALID_TENANT/);
  assert.deepEqual(await importCatalog({root,raw}),{ok:true,mode:'check',communities:2,newUsers:2,existingOwner:1,memberships:3,credentialsToRecover:2});
  const result=await importCatalog({root,raw,apply:true});
  assert.equal(result.backupVerified,true);assert.equal((await stat(result.backup)).mode&0o777,0o600);
  const db=new DatabaseSync(join(root,'db.sqlite'),{readOnly:true});
  assert.deepEqual(db.prepare('SELECT * FROM usuarios WHERE id=?').get(owner.id),owner);
  assert.equal(db.prepare('SELECT count(*) n FROM usuarios WHERE senha_hash IS NULL').get().n,2);
  assert.equal(db.prepare('SELECT count(*) n FROM comunidades WHERE ambiente_demo=0 AND feed_publico_habilitado=0').get().n,2);
  assert.equal(db.prepare('SELECT count(*) n FROM usuario_comunidades').get().n,3);
  db.close();
  const prior=new DatabaseSync(result.backup,{readOnly:true});assert.equal(prior.prepare('SELECT count(*) n FROM usuarios').get().n,1);assert.equal(prior.prepare('SELECT count(*) n FROM comunidades').get().n,0);prior.close();
  await assert.rejects(importCatalog({root,raw,apply:true}),/DESTINATION_NOT_EMPTY/);
 }finally{await rm(base,{recursive:true,force:true});}
});
