export function formatOfficialTitle(title?: string | null) {
  const text = title?.trim() || "";
  const formatted = text === text.toLocaleUpperCase("pt-BR") ? text.toLocaleLowerCase("pt-BR") : text;
  return formatted.charAt(0).toLocaleUpperCase("pt-BR") + formatted.slice(1);
}

export function officialBadge(title?:string|null,official=false){
  if(!official&&!title?.trim())return null;
  const normalized=(title||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();
  const tone=normalized==='ASPIRANTE'?'aspirant':['DIACONO','DIACONISA'].includes(normalized)?'deacon':['PRESBITERO','PRESBITERA'].includes(normalized)?'elder':['PASTOR','PASTORA'].includes(normalized)?'pastor':['BISPO','BISPA'].includes(normalized)?'bishop':'official';
  return {tone,label:title?.trim()?`Oficial da comunidade · ${title.trim()}`:'Oficial da comunidade'};
}
