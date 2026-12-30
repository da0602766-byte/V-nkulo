import { hasCalendarConflict } from "./calendar-conflict";
import { calendarLink, dayText, hourText, wantsReminder } from "./calendar-reminders";
import { scheduleWebPushDelivery } from "./push-delivery-queue";
import { createSystemNotification } from "./system-notifications";
import type { TenantContext } from "./tenant";
import { hasGlobalScheduleManagement } from "./ministry-access";

/** Liderança: quem administra a agenda ou as escalas, e quem conduz algum ministério. */
export async function leadsInCommunity(db: D1Database, context: TenantContext, userId: number, manager: boolean) {
  if (manager || hasGlobalScheduleManagement(context) || context.permissions.includes("leadership.panel.view")) return true;
  const row = await db.prepare(`SELECT 1 AS ok WHERE EXISTS(SELECT 1 FROM ministerios_comunidade WHERE comunidade_id=? AND responsavel_usuario_id=? AND status='ATIVO')
    OR EXISTS(SELECT 1 FROM ministerio_voluntarios v JOIN ministerios_comunidade m ON m.id=v.ministerio_id AND m.comunidade_id=v.comunidade_id AND m.status='ATIVO'
      WHERE v.comunidade_id=? AND v.usuario_id=? AND v.papel='LIDER' AND v.ativo=1)`)
    .bind(context.comunidadeId, userId, context.comunidadeId, userId).first();
  return Boolean(row);
}

type Announcement = { communityId: number; except: number[]; title: string; message: string; entityId: number; item: string; mark: string };
/** Um aviso para cada membro ativo, gravado de uma vez e nunca repetido para o mesmo item. */
export async function announceToCommunity(db: D1Database, { communityId, except, title, message, entityId, item, mark }: Announcement) {
  const result = await db.prepare(`INSERT INTO notificacoes_sistema(tipo,titulo,mensagem,area,entidade_id,usuario_id,comunidade_id,destino_rota,criado_por)
    SELECT 'NOVO',?,?,'EVENTOS',?,u.id,co.id,?,? FROM comunidades co JOIN usuarios u ON u.ativo=1
      AND (u.id=co.proprietario_usuario_id OR EXISTS(SELECT 1 FROM usuario_comunidades uc WHERE uc.usuario_id=u.id AND uc.comunidade_id=co.id AND uc.status='ATIVO'))
    WHERE co.id=? AND co.status='ATIVA' AND u.id NOT IN (?,?)
      AND NOT EXISTS(SELECT 1 FROM notificacoes_sistema n WHERE n.comunidade_id=? AND n.entidade_id=? AND n.criado_por=?)`)
    .bind(title.slice(0, 120), message.slice(0, 500), entityId, calendarLink(item), mark, communityId, except[0] || 0, except[1] || 0, communityId, entityId, mark).run();
  const total = Number(result.meta.changes || 0);
  if (total) scheduleWebPushDelivery(db);
  return total;
}
export const whenText = (start: string) => { const text = dayText(start); return `${text.charAt(0).toLocaleUpperCase("pt-BR")}${text.slice(1)}, ${hourText(start)}`; };

