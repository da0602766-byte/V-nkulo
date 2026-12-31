import { getD1 } from "../../../../db";
import { secureToken } from "../../../lib/access-security";
import { getLiveConfig, saveLiveConfig } from "../../../lib/live-clock";
import { LIVE_NOTICE_PREFIX, MAX_SERVICES, parseService } from "../../../lib/live-services";
import { requireTenantPermission } from "../../../lib/tenant";
import { recordTenantAudit } from "../../../lib/tenant-audit";

const headers = { "Cache-Control": "private, no-store" };
const refuse = (error: string, status = 400) => Response.json({ error }, { status, headers });

/** Todo membro vê os horários ligados; a gestão vê também os desligados. */
export async function GET(request: Request) {
  const manage = new URL(request.url).searchParams.get("gestao") === "1";
  const access = await requireTenantPermission(manage ? "community.theme.manage" : "dashboard.view");
  if ("error" in access) return access.error;
  const config = await getLiveConfig(getD1(), access.context.comunidadeId);
  return Response.json(manage ? config : { itens: config.itens.filter((item) => item.ativo) }, { headers });
}

/** Um horário por vez: criar ou mudar, remover, ou mostrar na página pública. */
export async function PATCH(request: Request) {
  const access = await requireTenantPermission("community.theme.manage");
  if ("error" in access) return access.error;
  const body = await request.json().catch(() => null) as { item?: unknown; remover?: unknown; publica?: unknown } | null;
  if (!body || typeof body !== "object") return refuse("Conteúdo inválido.");
  const db = getD1(), community = access.context.comunidadeId, config = await getLiveConfig(db, community);
  let action = "";
  if (body.item) {
    const item = parseService(body.item);
    if ("error" in item) return refuse(item.error);
    const at = item.id ? config.itens.findIndex((current) => current.id === item.id) : -1;
    if (item.id && at < 0) return refuse("Este horário já foi removido. Atualize a tela.", 404);
    if (at < 0 && config.itens.length >= MAX_SERVICES) return refuse(`Cada comunidade guarda até ${MAX_SERVICES} horários. Remova um antes.`, 409);
    if (at < 0) config.itens.push({ ...item, id: secureToken().slice(0, 16) }); else config.itens[at] = item;
    action = at < 0 ? "CULTO_AO_VIVO_CRIADO" : "CULTO_AO_VIVO_ALTERADO";
  } else if (typeof body.remover === "string") {
    const left = config.itens.filter((item) => item.id !== body.remover);
    if (left.length === config.itens.length) return refuse("Este horário já foi removido.", 404);
    config.itens = left; action = "CULTO_AO_VIVO_REMOVIDO";
    await db.prepare("DELETE FROM configuracoes WHERE chave=?").bind(`${LIVE_NOTICE_PREFIX}${community}:${body.remover}`).run();
  } else if (typeof body.publica === "boolean") { config.publica = body.publica; action = "CULTO_AO_VIVO_PAGINA_PUBLICA"; }
  else return refuse("Nada para salvar.");
  await saveLiveConfig(db, community, access.user.id, config);
  await recordTenantAudit(db, access.context, access.user.id, action, "SUCESSO", { horarios: config.itens.length, publica: config.publica });
  return Response.json(config, { headers });
}
