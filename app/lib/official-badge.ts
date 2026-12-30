export function formatOfficialTitle(title?: string | null) {
  const text = title?.trim() || "";
  const formatted = text === text.toLocaleUpperCase("pt-BR") ? text.toLocaleLowerCase("pt-BR") : text;
  return formatted.charAt(0).toLocaleUpperCase("pt-BR") + formatted.slice(1);
}

// A posição é o nível da hierarquia; a primeira vale para funções sem nível.
const TONES = ['official','aspirant','deacon','elder','pastor','bishop'] as const;
const METALS = ['','ferro','bronze','prata','ouro','diamante'];

export function officialBadge(title?:string|null,official=false){
  if(!official&&!title?.trim())return null;
  const normalized=(title||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();
  const level=normalized==='ASPIRANTE'?1:['DIACONO','DIACONISA'].includes(normalized)?2:['PRESBITERO','PRESBITERA'].includes(normalized)?3:['PASTOR','PASTORA'].includes(normalized)?4:['BISPO','BISPA'].includes(normalized)?5:0;
  return {tone:TONES[level],level,label:title?.trim()?`${formatOfficialTitle(title)}${level?`, ${METALS[level]}`:' da comunidade'}`:'Oficial da comunidade'};
}
