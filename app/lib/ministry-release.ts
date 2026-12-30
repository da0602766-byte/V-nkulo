import { warnScheduleConflicts } from "./calendar-notices";
import { notifyUser } from "./pilot-notifications";

type Due = { id:number; titulo:string; comunidade_id:number };

// One conditional claim per schedule, shared by the clock and the on-read catch-up.
export async function releaseSchedules(db:D1Database, rows:Due[]) {
  for (const schedule of rows) {
    const communityId=schedule.comunidade_id;
    const updated = await db.prepare(
      `UPDATE escalas_ministerio SET status='PUBLICADA',atualizado_em=CURRENT_TIMESTAMP
       WHERE id=? AND comunidade_id=? AND status='AGENDADA' AND datetime(publicar_em)<=datetime('now')`,
    ).bind(schedule.id,communityId).run();
    if (!Number((updated.meta as { changes?: number }).changes || 0)) continue;
    const recipients = await db.prepare(
      `SELECT DISTINCT usuario_id FROM escala_designacoes
       WHERE escala_id=? AND comunidade_id=? AND ativo=1`,
    ).bind(schedule.id,communityId).all<{ usuario_id: number }>();
    const notificationResults = await Promise.allSettled(recipients.results.map((recipient) => notifyUser(db, {
      userId: Number(recipient.usuario_id),
      title: "Nova escala ministerial",
      message: `Você foi escalado para “${schedule.titulo}”.`,
      entityId: Number(schedule.id),
      area: "ESCALAS",
      destination: "/painel?view=ministerios",
      createdBy: "publicacao-agendada",
    })));
    if (notificationResults.some((item) => item.status === "rejected")) {
      console.error(`Escala agendada ${schedule.id} publicada, mas uma ou mais notificações falharam.`);
    }
    await warnScheduleConflicts(db, communityId, Number(schedule.id), recipients.results.map((recipient) => Number(recipient.usuario_id)));
  }
}


export async function releaseScheduledMinistries(db:D1Database) {
  const due=await db.prepare(`SELECT s.id,s.comunidade_id,s.titulo
    FROM escalas_ministerio s
    JOIN comunidades c ON c.id=s.comunidade_id AND c.status='ATIVA'
    JOIN ministerios_comunidade m ON m.id=s.ministerio_id AND m.comunidade_id=s.comunidade_id AND m.status='ATIVO'
    WHERE s.status='AGENDADA' AND datetime(s.publicar_em)<=datetime('now')
    ORDER BY datetime(s.publicar_em),s.id LIMIT 40`).all<Due>();
  await releaseSchedules(db,due.results);
}
