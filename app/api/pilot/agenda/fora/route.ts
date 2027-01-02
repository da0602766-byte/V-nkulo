import { addFile, addLink, outsideBetween, removeCalendar, renameCalendar, syncCalendar, validCalendarId } from "../../../../lib/outside-calendar";
import { overLimit } from "../../../../lib/send-limits";
import { getD1 } from "../../../../../db";
import { requireTenantPermission } from "../../../../lib/tenant";

const headers = { "Cache-Control": "private, no-store" }, DAY = 86400000;
const fail = (error: string, status = 400) => Response.json({ error }, { status, headers });
const layer = (item: Awaited<ReturnType<typeof outsideBetween>>["itens"][number], userId: number) => ({
  id: `fora-${item.calendario}-${item.chave}`, camada: "FORA", origemId: 0, titulo: item.titulo, descricao: "", iniciaEm: item.inicio, terminaEm: item.fim, local: item.local, diaInteiro: item.diaInteiro,
  status: "PLANEJADO", responsavelId: userId, meu: true, podeEditar: false, podeExcluir: false, calendario: item.nome,
});

/** O que a pessoa trouxe de fora. Só ela vê: nem a liderança, nem a plataforma. */
export async function GET(request: Request) {
  const access = await requireTenantPermission("dashboard.view");
  if ("error" in access) return access.error;
  const params = new URL(request.url).searchParams, search = (params.get("busca") || "").trim().slice(0, 80), from = Date.parse(params.get("de") || ""), until = Date.parse(params.get("ate") || "");
  if (search) { const side = params.get("lado"), now = Date.now(); const found = await outsideBetween(access.user.id, side === "depois" ? now - DAY : now - 60 * DAY, side === "antes" ? now : now + 365 * DAY, search); return Response.json({ calendarios: found.calendarios, itens: found.itens.map((item) => layer(item, access.user.id)) }, { headers }); }
  if (!Number.isFinite(from) || !Number.isFinite(until) || until < from) return fail("Período inválido.");
  const found = await outsideBetween(access.user.id, from, Math.min(until, from + 63 * DAY));
  return Response.json({ calendarios: found.calendarios, itens: found.itens.map((item) => layer(item, access.user.id)) }, { headers });
}

/** Traz um calendário, por link (fica em dia sozinho) ou por arquivo (uma cópia). */
export async function POST(request: Request) {
  const access = await requireTenantPermission("dashboard.view");
  if ("error" in access) return access.error;
  const body = await request.json().catch(() => null) as { link?: unknown; arquivo?: unknown; nome?: unknown } | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("Envio inválido.");
  const blocked = await overLimit(getD1(), "agenda_fora", access.user.id);
  if (blocked) return blocked;
  const result = typeof body.arquivo === "string" ? await addFile(access.user.id, body.arquivo, body.nome) : await addLink(access.user.id, body.link, body.nome);
  return "error" in result ? fail(result.error, result.status) : Response.json(result, { status: 201, headers });
}

export async function PATCH(request: Request) {
  const access = await requireTenantPermission("dashboard.view");
  if ("error" in access) return access.error;
  const body = await request.json().catch(() => null) as { id?: unknown; nome?: unknown; agora?: unknown } | null;
  if (!body || !validCalendarId(body.id)) return fail("Calendário inválido.");
  const blocked = await overLimit(getD1(), "agenda_fora_ler", access.user.id);
  if (blocked) return blocked;
  const calendario = body.nome !== undefined ? await renameCalendar(access.user.id, body.id, body.nome) : await syncCalendar(access.user.id, body.id, body.agora === true);
  return calendario ? Response.json({ calendario }, { headers }) : fail("Este calendário já foi tirado.", 404);
}

export async function DELETE(request: Request) {
  const access = await requireTenantPermission("dashboard.view");
  if ("error" in access) return access.error;
  const id = new URL(request.url).searchParams.get("id");
  if (!validCalendarId(id)) return fail("Calendário inválido.");
  return await removeCalendar(access.user.id, id) ? Response.json({ ok: true }, { headers }) : fail("Este calendário já foi tirado.", 404);
}
