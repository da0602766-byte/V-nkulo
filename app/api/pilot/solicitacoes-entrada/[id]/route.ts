import { getD1 } from "../../../../../db";
import { dropMinistryAsks, dropSetting, ministryAskKey, ministryAskValue, nameWish, notifyCellAsk, notifyMinistryAsk, readWish, wishKey } from "../../../../lib/entry";
import { canInviteAtLevel, inviteLevelName, inviteTitle } from "../../../../lib/invite-level";
import { canManageMinistry } from "../../../../lib/ministry-access";
import { recordTenantAudit } from "../../../../lib/tenant-audit";
import { requireTenantPermission } from "../../../../lib/tenant";
import { notifyUser } from "../../../../lib/pilot-notifications";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const access = await requireTenantPermission("membership.requests.manage");
  if ("error" in access) return access.error;
  const id = Number((await context.params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return Response.json({ error: "Solicitação inválida." }, { status: 400 });
  }
  const payload = (((await request.json().catch(() => null)) ?? {})) as { acao?: unknown; nivel?: unknown; ministerios?: unknown };
  const acao = String(payload.acao || "").toUpperCase();
  if (!["APROVAR", "RECUSAR"].includes(acao)) {
    return Response.json({ error: "Ação inválida." }, { status: 400 });
  }
  const db = getD1();
  const entry = await db
    .prepare(
      `SELECT s.id, s.usuario_id, s.status, u.nome, u.email, u.telefone, w.valor AS desejo
      FROM solicitacoes_entrada_comunidade s JOIN usuarios u ON u.id = s.usuario_id
      LEFT JOIN configuracoes w ON w.chave = 'entry_wish:' || s.comunidade_id || ':' || s.usuario_id
      WHERE s.id = ? AND s.comunidade_id = ? LIMIT 1`,
    )
    .bind(id, access.context.comunidadeId)
    .first<{ id: number; usuario_id: number; status: string; nome: string; email: string; telefone: string | null; desejo: string | null }>();
  if (!entry) {
    return Response.json(
      { error: "Solicitação não encontrada." },
      { status: 404 },
    );
  }
  if (entry.status !== "PENDENTE") {
    return Response.json(
      { error: "Esta solicitação já foi analisada." },
      { status: 409 },
    );
  }
  if (Number(entry.usuario_id) === access.user.id) {
    await recordTenantAudit(
      db,
      access.context,
      access.user.id,
      "SOLICITACAO_ENTRADA_V45_AUTORREVISAO",
      "NEGADO",
      { solicitacaoId: id },
    );
    return Response.json(
      { error: "O solicitante não pode analisar a própria solicitação." },
      { status: 403 },
    );
  }
  const communityId = access.context.comunidadeId, personId = Number(entry.usuario_id);
  // O nível pedido é só um pedido: entra como Membro se ninguém com poder para isso escolher outro.
  const nivel = acao === "APROVAR" && payload.nivel !== undefined ? Number(payload.nivel) : 0;
  if (!Number.isInteger(nivel) || nivel < 0 || nivel > 5) return Response.json({ error: "Escolha um nível da hierarquia." }, { status: 400 });
  if (!await canInviteAtLevel(db, access.context, nivel)) return Response.json({ error: "Você só pode receber alguém em um nível abaixo do seu." }, { status: 403 });
  const wish = await nameWish(db, communityId, readWish(entry.desejo));
  const answers = (payload.ministerios && typeof payload.ministerios === "object" ? payload.ministerios : {}) as Record<string, unknown>;
  // Cada ministério é analisado à parte: quem não cuida dele manda para a liderança.
  const teams = await Promise.all(wish.ministerios.map(async (item) => {
    const answer = ["A", "R"].includes(String(answers[item.id])) ? String(answers[item.id]) : "P";
    return { ...item, answer: answer !== "P" && await canManageMinistry(db, access.context, access.user.id, item.id) ? answer : "P" };
  }));
  const open = "EXISTS (SELECT 1 FROM solicitacoes_entrada_comunidade pedido WHERE pedido.id = ? AND pedido.status = 'PENDENTE')";
  const nextStatus = acao === "APROVAR" ? "APROVADA" : "RECUSADA";
  const statements = [];
  if (acao === "APROVAR") {
    // Quem saiu e volta entra como membro: o título e as liberações de antes
    // não podem voltar junto sem que alguém os conceda de novo.
    statements.push(
      db
        .prepare(
          `DELETE FROM oficiais_comunidade WHERE usuario_comunidade_id IN (
            SELECT id FROM usuario_comunidades
            WHERE usuario_id = ? AND comunidade_id = ? AND status <> 'ATIVO') AND ${open}`,
        )
        .bind(entry.usuario_id, access.context.comunidadeId, id),
      // O mesmo vale para a liderança de ministérios e células e para o painel
      // pastoral: ficavam no cadastro e voltavam a valer sozinhos.
      ...[
        "UPDATE ministerios_comunidade SET responsavel_usuario_id = NULL WHERE responsavel_usuario_id = ?1 AND comunidade_id = ?2",
        "UPDATE celulas SET lider_usuario_id = NULL WHERE lider_usuario_id = ?1 AND comunidade_id = ?2",
        "UPDATE celulas SET vice_lider_usuario_id = NULL WHERE vice_lider_usuario_id = ?1 AND comunidade_id = ?2",
        "UPDATE celulas SET criado_por = '' WHERE lower(trim(criado_por)) = (SELECT lower(trim(email)) FROM usuarios WHERE id = ?1) AND comunidade_id = ?2",
        "UPDATE acessos_painel_pastoral SET ativo = 0, atualizado_em = CURRENT_TIMESTAMP WHERE usuario_id = ?1 AND comunidade_id = ?2",
      ].map((sql) =>
        db
          .prepare(
            `${sql} AND NOT EXISTS (SELECT 1 FROM usuario_comunidades uc
              WHERE uc.usuario_id = ?1 AND uc.comunidade_id = ?2 AND uc.status = 'ATIVO') AND ${open.replace("?", "?3")}`,
          )
          .bind(entry.usuario_id, access.context.comunidadeId, id)),
      db
        .prepare(
          `INSERT INTO usuario_comunidades
          (usuario_id, comunidade_id, papel, status)
          SELECT ?, ?, ?, 'ATIVO' WHERE ${open}
          ON CONFLICT(usuario_id, comunidade_id) DO UPDATE SET
            papel = CASE WHEN usuario_comunidades.status = 'ATIVO' THEN usuario_comunidades.papel ELSE excluded.papel END, status = 'ATIVO'`,
        )
        .bind(entry.usuario_id, access.context.comunidadeId, nivel >= 4 ? "PASTOR" : "MEMBRO", id),
      ...(nivel ? [db.prepare(
        `INSERT INTO oficiais_comunidade (usuario_comunidade_id, titulo, permissoes, atualizado_por)
         SELECT uc.id, ?, '', ? FROM usuario_comunidades uc WHERE uc.usuario_id = ? AND uc.comunidade_id = ? AND ${open}
           AND NOT EXISTS (SELECT 1 FROM oficiais_comunidade oc WHERE oc.usuario_comunidade_id = uc.id)`,
      ).bind(inviteTitle(nivel), access.user.id, personId, communityId, id)] : []),
      ...teams.filter((item) => item.answer === "A").map((item) => db.prepare(
        `INSERT INTO ministerio_voluntarios (comunidade_id, ministerio_id, usuario_id, funcao, papel, ativo)
         SELECT ?, ?, ?, 'Integrante', 'VOLUNTARIO', 1 WHERE ${open}
         ON CONFLICT(ministerio_id, usuario_id) DO UPDATE SET ativo = 1, papel = 'VOLUNTARIO', atualizado_em = CURRENT_TIMESTAMP WHERE ministerio_voluntarios.ativo = 0`,
      ).bind(communityId, item.id, personId, id)),
      dropMinistryAsks(db, communityId, personId),
      ...teams.filter((item) => item.answer === "P").map((item) => db.prepare(
        `INSERT INTO configuracoes (chave, valor, atualizado_por) SELECT ?, ?, ? WHERE ${open}`,
      ).bind(ministryAskKey(communityId, item.id, personId), JSON.stringify(ministryAskValue(item.id, personId)), String(personId), id)),
      ...(wish.celula ? [db.prepare(
        `INSERT INTO celula_solicitacoes (comunidade_id, celula_id, usuario_id, nome, contato, mensagem)
         SELECT ?, ?, ?, ?, ?, 'Escolheu esta célula ao entrar na comunidade.' WHERE ${open}
           AND NOT EXISTS (SELECT 1 FROM celula_solicitacoes s WHERE s.celula_id = ? AND s.usuario_id = ? AND s.status = 'PENDENTE')`,
      ).bind(communityId, wish.celula.id, personId, entry.nome, entry.telefone || entry.email, id, wish.celula.id, personId)] : []),
    );
  }
  statements.push(
    db
      .prepare(
        `UPDATE solicitacoes_entrada_comunidade
        SET status = ?, analisado_por = ?, analisado_em = CURRENT_TIMESTAMP,
          atualizado_em = CURRENT_TIMESTAMP
        WHERE id = ? AND comunidade_id = ? AND status = 'PENDENTE'`,
      )
      .bind(nextStatus, access.user.id, id, access.context.comunidadeId),
  );
  statements.push(dropSetting(db, wishKey(communityId, personId)));
  let answered = 0;
  try { const results = await db.batch(statements); answered = Number(results[results.length - 2].meta.changes || 0); }
  catch (error) {
    const full = /PLAN_(USER|ADMIN)_LIMIT|PLAN_INACTIVE/.exec(String(error))?.[0];
    if (!full) throw error;
    return Response.json({ error: full === "PLAN_INACTIVE" ? "O plano da comunidade não está ativo. Fale com quem responde pelo projeto." : full === "PLAN_ADMIN_LIMIT" ? "O plano chegou ao limite de líderes com esse nível. Receba a pessoa como Membro." : "O plano chegou ao limite de pessoas. Amplie o plano para receber mais gente." }, { status: 409 });
  }
  if (!answered) return Response.json({ error: "Esta solicitação já foi analisada." }, { status: 409 });
  await recordTenantAudit(
    db,
    access.context,
    access.user.id,
    acao === "APROVAR"
      ? "SOLICITACAO_ENTRADA_V45_APROVADA"
      : "SOLICITACAO_ENTRADA_V45_RECUSADA",
    "SUCESSO",
    { solicitacaoId: id, usuarioId: Number(entry.usuario_id), nivel, ministerios: teams.map((item) => [item.id, item.answer]) },
  );
  const waiting = acao === "APROVAR" ? teams.filter((item) => item.answer === "P") : [];
  if (acao === "APROVAR") {
    await Promise.all(waiting.map((item) => notifyMinistryAsk(db, { communityId, ministryId: item.id, ministry: item.nome, person: entry.nome, personId, createdBy: access.user.email })));
    const cell = wish.celula && await db.prepare("SELECT id FROM celula_solicitacoes WHERE celula_id = ? AND usuario_id = ? AND status = 'PENDENTE' ORDER BY id DESC").bind(wish.celula.id, personId).first<{ id: number }>();
    if (wish.celula && cell) await notifyCellAsk(db, { communityId, cellId: wish.celula.id, requestId: Number(cell.id), createdBy: access.user.email });
  }
  await notifyUser(db, {
    userId: Number(entry.usuario_id),
    title:
      acao === "APROVAR"
        ? "Entrada na comunidade aprovada"
        : "Solicitação de entrada analisada",
    message:
      acao === "APROVAR"
        ? `Você já faz parte de ${access.context.comunidadeNome}${nivel ? `, como ${inviteLevelName(nivel)}` : ""}.${waiting.length ? ` ${waiting.map((item) => item.nome).join(", ")}: a liderança ainda vai responder.` : ""}`
        : `Sua solicitação para ${access.context.comunidadeNome} não foi aprovada desta vez.`,
    entityId: id,
    destination: acao === "APROVAR" ? "/painel?view=inicio" : undefined,
    createdBy: access.user.email,
  });
  return Response.json({ ok: true, status: nextStatus });
}
