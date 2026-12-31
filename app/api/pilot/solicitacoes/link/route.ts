import { getD1 } from "../../../../../db";
import { readOutsideLink, saveOutsideLink, type OutsideLink } from "../../../../lib/external-requests";
import { canManageRequests } from "../../../../lib/request-access";
import { requireTenantPermission } from "../../../../lib/tenant";
import { recordTenantAudit } from "../../../../lib/tenant-audit";

const headers = { "Cache-Control": "no-store" };
const view = (link: OutsideLink | null, canEdit: boolean) => Response.json({ link: link ? { path: `/pedir/${link.token}`, ativo: link.ativo, publica: link.publica, recebidos: link.recebidos } : null, canEdit }, { headers });

/** Quem cuida dos pedidos vê e compartilha o link; só quem gere cria, troca ou desliga. */
export async function GET() {
  const access = await requireTenantPermission("dashboard.view", "requests");
  if ("error" in access) return access.error;
  const db = getD1(), canEdit = canManageRequests(access.context), community = access.context.comunidadeId;
  const cares = canEdit || await db.prepare(`SELECT 1 FROM solicitacao_repositorios r JOIN ministerios_comunidade m ON m.id=r.ministerio_id AND m.comunidade_id=r.comunidade_id AND m.status='ATIVO'
    WHERE r.comunidade_id=? AND r.status='ATIVO' AND m.responsavel_usuario_id=? LIMIT 1`).bind(community, access.user.id).first();
  if (!cares || access.context.communityAccess === "FEED_ONLY") return Response.json({ error: "Ação não permitida." }, { status: 403, headers });
  return view(await readOutsideLink(db, community), canEdit);
}
export async function POST(request: Request) {
  const access = await requireTenantPermission("dashboard.view", "requests");
  if ("error" in access) return access.error;
  if (!canManageRequests(access.context) || access.context.communityAccess === "FEED_ONLY") return Response.json({ error: "Só a gestão da comunidade altera este link." }, { status: 403, headers });
  const body = await request.json().catch(() => null) as { novo?: unknown; ativo?: unknown; publica?: unknown } | null;
  if (!body || typeof body !== "object") return Response.json({ error: "Dados inválidos." }, { status: 400, headers });
  const db = getD1(), change = { novo: body.novo === true, ...(typeof body.ativo === "boolean" ? { ativo: body.ativo } : {}), ...(typeof body.publica === "boolean" ? { publica: body.publica } : {}) };
  const link = await saveOutsideLink(db, access.context.comunidadeId, access.user.id, change);
  await recordTenantAudit(db, access.context, access.user.id, "LINK_DE_PEDIDOS_ALTERADO", "SUCESSO", { novo: change.novo, ativo: link.ativo, publica: link.publica });
  return view(link, true);
}
