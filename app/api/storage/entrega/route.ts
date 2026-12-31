import { getD1 } from "../../../../db";
import { HANDOFF_BYTES, putParcel } from "../../../lib/device-handoff";
import { getSessionUser } from "../../../lib/local-auth";
import { overLimit } from "../../../lib/send-limits";

const headers = { "Cache-Control": "no-store" };
/** Recebe o arquivo que a tela montou e devolve um endereço de uso imediato. Nada é gravado. */
export async function PUT(request: Request) {
  const user = await getSessionUser();
  if (!user?.ativo) return Response.json({ error: "Entre na sua conta para baixar." }, { status: 401, headers });
  if (Number(request.headers.get("content-length")) > HANDOFF_BYTES) return Response.json({ error: "Use arquivos de até 20 MB." }, { status: 413, headers });
  const refused = await overLimit(getD1(), "entrega", user.id);
  if (refused) return refused;
  const bytes = await request.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > HANDOFF_BYTES) return Response.json({ error: "Use arquivos de até 20 MB." }, { status: bytes.byteLength ? 413 : 400, headers });
  let name = "arquivo";
  try { name = decodeURIComponent(request.headers.get("x-vinkulo-name") || name).slice(0, 200); } catch { /* Fica o nome padrão. */ }
  const token = putParcel(user.id, name, request.headers.get("content-type") || "", bytes);
  if (!token) return Response.json({ error: "Muitos arquivos estão sendo baixados agora. Tente de novo em um minuto." }, { status: 503, headers });
  return Response.json({ url: `/api/storage/entrega/${token}?download=1` }, { status: 201, headers });
}
