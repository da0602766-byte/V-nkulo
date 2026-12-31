import { getD1 } from "../../../../../db";
import { canManageRequests } from "../../../../lib/request-access";
import { LIMIT_CEILING, pauseUntil, readRequestLimits, REQUEST_GROUPS, requestBlock, saveRequestLimits, type GroupLimit, type Pause, type RequestGroup, type RequestLimits } from "../../../../lib/request-limits";
import { overLimit } from "../../../../lib/send-limits";
import { requireTenantPermission } from "../../../../lib/tenant";
import { recordTenantAudit } from "../../../../lib/tenant-audit";

const headers = { "Cache-Control": "no-store" };
type Access = Exclude<Awaited<ReturnType<typeof requireTenantPermission>>, { error: Response }>;

async function view(access: Access, limits: RequestLimits) {
  const db = getD1(), community = access.context.comunidadeId, canEdit = canManageRequests(access.context);
  const fechados = Object.fromEntries((await Promise.all(REQUEST_GROUPS.map(async (group) => [group, await requestBlock(db, community, group, access.user.id, limits)] as const))).filter(([, block]) => block));
  if (!canEdit) return Response.json({ canEdit, fechados }, { headers });
  const ids = Object.keys(limits.pessoas).map(Number), names = new Map<number, string>();
  for (let index = 0; index < ids.length; index += 50) {
    const part = ids.slice(index, index + 50);
    const rows = await db.prepare(`SELECT id,nome FROM usuarios WHERE id IN (${part.map(() => "?").join(",")})`).bind(...part).all<{ id: number; nome: string }>();
    rows.results.forEach((row) => names.set(Number(row.id), row.nome));
  }
  return Response.json({ canEdit, fechados, grupos: limits.grupos, pausas: limits.pausas, teto: LIMIT_CEILING, pessoas: ids.map((id) => ({ id, nome: names.get(id) || "Pessoa", ate: limits.pessoas[id] })) }, { headers });
}

/** Cada pessoa sabe se pode pedir agora; a gestão também vê e ajusta os limites. */
export async function GET() {
  const access = await requireTenantPermission("dashboard.view", "requests");
  if ("error" in access) return access.error;
  if (access.context.communityAccess === "FEED_ONLY") return Response.json({ error: "Ação não permitida." }, { status: 403, headers });
  return view(access, await readRequestLimits(getD1(), access.context.comunidadeId));
}

export async function POST(request: Request) {
  const access = await requireTenantPermission("dashboard.view", "requests");
  if ("error" in access) return access.error;
  if (!canManageRequests(access.context) || access.context.communityAccess === "FEED_ONLY") return Response.json({ error: "Só a gestão da comunidade altera os limites." }, { status: 403, headers });
  const body = await request.json().catch(() => null) as { grupo?: unknown; hora?: unknown; dia?: unknown; pausa?: unknown; pessoa?: unknown } | null;
  const invalid = () => Response.json({ error: "Confira o limite escolhido." }, { status: 400, headers });
  if (!body || typeof body !== "object") return invalid();
  const db = getD1(), community = access.context.comunidadeId, limits = await readRequestLimits(db, community);
  const pause = body.pausa === undefined ? null : body.pausa === "HORA" || body.pausa === "DIA" || body.pausa === "" ? body.pausa as Pause : undefined;
  if (pause === undefined) return invalid();
  const blocked = await overLimit(db, "edicao", access.user.id);
  if (blocked) return blocked;
  if (body.pessoa !== undefined) {
    const person = Number(body.pessoa);
    if (!Number.isInteger(person) || person <= 0 || pause === null) return invalid();
    if (person === access.user.id) return Response.json({ error: "Você não pode pausar os seus próprios pedidos." }, { status: 400, headers });
    // Só quem é desta comunidade; de outra, nem o nome é confirmado.
    const member = await db.prepare("SELECT papel FROM usuario_comunidades WHERE usuario_id=? AND comunidade_id=? AND status='ATIVO' LIMIT 1").bind(person, community).first();
    if (!member) return Response.json({ error: "Pessoa não encontrada nesta comunidade." }, { status: 404, headers });
    delete limits.pessoas[person];
    if (pause) limits.pessoas[person] = pauseUntil(pause);
    const saved = await saveRequestLimits(db, community, access.user.id, limits);
    await recordTenantAudit(db, access.context, access.user.id, pause ? "PEDIDOS_DA_PESSOA_PAUSADOS" : "PEDIDOS_DA_PESSOA_LIBERADOS", "SUCESSO", { pessoaId: person, ate: limits.pessoas[person] || null });
    return view(access, saved);
  }
  const group = body.grupo as RequestGroup;
  if (!REQUEST_GROUPS.includes(group)) return invalid();
  if (pause !== null) {
    delete limits.pausas[group];
    if (pause) limits.pausas[group] = pauseUntil(pause);
  } else {
    const next: GroupLimit = { hora: Number(body.hora), dia: Number(body.dia) };
    if (![next.hora, next.dia].every((value) => Number.isInteger(value) && value >= 1) || next.hora > LIMIT_CEILING.hora || next.dia > LIMIT_CEILING.dia || next.hora > next.dia) return invalid();
    limits.grupos[group] = next;
  }
  const saved = await saveRequestLimits(db, community, access.user.id, limits);
  await recordTenantAudit(db, access.context, access.user.id, "LIMITES_DE_PEDIDOS_ALTERADOS", "SUCESSO", { grupo: group, ...saved.grupos[group], pausa: saved.pausas[group] || null });
  return view(access, saved);
}
