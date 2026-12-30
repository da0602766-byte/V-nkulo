import assert from 'node:assert/strict';
import test from 'node:test';
import {roleFixture} from './helpers/role-audit.mjs';
import {HIERARCHY_LEVELS, HIERARCHY_MODELS} from '../app/lib/community-hierarchy.mjs';

const PEDIDOS='/api/pilot/solicitacoes', FILA='/api/pilot/solicitacoes/central';

async function community(t,levels) {
  const f=await roleFixture();t.after(()=>f.db.close());
  if(levels)f.db.prepare("INSERT INTO configuracoes(chave,valor,atualizado_por) VALUES('community_hierarchy:1',?,'teste')").run(JSON.stringify({version:1,levels}));
  const official=(person,titulo,permissoes='')=>{f.db.prepare('INSERT INTO oficiais_comunidade(usuario_comunidade_id,titulo,permissoes) VALUES(?,?,?)').run(person.membership,titulo,permissoes);return person;};
  const get=async(path,person)=>{const r=await f.call(path,{cookie:person.cookie});return {status:r.status,data:await r.json().catch(()=>null)};};
  const post=async(person,body)=>{const r=await f.call(PEDIDOS,{cookie:person.cookie,method:'POST',body:{titulo:'Pedido reservado',descricao:'Texto que só a equipe certa pode ler.',...body}});return {status:r.status,data:await r.json().catch(()=>null)};};
  return {...f,official,get,post};
}

for(const [nome,levels] of [['sem hierarquia salva',null],['modelo equilibrado',HIERARCHY_MODELS.equilibrado.levels],['modelo cuidadoso',HIERARCHY_MODELS.cuidadoso.levels]]) {
  test(`pedidos: "quem vai ver" mostra exatamente quem consegue ler depois (${nome})`,async t=>{
    const f=await community(t,levels && {...levels});
    const author=await f.account('MEMBRO');
    const people=[];
    for(const role of ['MEMBRO','LIDER','PASTOR','ADMIN_COMUNIDADE'])people.push(await f.account(role));
    for(const level of [1,2,3,4,5])people.push(f.official(await f.account(level>=4?'PASTOR':'MEMBRO'),HIERARCHY_LEVELS[level].titles[0]));
    people.push(f.official(await f.account('MEMBRO'),'SECRETÁRIO','requests.manage'));
    people.push(f.official(await f.account('MEMBRO'),'SECRETÁRIO','hq:pas'));
    people.push(f.official(await f.account('MEMBRO'),'SECRETÁRIO','hq:ped'));
    const leader=await f.account('LIDER');people.push(leader);
    const ministry=Number(f.db.prepare("INSERT INTO ministerios_comunidade(comunidade_id,nome,descricao,categoria,status,responsavel_usuario_id,criado_por) VALUES(1,'Intercessão','','PASTORAL','ATIVO',?,?)").run(leader.id,leader.id).lastInsertRowid);
    f.db.prepare("INSERT INTO solicitacao_repositorios(comunidade_id,tipo,nome,status,ministerio_id) VALUES(1,'ORACAO','Orações','ATIVO',?) ON CONFLICT DO UPDATE SET status='ATIVO',ministerio_id=excluded.ministerio_id").run(ministry);
    for(const [tipo,visibilidade] of [['ORACAO','PRIVADA'],['ORACAO','PASTORAL'],['VISITA','PRIVADA'],['VISITA','PASTORAL'],['ACONSELHAMENTO','PASTORAL'],['APOIO','GESTORES']]) {
      const shown=await f.get(`${PEDIDOS}?leitores=${tipo}${visibilidade==='PASTORAL'?'&alcance=PASTORAL':''}`,author);
      assert.equal(shown.status,200);
      const names=new Set(shown.data.leitores.map(p=>Number(p.id)));
      assert.equal(names.has(author.id),false,'a própria pessoa não entra na lista');
      const created=await f.post(author,{tipo,visibilidade});assert.equal(created.status,201,JSON.stringify(created.data));
      for(const person of people) {
        const [list,queue]=[await f.get(PEDIDOS,person),await f.get(FILA,person)];
        const reads=(list.data.solicitacoes||[]).some(i=>i.id===created.data.id)||(queue.data.repositories||[]).some(r=>r.items.some(i=>i.solicitacao_id===created.data.id));
        const row=f.db.prepare('SELECT uc.papel,o.titulo,o.permissoes FROM usuario_comunidades uc LEFT JOIN oficiais_comunidade o ON o.usuario_comunidade_id=uc.id WHERE uc.id=?').get(person.membership);
        assert.equal(names.has(person.id),reads,`${tipo}/${visibilidade}: ${JSON.stringify(row)} ${person===leader?'(responsável do ministério)':''}`);
      }
    }
  });
}

test('pedidos: a lista de leitores não leva contato e respeita a comunidade',async t=>{
  const f=await community(t,{...HIERARCHY_MODELS.equilibrado.levels});
  const member=await f.account('MEMBRO'),pastor=await f.account('PASTOR');
  f.db.prepare("UPDATE usuarios SET telefone='(11) 98888-7777' WHERE id=?").run(pastor.id);
  const {status,data}=await f.get(`${PEDIDOS}?leitores=ORACAO`,member);
  assert.equal(status,200);
  for(const reader of data.leitores)assert.deepEqual(Object.keys(reader).sort(),['foto','id','nome','titulo']);
  assert.doesNotMatch(JSON.stringify(data),/98888|@/);
  const members=new Set(f.db.prepare("SELECT usuario_id id FROM usuario_comunidades WHERE comunidade_id=1 AND status='ATIVO'").all().map(r=>r.id));
  assert.ok(data.leitores.every(reader=>members.has(reader.id)));
  assert.equal((await f.get(`${PEDIDOS}?leitores=QUALQUER`,member)).status,400);
  assert.ok([401,403].includes((await f.call(`${PEDIDOS}?leitores=ORACAO`)).status));
});

test('pedidos: uma conta não consegue encher os celulares da equipe de avisos',async t=>{
  const f=await community(t,null),member=await f.account('MEMBRO'),other=await f.account('MEMBRO');
  const statuses=[];
  for(let i=0;i<16;i++)statuses.push((await f.post(member,{tipo:'ORACAO',visibilidade:'PRIVADA'})).status);
  assert.deepEqual(statuses.slice(0,15),Array(15).fill(201));assert.equal(statuses[15],429);
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM solicitacoes_comunidade WHERE solicitante_id=?').get(member.id).n,15);
  assert.equal((await f.post(other,{tipo:'ORACAO',visibilidade:'PRIVADA'})).status,201,'o limite é por conta');
});

test('pedidos: "sem responsável" conta só o que está aberto e sem dono',async t=>{
  const f=await community(t,null),member=await f.account('MEMBRO'),pastor=await f.account('PASTOR');
  const ids=[];for(let i=0;i<3;i++)ids.push((await f.post(member,{tipo:'ORACAO',visibilidade:'PRIVADA'})).data.id);
  const metrics=async()=>(await f.get(FILA,pastor)).data.itemsMetrics;
  const before=await metrics();assert.equal(before.unassigned,3);assert.equal(before.open,3);
  const item=f.db.prepare('SELECT id FROM solicitacao_repositorio_itens WHERE solicitacao_id=?').get(ids[0]).id;
  assert.equal((await f.call(FILA,{cookie:pastor.cookie,method:'PATCH',body:{action:'ASSUMIR_ITEM',itemId:item}})).status,200);
  const after=await metrics();assert.equal(after.unassigned,2);assert.equal(after.open,3);
});
