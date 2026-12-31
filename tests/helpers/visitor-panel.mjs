import assert from 'node:assert/strict';

/** Segue o endereço antigo de Visitantes até o painel e devolve o que o
 * servidor liberou para a pessoa: a lista da comunidade, a dela ou as duas. */
export async function openVisitors(call,path){
  let response=await call(path),address=path;
  if(response.status===307){
    const target=new URL(response.headers.get('location'),'http://localhost');
    assert.equal(target.pathname,'/painel');assert.equal(target.searchParams.get('view'),'visitantes');
    address=target.pathname+target.search;response=await call(address);
  }
  assert.equal(response.status,200,address);
  const html=await response.text(),flag=name=>new RegExp('\\\\?"visitors\\\\?":\\{[^}]*\\\\?"'+name+'\\\\?":true').test(html);
  assert.match(html,/visitors\\?":\{/,'o painel recebe os acessos de Visitantes');
  return {address,html,shared:flag('shared'),personal:flag('personal'),manager:flag('manager')};
}
