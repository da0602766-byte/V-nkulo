import { getD1 } from "../../../../../db";
import { rateLimit } from "../../../../lib/access-security";
import { dropSetting, listMinistryAsks, MAX_WISHES, ministryAskKey, ministryAskValue, notifyMinistryAsk, saveSetting } from "../../../../lib/entry";
import { canManageMinistry } from "../../../../lib/ministry-access";
import { notifyUser } from "../../../../lib/pilot-notifications";
import { requireTenantPermission } from "../../../../lib/tenant";
import { recordTenantAudit } from "../../../../lib/tenant-audit";

const headers = { "Cache-Control": "private, no-store" };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers });
const number = (value: unknown) => { const id = Number(value); return Number.isSafeInteger(id) && id > 0 ? id : 0; };
const body = async (request: Request) => (await request.json().catch(() => null) || {}) as Record<string, unknown>;

/** Pedidos que esta pessoa pode responder, os dela e as equipes que ainda pode pedir. */
export async function GET() {
  const access = await requireTenantPermission("ministries.view");
  if ("error" in access) return access.error;
  const { context, user } = access, db = getD1();
  const [all, others] = await Promise.all([
    listMinistryAsks(db, context.comunidadeId),
    db.prepare(`SELECT id, nome, categoria FROM ministerios_comunidade m WHERE comunidade_id = ? AND status = 'ATIVO'
      AND COALESCE(responsavel_usuario_id, 0) <> ? AND NOT EXISTS (SELECT 1 FROM ministerio_voluntarios v WHERE v.ministerio_id = m.id AND v.usuario_id = ? AND v.ativo = 1) ORDER BY nome LIMIT 60`)
      .bind(context.comunidadeId, user.id, user.id).all<{ id: number; nome: string; categoria: string }>(),
  ]);
  const waiting = all.filter((item) => !item.recusado && item.usuarioId !== user.id), ids = [...new Set(waiting.map((item) => item.ministerioId))];
  const mine = new Set((await Promise.all(ids.map(async (id) => await canManageMinistry(db, context, user.id, id) ? id : 0))).filter(Boolean));
  const own = new Map(all.filter((item) => item.usuarioId === user.id).map((item) => [item.ministerioId, item.recusado]));
  return Response.json({
    recebidos: waiting.filter((item) => mine.has(item.ministerioId)).map(({ ministerioId, ministerio, usuarioId, nome, foto, em }) => ({ ministerioId, ministerio, usuarioId, nome, foto, em })),
    equipes: others.results.map((item) => ({ id: Number(item.id), nome: item.nome, categoria: item.categoria, pedido: own.has(Number(item.id)) ? own.get(Number(item.id)) ? "RECUSADO" : "PENDENTE" : null })),
  }, { headers });
}

/** Quem já é da comunidade pede para servir. Só entra depois da resposta. */
export async function POST(request: Request) {
  const access = await requireTenantPermission("ministries.view");
  if ("error" in access) return access.error;
  const { context, user } = access, db = getD1(), id = number((await body(request)).ministerio);
  const ministry = id ? await db.prepare("SELECT id, nome FROM ministerios_comunidade WHERE id = ? AND comunidade_id = ? AND status = 'ATIVO'").bind(id, context.comunidadeId).first<{ id: number; nome: string }>() : null;
  if (!ministry) return fail("Ministério não encontrado.", 404);
  if (!await rateLimit(request, "ministry-ask", String(user.id), 12)) return fail("Muitos pedidos em pouco tempo. Aguarde 15 minutos.", 429);
  if (await db.prepare("SELECT 1 FROM ministerio_voluntarios WHERE ministerio_id = ? AND usuario_id = ? AND ativo = 1").bind(id, user.id).first()) return fail("Você já faz parte desta equipe.", 409);
  const own = (await listMinistryAsks(db, context.comunidadeId, user.id)).filter((item) => !item.recusado);
  if (own.some((item) => item.ministerioId === id)) return fail("Seu pedido já está em análise.", 409);
  if (own.length >= MAX_WISHES) return fail(`São até ${MAX_WISHES} pedidos em análise ao mesmo tempo.`, 409);
  await saveSetting(db, ministryAskKey(context.comunidadeId, id, user.id), ministryAskValue(id, user.id), user.id).run();
  await notifyMinistryAsk(db, { communityId: context.comunidadeId, ministryId: id, ministry: ministry.nome, person: user.nome, personId: user.id, createdBy: user.email });
  await recordTenantAudit(db, context, user.id, "MINISTERIO_PEDIDO_CRIADO", "SUCESSO", { ministerioId: id });
  return Response.json({ ok: true }, { status: 201, headers });
}

