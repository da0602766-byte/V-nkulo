import { getD1 } from "../../../../db";
import { requireGlobalOwner } from "../../../lib/access-security";
import { countAudience, listNotices, NOTICE_AUDIENCES, removeNotice, sendNotice, type NoticeAudience } from "../../../lib/owner-notices";
import { NOTICE_STEPS, type NoticeStep } from "../../../lib/notice-step";
import { countSend, limitResponse, per } from "../../../lib/send-limits";

const reply = (value: unknown, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
const text = (value: unknown, most: number) => String(value ?? "").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim().slice(0, most);
async function owner(request?: Request) {
  const access = await requireGlobalOwner();
  if ("error" in access) return access;
  if (request && (request.headers.get("origin") !== new URL(request.url).origin || request.headers.get("sec-fetch-site") === "cross-site")) return { error: reply({ error: "Origem da solicitação não autorizada." }, 403) };
  return access;
}
const target = async (publico: unknown, community: unknown) => {
  const audience = String(publico || "") as NoticeAudience, id = Number(community || 0);
  if (!NOTICE_AUDIENCES.includes(audience) || !Number.isSafeInteger(id) || id < 0) return null;
  const found = id ? await getD1().prepare("SELECT nome FROM comunidades WHERE id=? AND status='ATIVA'").bind(id).first<{ nome: string }>() : { nome: "" };
  return found ? { publico: audience, comunidadeId: id, comunidade: found.nome } : null;
};

/** Histórico; com `publico`, quantas pessoas receberiam. */
export async function GET(request: Request) {
  const access = await owner(); if ("error" in access) return access.error;
  const params = new URL(request.url).searchParams;
  if (params.has("publico")) {
    const to = await target(params.get("publico"), params.get("comunidadeId"));
    return to ? reply({ total: await countAudience(getD1(), to.publico, to.comunidadeId) }) : reply({ error: "Escolha quem recebe." }, 400);
  }
  return reply({ avisos: await listNotices(getD1()) });
}
export async function POST(request: Request) {
  const access = await owner(request); if ("error" in access) return access.error;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null, db = getD1();
  const titulo = text(body?.titulo, 120), texto = text(body?.texto, 500), to = await target(body?.publico, body?.comunidadeId);
  if (titulo.length < 3 || texto.length < 5) return reply({ error: "Escreva um título e a mensagem." }, 400);
  if (!to) return reply({ error: "Escolha quem recebe." }, 400);
  const passo = (body?.passo === undefined ? "LER" : body.passo) as NoticeStep;
  if (!NOTICE_STEPS.includes(passo)) return reply({ error: "Escolha o que acontece ao abrir." }, 400);
  // Quantidade vista na tela: se mudou muito desde então, confirma de novo.
  const total = await countAudience(db, to.publico, to.comunidadeId);
  if (!total) return reply({ error: "Ninguém receberia este aviso." }, 409);
  if (Number(body?.total) !== total) return reply({ error: `Agora são ${total} pessoas. Confira e envie de novo.`, total }, 409);
  const limit = await countSend(db, "aviso-geral", access.user.id, per(2, 8, 20));
  if (!limit.ok) return limitResponse(limit, "enviar avisos gerais");
  return reply({ aviso: await sendNotice(db, access.user.id, { titulo, texto, ...to, importante: body?.importante === true, passo }) });
}
export async function DELETE(request: Request) {
  const access = await owner(request); if ("error" in access) return access.error;
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!/^[0-9a-f-]{36}$/.test(id)) return reply({ error: "Aviso inválido." }, 400);
  return await removeNotice(getD1(), access.user.id, id) ? reply({ ok: true }) : reply({ error: "Aviso não encontrado." }, 404);
}
