import { calendarDay, calendarNormalize } from "../../lib/calendar-management";
import { parkingOff } from "../../lib/event-parking";
import type { AppIconName } from "../../components/AppIcon";

/* Cada dia é um anel de 24 horas: meio-dia em cima, meia-noite embaixo. O mês são os mesmos anéis em miniatura. */
export type Kind = "ev" | "es" | "co" | "ta" | "fo";
export const KINDS: Record<Kind, { t: string; ts: string; i: AppIconName; ink: string }> = {
  ev: { t: "Evento", ts: "Eventos", i: "people", ink: "var(--k1)" }, es: { t: "Escala", ts: "Escalas", i: "flag", ink: "var(--k2)" },
  co: { t: "Compromisso", ts: "Compromissos", i: "clock", ink: "var(--k3)" }, ta: { t: "Tarefa", ts: "Tarefas", i: "check", ink: "var(--k4)" },
  fo: { t: "De fora", ts: "De fora", i: "link", ink: "var(--k5)" },
};
export const KIND_IDS = Object.keys(KINDS) as Kind[];
export const STATES = { PLANEJADO: "Planejada", EM_ANDAMENTO: "Em andamento", BLOQUEADO: "Bloqueada", CONCLUIDO: "Concluída" } as const;
export type TaskState = keyof typeof STATES;
export const STATE_IDS = Object.keys(STATES) as TaskState[];
export const LEADS: [number, string][] = [[0, "Sem lembrete"], [15, "15 min antes"], [60, "1 hora antes"], [1440, "1 dia antes"]];
export const CATEGORIES: Record<string, string> = { CULTO: "Culto", CELULA: "Célula", TREINAMENTO: "Treinamento", CONFERENCIA: "Conferência", ACAO_COMUNITARIA: "Ação social", OUTRO: "Outro" };
export const DAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export const WEEK = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
export const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
export const month3 = (day: string) => MONTHS[Number(day.slice(5, 7)) - 1].slice(0, 3).toLowerCase();

/** O que o servidor devolve em cada camada. */
export type Raw = {
  id: string; camada: "EVENTO" | "ESCALA" | "PESSOAL" | "TAREFA" | "FORA"; origemId: number; titulo: string; descricao: string; categoria?: string;
  iniciaEm: string | null; terminaEm: string | null; prazoEm?: string | null; local: string; diaInteiro: boolean; status: string;
  prioridade?: "P1" | "P2" | "P3"; responsavelId?: number; responsavel?: string; visibilidade?: string; meu?: boolean; aprovacaoStatus?: string;
  versao?: number; podeEditar?: boolean; podeExcluir?: boolean; motivoBloqueio?: string; ministerioId?: number; ministerio?: string; situacao?: string; gerencia?: boolean; /** Nome do calendário de fora. */ calendario?: string;
};
export type Poll = { pergunta: string; opcoes: { id: number; label: string; votos: number }[]; minha_opcao: number | null; total_votos: number };
export type Guest = { usuario_id: number; nome: string; status: string; atualizado_em: string; is_member?: number };
export type EventRow = {
  id: number; titulo: string; descricao: string; categoria: string; inicia_em: string; termina_em: string | null; local: string; publico: boolean | number;
  status: "RASCUNHO" | "PUBLICADO" | "CANCELADO"; capacidade: number | null; escalas_abrem_em: string | null; reservas_abrem_em: string | null;
  confirmacoes: number; minha_confirmacao: "CONFIRMADO" | "CANCELADO" | null; can_view_registrants: number; responsavel?: string | null; enquete?: Poll | null; inscritos: Guest[];
};
export type Person = { id: number; nome: string };

/** Um item do calendário. `d`, `s` e `e` são o dia e os minutos em que ele aparece; `a0` e `a1`, o instante real. */
export type Entry = {
  id: string; c: Kind; n: number; d: string; s: number; e: number; a0: number; a1: number; day: boolean; t: string; l: string; w: number; who: string;
  done: boolean; off: boolean; st: string; pr: 1 | 2 | 3; due: string; why: string; note: string; pub: boolean; wait: boolean; mine: boolean; edit: boolean; drop: boolean; lead: boolean;
  goes: "" | "s" | "n"; lb: number; mi: number; v: number; raw: Raw; ev?: EventRow; part?: boolean;
};

