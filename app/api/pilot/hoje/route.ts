import { getD1 } from "../../../../db";
import { parseCommunityHighlight, topIsLive } from "../../../lib/community-highlight";
import { NO_DAY, readCommunityDay } from "../../../lib/community-day";
import { duesNotice } from "../../../lib/dues";
import { requireTenantPermission } from "../../../lib/tenant";

/**
 * O dia desta pessoa em poucas linhas, para o cartão do mural e para a recepção.
 * Só pede o vínculo: com o plano vencido, o assinante ainda precisa ler o aviso.
 */
export async function GET() {
  const access = await requireTenantPermission("community.view");
  if ("error" in access) return access.error;
  const { context, user } = access, headers = { "Cache-Control": "private, no-store" };
  if (context.communityAccess === "FEED_ONLY") return Response.json({ aviso: null, mostrar: { versiculo: true, evento: true }, evento: null, escala: null, plano: null, ...NO_DAY }, { headers });
  const db = getD1(), id = context.comunidadeId, can = (permission: string) => context.permissions.includes(permission);
  const payer = context.isCommunityOwner || user.system_owner === true;
  const [saved, event, duty, plan, day] = await Promise.all([
    db.prepare("SELECT valor FROM configuracoes WHERE chave = ? LIMIT 1").bind(`community_highlight:${id}`).first<{ valor: string }>(),
    can("events.view") ? db.prepare(`SELECT id, titulo, local, inicia_em AS inicio FROM eventos_comunidade WHERE comunidade_id = ? AND status = 'PUBLICADO'
      AND datetime(COALESCE(termina_em, inicia_em)) >= datetime('now') AND datetime(inicia_em) <= datetime('now', '+14 days') ORDER BY datetime(inicia_em) LIMIT 1`)
      .bind(id).first<{ id: number; titulo: string; local: string | null; inicio: string }>() : null,
    can("schedules.view") ? db.prepare(`SELECT e.id, e.titulo, d.funcao, d.status, e.inicia_em AS inicio FROM escala_designacoes d JOIN escalas_ministerio e ON e.id = d.escala_id AND e.comunidade_id = d.comunidade_id
      WHERE d.comunidade_id = ? AND d.usuario_id = ? AND d.ativo = 1 AND d.status IN ('PENDENTE', 'CONFIRMADA') AND e.status IN ('PUBLICADA', 'AGUARDANDO_CHECKLIST')
      AND datetime(e.termina_em) >= datetime('now') AND datetime(e.inicia_em) <= datetime('now', '+14 days') ORDER BY d.status = 'PENDENTE' DESC, datetime(e.inicia_em) LIMIT 1`)
      .bind(id, user.id).first<{ id: number; titulo: string; funcao: string | null; status: string; inicio: string }>() : null,
    // Dinheiro é assunto de quem assina. Para os demais, nem a consulta acontece.
    payer ? db.prepare("SELECT status, termina_em FROM assinaturas_comunidade WHERE comunidade_id = ?").bind(id).first<{ status: string; termina_em: string | null }>() : null,
    // O resumo é um extra: se ele falhar, o aviso e o plano chegam do mesmo jeito.
    readCommunityDay(db, context, user.id).catch(() => NO_DAY),
  ]);
  let highlight = null;
  try { highlight = saved?.valor ? parseCommunityHighlight(JSON.parse(saved.valor)) : null; } catch { /* O cartão segue sem o aviso; a Gestão mostra o problema. */ }
  return Response.json({
    aviso: highlight && topIsLive(highlight) ? { texto: highlight.topText, cor: highlight.topTone } : null,
    mostrar: { versiculo: highlight?.cardVerse ?? true, evento: highlight?.cardEvent ?? true },
    evento: event ? { id: Number(event.id), titulo: event.titulo, local: event.local || "", inicio: event.inicio } : null,
    escala: duty ? { id: Number(duty.id), titulo: duty.titulo, funcao: duty.funcao || "", inicio: duty.inicio, pendente: duty.status === "PENDENTE" } : null,
    plano: plan ? duesNotice(plan, Date.now()) : null,
    ...day,
  }, { headers });
}
