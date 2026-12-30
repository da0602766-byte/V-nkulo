import { getD1 } from "../../../../../db";
import { parseEventPayload } from "../../../../lib/event-validation";
import { ensureEventVotingTables } from "../../../../lib/event-voting";
import { announceToCommunity, warnEventChange, whenText } from "../../../../lib/calendar-notices";
import { recordTenantAudit } from "../../../../lib/tenant-audit";
import { requireTenantPermission } from "../../../../lib/tenant";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const access = await requireTenantPermission("events.manage");
  if ("error" in access) return access.error;
  const id = Number((await context.params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return Response.json({ error: "Evento inválido." }, { status: 400 });
  }
  const payload = (((await request.json().catch(() => null)) ?? {})) as Record<string, unknown>;
  const db = getD1();
  await ensureEventVotingTables(db);
  const existing = await db
    .prepare(
      `SELECT id, titulo, inicia_em, termina_em, local, status, publico FROM eventos_comunidade
      WHERE id = ? AND comunidade_id = ?`,
    )
    .bind(id, access.context.comunidadeId)
    .first<{ id: number; titulo: string; inicia_em: string; termina_em: string | null; local: string; status: string; publico: number }>();
  if (!existing) {
    return Response.json({ error: "Evento não encontrado." }, { status: 404 });
  }

  const change = { communityId: access.context.comunidadeId, slug: access.context.comunidadeSlug, eventId: id, actorId: access.user.id, before: existing };
  // O aviso à comunidade sai depois do tempo de desfazer, e uma vez só por evento.
  if (String(payload.acao || "").toUpperCase() === "AVISAR") {
    if (existing.status !== "PUBLICADO" || Date.parse(existing.termina_em || existing.inicia_em) < Date.now()) return Response.json({ ok: true, avisados: 0 });
    const avisados = await announceToCommunity(db, { communityId: change.communityId, except: [access.user.id], title: `Novo evento: ${existing.titulo}`, message: [whenText(existing.inicia_em), existing.local].filter(Boolean).join(" · "), entityId: id, item: `evento-${id}`, mark: "evento-publicado" });
    return Response.json({ ok: true, avisados });
  }

  if (String(payload.acao || "").toUpperCase() === "CANCELAR") {
    if (existing.status === "CANCELADO") {
      return Response.json({ ok: true });
    }
    await db
      .prepare(
        `UPDATE eventos_comunidade
        SET status = 'CANCELADO', atualizado_por = ?,
          atualizado_em = CURRENT_TIMESTAMP
        WHERE id = ? AND comunidade_id = ?`,
      )
      .bind(access.user.id, id, access.context.comunidadeId)
      .run();
    await recordTenantAudit(
      db,
      access.context,
      access.user.id,
      "EVENTO_V45_CANCELADO",
      "SUCESSO",
      { eventoId: id },
    );
    await warnEventChange(db, { ...change, after: null }).catch(() => console.error(`Evento ${id} cancelado, mas o aviso a quem ia falhou.`));
    return Response.json({ ok: true });
  }

  const parsed = parseEventPayload(payload);
  if ("error" in parsed) {
    return Response.json({ error: parsed.error }, { status: 400 });
  }
  await db
    .prepare(
      `UPDATE eventos_comunidade SET
        titulo = ?, descricao = ?, categoria = ?, inicia_em = ?,
        termina_em = ?, local = ?, publico = ?, status = ?, capacidade = ?,
        escalas_abrem_em = ?, reservas_abrem_em = ?,
        atualizado_por = ?, atualizado_em = CURRENT_TIMESTAMP
      WHERE id = ? AND comunidade_id = ?`,
    )
    .bind(
      parsed.titulo,
      parsed.descricao,
      parsed.categoria,
      parsed.iniciaEm,
      parsed.terminaEm,
      parsed.local,
      parsed.publico ? 1 : 0,
      parsed.status,
      parsed.capacidade,
      parsed.escalasAbremEm,
      parsed.reservasAbremEm,
      access.user.id,
      id,
      access.context.comunidadeId,
    )
    .run();
  if (parsed.enquete) {
    await db.prepare(
      `INSERT INTO eventos_enquetes (evento_id, comunidade_id, pergunta, opcoes_json, criado_por)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(evento_id) DO UPDATE SET pergunta = excluded.pergunta,
         opcoes_json = excluded.opcoes_json, atualizado_em = CURRENT_TIMESTAMP`,
    ).bind(
      id,
      access.context.comunidadeId,
      parsed.enquete.pergunta,
      JSON.stringify(parsed.enquete.opcoes),
      access.user.id,
    ).run();
  } else {
    await db.prepare(`DELETE FROM eventos_enquetes_votos WHERE evento_id = ? AND comunidade_id = ?`).bind(id, access.context.comunidadeId).run();
    await db.prepare(`DELETE FROM eventos_enquetes WHERE evento_id = ? AND comunidade_id = ?`).bind(id, access.context.comunidadeId).run();
  }
  await recordTenantAudit(
    db,
    access.context,
    access.user.id,
    "EVENTO_V45_ATUALIZADO",
    "SUCESSO",
    {
      eventoId: id,
      status: parsed.status,
      publico: parsed.publico,
    },
  );
  // Um rascunho que vai ao ar é novidade para todos, uma vez só.
  if (existing.status !== "PUBLICADO" && parsed.status === "PUBLICADO" && Date.parse(parsed.terminaEm || parsed.iniciaEm) > Date.now()) {
    await announceToCommunity(db, { communityId: change.communityId, except: [access.user.id], title: `Novo evento: ${parsed.titulo}`, message: [whenText(parsed.iniciaEm), parsed.local].filter(Boolean).join(" · "), entityId: id, item: `evento-${id}`, mark: "evento-publicado" })
      .catch(() => console.error(`Evento ${id} publicado, mas o aviso à comunidade falhou.`));
  }
  await warnEventChange(db, { ...change, after: { titulo: parsed.titulo, inicia_em: parsed.iniciaEm, termina_em: parsed.terminaEm, local: parsed.local, status: parsed.status, publico: parsed.publico ? 1 : 0 } })
    .catch(() => console.error(`Evento ${id} alterado, mas o aviso a quem ia falhou.`));
  return Response.json({ ok: true });
}

