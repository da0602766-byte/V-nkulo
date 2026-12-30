import { getD1 } from "../../../../db";
import { getPublicPage, parsePublicPage, publicPageKey } from "../../../lib/public-page";
import { requireTenantPermission } from "../../../lib/tenant";
import { recordTenantAudit } from "../../../lib/tenant-audit";

const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  const access = await requireTenantPermission("community.theme.manage");
  if ("error" in access) return access.error;
  return Response.json({ pagina: await getPublicPage(access.context.comunidadeId), slug: access.context.comunidadeSlug }, { headers });
}

export async function PATCH(request: Request) {
  const access = await requireTenantPermission("community.theme.manage");
  if ("error" in access) return access.error;
  const page = parsePublicPage(await request.json().catch(() => null));
  if ("error" in page) return Response.json({ error: page.error }, { status: 400 });
  const db = getD1();
  await db.prepare(
    `INSERT INTO configuracoes (chave, valor, atualizado_por, atualizado_em) VALUES (?, ?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_por = excluded.atualizado_por, atualizado_em = CURRENT_TIMESTAMP`,
  ).bind(publicPageKey(access.context.comunidadeId), JSON.stringify(page), String(access.user.id)).run();
  await recordTenantAudit(db, access.context, access.user.id, "PAGINA_PUBLICA_ATUALIZADA", "SUCESSO",
    { eventos: page.eventos, celulas: page.celulas, contato: page.contato });
  return Response.json({ pagina: page }, { headers });
}
