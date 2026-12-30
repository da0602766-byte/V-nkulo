import { createSystemNotification } from "./system-notifications";

// Lembretes do calendário: ficam em `configuracoes`, uma linha por pessoa em
// cada comunidade. O relógio do servidor passa a cada cinco minutos.
export const REMINDER_LEADS = [15, 60, 1440] as const;
export const REMINDER_OPTIONS = ["man", "conf", "mud"] as const;
export type ReminderOption = typeof REMINDER_OPTIONS[number];
export type Reminders = { itens: Record<string, number>; man: boolean; conf: boolean; mud: boolean };

const PREFIX = "calendar_reminders:";
const ITEM = /^(evento|escala|pessoal|tarefa)-[1-9]\d{0,11}$/;
const MAX_ITEMS = 200;
const ZONE = "America/Sao_Paulo";
export const reminderKey = (communityId: number, userId: number) => `${PREFIX}${communityId}:${userId}`;
/** Só passa o que tem a forma exata de um item: o caminho JSON nunca recebe texto livre. */
export const reminderItem = (value: unknown) => typeof value === "string" && ITEM.test(value) ? value : null;
const safe = (column: string) => `CASE WHEN json_valid(${column}) THEN ${column} ELSE '{}' END`;

export async function readReminders(db: D1Database, communityId: number, userId: number): Promise<Reminders> {
  const row = await db.prepare("SELECT valor FROM configuracoes WHERE chave=? LIMIT 1").bind(reminderKey(communityId, userId)).first<{ valor: string }>();
  let stored: Record<string, unknown> = {};
  try { stored = JSON.parse(row?.valor || "{}") || {}; } catch { /* Preferência ilegível volta ao padrão. */ }
  const items = stored.itens && typeof stored.itens === "object" ? Object.entries(stored.itens as Record<string, unknown>) : [];
  return {
    itens: Object.fromEntries(items.filter(([id, lead]) => ITEM.test(id) && REMINDER_LEADS.includes(Number(lead) as 15)).map(([id, lead]) => [id, Number(lead)])),
    man: stored.man !== 0, conf: stored.conf !== 0, mud: stored.mud !== 0,
  };
}

export async function saveReminder(db: D1Database, communityId: number, userId: number, item: string, minutes: number) {
  const key = reminderKey(communityId, userId), path = `$.itens."${item}"`;
  if (!minutes) {
    await db.prepare(`UPDATE configuracoes SET valor=json_remove(valor,?),atualizado_em=CURRENT_TIMESTAMP WHERE chave=? AND json_valid(valor)`).bind(path, key).run();
    return true;
  }
  const result = await db.prepare(`INSERT INTO configuracoes(chave,valor,atualizado_por) VALUES(?,json_object('itens',json_object(?,?)),?)
    ON CONFLICT(chave) DO UPDATE SET valor=json_set(CASE WHEN json_type(${safe("valor")},'$.itens')='object' THEN valor ELSE json_set(${safe("valor")},'$.itens',json('{}')) END,?,?),
      atualizado_por=excluded.atualizado_por,atualizado_em=CURRENT_TIMESTAMP
    WHERE json_type(${safe("valor")},?) IS NOT NULL OR (SELECT COUNT(*) FROM json_each(${safe("valor")},'$.itens'))<${MAX_ITEMS}`)
    .bind(key, item, minutes, String(userId), path, minutes, path).run();
  return Number(result.meta.changes || 0) > 0;
}

export async function saveReminderOption(db: D1Database, communityId: number, userId: number, option: ReminderOption, on: boolean) {
  await db.prepare(`INSERT INTO configuracoes(chave,valor,atualizado_por) VALUES(?,json_object(?,?),?)
    ON CONFLICT(chave) DO UPDATE SET valor=json_set(${safe("valor")},?,?),atualizado_por=excluded.atualizado_por,atualizado_em=CURRENT_TIMESTAMP`)
    .bind(reminderKey(communityId, userId), option, on ? 1 : 0, String(userId), `$.${option}`, on ? 1 : 0).run();
}