type EventState = { titulo: string; inicia_em: string; termina_em: string | null; local: string; status: string; publico: number };
/** Quem confirmou presença ou marcou lembrete fica sabendo se o evento mudou de hora, de lugar ou foi cancelado. */
export async function warnEventChange(db: D1Database, { communityId, slug, eventId, actorId, before, after }: { communityId: number; slug: string; eventId: number; actorId: number; before: EventState; after: EventState | null }) {
  if (before.status !== "PUBLICADO" || Date.parse(before.termina_em || before.inicia_em) < Date.now()) return 0;
  if (after && after.status !== "PUBLICADO") return 0;
  const moved = after && Date.parse(after.inicia_em) !== Date.parse(before.inicia_em), place = after && after.local.trim() !== before.local.trim();
  if (after && !moved && !place) return 0;
  const title = after ? `Mudou: ${after.titulo}` : `Evento cancelado: ${before.titulo}`;
  const message = after ? [moved && `Agora ${whenText(after.inicia_em)}`, place && (after.local ? `Em ${after.local}` : "Local a definir")].filter(Boolean).join(" · ") : `Seria ${whenText(before.inicia_em)}`;
  const item = `evento-${eventId}`, value = "CASE WHEN json_valid(p.valor) THEN p.valor ELSE '{}' END";
  const result = await db.prepare(`WITH gente AS (
      SELECT u.id,EXISTS(SELECT 1 FROM comunidades co WHERE co.id=?1 AND (co.proprietario_usuario_id=u.id OR EXISTS(SELECT 1 FROM usuario_comunidades uc WHERE uc.usuario_id=u.id AND uc.comunidade_id=?1 AND uc.status='ATIVO'))) AS membro
      FROM usuarios u LEFT JOIN configuracoes p ON p.chave='calendar_reminders:'||?1||':'||u.id
      WHERE u.ativo=1 AND u.id<>?2 AND COALESCE(json_extract(${value},'$.mud'),1)=1
        AND (EXISTS(SELECT 1 FROM confirmacoes_evento ce WHERE ce.evento_id=?3 AND ce.comunidade_id=?1 AND ce.usuario_id=u.id AND ce.status='CONFIRMADO') OR json_type(${value},?4) IS NOT NULL)
    ) INSERT INTO notificacoes_sistema(tipo,titulo,mensagem,area,entidade_id,usuario_id,comunidade_id,destino_rota,criado_por)
      SELECT 'IMPORTANTE',?5,?6,'EVENTOS',?3,id,?1,CASE WHEN membro=1 THEN ?7 ELSE ?8 END,'evento-alterado' FROM gente WHERE membro=1 OR ?9=1`)
    .bind(communityId, actorId, eventId, `$.itens."${item}"`, title.slice(0, 120), message.slice(0, 500), calendarLink(item), `/comunidades/${slug}#${item}`, before.publico ? 1 : 0).run();
  const total = Number(result.meta.changes || 0);
  if (total) scheduleWebPushDelivery(db);
  return total;
}

/** Outra pessoa marcou algo que bate com o que você já tinha. Diz só que bateu, nunca com o quê para quem marcou. */
export async function warnCalendarConflict(db: D1Database, { communityId, userId, source, id, title, start, end }: { communityId: number; userId: number; source: "TAREFA" | "ESCALA"; id: number; title: string; start: string; end: string | null }) {
  if (Date.parse(start) < Date.now() || !await wantsReminder(db, communityId, userId, "conf") || !await hasCalendarConflict(db, communityId, userId, start, end, source, id)) return false;
  await createSystemNotification(db, {
    tipo: "IMPORTANTE", titulo: "Dois compromissos no mesmo horário", mensagem: `“${title}” bate com outro item do seu calendário. ${whenText(start)}.`,
    area: "EVENTOS", entidadeId: id, usuarioId: userId, comunidadeId: communityId, destinoRota: calendarLink(`${source.toLowerCase()}-${id}`), criadoPor: "conflito-calendario",
  });
  return true;
}

/** Depois de escalar alguém: se a pessoa já tinha algo no horário, ela mesma é avisada. */
export async function warnScheduleConflicts(db: D1Database, communityId: number, scheduleId: number, userIds: number[]) {
  const schedule = await db.prepare("SELECT titulo,inicia_em,termina_em FROM escalas_ministerio WHERE id=? AND comunidade_id=?").bind(scheduleId, communityId).first<{ titulo: string; inicia_em: string; termina_em: string | null }>();
  if (!schedule) return;
  const results = await Promise.allSettled([...new Set(userIds)].map((userId) => warnCalendarConflict(db, { communityId, userId, source: "ESCALA", id: scheduleId, title: schedule.titulo, start: schedule.inicia_em, end: schedule.termina_em })));
  if (results.some((item) => item.status === "rejected")) console.error(`Escala ${scheduleId}: um ou mais avisos de conflito falharam.`);
}
