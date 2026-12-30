import { getSessionUser } from "../../../../lib/local-auth";
import { readCommunityPage } from "../../../../lib/public-directory";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  const slug = (await context.params).slug.slice(0, 120), user = await getSessionUser();
  const page = await readCommunityPage(slug, user);
  return page ? Response.json(page, { headers }) : Response.json({ error: "Comunidade não encontrada." }, { status: 404, headers });
}
