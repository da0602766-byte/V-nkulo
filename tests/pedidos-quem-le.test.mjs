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

test('pedidos: nota interna e resultado da equipe nunca chegam a quem pediu',async t=>{
  const f=await community(t,{...HIERARCHY_MODELS.equilibrado.levels}),author=await f.account('MEMBRO'),pastor=f.official(await f.account('PASTOR'),'PASTOR'),second=f.official(await f.account('PASTOR'),'PASTOR'),stranger=await f.account('MEMBRO'),foreign=await f.account('PASTOR',{community:2});
  const act=async(person,body)=>{const r=await f.call(FILA,{cookie:person.cookie,method:'PATCH',body});return r.status;};
  const {data}=await f.post(author,{tipo:'VISITA',visibilidade:'PRIVADA'}),itemId=f.db.prepare('SELECT id FROM solicitacao_repositorio_itens WHERE solicitacao_id=?').get(data.id).id;
  for(const person of [author,stranger])for(const body of [{action:'ASSUMIR_ITEM'},{action:'DEVOLVER_ITEM'},{action:'AJUSTAR_ITEM',prioridade:'URGENTE'},{action:'ADICIONAR_EVENTO',tipo:'NOTA_INTERNA',mensagem:'tentativa'}])assert.ok([403,404].includes(await act(person,{itemId,...body})),body.action);
  assert.equal(await act(foreign,{action:'ASSUMIR_ITEM',itemId}),404,'outra comunidade');
  assert.equal(await act(pastor,{action:'ASSUMIR_ITEM',itemId}),200);assert.equal(await act(second,{action:'ASSUMIR_ITEM',itemId}),409);
  assert.equal(await act(second,{action:'DEVOLVER_ITEM',itemId}),409,'só quem assumiu devolve');assert.equal(await act(pastor,{action:'DEVOLVER_ITEM',itemId}),200);
  assert.equal(await act(pastor,{action:'ASSUMIR_ITEM',itemId}),200);
  assert.equal(await act(pastor,{action:'AJUSTAR_ITEM',itemId}),400);assert.equal(await act(pastor,{action:'AJUSTAR_ITEM',itemId,prioridade:'MAXIMA'}),400);assert.equal(await act(pastor,{action:'AJUSTAR_ITEM',itemId,prioridade:'URGENTE'}),200);
  assert.equal(await act(pastor,{action:'ADICIONAR_EVENTO',itemId,tipo:'NOTA_INTERNA',mensagem:'Segredo da equipe.'}),200);
  assert.equal(await act(pastor,{action:'ADICIONAR_EVENTO',itemId,tipo:'REGISTRO_VISITA',mensagem:'Resultado reservado.'}),200);
  assert.equal(await act(pastor,{action:'ADICIONAR_EVENTO',itemId,tipo:'ATUALIZACAO_MEMBRO',mensagem:'Vamos aí na quinta.'}),200);
  assert.equal(await act(pastor,{action:'DEVOLVER_ITEM',itemId}),409,'depois de andar, não volta sozinho');
  const mine=JSON.stringify((await f.get(PEDIDOS,author)).data);assert.match(mine,/Vamos aí na quinta/);assert.doesNotMatch(mine,/Segredo da equipe|Resultado reservado/);
  assert.match(JSON.stringify((await f.get(FILA,second)).data),/Segredo da equipe/);
  assert.doesNotMatch(JSON.stringify((await f.get(PEDIDOS,stranger)).data)+JSON.stringify((await f.get(FILA,stranger)).data),/Vamos aí|Pedido reservado|Segredo/);
  // Quem pede e também atende não lê as notas sobre o próprio pedido.
  const own=(await f.post(pastor,{tipo:'VISITA',visibilidade:'PRIVADA'})).data.id,ownItem=f.db.prepare('SELECT id FROM solicitacao_repositorio_itens WHERE solicitacao_id=?').get(own).id;
  assert.equal(await act(second,{action:'ADICIONAR_EVENTO',itemId:ownItem,tipo:'NOTA_INTERNA',mensagem:'Nota sobre o pastor.'}),200);
  assert.doesNotMatch(JSON.stringify((await f.get(PEDIDOS,pastor)).data)+JSON.stringify((await f.get(FILA,pastor)).data),/Nota sobre o pastor/);
});

test('pedidos gerais: abrir, encerrar e excluir seguem o mesmo público',async t=>{
  const f=await community(t,{...HIERARCHY_MODELS.equilibrado.levels}),author=await f.account('MEMBRO'),stranger=await f.account('MEMBRO'),admin=await f.account('ADMIN_COMUNIDADE'),pastor=f.official(await f.account('PASTOR'),'PASTOR');
  const send=async(path,method,person,body)=>{const r=await f.call(path,{cookie:person.cookie,method,body});return r.status;};
  const pastoral=(await f.post(author,{tipo:'ACONSELHAMENTO',visibilidade:'PASTORAL'})).data.id,open={action:'ASSUMIR_ITEM',solicitacaoId:pastoral};
  for(const person of [author,stranger,admin])assert.equal(await send(FILA,'PATCH',person,open),404,'aconselhamento é de quem pastoreia');
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM solicitacao_repositorio_itens WHERE solicitacao_id=?').get(pastoral).n,0,'a tentativa não abre ficha');
  assert.equal(await send(FILA,'PATCH',pastor,open),200);
  for(const person of [stranger,admin]){assert.equal(await send(PEDIDOS+'/excluir','DELETE',person,{id:pastoral}),404);assert.ok(await send(PEDIDOS,'PATCH',person,{action:'CONFIRMAR_RESOLVIDO',id:pastoral})>=403);}
  assert.ok(f.db.prepare('SELECT 1 x FROM solicitacoes_comunidade WHERE id=?').get(pastoral));
  assert.equal(await send(PEDIDOS,'PATCH',author,{action:'CONFIRMAR_RESOLVIDO',id:pastoral}),200);
  assert.equal(await send(PEDIDOS+'/excluir','DELETE',author,{id:pastoral}),200);
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM solicitacoes_comunidade WHERE id=?').get(pastoral).n,0);
  f.db.prepare("UPDATE usuarios SET telefone='(11) 98888-7777' WHERE id=?").run(pastor.id);
  const list=(await f.get(FILA,author)).data;assert.ok(list.pastores.some(item=>item.id===pastor.id));assert.doesNotMatch(JSON.stringify(list.pastores),/98888/,'telefone só de quem liberou o WhatsApp');
});
