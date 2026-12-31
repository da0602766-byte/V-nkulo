import { getD1 } from "../../../../../../../db";
import { canManageMinistry, canViewMinistry } from "../../../../../../lib/ministry-access";
import { docHeaders, findDoc, readDoc, removeDoc } from "../../../../../../lib/ministry-docs";
import { requireTenantPermission } from "../../../../../../lib/tenant";
import { recordTenantAudit } from "../../../../../../lib/tenant-audit";

type Context = { params: Promise<{ id: string; docId: string }> };
const headers = { "Cache-Control": "no-store" };
const missing = () => Response.json({ error: "Documento não encontrado." }, { status: 404, headers });

async function enter(context: Context) {
  const access = await requireTenantPermission("ministries.view");
  if ("error" in access) return access;
  const { id: raw, docId } = await context.params, id = Number(raw), db = getD1();
  // O vínculo é conferido a cada abertura: quem saiu do ministério não baixa mais.
  if (!Number.isInteger(id) || id <= 0 || !await canViewMinistry(db, access.context, access.user.id, id)) return { error: missing() } as const;
  const doc = await findDoc(db, access.context.comunidadeId, id, docId);
  return doc ? { access, id, docId, db, doc } as const : { error: missing() } as const;
}

export async function GET(request: Request, context: Context) {
  const entry = await enter(context);
  if ("error" in entry) return entry.error;
  const { access, id, docId, doc } = entry, file = await readDoc(access.context.comunidadeId, id, docId);
  if (!file) return missing();
  return new Response(file.body as ReadableStream, { headers: { ...docHeaders(doc, new URL(request.url).searchParams.get("ver") === "1"), "Content-Length": String(doc.tamanho) } });
}

export async function DELETE(_request: Request, context: Context) {
  const entry = await enter(context);
  if ("error" in entry) return entry.error;
  const { access, id, docId, db, doc } = entry;
  if (doc.autor !== access.user.id && !await canManageMinistry(db, access.context, access.user.id, id)) return Response.json({ error: "Só quem enviou ou a liderança exclui este documento." }, { status: 403, headers });
  await removeDoc(db, access.context.comunidadeId, id, docId);
  await recordTenantAudit(db, access.context, access.user.id, "MINISTERIO_DOCUMENTO_EXCLUIDO", "SUCESSO", { ministerioId: id, documentoId: docId });
  return Response.json({ ok: true }, { headers });
}
