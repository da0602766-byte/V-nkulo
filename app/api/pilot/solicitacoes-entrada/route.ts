import { getD1 } from "../../../../db";
import { getCommunityHierarchy } from "../../../lib/community-hierarchy-storage";
import { nameWish, readWish } from "../../../lib/entry";
import { highestAssignableLevel } from "../../../lib/hierarchy-people";
import {
  cleanupResolvedJoinRequests,
  JOIN_REQUEST_RETENTION_DAYS,
} from "../../../lib/join-request-retention";
import { canManageMinistry } from "../../../lib/ministry-access";
import { requireTenantPermission } from "../../../lib/tenant";

export async function GET() {
  const access = await requireTenantPermission("membership.requests.manage");
  if ("error" in access) return access.error;
  const db = getD1();
  await cleanupResolvedJoinRequests(db, access.context.comunidadeId);
  const result = await db
    .prepare(
      `SELECT s.id, s.usuario_id, u.nome, u.email, u.foto_perfil, s.mensagem, s.status,
        s.solicitado_em, s.analisado_em, w.valor AS desejo
      FROM solicitacoes_entrada_comunidade s
      JOIN usuarios u ON u.id = s.usuario_id
      LEFT JOIN configuracoes w ON w.chave = 'entry_wish:' || s.comunidade_id || ':' || s.usuario_id AND s.status = 'PENDENTE'
      WHERE s.comunidade_id = ?
        AND (s.status = 'PENDENTE' OR datetime(s.analisado_em) > datetime('now', '-1 day'))
      ORDER BY CASE s.status WHEN 'PENDENTE' THEN 0 ELSE 1 END,
        s.solicitado_em DESC
      LIMIT 100`,
    )
    .bind(access.context.comunidadeId)
    .all<Record<string, unknown>>();
  const { context, user } = access, rows = result.results;
  const wishes = await Promise.all(rows.map((row) => row.desejo ? nameWish(db, context.comunidadeId, readWish(row.desejo)) : null));
  // Quem aprova só decide na hora o que já poderia fazer por outro caminho.
  const ministries = [...new Set(wishes.flatMap((wish) => wish?.ministerios.map((item) => item.id) || []))];
  const mine = new Set((await Promise.all(ministries.map(async (id) => await canManageMinistry(db, context, user.id, id) ? id : 0))).filter(Boolean));
  const hierarchy = context.isOwner || context.isCommunityOwner ? null : await getCommunityHierarchy(context.comunidadeId, db);
  const nivelMaximo = context.isOwner || context.isCommunityOwner ? 5 : hierarchy && context.permissions.includes("officials.manage") ? highestAssignableLevel(context, hierarchy.levels) : 0;
  return Response.json(
    {
      nivelMaximo,
      solicitacoes: rows.map((row, index) => ({ ...row, desejo: wishes[index] && { ...wishes[index], ministerios: wishes[index]!.ministerios.map((item) => ({ ...item, decide: mine.has(item.id) })) } })),
      retention: {
        days: JOIN_REQUEST_RETENTION_DAYS,
        appliesTo: ["APROVADA", "RECUSADA"],
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
