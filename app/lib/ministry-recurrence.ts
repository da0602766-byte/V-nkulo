// Generate calendar weeks in the browser's local time, then serialize UTC for D1.
export function wallClock(d: Date) {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0,16);
}

/** `every` é o intervalo em semanas: 1 toda semana, 2 de quinze em quinze dias. */
export function weeklyDates(start: string, end: string, count: number, every = 1) {
  const a = new Date(start), b = new Date(end);
  if (!(a < b) || !Number.isInteger(count) || count < 1 || count > 8) return [];
  const dates: { iniciaEm: string; terminaEm: string }[] = [];
  for (let i = 0; i < count; i++) {
    const from = new Date(a), until = new Date(b);
    from.setDate(a.getDate() + 7*i*every);
    until.setDate(b.getDate() + 7*i*every);
    if (!(from < until) || (i && dates[i-1].terminaEm > from.toISOString())) return [];
    dates.push({ iniciaEm: from.toISOString(), terminaEm: until.toISOString() });
  }
  return dates;
}

export function movePeriod(start: string, end: string, offset: number, now = new Date()) {
  const old = Date.parse(start), duration = Date.parse(end) - old;
  const date = new Date(now);
  date.setDate(date.getDate() + offset);
  if (Number.isFinite(old)) {
    const source = new Date(old);
    date.setHours(source.getHours(), source.getMinutes(), 0, 0);
  } else date.setHours(19,0,0,0);
  return [wallClock(date), wallClock(new Date(+date + (duration > 0 ? duration : 5400000)))];
}

export function compareLoad(a: {escalas_ativas:number;nome:string}, b: typeof a) {
  return a.escalas_ativas - b.escalas_ativas || a.nome.localeCompare(b.nome, "pt-BR");
}
