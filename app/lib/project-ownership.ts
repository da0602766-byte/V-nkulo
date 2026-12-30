import type { getD1 } from "../../db";
import { getSubscription, listCommercialPlans } from "./commerce";
import { formatPlanPrice, PLAN_LIMITS } from "./commerce-types";
import { verifyPassword } from "./local-auth";
import type { TenantContext } from "./tenant";

type Database = ReturnType<typeof getD1>;
export const planChangeKey = (communityId: number) => `plan_change:${communityId}`;
export const transferKey = (communityId: number) => `owner_transfer:${communityId}`;
export const TRANSFER_DAYS = 7;

export type PlanChange = { planoId: string; nome: string; em: string; por: number };
export type Transfer = { id: string; de: number; para: number; em: string; ate: string };

async function stored(db: Database, key: string) {
  const row = await db.prepare("SELECT valor FROM configuracoes WHERE chave = ? LIMIT 1").bind(key).first<{ valor: string }>();
  try {
    const value = JSON.parse(row?.valor || "null") as unknown;
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch { return null; }
}

export async function pendingPlanChange(db: Database, communityId: number): Promise<PlanChange | null> {
  const value = await stored(db, planChangeKey(communityId));
  return value ? { planoId: String(value.planoId || ""), nome: String(value.nome || ""), em: String(value.em || ""), por: Number(value.por) || 0 } : null;
}

/** Só vale enquanto não venceu e quem pediu ainda é quem responde pelo projeto. */
export async function pendingTransfer(db: Database, communityId: number): Promise<Transfer | null> {
  const value = await stored(db, transferKey(communityId));
  if (!value) return null;
  const transfer = { id: String(value.id || ""), de: Number(value.de) || 0, para: Number(value.para) || 0, em: String(value.em || ""), ate: String(value.ate || "") };
  if (!transfer.id || !transfer.de || !transfer.para || !(Date.parse(transfer.ate) > Date.now())) return null;
  const owner = await db.prepare("SELECT 1 AS ok FROM comunidades WHERE id = ? AND proprietario_usuario_id = ? LIMIT 1").bind(communityId, transfer.de).first();
  return owner ? transfer : null;
}

export async function passwordMatches(db: Database, userId: number, password: string) {
  const row = await db.prepare("SELECT senha_hash, senha_salt FROM usuarios WHERE id = ? AND ativo = 1 LIMIT 1").bind(userId)
    .first<{ senha_hash: string | null; senha_salt: string | null }>();
  return Boolean(row?.senha_hash && row.senha_salt && await verifyPassword(password, row.senha_salt, row.senha_hash));
}

/** Plano, uso e responsável. Preço e limites saem do contrato, não do catálogo. */
export async function loadProject(db: Database, context: TenantContext) {
  const id = context.comunidadeId;
  const [subscription, row, usage, plans, change, transfer, administrators] = await Promise.all([
    getSubscription(id),
    db.prepare("SELECT status, termina_em FROM assinaturas_comunidade WHERE comunidade_id = ?").bind(id).first<{ status: string; termina_em: string | null }>(),
    db.prepare(
      `SELECT (SELECT COUNT(*) FROM usuario_comunidades WHERE comunidade_id = ?1 AND status = 'ATIVO') AS usuarios,
        (SELECT COUNT(*) FROM usuario_comunidades WHERE comunidade_id = ?1 AND status = 'ATIVO' AND papel IN ('ADMIN_COMUNIDADE','SUPERADMIN','PASTOR')) AS administradores,
        (SELECT COUNT(*) FROM visitantes WHERE comunidade_id = ?1 AND ativo = 1) AS cadastros,
        (SELECT COUNT(*) FROM celulas WHERE comunidade_id = ?1 AND ativo = 1) AS celulas,
        (SELECT COUNT(*) FROM ministerios_comunidade WHERE comunidade_id = ?1 AND status = 'ATIVO') AS ministerios`,
    ).bind(id).first<Record<string, number>>(),
    listCommercialPlans(),
    pendingPlanChange(db, id),
    pendingTransfer(db, id),
    db.prepare(
      `SELECT u.id, u.nome, COALESCE(u.foto_perfil, '') AS foto, uc.papel, COALESCE(oc.titulo, '') AS titulo, CASE WHEN c.proprietario_usuario_id = u.id THEN 1 ELSE 0 END AS dono
       FROM comunidades c JOIN usuarios u ON u.ativo = 1
       LEFT JOIN usuario_comunidades uc ON uc.comunidade_id = c.id AND uc.usuario_id = u.id AND uc.status = 'ATIVO'
       LEFT JOIN oficiais_comunidade oc ON oc.usuario_comunidade_id = uc.id
       WHERE c.id = ? AND (u.id = c.proprietario_usuario_id OR uc.papel = 'ADMIN_COMUNIDADE') ORDER BY u.nome LIMIT 60`,
    ).bind(id).all<{ id: number; nome: string; foto: string; papel: string | null; titulo: string; dono: number }>(),
  ]);
  const person = (item: (typeof administrators.results)[number]) => ({ id: Number(item.id), nome: item.nome, foto: item.foto, papel: item.papel || "ADMIN_COMUNIDADE", titulo: item.titulo });
  const owner = administrators.results.find((item) => Number(item.dono) === 1);
  const limits = subscription?.plan.limites;
  return {
    plano: subscription ? { id: subscription.plan.id, nome: subscription.plan.nome, preco: formatPlanPrice(subscription.plan), status: subscription.active ? "ATIVA" : row?.status === "ATIVA" ? "VENCIDA" : row?.status || "ENCERRADA", terminaEm: row?.termina_em || null } : null,
    responsavel: owner ? person(owner) : null,
    uso: PLAN_LIMITS.map(({ key, label }) => ({ id: key, nome: key === "usuarios" ? "Pessoas" : key === "cadastros" ? "Visitantes" : label, usado: Number(usage?.[key] || 0), limite: limits?.[key] ?? null })),
    planos: plans.filter((plan) => (plan.ativo && plan.contratavel) || plan.id === subscription?.plan.id)
      .map((plan) => ({ id: plan.id, nome: plan.nome, descricao: plan.descricao, preco: formatPlanPrice(plan) })),
    pedido: change,
    passagem: transfer ? { para: transfer.para, nome: administrators.results.find((item) => Number(item.id) === transfer.para)?.nome || "Outra pessoa", ate: transfer.ate } : null,
    administradores: administrators.results.filter((item) => Number(item.dono) !== 1).map(person),
  };
}

/**
 * Troca quem responde pelo projeto. Tudo acontece junto ou nada acontece: cada
 * passo depois do primeiro só roda se a comunidade já passou para a pessoa nova
 * e o convite de passagem ainda é o mesmo.
 */
export async function completeTransfer(db: Database, communityId: number, transfer: Transfer) {
  const key = transferKey(communityId);
  const passed = `EXISTS(SELECT 1 FROM comunidades WHERE id = ? AND proprietario_usuario_id = ?)
    AND EXISTS(SELECT 1 FROM configuracoes WHERE chave = ? AND json_valid(valor) AND json_extract(valor, '$.id') = ?)`;
  const guard = [communityId, transfer.para, key, transfer.id] as const;
  const results = await db.batch([
    db.prepare(
      `UPDATE comunidades SET proprietario_usuario_id = ? WHERE id = ? AND proprietario_usuario_id = ? AND status = 'ATIVA'
        AND EXISTS(SELECT 1 FROM configuracoes WHERE chave = ? AND json_valid(valor) AND json_extract(valor, '$.id') = ? AND datetime(json_extract(valor, '$.ate')) > CURRENT_TIMESTAMP)
        AND EXISTS(SELECT 1 FROM usuario_comunidades uc JOIN usuarios u ON u.id = uc.usuario_id AND u.ativo = 1
          WHERE uc.usuario_id = ? AND uc.comunidade_id = ? AND uc.status = 'ATIVO' AND uc.papel = 'ADMIN_COMUNIDADE')`,
    ).bind(transfer.para, communityId, transfer.de, key, transfer.id, transfer.para, communityId),
    // Quem passou o projeto continua administrando a comunidade.
    db.prepare(`UPDATE usuario_comunidades SET papel = 'ADMIN_COMUNIDADE', status = 'ATIVO' WHERE usuario_id = ? AND comunidade_id = ? AND ${passed}`).bind(transfer.de, communityId, ...guard),
    db.prepare(`INSERT INTO usuario_comunidades(usuario_id, comunidade_id, papel, status) SELECT ?, ?, 'ADMIN_COMUNIDADE', 'ATIVO'
      WHERE ${passed} AND NOT EXISTS(SELECT 1 FROM usuario_comunidades WHERE usuario_id = ? AND comunidade_id = ?)`).bind(transfer.de, communityId, ...guard, transfer.de, communityId),
    // Links de cadastro e o envio de relatórios seguem quem responde pelo projeto.
    db.prepare(`UPDATE links_cadastro_membros SET criado_por = ? WHERE comunidade_origem_id = ? AND criado_por = ? AND ${passed}`).bind(transfer.para, communityId, transfer.de, ...guard),
    db.prepare(`DELETE FROM relatorios_agendamentos WHERE comunidade_id = ? AND usuario_id = ? AND ${passed}`).bind(communityId, transfer.para, ...guard),
    db.prepare(`UPDATE relatorios_agendamentos SET usuario_id = ? WHERE comunidade_id = ? AND usuario_id = ? AND ${passed}`).bind(transfer.para, communityId, transfer.de, ...guard),
    // Convites com poderes que só a pessoa anterior podia dar deixam de valer.
    db.prepare(`UPDATE convites_comunidade SET status = 'REVOGADO' WHERE comunidade_id = ? AND criado_por = ? AND status = 'PENDENTE' AND papel <> 'MEMBRO' AND ${passed}`).bind(communityId, transfer.de, ...guard),
    db.prepare(`INSERT INTO auditoria_piloto(comunidade_id, usuario_id, evento, resultado, metadados) SELECT ?, ?, 'PROJETO_PASSAGEM_ACEITA', 'SUCESSO', ? WHERE ${passed}`)
      .bind(communityId, transfer.para, JSON.stringify({ deUsuarioId: transfer.de }), ...guard),
    db.prepare(`DELETE FROM configuracoes WHERE chave = ? AND ${passed}`).bind(key, ...guard),
  ]);
  return Boolean(results[0].meta.changes);
}
