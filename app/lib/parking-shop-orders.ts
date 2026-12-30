import { getRuntimeEnv } from "../../db/runtime-env";
import type { ParkingShopItem, ParkingShopStatus } from "./parking-scene";

type Purchase = {
  id: string;
  item_id: string;
  centavos: number;
  estado: "creating" | "pending" | "paid" | "closed";
  provider_id: string | null;
  checkout_url: string | null;
};

type ProviderOrder = {
  id: string;
  type: string;
  processing_mode: string;
  currency?: string;
  currency_id?: string;
  external_reference: string;
  total_amount: string;
  total_paid_amount: string;
  status: string;
  status_detail: string;
  checkout_url?: string;
};

const api = "https://api.mercadopago.com/v1/orders";
const orderIdPattern = /^ORD[A-Z0-9]{10,60}$/;
// Volta para o domínio em que a compra começou, e não para o endereço antigo.
function checkoutReturnUrl() {
  const origin = String(getRuntimeEnv().VINKULO_PUBLIC_ORIGIN || "https://vinkulo.tech").trim().replace(/\/+$/, "");
  return `${origin}/painel?view=estacionamento&loja=retorno`;
}
const activeStates = "'creating', 'pending', 'paid'";

export function parkingCheckoutAvailable() {
  const env = getRuntimeEnv();
  return Boolean(env.MERCADO_PAGO_ACCESS_TOKEN && env.MERCADO_PAGO_WEBHOOK_SECRET);
}

export async function ensureParkingShop(db: D1Database) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS estacionamento_loja_pedidos (
      id TEXT PRIMARY KEY,
      comunidade_id INTEGER NOT NULL,
      comprador_id INTEGER NOT NULL,
      item_id TEXT NOT NULL,
      centavos INTEGER NOT NULL,
      estado TEXT NOT NULL DEFAULT 'creating' CHECK (estado IN ('creating','pending','paid','closed')),
      provider_id TEXT UNIQUE,
      checkout_url TEXT,
      criado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`),
    db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS estacionamento_loja_pedido_ativo
      ON estacionamento_loja_pedidos (comunidade_id, item_id)
      WHERE estado IN (${activeStates})`),
    db.prepare(`CREATE TABLE IF NOT EXISTS estacionamento_loja_configuracao (
      id INTEGER PRIMARY KEY CHECK (id=1),
      pago INTEGER NOT NULL CHECK (pago IN (0,1)),
      atualizado_por INTEGER NOT NULL,
      atualizado_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`),
  ]);
}

export async function parkingShopIsPaid(db: D1Database) {
  const row = await db.prepare("SELECT pago FROM estacionamento_loja_configuracao WHERE id=1")
    .first<{ pago: number }>();
  return row?.pago === 1;
}

export async function setParkingShopPricing(db: D1Database, paid: boolean, userId: number) {
  await db.prepare(`INSERT INTO estacionamento_loja_configuracao(id,pago,atualizado_por)
    VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET
      pago=excluded.pago, atualizado_por=excluded.atualizado_por, atualizado_em=CURRENT_TIMESTAMP`)
    .bind(Number(paid), userId).run();
}

export async function parkingShopStatus(
  db: D1Database, community: number, canManagePricing = false,
): Promise<ParkingShopStatus> {
  const [{ results }, paid] = await Promise.all([
    db.prepare(`SELECT item_id, estado FROM estacionamento_loja_pedidos
      WHERE comunidade_id=? AND estado IN (${activeStates})`).bind(community).all<Purchase>(),
    parkingShopIsPaid(db),
  ]);
  return {
    mode: paid ? "paid" : "free",
    available: parkingCheckoutAvailable(),
    canManagePricing,
    owned: results.filter((row) => row.estado === "paid").map((row) => row.item_id),
    pending: results.filter((row) => row.estado !== "paid").map((row) => row.item_id),
  };
}

