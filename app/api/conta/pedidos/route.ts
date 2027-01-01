import { getD1 } from "../../../../db";
import { getSessionUser } from "../../../lib/local-auth";
import { readMyAsks } from "../../../lib/my-asks";

const headers = { "Cache-Control": "private, no-store" };
/** Acompanhamento de quem pediu, mesmo antes de participar de qualquer comunidade. */
export async function GET() {
  const user = await getSessionUser();
  if (!user?.ativo) return Response.json({ error: "Faça login para continuar." }, { status: 401, headers });
  return Response.json(await readMyAsks(getD1(), user.id), { headers });
}

/** Desistir de um pedido de célula. O de entrada tem o endereço da própria comunidade. */
export async function DELETE(request: Request) {
  const user = await getSessionUser();
  if (!user?.ativo) return Response.json({ error: "Faça login para continuar." }, { status: 401, headers });
  const id = Number((await request.json().catch(() => null) as { celula?: unknown } | null)?.celula);
  if (!Number.isSafeInteger(id) || id <= 0) return Response.json({ error: "Pedido inválido." }, { status: 400, headers });
  const done = await getD1().prepare("UPDATE celula_solicitacoes SET status = 'CANCELADA', atualizado_em = CURRENT_TIMESTAMP WHERE id = ? AND usuario_id = ? AND status = 'PENDENTE'").bind(id, user.id).run();
  return done.meta.changes ? Response.json({ ok: true }, { headers }) : Response.json({ error: "Este pedido já foi respondido." }, { status: 409, headers });
}
