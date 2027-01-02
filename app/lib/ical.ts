/**
 * Leitura de calendários no formato iCalendar (Google, Outlook, iPhone e
 * arquivos .ics). Só entende o que a agenda mostra: título, local, início, fim
 * e repetição. Tudo tem limite, porque o texto vem de fora.
 */
/** Evento guardado. `s` é a hora local em que ele começa: "20270110T190000". */
export type IcsEvent = { u: string; t: string; l: string; s: string; /** Fuso; "D" para dia inteiro. */ z: string; /** Duração em minutos. */ m: number; r?: string; x?: string[]; /** Ocorrência que substitui a original. */ o?: string };
export type OutsideEvent = { chave: string; titulo: string; local: string; inicio: string; fim: string; diaInteiro: boolean };
export const ICS_ZONE = "America/Sao_Paulo";
export const MAX_ICS_EVENTS = 1500;
const DAY = 86400000, NAMES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
/** O Outlook usa nomes próprios para os fusos. */
const WINDOWS: Record<string, string> = { "E. South America Standard Time": ICS_ZONE, "SA Eastern Standard Time": "America/Fortaleza", "Bahia Standard Time": "America/Bahia", "Central Brazilian Standard Time": "America/Cuiaba", "SA Western Standard Time": "America/Manaus", "Tocantins Standard Time": "America/Araguaina", "SA Pacific Standard Time": "America/Rio_Branco", "GMT Standard Time": "Europe/London", "W. Europe Standard Time": "Europe/Berlin", "Eastern Standard Time": "America/New_York", "Central Standard Time": "America/Chicago", "Pacific Standard Time": "America/Los_Angeles", UTC: "UTC" };
const zones = new Map<string, Intl.DateTimeFormat | null>();
function clockOf(zone: string) {
  if (!zones.has(zone)) {
    let made: Intl.DateTimeFormat | null = null;
    try { made = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }); } catch { /* Fuso desconhecido. */ }
    if (zones.size > 200) zones.clear();
    zones.set(zone, made);
  }
  return zones.get(zone) || null;
}
const zoneOf = (value: string) => { const name = value.replace(/^"|"$/g, "").trim().slice(0, 60), known = WINDOWS[name] || name.replace(/^\/[^/]+\/[^/]+\/(?=[A-Z])/, ""); return clockOf(known) ? known : ICS_ZONE; };
/** Hora de parede como número: as contas de repetição são feitas sem fuso. */
const wallOf = (text: string) => { const part = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?)?/.exec(text); if (!part) return NaN; const value = Date.UTC(+part[1], +part[2] - 1, +part[3], +(part[4] || 0), +(part[5] || 0)); return +part[2] >= 1 && +part[2] <= 12 && +part[3] >= 1 && +part[3] <= 31 ? value : NaN; };
const two = (value: number) => String(value).padStart(2, "0");
const wallText = (value: number) => { const at = new Date(value); return `${at.getUTCFullYear()}${two(at.getUTCMonth() + 1)}${two(at.getUTCDate())}T${two(at.getUTCHours())}${two(at.getUTCMinutes())}00`; };
function wallAt(instant: number, zone: string) {
  const parts = Object.fromEntries(clockOf(zone)!.formatToParts(instant).map((part) => [part.type, part.value]));
  return Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
}
/** De hora local para o instante real, valendo o horário de verão do lugar. */
export function instantOf(wall: number, zone: string) {
  if (zone === "UTC") return wall;
  let guess = wall;
  for (let round = 0; round < 2; round++) guess += wall - wallAt(guess, zone);
  return guess;
}

