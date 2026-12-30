import { getD1 } from "../../../../db";
import { requireTenantPermission } from "../../../lib/tenant";
import { loadCommunityCentral } from "../../../lib/community-central-data";

export async function GET(request: Request) {
  const address = new URL(request.url);
  const view = address.searchParams.get("view");
  const reports = view === "reports";
  const access = await requireTenantPermission(reports ? "reports.view" : "dashboard.view");
  if ("error" in access) return access.error;
  if (access.context.communityAccess === "FEED_ONLY") return Response.json({ error: "A Central não está disponível para este acesso." }, { status: 403 });
  const days = Number(address.searchParams.get("days") || 30);
  // 3650 é o "Tudo" da tela: o que houver de registro, sem consulta aberta.
  if (![7, 30, 90, 3650].includes(days)) return Response.json({ error: "Escolha um período de 7, 30 ou 90 dias." }, { status: 400 });
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const data = await loadCommunityCentral(getD1(), access.context, { days, personal: address.searchParams.get("scope") === "me", noticesOnly: view === "notices" });
    return Response.json(data, { headers });
  } catch {
    return Response.json({ error: "Não foi possível consultar a Central. Tente novamente." }, { status: 503, headers });
  }
}