/** A liderança aceita ou recusa. */
export async function PATCH(request: Request) {
  const access = await requireTenantPermission("ministries.view");
  if ("error" in access) return access.error;
  const { context, user } = access, db = getD1(), data = await body(request), id = number(data.ministerio), person = number(data.usuario);
  if (!id || !person || typeof data.aceitar !== "boolean") return fail("Resposta inválida.", 400);
  if (person === user.id || !await canManageMinistry(db, context, user.id, id)) return fail("Só a liderança deste ministério responde.", 403);
  const ask = (await listMinistryAsks(db, context.comunidadeId, person)).find((item) => item.ministerioId === id && !item.recusado);
  if (!ask) return fail("Este pedido não está mais esperando.", 409);
  const key = ministryAskKey(context.comunidadeId, id, person);
  const [claimed] = data.aceitar ? await db.batch([
    db.prepare(`INSERT INTO ministerio_voluntarios (comunidade_id, ministerio_id, usuario_id, funcao, papel, ativo)
      SELECT ?, ?, ?, 'Integrante', 'VOLUNTARIO', 1 WHERE EXISTS (SELECT 1 FROM configuracoes WHERE chave = ? AND json_extract(valor, '$.s') = 'P')
      ON CONFLICT(ministerio_id, usuario_id) DO UPDATE SET ativo = 1, papel = 'VOLUNTARIO', atualizado_em = CURRENT_TIMESTAMP WHERE ministerio_voluntarios.ativo = 0`).bind(context.comunidadeId, id, person, key),
    dropSetting(db, key),
  ]) : await db.batch([db.prepare("UPDATE configuracoes SET valor = ?, atualizado_em = CURRENT_TIMESTAMP WHERE chave = ? AND json_extract(valor, '$.s') = 'P'").bind(JSON.stringify(ministryAskValue(id, person, true)), key)]);
  if (!claimed.meta.changes) return fail("Este pedido não está mais esperando.", 409);
  await recordTenantAudit(db, context, user.id, data.aceitar ? "MINISTERIO_PEDIDO_ACEITO" : "MINISTERIO_PEDIDO_RECUSADO", "SUCESSO", { ministerioId: id, usuarioId: person });
  await notifyUser(db, { userId: person, title: data.aceitar ? `Bem-vindo à equipe de ${ask.ministerio}` : `Resposta de ${ask.ministerio}`, message: data.aceitar ? "A liderança aceitou o seu pedido. Suas escalas aparecem em Ministérios." : "A liderança não aceitou o pedido desta vez. Você pode conversar com ela ou escolher outra equipe.", entityId: id, area: "SOLICITACOES", destination: data.aceitar ? `/painel?view=ministerios&ministry=${id}` : "/painel?view=ministerios", createdBy: user.email });
  return Response.json({ ok: true }, { headers });
}

/** Quem pediu desiste enquanto ninguém respondeu. */
export async function DELETE(request: Request) {
  const access = await requireTenantPermission("ministries.view");
  if ("error" in access) return access.error;
  const { context, user } = access, id = number((await body(request)).ministerio);
  const gone = id ? await getD1().prepare("DELETE FROM configuracoes WHERE chave = ? AND json_extract(valor, '$.s') = 'P'").bind(ministryAskKey(context.comunidadeId, id, user.id)).run() : null;
  return gone?.meta.changes ? Response.json({ ok: true }, { headers }) : fail("Este pedido já foi respondido.", 409);
}