const unescape = (value: string) => value.replace(/\\[nN]/g, " ").replace(/\\([,;\\])/g, "$1");
const tidy = (value: string, most: number) => unescape(value).replace(/[\u0000-\u001f\u007f<>\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim().slice(0, most);
type Line = { name: string; params: Record<string, string>; value: string };
function lineOf(text: string): Line | null {
  // O primeiro ":" fora de aspas separa o nome do valor.
  let quoted = false, cut = -1;
  for (let index = 0; index < Math.min(text.length, 600); index++) { if (text[index] === '"') quoted = !quoted; else if (text[index] === ":" && !quoted) { cut = index; break; } }
  if (cut < 1) return null;
  const [name, ...rest] = text.slice(0, cut).split(";"), params: Record<string, string> = {};
  for (const item of rest) { const at = item.indexOf("="); if (at > 0) params[item.slice(0, at).toUpperCase()] = item.slice(at + 1); }
  return { name: name.toUpperCase(), params, value: text.slice(cut + 1) };
}
type When = { text: string; zone: string };
function whenOf(line: Line, home: string): When | null {
  const value = line.value.trim();
  if (line.params.VALUE === "DATE" || /^\d{8}$/.test(value)) return /^\d{8}$/.test(value) && !Number.isNaN(wallOf(value)) ? { text: value, zone: "D" } : null;
  if (!/^\d{8}T\d{4}(\d\d)?Z?$/.test(value) || Number.isNaN(wallOf(value))) return null;
  return { text: value.replace("Z", ""), zone: value.endsWith("Z") ? "UTC" : line.params.TZID ? zoneOf(line.params.TZID) : home };
}
const lengthOf = (value: string) => { const part = /^\+?P(?:(\d{1,3})W)?(?:(\d{1,4})D)?(?:T(?:(\d{1,4})H)?(?:(\d{1,5})M)?(?:\d+S)?)?$/.exec(value.trim()); return part ? (+(part[1] || 0) * 7 + +(part[2] || 0)) * 1440 + +(part[3] || 0) * 60 + +(part[4] || 0) : NaN; };
const startOf = (when: When) => when.zone === "D" ? wallOf(when.text) : instantOf(wallOf(when.text), when.zone);

export const isIcs = (text: string) => /^\uFEFF?\s*BEGIN:VCALENDAR/i.test(text.slice(0, 200));
/** Tudo o que interessa do arquivo. Eventos que já passaram há tempo ficam de fora. */
export function parseIcs(text: string, now = Date.now()): { nome: string; itens: IcsEvent[] } | null {
  if (!isIcs(text)) return null;
  const lines = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n"), old = now - 45 * DAY;
  let nome = "", home = ICS_ZONE, event: Record<string, Line> | null = null, outs: string[] = [], depth = 0;
  const all: IcsEvent[] = [];
  for (const row of lines) {
    if (!row) continue;
    const line = lineOf(row);
    if (!line) continue;
    if (line.name === "BEGIN") { if (line.value.trim().toUpperCase() === "VEVENT" && !event) { event = {}; outs = []; depth = 0; } else if (event) depth++; continue; }
    if (line.name === "END") {
      if (!event) continue;
      if (depth > 0) { depth--; continue; }
      const made = build(event, outs, home);
      event = null;
      if (made && (made.r || made.o || instantOf(wallOf(made.s), made.z === "D" ? "UTC" : made.z) + made.m * 60000 >= old)) { all.push(made); if (all.length >= MAX_ICS_EVENTS * 3) break; }
      continue;
    }
    if (!event) { if (line.name === "X-WR-CALNAME") nome = tidy(line.value, 60); else if (line.name === "X-WR-TIMEZONE") home = zoneOf(line.value); continue; }
    if (depth) continue;
    if (line.name === "EXDATE") { if (outs.length < 400) for (const value of line.value.split(",")) { const at = whenOf({ ...line, value }, home); if (at) outs.push(at.zone === "D" ? at.text : String(startOf(at))); } }
    else if (!event[line.name]) event[line.name] = line;
  }
  // Com arquivo enorme, ficam as repetições e o que está mais perto de hoje.
  const near = (item: IcsEvent) => item.r ? 0 : Math.abs(wallOf(item.s) - now);
  const itens = all.length > MAX_ICS_EVENTS ? all.sort((left, right) => near(left) - near(right)).slice(0, MAX_ICS_EVENTS) : all;
  return { nome, itens };
}
function build(event: Record<string, Line>, outs: string[], home: string): IcsEvent | null {
  const start = event.DTSTART && whenOf(event.DTSTART, home);
  if (!start) return null;
  const end = event.DTEND && whenOf(event.DTEND, home), whole = start.zone === "D";
  let minutes = end ? Math.round((startOf(end) - startOf(start)) / 60000) : event.DURATION ? lengthOf(event.DURATION.value) : whole ? 1440 : 60;
  if (!Number.isFinite(minutes) || minutes < 0) minutes = whole ? 1440 : 60;
  const gone = event.STATUS?.value.trim().toUpperCase() === "CANCELLED", moved = event["RECURRENCE-ID"] && whenOf(event["RECURRENCE-ID"], home), rule = event.RRULE?.value.trim().toUpperCase() || "";
  if (gone && !moved) return null;
  return {
    u: (event.UID?.value || `${start.text}${event.SUMMARY?.value || ""}`).replace(/[^\x21-\x7e]/g, "").slice(0, 120), t: gone ? "" : tidy(event.SUMMARY?.value || "", 140) || "Ocupado", l: tidy(event.LOCATION?.value || "", 180), s: start.text, z: start.zone, m: Math.min(minutes, 60 * 1440),
    ...(/^FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)(;[A-Z-]+=[^;]*)*;?$/.test(rule) && rule.length <= 300 && !moved ? { r: rule } : {}), ...(outs.length && !moved ? { x: outs } : {}), ...(moved ? { o: moved.zone === "D" ? moved.text : String(startOf(moved)) } : {}),
  };
}

const numbers = (value: string | undefined, most: number) => (value || "").split(",").map(Number).filter((item) => Number.isInteger(item) && item !== 0 && Math.abs(item) <= most).slice(0, 31);
const monthDays = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
/** As datas de uma repetição, em hora de parede, da primeira até `until`. */
function* repeats(rule: string, first: number, from: number, until: number, budget: { left: number }): Generator<number> {
  const part = Object.fromEntries(rule.split(";").filter(Boolean).map((item) => item.split("="))) as Record<string, string>;
  const step = Math.max(1, Math.min(1000, Number(part.INTERVAL) || 1)), count = Number(part.COUNT) > 0 ? Number(part.COUNT) : Infinity, end = part.UNTIL ? wallOf(part.UNTIL) + (/T/.test(part.UNTIL) ? 0 : DAY - 1) : Infinity;
  const days = (part.BYDAY || "").split(",").map((item) => /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/.exec(item)).filter((item): item is RegExpExecArray => Boolean(item)).slice(0, 14).map((item) => ({ n: Number(item[1] || 0), day: NAMES.indexOf(item[2]) }));
  const inMonth = numbers(part.BYMONTHDAY, 31), months = numbers(part.BYMONTH, 12).filter((item) => item > 0), places = numbers(part.BYSETPOS, 366), begin = new Date(first), time = first % DAY, origin = first - time, week = Math.max(0, NAMES.indexOf(part.WKST || "MO"));
  const at = (year: number, month: number, day: number) => Date.UTC(year, month, day) + time;
  const monthly = (year: number, month: number, plain: boolean) => {
    const total = monthDays(year, month), list: number[] = [];
    if (days.length) for (let day = 1; day <= total; day++) {
      const weekday = new Date(Date.UTC(year, month, day)).getUTCDay();
      if (days.some((item) => item.day === weekday && (!item.n || (item.n > 0 ? Math.ceil(day / 7) === item.n : Math.ceil((total - day + 1) / 7) === -item.n))) && (!inMonth.length || inMonth.includes(day))) list.push(at(year, month, day));
    } else if (inMonth.length) { for (const day of inMonth) { const real = day > 0 ? day : total + day + 1; if (real >= 1 && real <= total) list.push(at(year, month, real)); } }
    else if (plain && begin.getUTCDate() <= total) list.push(at(year, month, begin.getUTCDate()));
    return list;
  };
  const period = (index: number): number[] => {
    const jump = index * step;
    if (part.FREQ === "DAILY") { const day = origin + jump * DAY, date = new Date(day); return (!days.length || days.some((item) => item.day === date.getUTCDay())) && (!months.length || months.includes(date.getUTCMonth() + 1)) && (!inMonth.length || inMonth.includes(date.getUTCDate())) ? [day + time] : []; }
    if (part.FREQ === "WEEKLY") {
      const head = origin - ((begin.getUTCDay() - week + 7) % 7) * DAY + jump * 7 * DAY, wanted = days.length ? days.map((item) => item.day) : [begin.getUTCDay()];
      return [...new Set(wanted)].map((day) => head + ((day - week + 7) % 7) * DAY + time).filter((value) => !months.length || months.includes(new Date(value).getUTCMonth() + 1));
    }
    if (part.FREQ === "MONTHLY") { const date = new Date(Date.UTC(begin.getUTCFullYear(), begin.getUTCMonth() + jump, 1)); return months.length && !months.includes(date.getUTCMonth() + 1) ? [] : monthly(date.getUTCFullYear(), date.getUTCMonth(), true); }
    return (months.length ? months.map((item) => item - 1) : [begin.getUTCMonth()]).flatMap((month) => monthly(begin.getUTCFullYear() + jump, month, true));
  };
  // Sem contagem, dá para pular direto para perto do período pedido.
  const size = { DAILY: DAY, WEEKLY: 7 * DAY, MONTHLY: 31 * DAY, YEARLY: 366 * DAY }[part.FREQ] || DAY;
  let made = 0;
  for (let index = count === Infinity ? Math.max(0, Math.floor((from - first) / (size * step)) - 1) : 0, turns = 0; turns < 4000 && budget.left > 0; index++, turns++) {
    budget.left--;
    let list = period(index).sort((left, right) => left - right);
    if (places.length) list = places.map((place) => list[place > 0 ? place - 1 : list.length + place]).filter((value) => value !== undefined).sort((left, right) => left - right);
    for (const value of list) {
      if (value < first) continue;
      if (value > end || value > until || made >= count) return;
      made++; yield value;
    }
    if (!list.length && Date.UTC(begin.getUTCFullYear() + 200, 0) < first + index * step * size) return;
    if (first + Math.max(0, index - 1) * step * (size - (size > 7 * DAY ? 3 * DAY : 0)) > until) return;
  }
}

/** O que acontece entre dois instantes, já com as repetições abertas. */
export function expandIcs(items: IcsEvent[], from: number, until: number, most = 600): OutsideEvent[] {
  // Um calendário malfeito não pode prender o servidor.
  const budget = { left: 200000 }, out: OutsideEvent[] = [], moved = new Map<string, Set<string>>();
  for (const item of items) if (item.o) moved.set(item.u, (moved.get(item.u) || new Set()).add(item.o));
  for (const item of items) {
    if (out.length >= most) break;
    if (!item.t) continue;
    const whole = item.z === "D", first = wallOf(item.s), zone = whole ? ICS_ZONE : item.z, long = item.m * 60000, skip = new Set(item.x || []), changed = item.o ? undefined : moved.get(item.u);
    if (Number.isNaN(first)) continue;
    const put = (wall: number) => {
      const begin = instantOf(wall, zone), finish = whole ? instantOf(wall + Math.max(DAY, long), zone) - 60000 : begin + Math.max(60000, long), mark = whole ? wallText(wall).slice(0, 8) : String(begin);
      if (finish <= from || begin >= until || skip.has(mark) || changed?.has(mark)) return;
      out.push({ chave: `${item.u}:${wallText(wall)}`, titulo: item.t, local: item.l, inicio: new Date(begin).toISOString(), fim: new Date(finish).toISOString(), diaInteiro: whole });
    };
    if (!item.r) { put(first); continue; }
    for (const wall of repeats(item.r, first, from - long - DAY, until + DAY, budget)) { put(wall); if (out.length >= most) break; }
  }
  return out.sort((left, right) => left.inicio.localeCompare(right.inicio));
}