export async function wantsReminder(db: D1Database, communityId: number, userId: number, option: ReminderOption) {
  return (await readReminders(db, communityId, userId))[option];
}

const inZone = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pt-BR", { timeZone: ZONE, ...options });
/** "19h", "19h30" */
export function hourText(value: string | number | Date) {
  const parts = inZone({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(value));
  const read = (type: string) => parts.find((part) => part.type === type)?.value || "00";
  return `${Number(read("hour"))}h${read("minute") === "00" ? "" : read("minute")}`;
}
export const dayText = (value: string | number | Date) => inZone({ weekday: "long", day: "numeric", month: "long" }).format(new Date(value));
const localDay = (value: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: ZONE, dateStyle: "short" }).format(value);
const localHour = (value: Date) => Number(inZone({ hour: "2-digit", hourCycle: "h23" }).format(value));
export const calendarLink = (item: string) => `/painel?view=eventos&item=${item}`;

const MEMBER = `(co.proprietario_usuario_id=u.id OR EXISTS(SELECT 1 FROM usuario_comunidades uc WHERE uc.usuario_id=u.id AND uc.comunidade_id=co.id AND uc.status='ATIVO'))`;
type Due = { chave: string; comunidade: number; usuario: number; item: string; minutos: number; titulo: string | null; inicio: string | null; local: string | null; vence: number };

/** Os lembretes guardados, já com o que cada pessoa ainda pode ver. */
const itemsOf = (keys: string) => `WITH linhas AS (
      SELECT chave,${safe("valor")} AS valor,substr(chave,${PREFIX.length + 1}) AS resto FROM configuracoes WHERE ${keys}
    ), pedidos AS (
      SELECT l.chave,CAST(substr(l.resto,1,instr(l.resto,':')-1) AS INTEGER) AS comunidade,CAST(substr(l.resto,instr(l.resto,':')+1) AS INTEGER) AS usuario,
        j.key AS item,CAST(j.value AS INTEGER) AS minutos,substr(j.key,1,instr(j.key,'-')-1) AS tipo,CAST(substr(j.key,instr(j.key,'-')+1) AS INTEGER) AS origem
      FROM linhas l,json_each(l.valor,'$.itens') j
    ), itens AS (
      SELECT p.*,COALESCE(e.titulo,s.titulo,c.titulo,t.titulo) AS titulo,COALESCE(e.inicia_em,s.inicia_em,c.inicia_em,t.inicia_em) AS inicio,COALESCE(e.local,s.local,c.local,'') AS local
      FROM pedidos p JOIN usuarios u ON u.id=p.usuario AND u.ativo=1 JOIN comunidades co ON co.id=p.comunidade AND co.status='ATIVA' AND ${MEMBER}
      LEFT JOIN eventos_comunidade e ON p.tipo='evento' AND e.id=p.origem AND e.comunidade_id=p.comunidade AND e.status='PUBLICADO'
      LEFT JOIN escalas_ministerio s ON p.tipo='escala' AND s.id=p.origem AND s.comunidade_id=p.comunidade AND s.status IN ('PUBLICADA','AGUARDANDO_CHECKLIST')
        AND EXISTS(SELECT 1 FROM escala_designacoes d WHERE d.escala_id=s.id AND d.comunidade_id=s.comunidade_id AND d.usuario_id=p.usuario AND d.ativo=1 AND d.status<>'INDISPONIVEL')
      LEFT JOIN agenda_compromissos c ON p.tipo='pessoal' AND c.id=p.origem AND c.comunidade_id=p.comunidade AND c.concluido=0 AND (c.usuario_id=p.usuario OR (c.visibilidade='PUBLICO' AND c.aprovacao_status='APROVADA'))
      LEFT JOIN agenda_tarefas t ON p.tipo='tarefa' AND t.id=p.origem AND t.comunidade_id=p.comunidade AND t.status<>'CONCLUIDO' AND (t.criado_por=p.usuario OR t.responsavel_id=p.usuario)
    )`;

