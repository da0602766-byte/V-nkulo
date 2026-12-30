import { getD1 } from "../../../../db";
import { rateLimit } from "../../../lib/access-security";
import { listCommercialPlans } from "../../../lib/commerce";
import { findSystemOwnerAccount } from "../../../lib/local-auth";
import { completeTransfer, loadProject, passwordMatches, pendingPlanChange, pendingTransfer, planChangeKey, TRANSFER_DAYS, transferKey, type PlanChange, type Transfer } from "../../../lib/project-ownership";
import { createSystemNotification } from "../../../lib/system-notifications";
import { requireTenantPermission } from "../../../lib/tenant";
import { recordTenantAudit } from "../../../lib/tenant-audit";

const headers = { "Cache-Control": "private, no-store" };
const HERE = "/painel?view=comunidade&secao=assinatura";
const fail = (error: string, status: number) => Response.json({ error }, { status, headers });

const SAVE = `INSERT INTO configuracoes (chave, valor, atualizado_por, atualizado_em) VALUES (?, ?, ?, CURRENT_TIMESTAMP)
  ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_por = excluded.atualizado_por, atualizado_em = CURRENT_TIMESTAMP`;

export async function GET() {
  const access = await requireTenantPermission("dashboard.view");
  if ("error" in access) return access.error;
  const { context, user } = access, db = getD1();
  if (context.communityAccess === "FEED_ONLY") return fail("Só quem responde pelo projeto vê a assinatura.", 403);
  if (context.isCommunityOwner || context.isOwner) return Response.json({ papel: context.isCommunityOwner ? "RESPONSAVEL" : "SUPORTE", ...await loadProject(db, context) }, { headers });
  // Quem foi escolhido para receber o projeto vê só o convite para aceitar.
  const transfer = await pendingTransfer(db, context.comunidadeId);
  if (transfer?.para !== user.id) return fail("Só quem responde pelo projeto vê a assinatura.", 403);
  const from = await db.prepare("SELECT nome FROM usuarios WHERE id = ?").bind(transfer.de).first<{ nome: string }>();
  return Response.json({ papel: "CONVIDADO", convite: { de: from?.nome || "Quem responde hoje", comunidade: context.comunidadeNome, ate: transfer.ate } }, { headers });
}