export async function DELETE(_request: Request, context: Context) {
  const access = await requireTenantPermission("events.manage");
  if ("error" in access) return access.error;
  const id = Number((await context.params).id);
  if (!Number.isInteger(id) || id <= 0) {
    return Response.json({ error: "Evento inválido." }, { status: 400 });
  }
  const db = getD1();
  await ensureEventVotingTables(db);
  const existing = await db
    .prepare(
      `SELECT id, titulo, inicia_em, termina_em, local, status, publico FROM eventos_comunidade
       WHERE id = ? AND comunidade_id = ?`,
    )
    .bind(id, access.context.comunidadeId)
    .first<{ id: number; titulo: string; inicia_em: string; termina_em: string | null; local: string; status: string; publico: number }>();
  if (!existing) {
    return Response.json({ error: "Evento não encontrado." }, { status: 404 });
  }
  await recordTenantAudit(
    db,
    access.context,
    access.user.id,
    "EVENTO_EXCLUIDO_DEFINITIVAMENTE",
    "SUCESSO",
    { eventoId: id, titulo: existing.titulo, statusAnterior: existing.status },
  );
  // O aviso sai antes: depois de excluir não há mais como saber quem ia.
  await warnEventChange(db, { communityId: access.context.comunidadeId, slug: access.context.comunidadeSlug, eventId: id, actorId: access.user.id, before: existing, after: null })
    .catch(() => console.error(`Evento ${id} excluído, mas o aviso a quem ia falhou.`));
  await db.prepare(`DELETE FROM eventos_enquetes_votos WHERE evento_id = ? AND comunidade_id = ?`).bind(id, access.context.comunidadeId).run();
  await db.prepare(`DELETE FROM eventos_enquetes WHERE evento_id = ? AND comunidade_id = ?`).bind(id, access.context.comunidadeId).run();
  await db
    .prepare(`DELETE FROM eventos_comunidade WHERE id = ? AND comunidade_id = ?`)
    .bind(id, access.context.comunidadeId)
    .run();
  return Response.json({ deleted: true });
}
