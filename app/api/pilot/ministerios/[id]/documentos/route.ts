import { getD1 } from "../../../../../../db";
import { checkDoc, DOC_BYTES, docSpace, listDocs, saveDoc } from "../../../../../lib/ministry-docs";
import { canManageMinistry, canViewMinistry } from "../../../../../lib/ministry-access";
import { notifyUser } from "../../../../../lib/pilot-notifications";
import { countSend, overLimit } from "../../../../../lib/send-limits";
import { requireTenantPermission } from "../../../../../lib/tenant";
import { recordTenantAudit } from "../../../../../lib/tenant-audit";

type Context = { params: Promise<{ id: string }> };
const headers = { "Cache-Control": "no-store" };
const refuse = (error: string, status = 400) => Response.json({ error }, { status, headers });

async function enter(context: Context) {
  const access = await requireTenantPermission("ministries.view");
  if ("error" in access) return access;
  const id = Number((await context.params).id), db = getD1();
  // Ministério de outra comunidade e ministério sem acesso respondem igual.
  if (!Number.isInteger(id) || id <= 0 || !await canViewMinistry(db, access.context, access.user.id, id)) return { error: refuse("Ministério não encontrado.", 404) } as const;
  const manage = await canManageMinistry(db, access.context, access.user.id, id);
  const member = manage || Boolean(await db.prepare("SELECT 1 FROM ministerio_voluntarios WHERE ministerio_id=? AND comunidade_id=? AND usuario_id=? AND ativo=1 LIMIT 1").bind(id, access.context.comunidadeId, access.user.id).first());
  return { access, id, db, manage, member } as const;
}

export async function GET(_request: Request, context: Context) {
  const entry = await enter(context);
  if ("error" in entry) return entry.error;
  const { access, id, db, manage, member } = entry, docs = await listDocs(db, access.context.comunidadeId, id);
  return Response.json({ canAdd: member, documentos: docs.map(({ autor, ...doc }) => ({ ...doc, meu: autor === access.user.id, canDelete: manage || autor === access.user.id })) }, { headers });
}

/** O arquivo vem no corpo e o nome no cabeçalho: assim nada precisa ser desmontado antes de conferir. */
export async function PUT(request: Request, context: Context) {
  const entry = await enter(context);
  if ("error" in entry) return entry.error;
  const { access, id, db, member, manage } = entry, community = access.context.comunidadeId;
  if (!member) return refuse("Só quem participa do ministério anexa documentos.", 403);
  if (Number(request.headers.get("content-length")) > DOC_BYTES) return refuse("Use arquivos de até 20 MB.", 413);
  const blocked = await overLimit(db, "documento", access.user.id);
  if (blocked) return blocked;
  let name = "";
  try { name = decodeURIComponent(request.headers.get("x-vinkulo-name") || "").slice(0, 200); } catch { /* O nome ruim é recusado abaixo. */ }
  const bytes = await request.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > DOC_BYTES) return refuse(bytes.byteLength ? "Use arquivos de até 20 MB." : "Este arquivo está vazio.", bytes.byteLength ? 413 : 400);
  const checked = checkDoc(name, new Uint8Array(bytes));
  if ("error" in checked) return refuse(checked.error, 415);
  const full = await docSpace(db, community, id, bytes.byteLength);
  if (full) return refuse(full, 409);
  const doc = await saveDoc(db, community, id, { ...checked, tamanho: bytes.byteLength, autor: access.user.id, autorNome: access.user.nome, criado: new Date().toISOString() }, bytes);
  await recordTenantAudit(db, access.context, access.user.id, "MINISTERIO_DOCUMENTO_ANEXADO", "SUCESSO", { ministerioId: id, documentoId: doc, tamanho: bytes.byteLength });
  // Arquivo de uma música vai com o aviso da própria escala. Nos demais, vários seguidos viram um aviso só.
  const quiet = manage && request.headers.get("x-vinkulo-quiet") === "1";
  if (!quiet && (await countSend(db, `documento-aviso:${community}`, id, [{ max: 1, seconds: 900 }])).ok) {
    const [ministry, people] = await Promise.all([db.prepare("SELECT nome FROM ministerios_comunidade WHERE id=? AND comunidade_id=?").bind(id, community).first<{ nome: string }>(),
      db.prepare("SELECT DISTINCT mv.usuario_id AS id FROM ministerio_voluntarios mv JOIN usuario_comunidades uc ON uc.usuario_id=mv.usuario_id AND uc.comunidade_id=mv.comunidade_id AND uc.status='ATIVO' WHERE mv.ministerio_id=? AND mv.comunidade_id=? AND mv.ativo=1 AND mv.usuario_id<>? LIMIT 500").bind(id, community, access.user.id).all<{ id: number }>()]);
    await Promise.allSettled(people.results.map((person) => notifyUser(db, { userId: Number(person.id), title: "Documento novo no ministério", message: `${ministry?.nome || "Seu ministério"} recebeu um documento para você ver.`, entityId: id, area: "ESCALAS", destination: `/painel?view=ministerios&ministry=${id}&tab=documentos`, createdBy: "ministerio-documento" })));
  }
  return Response.json({ id: doc }, { status: 201, headers });
}
