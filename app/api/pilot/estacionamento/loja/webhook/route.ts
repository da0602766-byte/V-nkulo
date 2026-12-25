import { getD1 } from "../../../../../../db";
import {
  ensureParkingShop,
  parkingCheckoutAvailable,
  reconcileParkingOrder,
  verifyParkingWebhook,
} from "../../../../../lib/parking-shop-orders";

export async function POST(request: Request) {
  if (!parkingCheckoutAvailable()) return new Response(null, { status: 503 });
  const params = new URL(request.url).searchParams;
  const id = params.get("data.id") || "";
  if (!(await verifyParkingWebhook(request, id))) return new Response(null, { status: 401 });
  const db = getD1();
  try {
    await ensureParkingShop(db);
    await reconcileParkingOrder(db, id);
    return new Response(null, { status: 200 });
  } catch {
    return new Response(null, { status: 502 });
  }
}
