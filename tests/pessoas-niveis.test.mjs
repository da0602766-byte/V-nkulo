import assert from 'node:assert/strict';
import test from 'node:test';
import {roleFixture} from './helpers/role-audit.mjs';
import {HIERARCHY_LEVELS, HIERARCHY_MODELS, hierarchyLevel} from '../app/lib/community-hierarchy.mjs';

const PESSOAS='/api/pilot/pessoas';
async function community(t) {
  const f=await roleFixture();t.after(()=>f.db.close());
  f.db.prepare("INSERT INTO configuracoes(chave,valor,atualizado_por) VALUES('community_hierarchy:1',?,'teste')").run(JSON.stringify({version:1,levels:{...HIERARCHY_MODELS.equilibrado.levels}}));
  const official=(person,titulo)=>{f.db.prepare("INSERT INTO oficiais_comunidade(usuario_comunidade_id,titulo,permissoes) VALUES(?,?,'')").run(person.membership,titulo);return person;};
  const get=async(path,person)=>{const r=await f.call(path,{cookie:person.cookie});return {status:r.status,data:await r.json().catch(()=>null)};};
  return {...f,official,get};
}

test('pessoas: filtro e contagem por nível seguem a mesma regra da hierarquia',async t=>{
  const f=await community(t),pastor=await f.account('PASTOR');
  for(const role of ['MEMBRO','LIDER','ADMIN_COMUNIDADE'])await f.account(role);
  for(const level of HIERARCHY_LEVELS)for(const titulo of level.titles)f.official(await f.account('MEMBRO'),titulo);
  f.official(await f.account('MEMBRO'),'LÍDER');f.official(await f.account('PASTOR'),'DIÁCONO');f.official(await f.account('MEMBRO'),'');
  const rows=f.db.prepare("SELECT uc.id,uc.papel,o.titulo FROM usuario_comunidades uc JOIN usuarios u ON u.id=uc.usuario_id AND u.ativo=1 LEFT JOIN oficiais_comunidade o ON o.usuario_comunidade_id=uc.id WHERE uc.comunidade_id=1 AND uc.status='ATIVO'").all();
  const all=(await f.get(PESSOAS+'?aba=todos',pastor)).data;
  assert.equal(all.counts.niveis.reduce((a,b)=>a+b,0),rows.length);assert.equal(all.counts.membros+all.counts.oficiais,rows.length);
  for(let level=0;level<6;level++) {
    const expected=rows.filter(r=>hierarchyLevel(r.titulo,r.papel)===level).map(r=>r.id).sort((a,b)=>a-b);
    const {status,data}=await f.get(PESSOAS+'?aba=todos&limite=50&nivel='+level,pastor);
    assert.equal(status,200);assert.deepEqual(data.people.map(p=>p.membership_id).sort((a,b)=>a-b),expected,HIERARCHY_LEVELS[level].label);
    assert.equal(data.counts.niveis[level],expected.length);
  }
  for(const nivel of ['6','-1','1 OR 1=1','abc'])assert.equal((await f.get(PESSOAS+'?nivel='+encodeURIComponent(nivel),pastor)).status,400);
});

test('pessoas: quem não vê a lista não descobre quantos há em cada nível nem recebe o convite',async t=>{
  const f=await community(t),member=await f.account('MEMBRO');
  const {data}=await f.get(PESSOAS+'?aba=todos&nivel=4',member);
  assert.deepEqual(data.people,[]);assert.equal(data.counts.niveis,undefined);assert.ok(!data.canInvite);
});

test('pessoas: a ficha de quem saiu da comunidade não abre mais',async t=>{
  const f=await community(t),pastor=await f.account('PASTOR'),person=await f.account('MEMBRO');
  const path=`${PESSOAS}/${person.membership}/ficha`;
  assert.equal((await f.get(path,pastor)).status,200);
  const status=f.db.prepare("SELECT DISTINCT status FROM usuario_comunidades WHERE status<>'ATIVO'").get()?.status||'INATIVO';
  f.db.prepare('UPDATE usuario_comunidades SET status=? WHERE id=?').run(status,person.membership);
  const left=await f.get(path,pastor);assert.equal(left.status,404);assert.doesNotMatch(JSON.stringify(left.data),/@|telefone|endereco/);
});
