import { openOutsideLink, readOutsideLink } from "./external-requests";
import { getLiveConfig } from "./live-clock";
import type { LiveService } from "./live-services";
import { getD1 } from "../../db";
import { getPublishedCommunityStory, type CommunityStory } from "./community-story";
import { getCommunityJoinState, getPublicCommunities, getPublicCommunityBySlug, getPublicCommunityCells, getPublicCommunityEvents, type PublicCommunity, type PublicCommunityCell, type PublicCommunityEvent } from "./pilot-data";
import { getPublicPage } from "./public-page";

type Place = Pick<PublicCommunity, "id" | "nome" | "slug" | "descricao" | "cidade" | "horarios" | "logoUrl" | "bannerUrl" | "paletteId" | "cover" | "ponto">;
export type DirectoryCard = Place & { eventos: number; participa: boolean; pedido: string | null };
export type DirectoryEvent = { id: number; titulo: string; iniciaEm: string; slug: string; comunidade: string };
export type DirectoryData = { comunidades: DirectoryCard[]; agenda: DirectoryEvent[] };
export type CommunityPageData = {
  comunidade: Place & { telefone: string }; historia: CommunityStory | null; eventos: PublicCommunityEvent[]; celulas: PublicCommunityCell[];
  estado: { participa: boolean; pedido: string | null; inscrito: number[] }; pessoa: { nome: string; email: string } | null;
  /** Endereço para pedir oração ou visita sem conta, quando a comunidade liberou. */
  pedir: string | null;
  /** Cultos que a comunidade transmite, só quando ela escolheu mostrar aqui. */
  cultos: LiveService[];
};
const place = ({ id, nome, slug, descricao, cidade, horarios, logoUrl, bannerUrl, paletteId, cover, ponto }: PublicCommunity): Place => ({ id, nome, slug, descricao, cidade, horarios, logoUrl, bannerUrl, paletteId, cover, ponto });

/** Comunidades ativas, com o que cada uma tornou público, e a situação de quem está olhando. */
export async function readDirectory(userId: number | null): Promise<DirectoryData> {
  const db = getD1();
  const [communities, events, mine, asked] = await Promise.all([
    getPublicCommunities(),
    db.prepare(`SELECT e.id, e.titulo, e.inicia_em, e.comunidade_id FROM eventos_comunidade e
      JOIN comunidades c ON c.id = e.comunidade_id AND c.status = 'ATIVA'
      WHERE e.publico = 1 AND e.status = 'PUBLICADO' AND julianday(e.inicia_em) >= julianday('now')
      ORDER BY julianday(e.inicia_em), e.id LIMIT 60`).all<{ id: number; titulo: string; inicia_em: string; comunidade_id: number }>().then((result) => result.results).catch(() => []),
    userId ? db.prepare("SELECT comunidade_id FROM usuario_comunidades WHERE usuario_id = ? AND status = 'ATIVO'").bind(userId).all<{ comunidade_id: number }>().then((result) => result.results) : [],
    userId ? db.prepare("SELECT comunidade_id, status FROM solicitacoes_entrada_comunidade WHERE usuario_id = ? AND status = 'PENDENTE'").bind(userId).all<{ comunidade_id: number; status: string }>().then((result) => result.results) : [],
  ]);
  const joined = new Set(mine.map((row) => Number(row.comunidade_id))), waiting = new Map(asked.map((row) => [Number(row.comunidade_id), row.status])), byId = new Map(communities.map((community) => [community.id, community]));
  return {
    comunidades: communities.map((community) => ({ ...place(community), eventos: community.eventosPublicos, participa: joined.has(community.id), pedido: joined.has(community.id) ? null : waiting.get(community.id) || null })),
    // eventosPublicos fica zerado quando a comunidade escolheu não mostrar a agenda.
    agenda: events.filter((event) => byId.get(Number(event.comunidade_id))?.eventosPublicos).slice(0, 6).map((event) => {
      const community = byId.get(Number(event.comunidade_id))!;
      return { id: Number(event.id), titulo: event.titulo, iniciaEm: event.inicia_em, slug: community.slug, comunidade: community.nome };
    }),
  };
}

export async function readCommunityPage(slug: string, user: { id: number; nome: string; email: string } | null): Promise<CommunityPageData | null> {
  const community = await getPublicCommunityBySlug(slug);
  if (!community) return null;
  const shown = await getPublicPage(community.id);
  const [eventos, celulas, state, historia, link, live] = await Promise.all([
    shown.eventos ? getPublicCommunityEvents(community.id) : [],
    shown.celulas ? getPublicCommunityCells(community.id) : [],
    getCommunityJoinState(user?.id || null, community.id),
    getPublishedCommunityStory(community.id),
    readOutsideLink(getD1(), community.id).then((item) => item?.ativo && item.publica ? openOutsideLink(getD1(), item.token) : null).catch(() => null),
    getLiveConfig(getD1(), community.id).catch(() => ({ publica: false, itens: [] as LiveService[] })),
  ]);
  const going = user && eventos.length
    ? (await getD1().prepare("SELECT evento_id FROM confirmacoes_evento WHERE usuario_id = ? AND comunidade_id = ? AND status = 'CONFIRMADO'").bind(user.id, community.id).all<{ evento_id: number }>()).results.map((row) => Number(row.evento_id)) : [];
  return {
    comunidade: { ...place(community), telefone: shown.contato ? shown.telefone : "" }, historia, eventos, celulas,
    estado: { participa: state.isMember, pedido: state.requestStatus, inscrito: going.filter((id) => eventos.some((event) => event.id === id)) },
    pessoa: user ? { nome: user.nome, email: user.email } : null, pedir: link ? `/pedir/${link.link.token}` : null, cultos: live.publica ? live.itens.filter((item) => item.ativo) : [],
  };
}
