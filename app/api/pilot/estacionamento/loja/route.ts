import { getD1 } from "../../../../../db";
import { requireTenantPermission } from "../../../../lib/tenant";
import { parkingShopItem } from "../../../../lib/parking-scene";
import {
  beginParkingCheckout,
  ensureParkingShop,
  parkingCheckoutAvailable,
  parkingShopIsPaid,
  parkingShopStatus,
  refreshParkingOrders,
  setParkingShopPricing,
} from "../../../../lib/parking-shop-orders";

const headers = { "Cache-Control": "no-store" };

async function accessShop() {
  const access = await requireTenantPermission("parking.configure");
  if ("error" in access) return { error: access.error } as const;
  const db = getD1();
  const community = access.context.comunidadeId;
  const config = await db.prepare("SELECT ativo FROM estacionamento_configuracoes WHERE comunidade_id=?")
    .bind(community).first<{ ativo: number }>();
  if (!config?.ativo)
    return { error: Response.json({ error: "Estacionamento desativado." }, { status: 423, headers }) } as const;
  await ensureParkingShop(db);
  return { db, community, buyer: access.user.id, owner: !!access.user.system_owner } as const;
}

export async function GET() {
  const access = await accessShop();
  if ("error" in access) return access.error;
  return Response.json(await parkingShopStatus(access.db, access.community, access.owner), { headers });
}

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json") ||
      (request.headers.has("origin") && request.headers.get("origin") !== new URL(request.url).origin))
    return Response.json({ error: "Solicitação inválida." }, { status: 400, headers });
  const access = await accessShop();
  if ("error" in access) return access.error;
  const payload = await readParkingJson(request, 4096).catch(() => null);
  if (!payload || typeof payload !== "object")
    return Response.json({ error: "Solicitação inválida." }, { status: 400, headers });
  try {
    if (payload.action === "pricing") {
      if (!access.owner)
        return Response.json({ error: "Configuração exclusiva do proprietário do site." }, { status: 403, headers });
      if (typeof payload.paid !== "boolean")
        return Response.json({ error: "Modo da loja inválido." }, { status: 400, headers });
      if (payload.paid && !parkingCheckoutAvailable())
        return Response.json({ error: "Configure o Mercado Pago antes de ativar as vendas." }, { status: 409, headers });
      await setParkingShopPricing(access.db, payload.paid, access.buyer);
      return Response.json(await parkingShopStatus(access.db, access.community, access.owner), { headers });
    }
    if (payload.action === "buy" && !(await parkingShopIsPaid(access.db)))
      return Response.json({ error: "A loja está gratuita. Selecione Inserir no cenário." }, { status: 409, headers });
    if (!parkingCheckoutAvailable()) {
      if (payload.action === "refresh")
        return Response.json(await parkingShopStatus(access.db, access.community, access.owner), { headers });
      return Response.json({ error: "Os pagamentos da loja ainda não foram ativados." }, { status: 503, headers });
    }
    if (payload.action === "refresh") {
      await refreshParkingOrders(access.db, access.community);
      return Response.json(await parkingShopStatus(access.db, access.community, access.owner), { headers });
    }
    const item = parkingShopItem(payload.itemId);
    if (payload.action !== "buy" || !item)
      return Response.json({ error: "Modelo não encontrado." }, { status: 404, headers });
    return Response.json(await beginParkingCheckout(access.db, access.community, access.buyer, item), { headers });
  } catch {
    return Response.json({ error: "Não foi possível consultar o Mercado Pago. Tente novamente em instantes." }, { status: 502, headers });
  }
}
import { readParkingJson } from "../../../../lib/parking-request";
