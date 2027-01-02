import type { AppIconName } from "../components/AppIcon";

/** Curiosidade do Vínkulo. Só chega a quem consegue usar o que ela conta. */
export type Tip = { id: string; t: string; b?: string; i: AppIconName; /** Área que o botão abre. */ area?: string; event?: string; needs?: string; owner?: true };
const TIPS: readonly Tip[] = [
  { id: "favoritas", t: "Segure uma aba do menu e ela vai para as suas favoritas", i: "star", b: "Organizar menu", event: "vinkulo:organize-menu" },
  { id: "calendario-fora", t: "O calendário do seu celular também pode aparecer aqui, só para você", i: "cal", area: "eventos", event: "vinkulo:outside-calendar", b: "Trazer calendário" },
  { id: "foto", t: "Toque duas vezes numa foto do mural para ver de pertinho", i: "img" },
  { id: "pedido", t: "Dá para acompanhar cada passo do seu pedido de oração", i: "hands", area: "solicitacoes", b: "Ver pedidos" },
  { id: "agenda", t: "O Calendário também guarda compromissos só seus", i: "cal", area: "eventos", b: "Abrir calendário" },
  { id: "postit", t: "Os post-its do Fio do dia são só seus, ninguém mais lê", i: "note", area: "fio", b: "Criar post-it", event: "vinkulo:new-note" },
  { id: "publico", t: "Dá para publicar só para um ministério ou uma célula", i: "mega", area: "inicio", b: "Publicar", event: "vinkulo:new-publication", needs: "feed.publish" },
  { id: "resposta", t: "Quem foi escalado responde pelo próprio celular", i: "flag", area: "ministerios", b: "Ver escalas", needs: "schedules.manage" },
  { id: "celula", t: "Cada célula pode ter a própria foto de capa", i: "circle3", area: "celulas", b: "Ver células", needs: "cells.manage" },
  { id: "fora", t: "Quem é de fora também pode pedir oração, por link ou QR Code", i: "qr", area: "solicitacoes", b: "Ver pedidos", needs: "requests.manage" },
  { id: "aviso", t: "Você escolhe a cor do aviso que aparece neste cartão", i: "cor", area: "destaque", b: "Escrever aviso", needs: "community.theme.manage" },
  { id: "hierarquia", t: "Você decide o que cada título da hierarquia pode fazer", i: "medalha", area: "hierarquia", b: "Abrir hierarquia", owner: true },
  { id: "cultos", t: "Com o link do YouTube, a comunidade vê quando o culto começa", i: "play", area: "aovivo", b: "Cadastrar cultos", owner: true },
];
/** `areas` são as que a pessoa abre; "destaque", "hierarquia" e "aovivo" são partes da Gestão. */
export function tipOfDay(date: Date, who: { permissions: string[]; areas: string[]; sections: string[]; owner: boolean }) {
  const list = TIPS.filter((tip) => (!tip.needs || who.permissions.includes(tip.needs)) && (!tip.owner || who.owner) && (!tip.area || tip.area === "inicio" || who.areas.includes(tip.area) || who.sections.includes(tip.area)));
  return list[Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000) % list.length];
}
export const allTips = TIPS;
