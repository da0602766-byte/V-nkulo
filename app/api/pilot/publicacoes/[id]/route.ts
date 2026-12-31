import { getD1 } from "../../../../../db";
import { parseFeedPostPayload } from "../../../../lib/feed-validation";
import { recordTenantAudit } from "../../../../lib/tenant-audit";
import { requireTenantPermission } from "../../../../lib/tenant";
import { notifyUser } from "../../../../lib/pilot-notifications";
import { overLimit } from "../../../../lib/send-limits";
import { MAX_PINNED, pinPost } from "../../../../lib/pinned-posts";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const access = await requireTenantPermission("feed.view");
  if ("error" in access) return access.error;
  const id = Number((await context.params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return Response.json({ error: "Publicação inválida." }, { status: 400 });
  }
  const payload = (((await request.json().catch(() => null)) ?? {})) as Record<string, unknown>;
  const db = getD1();
  const existing = await db
    .prepare(
      `SELECT id, criado_por, status FROM publicacoes_piloto
      WHERE id = ? AND comunidade_id = ? AND status <> 'ARQUIVADA'`,
    )
    .bind(id, access.context.comunidadeId)
    .first<{ id: number; criado_por: number | null; status: string }>();
  if (!existing) {
    return Response.json(
      { error: "Publicação não encontrada." },
      { status: 404 },
    );
  }
  const isOwner = existing.criado_por === access.user.id;
  const blocked = await overLimit(db, "edicao", access.user.id);
  if (blocked) return blocked;
  const canModerate = access.context.permissions.includes("feed.moderate");
  if (String(payload.acao || "").toUpperCase() === "APROVAR") {
    if (!canModerate && access.user.system_owner !== true) {
      return Response.json({ error: "Somente o responsável da comunidade pode aprovar." }, { status: 403 });
    }
    await db.prepare(
      `UPDATE publicacoes_piloto SET status = 'PUBLICADA', aprovacao_status = 'APROVADA',
       aprovado_por = ?, aprovado_em = CURRENT_TIMESTAMP, atualizado_em = CURRENT_TIMESTAMP
       WHERE id = ? AND comunidade_id = ? AND status = 'EM_ANALISE'`,
    ).bind(access.user.id, id, access.context.comunidadeId).run();
    if (existing.criado_por && existing.criado_por !== access.user.id) {
      await notifyUser(db, { userId: existing.criado_por, title: "Publicação aprovada", message: "Sua publicação foi aprovada pelo responsável da comunidade.", entityId: id, destination: `/painel?view=inicio#publicacao-${id}`, createdBy: "VÍNKULO" });
    }
    await recordTenantAudit(db, access.context, access.user.id, "PUBLICACAO_APROVADA", "SUCESSO", { publicacaoId: id });
    return Response.json({ ok: true });
  }
  const pinning = String(payload.acao || "").toUpperCase();
  if (pinning === "FIXAR" || pinning === "SOLTAR") {
    if (!canModerate) return Response.json({ error: "Só quem modera o mural fixa publicações." }, { status: 403 });
    if (existing.status !== "PUBLICADA") return Response.json({ error: "Publique antes de fixar." }, { status: 409 });
    if (!await pinPost(db, access.context.comunidadeId, access.user.id, id, pinning === "FIXAR")) return Response.json({ error: `O alto do mural já tem ${MAX_PINNED} publicações. Solte uma antes de fixar outra.` }, { status: 409 });
    await recordTenantAudit(db, access.context, access.user.id, pinning === "FIXAR" ? "PUBLICACAO_FIXADA" : "PUBLICACAO_SOLTA", "SUCESSO", { publicacaoId: id });
    return Response.json({ ok: true });
  }
  if (String(payload.acao || "").toUpperCase() === "ARQUIVAR") {
    if (!isOwner && !canModerate) {
      return Response.json(
        { error: "Somente o autor ou a gestão pode ocultar esta publicação." },
        { status: 403 },
      );
    }
    await db
      .prepare(
        `UPDATE publicacoes_piloto
        SET status = 'ARQUIVADA', atualizado_em = CURRENT_TIMESTAMP
        WHERE id = ? AND comunidade_id = ?`,
      )
      .bind(id, access.context.comunidadeId)
      .run();
    await recordTenantAudit(
      db,
      access.context,
      access.user.id,
      "PUBLICACAO_V45_ARQUIVADA",
      "SUCESSO",
      { publicacaoId: id },
    );
    return Response.json({ ok: true });
  }
  if (!isOwner) {
    return Response.json(
      { error: "Somente o autor pode editar esta publicação." },
      { status: 403 },
    );
  }
  if (!access.context.permissions.includes("feed.publish")) {
    return Response.json(
      { error: "Seu perfil atual não permite publicar conteúdo." },
      { status: 403 },
    );
  }
  const parsed = parseFeedPostPayload({ ...payload, visibilidade: "COMUNIDADE" });
  if ("error" in parsed) {
    return Response.json({ error: parsed.error }, { status: 400 });
  }
  const nextStatus = parsed.status === "PUBLICADA" && !canModerate && access.user.system_owner !== true ? "EM_ANALISE" : parsed.status;
  await db
    .prepare(
      `UPDATE publicacoes_piloto SET
        titulo = ?, resumo = ?, conteudo = ?, categoria = ?,
        visibilidade = ?, status = ?, aprovacao_status = ?, comentarios_habilitados = ?,
        imagem_url = ?, imagem_thumbnail_url = ?, imagem_alt = ?,
        imagem_width = ?, imagem_height = ?, links_json = ?,
        aprovado_em = CASE WHEN ? = 'PUBLICADA' AND ? <> 'PUBLICADA' THEN CURRENT_TIMESTAMP ELSE aprovado_em END,
        atualizado_em = CURRENT_TIMESTAMP
      WHERE id = ? AND comunidade_id = ?`,
    )
    .bind(
      parsed.titulo,
      parsed.resumo,
      parsed.conteudo,
      parsed.categoria,
      "COMUNIDADE",
      nextStatus,
      nextStatus === "EM_ANALISE" ? "PENDENTE" : "APROVADA",
      parsed.comentariosHabilitados ? 1 : 0,
      parsed.imagemUrl,
      parsed.imagemThumbnailUrl,
      parsed.imagemAlt,
      parsed.imagemWidth,
      parsed.imagemHeight,
      parsed.linksJson,
      nextStatus,
      existing.status,
      id,
      access.context.comunidadeId,
    )
    .run();
  await recordTenantAudit(
    db,
    access.context,
    access.user.id,
    "PUBLICACAO_V45_ATUALIZADA",
    "SUCESSO",
    {
      publicacaoId: id,
      status: nextStatus,
      visibilidade: "COMUNIDADE",
    },
  );
  return Response.json({ ok: true });
}