/** O que a pessoa pediu para lembrar e ainda não aconteceu. */
export async function listReminders(db: D1Database, communityId: number, userId: number, now = new Date()) {
  const rows = await db.prepare(`${itemsOf("chave=?")} SELECT item AS id,minutos,titulo,inicio FROM itens WHERE inicio IS NOT NULL AND julianday(inicio)>julianday(?) ORDER BY julianday(inicio) LIMIT ${MAX_ITEMS}`)
    .bind(reminderKey(communityId, userId), now.toISOString()).all<{ id: string; minutos: number; titulo: string; inicio: string }>();
  return rows.results.filter((row) => ITEM.test(row.id));
}

/** Entrega o que venceu. O acesso é conferido de novo aqui: um lembrete antigo não revela item que a pessoa já não pode ver. */
export async function deliverCalendarReminders(db: D1Database, now = new Date()) {
  const at = now.toISOString();
  const rows = await db.prepare(`${itemsOf(`chave>='${PREFIX}' AND chave<'calendar_reminders;'`)} SELECT chave,comunidade,usuario,item,minutos,titulo,inicio,local,
        CASE WHEN inicio IS NOT NULL AND julianday(inicio)>julianday(?) THEN 1 ELSE 0 END AS vence
      FROM itens WHERE inicio IS NULL OR julianday(inicio)-minutos/1440.0<=julianday(?)+2.5/1440 ORDER BY julianday(inicio) LIMIT 300`)
    .bind(at, at).all<Due>();
  let delivered = 0;
  for (const row of rows.results) {
    if (!ITEM.test(row.item)) continue;
    // Tirar o lembrete antes de avisar garante que ele nunca chegue duas vezes.
    const claimed = await db.prepare(`UPDATE configuracoes SET valor=json_remove(valor,?) WHERE chave=? AND json_valid(valor) AND json_extract(valor,?)=?`)
      .bind(`$.itens."${row.item}"`, row.chave, `$.itens."${row.item}"`, row.minutos).run();
    if (!Number(claimed.meta.changes || 0) || !row.vence || !row.inicio) continue;
    const left = Math.max(1, Math.round((Date.parse(row.inicio) - now.getTime()) / 60000));
    const wait = row.minutos === 1440 && left > 900 ? "" : left >= 90 ? `em ${Math.round(left / 60)} horas` : left >= 55 ? "em 1 hora" : `em ${left} min`;
    await createSystemNotification(db, {
      tipo: "IMPORTANTE", titulo: wait ? `${row.titulo} ${wait}` : `Amanhã: ${row.titulo}`,
      mensagem: [hourText(row.inicio), row.local].filter(Boolean).join(" · "), area: "EVENTOS",
      usuarioId: row.usuario, comunidadeId: row.comunidade, destinoRota: calendarLink(row.item), criadoPor: "lembrete-calendario",
    });
    delivered += 1;
  }
  return delivered;
}

