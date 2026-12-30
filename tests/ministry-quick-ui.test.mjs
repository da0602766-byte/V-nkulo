import test from 'node:test';
import assert from 'node:assert/strict';
import {harness,nodes,text,ministrySnapshot} from './helpers/workspace-performance.mjs';

test('o gestor completa a equipe e a terceira data recusada mantém só o restante na revisão',async t=>{
  const h=harness('SecretaryMinisterialWorkspace',{communityName:'Teste',preferenceKey:'1:1',permissions:[]});
  t.after(()=>h.close());
  const voluntarios=['Ana','Bruna','Carlos','Davi'].map((nome,i)=>({
    id:i+1,usuario_id:i+1,nome,funcao:'Vocal',papel:i===1?'LIDER':'VOLUNTARIO',
    dias_disponiveis:i===2?[]:['DOM','SEG','TER','QUA','QUI','SEX','SAB'],
    periodo_preferido:'FLEXIVEL',limite_escalas:5,escalas_ativas:[2,1,0,4][i]
  }));
  const ministry={id:1,nome:'Louvor',categoria:'LOUVOR',voluntarios,categorias_visitantes:[],can_manage:1,can_schedule:1,
    total_integrantes:4,confirmacoes_pendentes:0,fio_habilitado:1,fio_etapas:['Início']};
  const snapshot={...ministrySnapshot,ministerios:[ministry],equipes:[]};
  h.render();h.flush();
  for(const req of h.requests)await h.reply(req,snapshot);
  h.render();h.flush();h.event('vinkulo:new-schedule');
  h.render();h.flush();h.timers();
  for(const req of h.requests.slice(2))await h.reply(req,snapshot);
  const wizard=()=>nodes(h.render()).find(n=>n.props.sections && n.props.open).props;
  const fields=()=>nodes(wizard().sections);
  const set=(name,value)=>fields().find(n=>n.props.name===name).props.onChange({target:{value}});
  const iniciaEm='2035-01-07T18:00',terminaEm='2035-01-07T19:00';
  set('iniciaEm',iniciaEm);set('terminaEm',terminaEm);
  fields().find(n=>n.type==='select' && text(n).includes('encontros semanais')).props.onChange({target:{value:'3'}});
  fields().find(n=>n.type==='button' && text(n)==='Completar equipe').props.onClick();
  assert.deepEqual(Array.from(wizard().participants, ({id,name,role})=>({id,name,role})),[
    {id:2,name:'Bruna',role:'Vocal'},
    {id:1,name:'Ana',role:'Vocal'},
  ]);
  assert.equal(fields().find(n=>n.props.name==='responsavelUsuarioId').props.value,'2');
  const body={titulo:'Louvor',iniciaEm,terminaEm,responsavelUsuarioId:'2',status:'PUBLICADA'};
  const request=wizard().onSubmit({preventDefault(){},nativeEvent:{submitter:{value:'publish'}},timeStamp:0,currentTarget:{values:body}});
  const dates=[];
  for(let i=0;i<3;i++){
    const req=h.requests.at(-1);
    assert.equal(req.options.method,'POST');
    const payload=JSON.parse(req.options.body);
    assert.equal(payload.status,'PUBLICADA');
    assert.equal(payload.designacoes.length,2);dates.push(payload.iniciaEm);
    await h.reply(req,i===2?{error:'Recusa na terceira data'}:{id:i+1},i===2?409:201);
  }
  for(const req of h.requests.slice(-3)){
    assert.notEqual(req.options.method,'POST');await h.reply(req,snapshot);
  }
  await request;
  assert.equal(new Set(dates).size,3);assert.equal(wizard().count,1);
  assert.equal(new Date(wizard().start).toISOString(),dates[2]);
  assert.match(wizard().error,/2 de 3 confirmadas.*Recusa na terceira data/);
  assert.match(text(wizard().sections[2]),/apenas as datas restantes/);
});