export async function DELETE(_request: Request, context: Context) {
  const access = await requireTenantPermission("feed.view");
  if ("error" in access) return access.error;
  const id = Number((await context.params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return Response.json({ error: "Publicação inválida." }, { status: 400 });
  }
  const db = getD1();
  const existing = await db
    .prepare(
      `SELECT id, titulo, criado_por FROM publicacoes_piloto
       WHERE id = ? AND comunidade_id = ?`,
    )
    .bind(id, access.context.comunidadeId)
    .first<{ id: number; titulo: string; criado_por: number | null }>();
  if (!existing) {
    return Response.json({ error: "Publicação não encontrada." }, { status: 404 });
  }
  const isAuthor = existing.criado_por === access.user.id;
  if (!isAuthor && access.user.system_owner !== true) {
    return Response.json(
      { error: "Somente o autor ou o proprietário da plataforma pode excluir esta publicação." },
      { status: 403 },
    );
  }
  await recordTenantAudit(
    db,
    access.context,
    access.user.id,
    "PUBLICACAO_EXCLUIDA_DEFINITIVAMENTE",
    "SUCESSO",
    { publicacaoId: id, titulo: existing.titulo, autorId: existing.criado_por, isAuthor },
  );
  await db
    .prepare(
      `DELETE FROM publicacoes_piloto
       WHERE id = ? AND comunidade_id = ?`,
    )
    .bind(id, access.context.comunidadeId)
    .run();
  return Response.json({ ok: true });
}