const parse = (day: string) => new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
export const dateOf = parse;
export const keyOf = (value: Date | number) => calendarDay(typeof value === "number" ? new Date(value) : value);
export const minuteOf = (value: number) => { const date = new Date(value); return date.getHours() * 60 + date.getMinutes(); };
export const stamp = (day: string, minutes: number) => { const date = parse(day); return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, minutes).getTime(); };
export const isoAt = (day: string, minutes: number) => new Date(stamp(day, minutes)).toISOString();
export const addDays = (day: string, count: number) => { const date = parse(day); date.setDate(date.getDate() + count); return keyOf(date); };
export const gapDays = (from: string, to: string) => Math.round((parse(to).getTime() - parse(from).getTime()) / 86400000);
export const weekOf = (day: string) => { const first = addDays(day, -parse(day).getDay()); return Array.from({ length: 7 }, (_, index) => addDays(first, index)); };
export const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parse(value).getTime());
export const hourMin = (minutes: number) => `${Math.floor(minutes / 60) % 24}:${String(minutes % 60).padStart(2, "0")}`;
/** "9h", "17h30", "24h" */
export const hx = (minutes: number) => minutes === 1440 ? "24h" : hourMin(minutes).replace(":00", "h").replace(":", "h");
export const lasts = (minutes: number) => minutes < 60 ? `${minutes} min` : minutes >= 2880 ? `${Math.round(minutes / 1440)} dias` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60}` : ""}`;
/** "Quarta, 30 de dezembro" */
export const dayName = (day: string) => { const date = parse(day); return `${WEEK[date.getDay()]}, ${date.getDate()} de ${MONTHS[date.getMonth()].toLowerCase()}`; };
/** "19h às 21h", "Dia inteiro", "22h às 2h de sáb, 3" */
export function span(day: string, start: number, end: number, whole = false) {
  if (whole && end <= 1440) return "Dia inteiro";
  if (end <= 1440) return `${hx(start)} às ${hx(end)}`;
  const last = addDays(day, Math.floor((end - 1) / 1440)), minutes = end - gapDays(day, last) * 1440;
  return whole ? `Até ${dayName(last).toLowerCase()}` : `${hx(start)} às ${hx(minutes)} de ${DAYS[parse(last).getDay()]}, ${Number(last.slice(8))}`;
}
export const norm = calendarNormalize;
export const first = (name: string) => name.trim().split(/\s+/)[0] || "";

const KIND_OF = { EVENTO: "ev", ESCALA: "es", PESSOAL: "co", TAREFA: "ta", FORA: "fo" } as const;
const ANSWERED: Record<string, string> = { RASCUNHO: "Rascunho", AGENDADA: "Agendada", AGUARDANDO_CHECKLIST: "", PUBLICADA: "", CONCLUIDA: "" };
export function toEntry(raw: Raw, ev: EventRow | undefined, reminder: number): Entry {
  const c = KIND_OF[raw.camada], a0 = raw.iniciaEm ? Date.parse(raw.iniciaEm) : 0, a1 = a0 ? Math.max(a0 + 60000, raw.terminaEm ? Date.parse(raw.terminaEm) : a0 + 3600000) : 0;
  const d = a0 ? keyOf(a0) : "", base = a0 ? stamp(d, 0) : 0;
  const title = c === "es" && raw.ministerio ? `${raw.ministerio}, ${raw.titulo.charAt(0).toLocaleLowerCase("pt-BR")}${raw.titulo.slice(1)}` : raw.titulo;
  return {
    id: raw.id, c, n: raw.origemId, d, s: a0 ? minuteOf(a0) : 0, e: a0 ? Math.round((a1 - base) / 60000) : 0, a0, a1, day: raw.diaInteiro, t: title, l: raw.local || "", w: raw.responsavelId || 0, who: raw.responsavel || "",
    done: raw.status === "CONCLUIDO", off: c === "ev" && raw.status === "CANCELADO", st: c === "es" ? ANSWERED[raw.situacao || ""] ?? "" : raw.status, pr: raw.prioridade ? Number(raw.prioridade[1]) as 1 | 2 | 3 : 2,
    due: raw.prazoEm ? keyOf(Date.parse(raw.prazoEm)) : "", why: raw.motivoBloqueio || "", note: c === "ev" ? raw.descricao : c === "es" ? raw.descricao : raw.meu || c === "ta" ? raw.descricao : "",
    pub: c === "co" ? raw.visibilidade === "PUBLICO" : c === "ta" && raw.visibilidade === "COMUNIDADE", wait: raw.aprovacaoStatus === "PENDENTE", mine: Boolean(raw.meu), edit: Boolean(raw.podeEditar), drop: c === "co" ? Boolean(raw.podeEditar) : Boolean(raw.podeExcluir), lead: Boolean(raw.gerencia),
    goes: ev?.minha_confirmacao === "CONFIRMADO" ? "s" : ev?.minha_confirmacao === "CANCELADO" ? "n" : "", lb: reminder, mi: raw.ministerioId || 0, v: raw.versao || 1, raw, ev,
  };
}
/** Um item de vários dias aparece em cada um deles, só com o pedaço daquele dia. */
export function byDay(items: Entry[]) {
  const days = new Map<string, Entry[]>();
  const put = (day: string, item: Entry) => { const list = days.get(day); if (list) list.push(item); else days.set(day, [item]); };
  for (const item of items) {
    if (!item.d) continue;
    if (item.e <= 1440) { put(item.d, item); continue; }
    const count = Math.min(62, Math.ceil(item.e / 1440));
    for (let index = 0; index < count; index++) put(addDays(item.d, index), { ...item, part: true, d: addDays(item.d, index), s: index ? 0 : item.s, e: Math.min(1440, item.e - index * 1440) });
  }
  days.forEach((list) => list.sort((a, b) => a.s - b.s || a.e - b.e));
  return days;
}
type Slot = Pick<Entry, "id" | "w" | "a0" | "a1" | "c" | "done" | "day" | "raw">;
/** Dois itens da mesma pessoa no mesmo horário. Evento e dia inteiro não prendem o horário. */
export const clashes = (a: Slot, b: Slot) => a.id !== b.id && Boolean(a.w) && a.w === b.w && a.c !== "ev" && b.c !== "ev" && !a.day && !b.day && !a.done && !b.done
  && a.raw?.status !== "INDISPONIVEL" && b.raw?.status !== "INDISPONIVEL" && a.a0 < b.a1 && b.a0 < a.a1;
