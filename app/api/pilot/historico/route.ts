import { getD1 } from "../../../../db";
import { loadCommunityHistory } from "../../../lib/community-history";
import { requireTenantPermission } from "../../../lib/tenant";

export async function GET(request: Request) {
  const access = await requireTenantPermission("dashboard.view");
  if ("error" in access) return access.error;
  const { context } = access;
  if (context.communityAccess === "FEED_ONLY" || !(context.isCommunityOwner || context.isOwner || context.papel === "ADMIN_COMUNIDADE")) {
    return Response.json({ error: "O histórico é de quem administra a comunidade." }, { status: 403 });
  }
  const before = Number(new URL(request.url).searchParams.get("antes") || 0);
  if (!Number.isSafeInteger(before) || before < 0) return Response.json({ error: "Página inválida." }, { status: 400 });
  return Response.json(await loadCommunityHistory(getD1(), context.comunidadeId, { before }), { headers: { "Cache-Control": "private, no-store" } });
}
