import { getD1 } from "../../../../../db";
import { communityAddress } from "../../../../lib/community-place";
import { hasGlobalScheduleManagement } from "../../../../lib/ministry-access";
import { requireTenantPermission } from "../../../../lib/tenant";

const headers = { "Cache-Control": "private, no-store" };
/** Endereço da igreja para preencher o local. Só para quem marca eventos ou monta escalas. */
export async function GET() {
  const access = await requireTenantPermission("dashboard.view");
  if ("error" in access) return access.error;
  const { context, user } = access;
  const plans = context.communityAccess !== "FEED_ONLY" && (user.system_owner === true || context.permissions.includes("events.manage") || hasGlobalScheduleManagement(context)
    || await getD1().prepare(`SELECT 1 FROM ministerios_comunidade m WHERE m.comunidade_id=?1 AND m.status='ATIVO' AND (m.responsavel_usuario_id=?2
        OR EXISTS(SELECT 1 FROM ministerio_voluntarios v WHERE v.ministerio_id=m.id AND v.comunidade_id=?1 AND v.usuario_id=?2 AND v.papel='LIDER' AND v.ativo=1)) LIMIT 1`).bind(context.comunidadeId, user.id).first());
  return Response.json({ endereco: plans ? await communityAddress(context.comunidadeId) : "" }, { headers });
}