export function clashMap(items: Entry[]) {
  const people = new Map<number, Entry[]>(), result = new Map<string, Entry[]>();
  for (const item of items) if (item.w && item.a0) { const list = people.get(item.w); if (list) list.push(item); else people.set(item.w, [item]); }
  people.forEach((list) => list.forEach((item) => { const found = list.filter((other) => clashes(item, other)); if (found.length) result.set(item.id, found); }));
  return result;
}
/** Horários livres perto do pedido, das 8h às 22h. */
export function openSlots(slot: Slot, day: string, start: number, length: number, items: Entry[], now: number, count = 3) {
  const found: number[] = [];
  for (let minute = day === keyOf(now) ? Math.ceil(minuteOf(now) / 30) * 30 : 480; minute + length <= 1320; minute += 30) {
    const probe = { ...slot, a0: stamp(day, minute), a1: stamp(day, minute + length) };
    if (!items.some((item) => clashes(probe, item))) found.push(minute);
  }
  return found.sort((a, b) => Math.abs(a - start) - Math.abs(b - start)).slice(0, count).sort((a, b) => a - b);
}
/** Faixas lado a lado quando há sobreposição. */
export type Lane = { i: Entry; l: number; n: number };
export function lanes(list: Entry[]): Lane[] {
  const out: Lane[] = [];
  let group: Lane[] = [], end = -1;
  const flush = () => { const total = Math.max(1, ...group.map((item) => item.l + 1)); group.forEach((item) => { item.n = total; }); out.push(...group); group = []; };
  for (const item of list) {
    if (item.s >= end && group.length) flush();
    const busy = group.filter((other) => other.i.e > item.s).map((other) => other.l);
    let lane = 0;
    while (busy.includes(lane)) lane++;
    group.push({ i: item, l: lane, n: 1 }); end = Math.max(end, item.e);
  }
  flush();
  return out;
}
/** Posição na faixa que vai das 6h à meia-noite. */
export const at6 = (minutes: number) => Math.max(0, Math.min(100, (minutes - 360) / 10.8));
export const hasParking = (event?: EventRow) => Boolean(event && !parkingOff(event));
export const localInput = (value: string | null | undefined) => value ? `${keyOf(Date.parse(value))}T${hourMin(minuteOf(Date.parse(value))).padStart(5, "0")}` : "";
/** Semanas do mês, do domingo da primeira ao sábado da última. */
export function monthGrid(day: string) {
  const date = parse(day), head = new Date(date.getFullYear(), date.getMonth(), 1), total = Math.ceil((head.getDay() + new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()) / 7) * 7;
  const start = addDays(keyOf(head), -head.getDay());
  return Array.from({ length: total }, (_, index) => addDays(start, index));
}
