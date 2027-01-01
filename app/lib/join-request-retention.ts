import { getD1 } from "../../db";

type D1Database = ReturnType<typeof getD1>;

export const JOIN_REQUEST_RETENTION_DAYS = 1;
/** Quem pediu ainda vê a recusa por duas semanas; a mensagem dele sai antes. */
export const REFUSED_VISIBLE_DAYS = 15;

/**
 * Remove somente decisões já concluídas. Solicitações pendentes continuam
 * disponíveis para análise até uma decisão explícita da comunidade.
 */
export async function cleanupResolvedJoinRequests(
  db: D1Database,
  communityId: number,
) {
  await db.batch([
    db.prepare(
      `DELETE FROM solicitacoes_entrada_comunidade
      WHERE comunidade_id = ?
        AND status IN ('APROVADA', 'RECUSADA')
        AND analisado_em IS NOT NULL
        AND datetime(analisado_em) <= datetime('now', CASE status WHEN 'RECUSADA' THEN '-${REFUSED_VISIBLE_DAYS} days' ELSE '-1 day' END)`,
    ).bind(communityId),
    db.prepare(
      `UPDATE solicitacoes_entrada_comunidade SET mensagem = ''
      WHERE comunidade_id = ? AND status IN ('APROVADA', 'RECUSADA') AND mensagem <> ''
        AND datetime(analisado_em) <= datetime('now', '-1 day')`,
    ).bind(communityId),
  ]);
}
