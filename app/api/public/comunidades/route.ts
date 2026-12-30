import { getSessionUser } from "../../../lib/local-auth";
import { readDirectory } from "../../../lib/public-directory";

export const dynamic = "force-dynamic";

/** Diretório público. Com sessão, diz também onde a pessoa já participa ou pediu entrada. */
export async function GET() {
  const user = await getSessionUser();
  return Response.json(await readDirectory(user?.id || null), { headers: { "Cache-Control": "private, no-store" } });
}
