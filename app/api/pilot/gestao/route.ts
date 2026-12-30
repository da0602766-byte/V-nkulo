import { getD1 } from "../../../../db";
import { hierarchyLevel } from "../../../lib/community-hierarchy.mjs";
import { DEFAULT_COMMUNITY_HIGHLIGHT, topIsLive, type CommunityHighlight } from "../../../lib/community-highlight";
import { readManagementReports } from "../../../lib/management-report-data";
import { reportFilters } from "../../../lib/management-reports";
import { canManageRequests, canReadPastoral } from "../../../lib/request-access";
import { pendingTransfer } from "../../../lib/project-ownership";
import { requireTenantPermission } from "../../../lib/tenant";

const headers = { "Cache-Control": "private, no-store" };

/**
 * Resumo da Gestão: o que espera uma decisão desta pessoa e a situação de cada
 * parte. Cada número segue a mesma regra da tela que ele abre; o que a pessoa
 * não pode ver volta como `null`.
 */
export async function GET() {
  const access = await requireTenantPermission("dashboard.view");
  if ("error" in access) return access.error;
  const { context } = access, db = getD1(), id = context.comunidadeId, me = context.userId;
  if (context.communityAccess === "FEED_ONLY") return Response.json({ error: "Esta área não está liberada para você." }, { status: 403, headers });
  const can = (permission: string) => (context.permissions as string[]).includes(permission);
  const lifecycle = can("community.lifecycle.request");
  const number = async (allowed: boolean, sql: string, ...values: unknown[]) => {
    if (!allowed) return null;
    const row = await db.prepare(sql).bind(...values).first<{ total: number }>();
    return Number(row?.total || 0);
  };
  // Uma consulta que falha não derruba o resto da tela.
  const quiet = <T,>(work: Promise<T>) => work.catch(() => null);
  const pastoral = canReadPastoral(context) ? 1 : 0;
  const cells = can("reports.view") && can("cells.view") ? reportFilters(new URLSearchParams({ area: "cells" })) : null;
  const [community, members, entradas, convites, officials, highlight, parking, continuity, semResponsavel, reservas, reports, transfer] = await Promise.all([
    db.prepare("SELECT nome, slug, cidade_publica, status FROM comunidades WHERE id = ?").bind(id).first<{ nome: string; slug: string; cidade_publica: string | null; status: string }>(),
    number(true, "SELECT COUNT(*) AS total FROM usuario_comunidades uc JOIN usuarios u ON u.id = uc.usuario_id AND u.ativo = 1 WHERE uc.comunidade_id = ? AND uc.status = 'ATIVO'", id),
    quiet(number(can("membership.requests.manage"), "SELECT COUNT(*) AS total FROM solicitacoes_entrada_comunidade WHERE comunidade_id = ? AND status = 'PENDENTE' AND usuario_id <> ?", id, me)),
    quiet(number(can("invites.manage"), "SELECT COUNT(*) AS total FROM convites_comunidade WHERE comunidade_id = ? AND status = 'PENDENTE' AND datetime(expira_em) > CURRENT_TIMESTAMP", id)),
    can("leadership.panel.view") ? quiet(db.prepare(
      `SELECT uc.papel, COALESCE(oc.titulo, '') AS titulo FROM usuario_comunidades uc JOIN usuarios u ON u.id = uc.usuario_id AND u.ativo = 1
       LEFT JOIN oficiais_comunidade oc ON oc.usuario_comunidade_id = uc.id
       WHERE uc.comunidade_id = ? AND uc.status = 'ATIVO' AND (uc.papel = 'PASTOR' OR TRIM(COALESCE(oc.titulo, '')) <> '')`,
    ).bind(id).all<{ papel: string; titulo: string }>()) : null,
    can("community.theme.manage") ? quiet(db.prepare("SELECT valor FROM configuracoes WHERE chave = ? LIMIT 1").bind(`community_highlight:${id}`).first<{ valor: string }>()) : null,
    can("parking.configure") ? quiet(db.prepare("SELECT ativo FROM estacionamento_configuracoes WHERE comunidade_id = ?").bind(id).first<{ ativo: number }>()) : null,
    quiet(number(lifecycle, "SELECT COUNT(*) AS total FROM solicitacoes_ciclo_comunidade WHERE comunidade_id = ? AND decisao = 'PENDENTE'", id)),
    // A mesma régua da fila de Pedidos: quem atende só conta o que pode ler.
    quiet(number(canManageRequests(context),
      `SELECT COUNT(*) AS total FROM solicitacao_repositorio_itens ri
       JOIN solicitacao_repositorios r ON r.id = ri.repositorio_id AND r.comunidade_id = ri.comunidade_id AND r.status = 'ATIVO'
       JOIN solicitacoes_comunidade s ON s.id = ri.solicitacao_id AND s.comunidade_id = ri.comunidade_id
       WHERE ri.comunidade_id = ?1 AND ri.finalizado_em IS NULL AND ri.responsavel_usuario_id IS NULL AND s.solicitante_id <> ?2
         AND (EXISTS (SELECT 1 FROM solicitacao_destinatarios d WHERE d.solicitacao_id = s.id AND d.comunidade_id = s.comunidade_id AND d.usuario_id = ?2)
           OR ((?3 = 1 OR (s.tipo <> 'ACONSELHAMENTO' AND s.visibilidade <> 'PASTORAL'))
             AND (r.tipo IN ('ORACAO', 'VISITA') OR NOT EXISTS (SELECT 1 FROM solicitacao_destinatarios g WHERE g.solicitacao_id = s.id))))`,
      id, me, pastoral)),
    quiet(number((context.modules as string[]).includes("parking") && ["parking.entry", "parking.exit", "parking.edit", "parking.configure"].some(can),
      "SELECT COUNT(*) AS total FROM estacionamento_reservas WHERE comunidade_id = ? AND status = 'PENDENTE' AND datetime(fim_em) > CURRENT_TIMESTAMP", id)),
    cells ? quiet(readManagementReports(db, context, { ...cells, queue: true }, 0)) : null,
    context.papel === "ADMIN_COMUNIDADE" && !context.isCommunityOwner ? quiet(pendingTransfer(db, id)) : null,
  ]);
  if (!community) return Response.json({ error: "Comunidade não encontrada." }, { status: 404, headers });
  let top: CommunityHighlight = DEFAULT_COMMUNITY_HIGHLIGHT;
  try { if (highlight?.valor) top = { ...top, ...JSON.parse(highlight.valor) as Partial<CommunityHighlight> }; } catch { /* Sem destaque legível, não há destaque no ar. */ }
  return Response.json({
    comunidade: { nome: community.nome, slug: community.slug, cidade: community.cidade_publica || "", ativa: community.status === "ATIVA" },
    membros: members || 0,
    entradas, convites,
    lideres: officials ? officials.results.filter((item) => hierarchyLevel(item.titulo, item.papel) > 0).length : null,
    destaque: can("community.theme.manage") ? topIsLive(top) : null,
    estacionamento: can("parking.configure") ? Boolean(parking?.ativo) : null,
    continuidade: lifecycle ? Boolean(continuity) : null,
    convidado: transfer?.para === me,
    semResponsavel: semResponsavel || 0, reservas: reservas || 0, celulas: reports?.metrics.overdue || 0,
  }, { headers });
}
