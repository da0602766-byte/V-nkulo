import type { getD1 } from "../../db";
import type { CommunityCover, CommunityPaletteId } from "./community-theme";
import { nameWish, readWish, type WishNames } from "./entry";
import { REFUSED_VISIBLE_DAYS } from "./join-request-retention";
import { getPublicCommunityBySlug } from "./pilot-data";

type Database = ReturnType<typeof getD1>;
export type AskState = "PENDENTE" | "APROVADA" | "RECUSADA";
export type MyEntryAsk = { comunidadeId: number; nome: string; slug: string; cidade: string; logo: string; paleta: CommunityPaletteId; capa: CommunityCover; estado: AskState; pedidoEm: string; respondidoEm: string | null; desejo: WishNames | null };
export type MyCellAsk = { id: number; celula: string; comunidade: string; slug: string; estado: AskState; pedidoEm: string };
export type MyAsks = { entradas: MyEntryAsk[]; celulas: MyCellAsk[] };

/** Tudo o que a própria pessoa pediu e em que pé está. Só lê o que é dela. */
export async function readMyAsks(db: Database, userId: number): Promise<MyAsks> {
  const recent = `datetime('now', '-${REFUSED_VISIBLE_DAYS} days')`;
  const [entries, cells] = await Promise.all([
    db.prepare(`SELECT s.comunidade_id, s.status, s.solicitado_em, s.analisado_em, c.slug, w.valor AS desejo FROM solicitacoes_entrada_comunidade s
      JOIN comunidades c ON c.id = s.comunidade_id AND c.status = 'ATIVA' LEFT JOIN configuracoes w ON w.chave = 'entry_wish:' || s.comunidade_id || ':' || s.usuario_id AND s.status = 'PENDENTE'
      WHERE s.usuario_id = ? AND (s.status = 'PENDENTE' OR (s.status = 'RECUSADA' AND datetime(s.analisado_em) > ${recent}) OR (s.status = 'APROVADA' AND datetime(s.analisado_em) > datetime('now', '-1 day')))
      ORDER BY CASE s.status WHEN 'PENDENTE' THEN 0 ELSE 1 END, s.solicitado_em DESC LIMIT 12`).bind(userId)
      .all<{ comunidade_id: number; status: AskState; solicitado_em: string; analisado_em: string | null; slug: string; desejo: string | null }>(),
    db.prepare(`SELECT s.id, s.status, s.criado_em, c.nome AS celula, co.nome AS comunidade, co.slug FROM celula_solicitacoes s JOIN celulas c ON c.id = s.celula_id JOIN comunidades co ON co.id = s.comunidade_id AND co.status = 'ATIVA'
      WHERE s.usuario_id = ? AND (s.status = 'PENDENTE' OR (s.status IN ('APROVADA', 'RECUSADA') AND datetime(s.atualizado_em) > ${recent})) ORDER BY CASE s.status WHEN 'PENDENTE' THEN 0 ELSE 1 END, s.id DESC LIMIT 12`).bind(userId)
      .all<{ id: number; status: AskState; criado_em: string; celula: string; comunidade: string; slug: string }>(),
  ]);
  const entradas = await Promise.all(entries.results.map(async (row): Promise<MyEntryAsk | null> => {
    const place = await getPublicCommunityBySlug(row.slug);
    return place && { comunidadeId: Number(row.comunidade_id), nome: place.nome, slug: place.slug, cidade: place.cidade || "", logo: place.logoUrl || "", paleta: place.paletteId, capa: place.cover, estado: row.status, pedidoEm: row.solicitado_em, respondidoEm: row.analisado_em, desejo: row.desejo ? await nameWish(db, Number(row.comunidade_id), readWish(row.desejo)) : null };
  }));
  return { entradas: entradas.filter((item) => item !== null), celulas: cells.results.map((row) => ({ id: Number(row.id), celula: row.celula, comunidade: row.comunidade, slug: row.slug, estado: row.status, pedidoEm: row.criado_em })) };
}