let summaryDone = "";
/** Às 7h, o que a pessoa tem no dia. Só o que é dela: compromissos, tarefas, escalas e eventos confirmados. */
export async function deliverMorningSummaries(db: D1Database, now = new Date()) {
  const day = localDay(now), hour = localHour(now);
  if (hour < 7 || hour > 9 || summaryDone === day) return 0;
  const from = new Date(`${day}T00:00:00-03:00`), until = new Date(from.getTime() + 86400000);
  const span = [from.toISOString(), until.toISOString()], LIMIT = 2000;
  const inside = (column: string) => `datetime(${column})>=datetime(?) AND datetime(${column})<datetime(?)`;
  const rows = (await db.prepare(`WITH dia AS (
      SELECT comunidade_id,usuario_id,titulo,inicia_em,dia_inteiro FROM agenda_compromissos WHERE concluido=0 AND ${inside("inicia_em")}
      UNION ALL SELECT comunidade_id,responsavel_id,titulo,inicia_em,0 FROM agenda_tarefas WHERE status<>'CONCLUIDO' AND ${inside("inicia_em")}
      UNION ALL SELECT DISTINCT d.comunidade_id,d.usuario_id,s.titulo,s.inicia_em,0 FROM escala_designacoes d JOIN escalas_ministerio s ON s.id=d.escala_id AND s.comunidade_id=d.comunidade_id
        WHERE d.ativo=1 AND d.status<>'INDISPONIVEL' AND s.status IN ('PUBLICADA','AGUARDANDO_CHECKLIST') AND ${inside("s.inicia_em")}
      UNION ALL SELECT ce.comunidade_id,ce.usuario_id,e.titulo,e.inicia_em,0 FROM confirmacoes_evento ce JOIN eventos_comunidade e ON e.id=ce.evento_id AND e.comunidade_id=ce.comunidade_id
        WHERE ce.status='CONFIRMADO' AND e.status='PUBLICADO' AND ${inside("e.inicia_em")}
    ) SELECT dia.* FROM dia JOIN usuarios u ON u.id=dia.usuario_id AND u.ativo=1 JOIN comunidades co ON co.id=dia.comunidade_id AND co.status='ATIVA' AND ${MEMBER}
      LEFT JOIN configuracoes p ON p.chave='${PREFIX}'||dia.comunidade_id||':'||dia.usuario_id
      WHERE COALESCE(json_extract(${safe("p.valor")},'$.man'),1)=1 AND COALESCE(json_extract(${safe("p.valor")},'$.resumo'),'')<>?
      ORDER BY dia.usuario_id,dia.comunidade_id,datetime(dia.inicia_em) LIMIT ${LIMIT}`)
    .bind(...span, ...span, ...span, ...span, day).all<{ comunidade_id: number; usuario_id: number; titulo: string; inicia_em: string; dia_inteiro: number }>()).results;
  if (!rows.length) { summaryDone = day; return 0; }
  const groups = new Map<string, typeof rows>();
  for (const row of rows) { const key = reminderKey(row.comunidade_id, row.usuario_id); groups.set(key, [...(groups.get(key) || []), row]); }
  // O lote cheio pode ter cortado a última pessoa ao meio: ela fica para a próxima volta.
  if (rows.length === LIMIT && groups.size > 1) groups.delete([...groups.keys()].pop()!);
  let delivered = 0;
  for (const [key, list] of groups) {
    const claimed = await db.prepare(`INSERT INTO configuracoes(chave,valor,atualizado_por) VALUES(?,json_object('resumo',?),'resumo-da-manha')
      ON CONFLICT(chave) DO UPDATE SET valor=json_set(${safe("valor")},'$.resumo',?) WHERE COALESCE(json_extract(${safe("valor")},'$.resumo'),'')<>?`).bind(key, day, day, day).run();
    if (!Number(claimed.meta.changes || 0)) continue;
    const lines = list.slice(0, 3).map((item) => item.dia_inteiro ? item.titulo : `${hourText(item.inicia_em)} ${item.titulo}`);
    await createSystemNotification(db, {
      tipo: "INFO", titulo: list.length === 1 ? `Hoje no calendário: ${list[0].titulo}` : `Hoje no calendário: ${list.length} itens`,
      mensagem: lines.join(", ") + (list.length > 3 ? ` e mais ${list.length - 3}` : ""), area: "EVENTOS",
      usuarioId: list[0].usuario_id, comunidadeId: list[0].comunidade_id, destinoRota: "/painel?view=eventos", criadoPor: "resumo-da-manha",
    });
    delivered += 1;
  }
  return delivered;
}

export async function runCalendarClock(db: D1Database, now = new Date()) {
  await deliverCalendarReminders(db, now);
  await deliverMorningSummaries(db, now);
}
