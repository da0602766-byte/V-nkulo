import { getD1 } from "../../../../db";
import { requireGlobalOwner } from "../../../lib/access-security";
import { loadOwnerOverview } from "../../../lib/owner-overview";

/** Números e avisos do início do proprietário. */
export async function GET() {
  const access = await requireGlobalOwner();
  if ("error" in access) return access.error;
  return Response.json(await loadOwnerOverview(getD1()), { headers: { "Cache-Control": "no-store" } });
}
