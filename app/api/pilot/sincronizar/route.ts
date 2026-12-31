import { getD1 } from "../../../../db";
import { privateHash } from "../../../lib/access-security";
import { parseCommunityHighlight, topIsLive } from "../../../lib/community-highlight";
import { changesSince, parseKnown } from "../../../lib/navigation-sync";
import { postGroups } from "../../../lib/post-audience";
import { overLimit } from "../../../lib/send-limits";
import { requireTenantPermission } from "../../../lib/tenant";
import { GET as readSchedules } from "../escalas/route";
import { GET as readEvents } from "../eventos/route";
import { GET as readPosts } from "../publicacoes/route";

const headers = { "Cache-Control": "no-store" };
type Row = Record<string, unknown> & { id: number };
/** Cada parte passa pela rota que já existe, com as mesmas permissões. Sem acesso, a parte vem vazia. */
async function part(read: (request: Request) => Promise<Response>, url: string) {
  const response = await read(new Request(url));
  if (response.ok) return await response.json() as Record<string, unknown>;
  if (response.status === 403 || response.status === 402) return {};
  throw new Error("sync");
}
const brief = (event: Row): Row => ({ id: Number(event.id), titulo: event.titulo, descricao: event.descricao, inicia_em: event.inicia_em, termina_em: event.termina_em, local: event.local, status: event.status, criado_por: event.criado_por, categoria: event.categoria, capacidade: event.capacidade, confirmacoes: event.confirmacoes, minha_confirmacao: event.minha_confirmacao, reservas_abrem_em: event.reservas_abrem_em });

/**
 * Sincronização leve: a semana do mural, os próximos eventos, as escalas da
 * pessoa e o aviso do dia. Nada fica guardado aqui sobre o navegador; ele conta
 * o que tem e recebe só o que foi criado, alterado ou retirado.
 */
export async function POST(request: Request) {
  const access = await requireTenantPermission("feed.view");
  if ("error" in access) return access.error;
  const db = getD1(), { context, user } = access;
  const blocked = await overLimit(db, "sincronizar", user.id);
  if (blocked) return blocked;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return Response.json({ error: "Não foi possível atualizar agora." }, { status: 400, headers });
  const groups = await postGroups(db, context);
  // Mudou qualquer acesso, muda o escopo, e a cópia antiga inteira deixa de valer.
  const escopo = (await privateHash("copia", JSON.stringify([user.id, context.comunidadeId, context.papel, context.communityAccess, context.hierarchy?.level ?? 0, [...context.permissions].sort(), [...context.modules].sort(), groups.map((group) => `${group.k}${group.id}`).sort()]))).slice(0, 32);
  const same = body.escopo === escopo, known = (value: unknown) => (same ? parseKnown(value) : []);
  const from = new Date(), until = new Date(from.getTime() + 60 * 86_400_000), base = new URL("/api/pilot/", request.url);
  try {
    const [feed, events, schedules, notice] = await Promise.all([
      part(readPosts, new URL("publicacoes?semana=1", base).href), part(readEvents, new URL(`eventos?limite=30&de=${from.toISOString()}&ate=${until.toISOString()}`, base).href),
      part(readSchedules, new URL("escalas?filtro=minhas&limite=6", base).href), context.communityAccess === "FEED_ONLY" ? null : db.prepare("SELECT valor FROM configuracoes WHERE chave = ? LIMIT 1").bind(`community_highlight:${context.comunidadeId}`).first<{ valor: string }>(),
    ]);
    let aviso = "";
    try { const highlight = notice?.valor ? parseCommunityHighlight(JSON.parse(notice.valor)) : null; if (highlight && topIsLive(highlight)) aviso = highlight.topText; } catch { /* Sem aviso legível, o começo segue sem ele. */ }
    return Response.json({
      usuario: user.id, comunidade: context.comunidadeId, escopo, completo: !same, aviso,
      publicacoes: changesSince((feed.publicacoes || []) as Row[], known(body.publicacoes)), nextCursor: feed.nextCursor || null, hasMore: Boolean(feed.hasMore),
      eventos: changesSince(((events.eventos || []) as Row[]).map(brief), known(body.eventos)), escalas: changesSince((schedules.escalas || []) as Row[], known(body.escalas)), em: from.toISOString(),
    }, { headers });
  } catch { return Response.json({ error: "Não foi possível atualizar agora. Tente de novo." }, { status: 503, headers }); }
}
