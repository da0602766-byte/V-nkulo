import type { getD1 } from "../../db";
import { getCommunitySetup } from "./community-setup";
import type { CommunityCover, CommunityPaletteId } from "./community-theme";
import { getCommunityTheme } from "./community-theme-storage";
import { getEntryRules, listMinistryAsks } from "./entry";
import type { TenantContext } from "./tenant";

type Database = ReturnType<typeof getD1>;
export type TourTeam = { nome: string; categoria: string; certo: boolean };
export type TourData = {
  nome: string; logo: string; paleta: CommunityPaletteId; capa: CommunityCover; boas: string; dono: { nome: string; foto: string } | null;
  nivel: number; equipes: TourTeam[]; celula: { nome: string; certo: boolean } | null; encontro: { titulo: string; inicio: string } | null; foto: string; areas: string[];
};

/** Enquanto a assinante ainda constrói pela primeira vez, a apresentação espera. */
export async function tourReady(db: Database, communityId: number) {
  const setup = await getCommunitySetup(db, communityId);
  return !setup || setup.refazer || setup.adiado;
}

/** O que a apresentação mostra: a comunidade como ela é e o lugar desta pessoa nela. */
export async function loadTour(db: Database, context: TenantContext, user: { id: number; foto_perfil?: string | null }): Promise<TourData> {
  const id = context.comunidadeId, areas = context.modules as string[];
  const [theme, rules, owner, teams, asks, cell, event] = await Promise.all([
    getCommunityTheme(id), getEntryRules(db, id),
    db.prepare("SELECT u.id, u.nome, u.foto_perfil FROM comunidades c JOIN usuarios u ON u.id = c.proprietario_usuario_id AND u.ativo = 1 WHERE c.id = ?").bind(id).first<{ id: number; nome: string; foto_perfil: string | null }>(),
    areas.includes("ministries") ? db.prepare(`SELECT DISTINCT m.nome, m.categoria FROM ministerios_comunidade m LEFT JOIN ministerio_voluntarios v ON v.ministerio_id = m.id AND v.usuario_id = ?1 AND v.ativo = 1
      WHERE m.comunidade_id = ?2 AND m.status = 'ATIVO' AND (v.id IS NOT NULL OR m.responsavel_usuario_id = ?1) ORDER BY m.nome LIMIT 8`).bind(user.id, id).all<{ nome: string; categoria: string }>().then((result) => result.results) : [],
    areas.includes("ministries") ? listMinistryAsks(db, id, user.id) : [],
    areas.includes("cells") ? db.prepare(`SELECT c.nome, CASE WHEN EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(c.membros) THEN c.membros ELSE '[]' END) m WHERE json_extract(m.value, '$.userId') = ?1) THEN 1 ELSE 0 END AS dentro
      FROM celulas c WHERE c.comunidade_id = ?2 AND c.ativo = 1 AND c.escopo_confirmado = 1 AND (dentro = 1 OR EXISTS (SELECT 1 FROM celula_solicitacoes s WHERE s.celula_id = c.id AND s.usuario_id = ?1 AND s.status = 'PENDENTE')) ORDER BY dentro DESC LIMIT 1`).bind(user.id, id).first<{ nome: string; dentro: number }>() : null,
    areas.includes("events") ? db.prepare("SELECT titulo, inicia_em FROM eventos_comunidade WHERE comunidade_id = ? AND status = 'PUBLICADO' AND julianday(inicia_em) >= julianday('now') ORDER BY julianday(inicia_em) LIMIT 1").bind(id).first<{ titulo: string; inicia_em: string }>() : null,
  ]);
  return {
    nome: context.comunidadeNome, logo: theme.logoUrl || "", paleta: theme.paletteId, capa: theme.cover, boas: rules.boas, dono: owner && Number(owner.id) !== user.id ? { nome: owner.nome, foto: owner.foto_perfil || "" } : null,
    nivel: context.hierarchy?.level || 0, equipes: [...teams.map((team) => ({ ...team, certo: true })), ...asks.filter((ask) => !ask.recusado).map((ask) => ({ nome: ask.ministerio, categoria: ask.categoria, certo: false }))].slice(0, 6),
    celula: cell ? { nome: cell.nome, certo: Boolean(cell.dentro) } : null, encontro: event ? { titulo: event.titulo, inicio: event.inicia_em } : null, foto: user.foto_perfil || "", areas,
  };
}