async function mercadoPago(url: string, init?: RequestInit): Promise<ProviderOrder> {
  const response = await fetch(url, {
    ...init,
    redirect: "error",
    signal: AbortSignal.timeout(9000),
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${getRuntimeEnv().MERCADO_PAGO_ACCESS_TOKEN}`,
      ...init?.headers,
    },
  });
  if (!response.ok) throw new Error("Falha na comunicação com o Mercado Pago.");
  return await response.json() as ProviderOrder;
}

async function updatePurchase(db: D1Database, order: ProviderOrder) {
  if (!orderIdPattern.test(order.id) || order.type !== "online" ||
      order.processing_mode !== "manual" || (order.currency ?? order.currency_id) !== "BRL")
    return;
  const row = await db.prepare("SELECT * FROM estacionamento_loja_pedidos WHERE id=?")
    .bind(order.external_reference).first<Purchase>();
  if (!row || (row.provider_id && row.provider_id !== order.id) ||
      Number(order.total_amount) !== row.centavos / 100) return;

  const paid = order.status === "processed" && order.status_detail === "accredited" &&
    Number(order.total_paid_amount) === row.centavos / 100;
  const canceled = ["canceled", "cancelled", "expired", "failed"].includes(order.status);
  const reversed = ["refunded", "charged_back", "charged_back_in_process"].includes(order.status);
  const checkout = order.checkout_url && new URL(order.checkout_url);
  const url = checkout && checkout.protocol === "https:" && !checkout.username && !checkout.password &&
    ["www.mercadopago.com.br", "www.mercadopago.com"].includes(checkout.hostname)
    ? checkout.href : null;

  await db.prepare(`UPDATE estacionamento_loja_pedidos SET
    provider_id=COALESCE(provider_id, ?), checkout_url=COALESCE(?, checkout_url),
    estado=CASE
      WHEN estado='closed' OR ? THEN 'closed'
      WHEN estado='paid' OR ? THEN 'paid'
      WHEN ? THEN 'closed'
      ELSE 'pending'
    END
    WHERE id=? AND (provider_id IS NULL OR provider_id=?)`)
    .bind(order.id, url, reversed ? 1 : 0, paid ? 1 : 0, canceled ? 1 : 0, row.id, order.id).run();
}

export async function reconcileParkingOrder(db: D1Database, id: string) {
  if (!orderIdPattern.test(id)) return;
  const order = await mercadoPago(`${api}/${id}`);
  if (order.id !== id) throw new Error("O Mercado Pago devolveu outro pedido.");
  await updatePurchase(db, order);
}

export async function refreshParkingOrders(db: D1Database, community: number) {
  const rows = await db.prepare(
    `SELECT provider_id FROM estacionamento_loja_pedidos
     WHERE comunidade_id=? AND estado='pending' AND provider_id IS NOT NULL
     ORDER BY criado_em DESC LIMIT 20`,
  ).bind(community).all<{ provider_id: string }>();
  await Promise.all(rows.results.map((row) => reconcileParkingOrder(db, row.provider_id)));
}

export async function beginParkingCheckout(db: D1Database, community: number, buyerId: number, item: ParkingShopItem) {
  const active = () => db.prepare(
    `SELECT * FROM estacionamento_loja_pedidos WHERE comunidade_id=? AND item_id=? AND estado IN (${activeStates})`,
  ).bind(community, item.id).first<Purchase>();
  let row = await active();
  if (row?.estado === "pending" && row.provider_id) {
    await reconcileParkingOrder(db, row.provider_id);
    row = await active();
  }
  if (!row) {
    await db.prepare(`INSERT INTO estacionamento_loja_pedidos
      (id,comunidade_id,comprador_id,item_id,centavos) VALUES (?,?,?,?,?)
      ON CONFLICT DO NOTHING`).bind(crypto.randomUUID(), community, buyerId, item.id, item.price).run();
    row = await active();
  }
  if (!row) throw new Error("Não foi possível iniciar o pedido.");
  if (row.estado === "paid") return { owned: true };
  if (!row.checkout_url) {
    // Reuse the same reference and amount on retries, including after a network timeout.
    const price = (row.centavos / 100).toFixed(2);
    const order = await mercadoPago(api, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Idempotency-Key": row.id },
      body: JSON.stringify({
        type: "online",
        processing_mode: "manual",
        external_reference: row.id,
        total_amount: price,
        expiration_time: "P1D",
        items: [{ title: item.name, unit_price: price, quantity: 1 }],
        config: {
          online: { success_url: checkoutReturnUrl(), failure_url: checkoutReturnUrl(), pending_url: checkoutReturnUrl(), auto_return: "approved" },
          payment_method: { not_allowed_types: ["ticket", "account_money", "wallet"], max_installments: 1 },
        },
      }),
    });
    if (order.external_reference !== row.id) throw new Error("O Mercado Pago devolveu outro pedido.");
    await updatePurchase(db, order);
    row = await active();
  }
  if (row?.estado === "paid") return { owned: true };
  if (!row?.checkout_url) throw new Error("O Mercado Pago não disponibilizou o link de pagamento.");
  return { checkoutUrl: row.checkout_url };
}

export async function verifyParkingWebhook(request: Request, id: string) {
  const secret = getRuntimeEnv().MERCADO_PAGO_WEBHOOK_SECRET;
  const requestId = request.headers.get("x-request-id");
  const parts = new URLSearchParams(request.headers.get("x-signature")?.replace(/,\s*/g, "&") || "");
  const timestamp = parts.get("ts");
  const digest = parts.get("v1");
  if (!secret || !requestId || !orderIdPattern.test(id) || !timestamp || !/^\d{10,13}$/.test(timestamp) ||
      !digest || !/^[a-f0-9]{64}$/i.test(digest)) return false;
  const time = Number(timestamp) * (timestamp.length === 10 ? 1000 : 1);
  if (Math.abs(Date.now() - time) > 5 * 60 * 1000) return false;
  const encode = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encode.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const signature = Uint8Array.from(digest.match(/../g)!, (hex) => Number.parseInt(hex, 16));
  const manifest = `id:${id.toLowerCase()};request-id:${requestId};ts:${timestamp};`;
  return crypto.subtle.verify("HMAC", key, signature, encode.encode(manifest));
}
