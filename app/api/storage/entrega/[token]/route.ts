import { readParcel } from "../../../../lib/device-handoff";
import { getSessionUser } from "../../../../lib/local-auth";

/** Entrega o arquivo só para quem o enviou, sempre como download. */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const user = await getSessionUser(), { token } = await params;
  const item = user?.ativo && /^[0-9a-f]{64}$/.test(token) ? readParcel(user.id, token) : null;
  if (!item) return new Response("O prazo deste download acabou. Volte ao Vínkulo e toque em salvar de novo.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  return new Response(item.bytes, { headers: { "Content-Type": item.type, "Content-Length": String(item.bytes.byteLength), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Disposition": `attachment; filename="${item.name}"` } });
}
