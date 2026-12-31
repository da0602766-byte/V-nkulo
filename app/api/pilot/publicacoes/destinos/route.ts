import { getD1 } from "../../../../../db";
import { postGroups } from "../../../../lib/post-audience";
import { requireTenantPermission } from "../../../../lib/tenant";

/** Ministérios e células que viram espaços do mural para esta pessoa. */
export async function GET() {
  const access = await requireTenantPermission("feed.view");
  if ("error" in access) return access.error;
  return Response.json({ grupos: await postGroups(getD1(), access.context) }, { headers: { "Cache-Control": "private, no-store" } });
}
