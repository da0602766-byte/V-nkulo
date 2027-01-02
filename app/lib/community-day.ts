import type { getD1 } from "../../db";
import { getLiveConfig } from "./live-clock";
import { occurrence } from "./live-services";
import { outsideBetween } from "./outside-calendar";
import type { TenantContext } from "./tenant";

/** O que o painel da Central mostra da comunidade e do dia de quem está olhando. */
export type DayItem = { tipo: "evento" | "escala" | "pessoal" | "tarefa" | "fora"; titulo: string; inicio: string; diaInteiro: boolean };
export type CommunityDay = {
  dia: { itens: DayItem[]; total: number; /** Já trouxe algum calendário de fora. */ fora: boolean }; cultos: { titulo: string; inicio: string; fim: string; link: string }[]; horarios: string;
  reserva: { status: "CONFIRMADA" | "RECUSADA" | "PENDENTE"; vaga: string; evento: string; inicio: string } | null; equipes: { total: number; pessoas: number; nomes: { nome: string; categoria: string }[] } | null;
};
export const NO_DAY: CommunityDay = { dia: { itens: [], total: 0, fora: false }, cultos: [], horarios: "", reserva: null, equipes: null };
const DAY = 86400000;
const localDay = (at: number) => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(at);

/** Cada parte pede a mesma permissão da tela de onde ela vem. */
export async function readCommunityDay(db: ReturnType<typeof getD1>, context: TenantContext, userId: number, now = Date.now()): Promise<CommunityDay> {
  const id = context.comunidadeId, can = (permission: string) => context.permissions.includes(permission), from = Date.parse(`${localDay(now)}T00:00:00-03:00`), until = from + DAY, span = [new Date(from).toISOString(), new Date(until).toISOString()];
  const inside = (column: string) => `datetime(${column})>=datetime(?) AND datetime(${column})<datetime(?)`;
  type Row = { tipo: DayItem["tipo"]; titulo: string; inicio: string; inteiro: number };
  const parts: { sql: string; values: unknown[] }[] = [];
  if (can("dashboard.view")) parts.push({ sql: `SELECT 'pessoal' AS tipo,titulo,inicia_em AS inicio,dia_inteiro AS inteiro FROM agenda_compromissos WHERE comunidade_id=? AND usuario_id=? AND concluido=0 AND ${inside("inicia_em")}`, values: [id, userId, ...span] },
    { sql: `SELECT 'tarefa',titulo,inicia_em,0 FROM agenda_tarefas WHERE comunidade_id=? AND responsavel_id=? AND status<>'CONCLUIDO' AND ${inside("inicia_em")}`, values: [id, userId, ...span] });
  if (can("schedules.view")) parts.push({ sql: `SELECT DISTINCT 'escala',s.titulo,s.inicia_em,0 FROM escala_designacoes d JOIN escalas_ministerio s ON s.id=d.escala_id AND s.comunidade_id=d.comunidade_id WHERE d.comunidade_id=? AND d.usuario_id=? AND d.ativo=1 AND d.status IN ('PENDENTE','CONFIRMADA') AND s.status IN ('PUBLICADA','AGUARDANDO_CHECKLIST') AND ${inside("s.inicia_em")}`, values: [id, userId, ...span] });
  if (can("events.view")) parts.push({ sql: `SELECT 'evento',titulo,inicia_em,0 FROM eventos_comunidade WHERE comunidade_id=? AND status='PUBLICADO' AND ${inside("inicia_em")}`, values: [id, ...span] });
  const [rows, outside, live, page, parking, teams] = await Promise.all([
    parts.length ? db.prepare(`${parts.map((part) => part.sql).join(" UNION ALL ")} LIMIT 60`).bind(...parts.flatMap((part) => part.values)).all<Row>() : null,
    can("dashboard.view") ? outsideBetween(userId, from, until).catch(() => null) : null,
    can("dashboard.view") ? getLiveConfig(db, id) : null,
    db.prepare("SELECT valor FROM configuracoes WHERE chave=?").bind(`public_page:${id}`).first<{ valor: string }>(),
    // Só a própria reserva, e só enquanto ela ainda importa.
    can("parking.reserve") || can("parking.view") ? db.prepare(`SELECT r.status,v.codigo AS vaga,COALESCE(e.titulo,'') AS evento,r.inicio_em AS inicio FROM estacionamento_reservas r JOIN estacionamento_vagas v ON v.id=r.vaga_id AND v.comunidade_id=r.comunidade_id
      LEFT JOIN eventos_comunidade e ON e.id=r.evento_id AND e.comunidade_id=r.comunidade_id WHERE r.comunidade_id=? AND r.usuario_id=? AND r.status IN ('CONFIRMADA','RECUSADA','PENDENTE') AND r.checkin_em IS NULL AND datetime(r.fim_em)>=datetime('now')
      ORDER BY datetime(r.atualizado_em) DESC,r.id DESC LIMIT 1`).bind(id, userId).first<NonNullable<CommunityDay["reserva"]>>() : null,
    can("ministries.view") ? db.prepare(`SELECT m.nome,m.categoria,(SELECT COUNT(DISTINCT v.usuario_id) FROM ministerio_voluntarios v WHERE v.comunidade_id=m.comunidade_id AND v.ativo=1) AS pessoas FROM ministerios_comunidade m WHERE m.comunidade_id=? AND m.status='ATIVO' ORDER BY m.nome LIMIT 60`).bind(id).all<{ nome: string; categoria: string; pessoas: number }>() : null,
  ]);
  const all: DayItem[] = [...(rows?.results || []).map((row) => ({ tipo: row.tipo, titulo: row.titulo, inicio: row.inicio, diaInteiro: Boolean(row.inteiro) })), ...(outside?.itens || []).map((item) => ({ tipo: "fora" as const, titulo: item.titulo, inicio: item.inicio, diaInteiro: item.diaInteiro }))]
    .sort((left, right) => Number(right.diaInteiro) - Number(left.diaInteiro) || Date.parse(left.inicio) - Date.parse(right.inicio));
  // O que ainda vem pela frente aparece primeiro; o total conta o dia todo.
  const ahead = all.filter((item) => item.diaInteiro || Date.parse(item.inicio) > now - 3600000);
  let horarios = "";
  try { horarios = String((JSON.parse(page?.valor || "{}") as { horarios?: unknown }).horarios || "").slice(0, 60); } catch { /* Sem horários salvos. */ }
  return {
    dia: { itens: (ahead.length ? ahead : all).slice(0, 3), total: all.length, fora: Boolean(outside?.calendarios.length) }, horarios, reserva: parking || null,
    cultos: (live?.itens || []).filter((item) => item.ativo).map((item) => occurrence(item, now)).filter((item) => item !== null).sort((left, right) => left.start - right.start).slice(0, 3).map((item) => ({ titulo: item.service.titulo, inicio: new Date(item.start).toISOString(), fim: new Date(item.end).toISOString(), link: item.service.link })),
    equipes: teams?.results.length ? { total: teams.results.length, pessoas: Number(teams.results[0].pessoas) || 0, nomes: teams.results.slice(0, 8).map(({ nome, categoria }) => ({ nome, categoria })) } : null,
  };
}