export async function POST(request: Request) {
  const access = await requireTenantPermission("dashboard.view");
  if ("error" in access) return access.error;
  const { context, user } = access, db = getD1(), id = context.comunidadeId;
  if (context.communityAccess === "FEED_ONLY") return fail("Ação não permitida.", 403);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const action = String(body?.acao || "");
  const owner = context.isCommunityOwner;
  const drop = (key: string, valueId?: string) => valueId
    ? db.prepare("DELETE FROM configuracoes WHERE chave = ? AND json_valid(valor) AND json_extract(valor, '$.id') = ?").bind(key, valueId).run()
    : db.prepare("DELETE FROM configuracoes WHERE chave = ?").bind(key).run();
  const tell = (usuarioId: number, titulo: string, mensagem: string, destinoRota = HERE) => createSystemNotification(db, {
    tipo: "IMPORTANTE", titulo, mensagem, area: "USUARIOS", usuarioId, comunidadeId: destinoRota === HERE ? id : null, destinoRota, criadoPor: user.nome,
  });

  if (action === "PEDIR_PLANO") {
    if (!owner) return fail("Só quem responde pelo projeto pede a mudança de plano.", 403);
    const plan = (await listCommercialPlans()).find((item) => item.id === String(body?.planoId || "") && item.ativo && item.contratavel);
    if (!plan) return fail("Este plano não está disponível agora.", 404);
    const current = await db.prepare("SELECT plano_id FROM assinaturas_comunidade WHERE comunidade_id = ?").bind(id).first<{ plano_id: string }>();
    if (current?.plano_id === plan.id) return fail("Este já é o seu plano.", 409);
    if (await pendingPlanChange(db, id)) return fail("Você já tem um pedido de mudança esperando resposta.", 409);
    if (!await rateLimit(request, "mudanca-plano", String(user.id), 6)) return fail("Muitos pedidos seguidos. Aguarde alguns minutos.", 429);
    const change: PlanChange = { planoId: plan.id, nome: plan.nome, em: new Date().toISOString(), por: user.id };
    await db.prepare(SAVE).bind(planChangeKey(id), JSON.stringify(change), String(user.id)).run();
    const support = await findSystemOwnerAccount(db);
    if (support) await tell(Number(support.id), "Pedido de mudança de plano", `${context.comunidadeNome} pediu o plano ${plan.nome}.`, "/proprietario");
    await recordTenantAudit(db, context, user.id, "MUDANCA_PLANO_SOLICITADA", "SUCESSO", { planoId: plan.id, plano: plan.nome });
    return Response.json({ pedido: change }, { status: 201, headers });
  }
  if (action === "CANCELAR_PEDIDO") {
    if (!owner) return fail("Ação não permitida.", 403);
    if (!(await drop(planChangeKey(id))).meta.changes) return fail("Não há pedido de mudança aberto.", 404);
    await recordTenantAudit(db, context, user.id, "MUDANCA_PLANO_CANCELADA", "SUCESSO");
    return Response.json({ ok: true }, { headers });
  }

  if (action === "PASSAR") {
    if (!owner) return fail("Só quem responde pelo projeto pode passá-lo.", 403);
    const target = Number(body?.usuarioId), password = String(body?.senha || "");
    if (!Number.isSafeInteger(target) || target <= 0 || target === user.id) return fail("Escolha um administrador da comunidade.", 400);
    if (!password || password.length > 256) return fail("Confirme com a sua senha.", 400);
    if (!await rateLimit(request, "passar-projeto", String(user.id), 6)) return fail("Muitas tentativas. Aguarde 15 minutos.", 429);
    if (!await passwordMatches(db, user.id, password)) {
      await recordTenantAudit(db, context, user.id, "PROJETO_PASSAGEM_REAUTENTICACAO", "NEGADO");
      return fail("Senha inválida. Nada mudou.", 401);
    }
    const person = await db.prepare(
      `SELECT u.nome FROM usuario_comunidades uc JOIN usuarios u ON u.id = uc.usuario_id AND u.ativo = 1
       WHERE uc.comunidade_id = ? AND uc.usuario_id = ? AND uc.status = 'ATIVO' AND uc.papel = 'ADMIN_COMUNIDADE' LIMIT 1`,
    ).bind(id, target).first<{ nome: string }>();
    if (!person) return fail("A pessoa precisa administrar a comunidade antes de receber o projeto.", 409);
    if (await pendingTransfer(db, id)) return fail("Já existe uma passagem esperando o aceite. Cancele a anterior primeiro.", 409);
    const now = Date.now();
    const transfer: Transfer = { id: crypto.randomUUID(), de: user.id, para: target, em: new Date(now).toISOString(), ate: new Date(now + TRANSFER_DAYS * 86_400_000).toISOString() };
    await db.prepare(SAVE).bind(transferKey(id), JSON.stringify(transfer), String(user.id)).run();
    await tell(target, `${user.nome} quer passar o projeto para você`, `Aceite em até ${TRANSFER_DAYS} dias para responder por ${context.comunidadeNome}.`);
    await recordTenantAudit(db, context, user.id, "PROJETO_PASSAGEM_SOLICITADA", "SUCESSO", { paraUsuarioId: target });
    return Response.json({ passagem: { para: target, nome: person.nome, ate: transfer.ate } }, { status: 201, headers });
  }
  if (!["CANCELAR_PASSAGEM", "RECUSAR", "ACEITAR"].includes(action)) return fail("Ação inválida.", 400);

  const transfer = await pendingTransfer(db, id);
  if (action === "CANCELAR_PASSAGEM") {
    if (!owner) return fail("Ação não permitida.", 403);
    if (!transfer || !(await drop(transferKey(id), transfer.id)).meta.changes) return fail("Não há passagem aberta.", 404);
    await tell(transfer.para, "A passagem do projeto foi cancelada", `${context.comunidadeNome} continua com ${user.nome}.`, "/painel?view=comunidade");
    await recordTenantAudit(db, context, user.id, "PROJETO_PASSAGEM_CANCELADA", "SUCESSO", { paraUsuarioId: transfer.para });
    return Response.json({ ok: true }, { headers });
  }
  // Daqui para baixo, só a pessoa escolhida decide.
  if (!transfer || transfer.para !== user.id) return fail("Este convite não está mais disponível.", 404);
  if (action === "RECUSAR") {
    await drop(transferKey(id), transfer.id);
    await tell(transfer.de, `${user.nome} não aceitou o projeto`, "Tudo continua com você.");
    await recordTenantAudit(db, context, user.id, "PROJETO_PASSAGEM_RECUSADA", "SUCESSO");
    return Response.json({ ok: true }, { headers });
  }
  const password = String(body?.senha || "");
  if (body?.aceite !== true) return fail("Leia e aceite os termos para continuar.", 400);
  if (!password || password.length > 256) return fail("Confirme com a sua senha.", 400);
  if (!await rateLimit(request, "receber-projeto", String(user.id), 6)) return fail("Muitas tentativas. Aguarde 15 minutos.", 429);
  if (!await passwordMatches(db, user.id, password)) {
    await recordTenantAudit(db, context, user.id, "PROJETO_PASSAGEM_REAUTENTICACAO", "NEGADO");
    return fail("Senha inválida. Nada mudou.", 401);
  }
  let done = false;
  try { done = await completeTransfer(db, id, transfer); } catch { return fail("O plano atual não comporta mais um administrador. Fale com o Vínkulo antes de aceitar.", 409); }
  if (!done) return fail("Este convite não está mais disponível.", 409);
  await tell(transfer.de, `${user.nome} aceitou o projeto`, `Agora ${user.nome} responde por ${context.comunidadeNome}. Você continua administrando.`, "/painel?view=comunidade");
  const support = await findSystemOwnerAccount(db);
  if (support && ![transfer.de, transfer.para].includes(Number(support.id))) await tell(Number(support.id), "Projeto com novo responsável", `${user.nome} agora responde por ${context.comunidadeNome}.`, "/proprietario");
  return Response.json({ ok: true }, { headers });
}
