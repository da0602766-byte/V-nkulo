import { getD1 } from "../../db";

type D1Database = ReturnType<typeof getD1>;

export const REQUEST_REPOSITORY_TYPES = ["ORACAO", "VISITA"] as const;
export type RequestRepositoryType = (typeof REQUEST_REPOSITORY_TYPES)[number];

const REPOSITORY_NAMES: Record<RequestRepositoryType, string> = {
  ORACAO: "Repositório de orações",
  VISITA: "Repositório de visitas",
};

export async function ensureRequestRepositorySuggestions(
  db: D1Database,
  communityId: number,
) {
  for (const type of REQUEST_REPOSITORY_TYPES) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO solicitacao_repositorios
        (comunidade_id, tipo, nome, status)
        VALUES (?, ?, ?, 'SUGERIDO')`,
      )
      .bind(communityId, type, REPOSITORY_NAMES[type])
      .run();
  }
}

export async function routeRequestToRepository(
  db: D1Database,
  input: { communityId: number; requestId: number; requestType: RequestRepositoryType; forwardedBy: number },
) {
  await ensureRequestRepositorySuggestions(db, input.communityId);
  await db.prepare(
    `UPDATE solicitacao_repositorios
     SET status = 'ATIVO', confirmado_por = COALESCE(confirmado_por, ?),
       confirmado_em = COALESCE(confirmado_em, CURRENT_TIMESTAMP), atualizado_em = CURRENT_TIMESTAMP
     WHERE comunidade_id = ? AND tipo = ?`,
  ).bind(input.forwardedBy, input.communityId, input.requestType).run();
  const repository = await db.prepare(
    `SELECT id FROM solicitacao_repositorios
     WHERE comunidade_id = ? AND tipo = ? AND status = 'ATIVO' LIMIT 1`,
  ).bind(input.communityId, input.requestType).first<{ id: number }>();
  if (!repository) throw new Error("Repositório do pedido não foi encontrado.");
  await db.prepare(
    `INSERT OR IGNORE INTO solicitacao_repositorio_itens
     (repositorio_id, comunidade_id, solicitacao_id, encaminhado_por)
     VALUES (?, ?, ?, ?)`,
  ).bind(repository.id, input.communityId, input.requestId, input.forwardedBy).run();
  return repository.id;
}

/** Fila dos demais pedidos (aconselhamento, apoio…). Não aparece como repositório na tela. */
export const GENERAL_REPOSITORY = "GERAL";
/**
 * Dá a um pedido geral o mesmo cuidado de oração e visita: responsável,
 * prioridade, retorno e histórico. Só chame depois de conferir quem pode lê-lo.
 */
export async function ensureGeneralRequestItem(
  db: D1Database,
  input: { communityId: number; requestId: number; actorId: number },
) {
  await db.batch([
    db.prepare(
      `INSERT OR IGNORE INTO solicitacao_repositorios (comunidade_id, tipo, nome, status, confirmado_em)
       VALUES (?, '${GENERAL_REPOSITORY}', 'Outros pedidos', 'ATIVO', CURRENT_TIMESTAMP)`,
    ).bind(input.communityId),
    db.prepare(
      `INSERT OR IGNORE INTO solicitacao_repositorio_itens
       (repositorio_id, comunidade_id, solicitacao_id, status, encaminhado_por, finalizado_em)
       SELECT r.id, s.comunidade_id, s.id, CASE WHEN s.status = 'CONCLUIDA' THEN 'FINALIZADO' ELSE 'ABERTO' END, ?,
         CASE WHEN s.status = 'CONCLUIDA' THEN s.atualizado_em END
       FROM solicitacoes_comunidade s JOIN solicitacao_repositorios r
         ON r.comunidade_id = s.comunidade_id AND r.tipo = '${GENERAL_REPOSITORY}'
       WHERE s.id = ? AND s.comunidade_id = ? AND s.tipo NOT IN ('ORACAO', 'VISITA')`,
    ).bind(input.actorId, input.requestId, input.communityId),
  ]);
  const item = await db.prepare(
    `SELECT ri.id FROM solicitacao_repositorio_itens ri JOIN solicitacao_repositorios r ON r.id = ri.repositorio_id
     WHERE ri.solicitacao_id = ? AND ri.comunidade_id = ? AND r.tipo = '${GENERAL_REPOSITORY}' LIMIT 1`,
  ).bind(input.requestId, input.communityId).first<{ id: number }>();
  return Number(item?.id || 0);
}

/** Histórico de cada atendimento, do mais novo para o mais antigo. */
export async function loadItemEvents(db: D1Database, communityId: number, itemIds: number[]) {
  const byItem = new Map<number, Record<string, unknown>[]>();
  if (!itemIds.length) return byItem;
  const events = await db.prepare(
    `SELECT e.id, e.item_id, e.tipo, e.mensagem, e.visivel_membro,
      e.criado_em, COALESCE(u.nome, 'Sistema') AS autor_nome FROM solicitacao_eventos e
     LEFT JOIN usuarios u ON u.id = e.criado_por
     WHERE e.comunidade_id = ? AND e.item_id IN (${itemIds.map(() => "?").join(", ")})
     ORDER BY e.id DESC`,
  ).bind(communityId, ...itemIds).all<Record<string, unknown>>();
  for (const event of events.results) {
    const itemId = Number(event.item_id);
    byItem.set(itemId, [...(byItem.get(itemId) || []), event]);
  }
  return byItem;
}
/** Quem pediu nunca lê a anotação interna sobre o próprio pedido, mesmo sendo da equipe. */
export const eventsFor = (events: Record<string, unknown>[] | undefined, mine: boolean) =>
  mine ? (events || []).filter((event) => Boolean(event.visivel_membro)) : events || [];

export function normalizeWhatsappNumber(value: unknown) {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) {
    return digits;
  }
  return "";
}
