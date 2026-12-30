import { byDay, clashMap, hx, keyOf, minuteOf, norm, type Entry, type Kind, type TaskState } from "./model";

export type Filters = { off: Kind[]; q: string; who: number; state: TaskState | ""; high: boolean; side: "" | "antes" | "depois"; event: "" | "PUBLICADO" | "RASCUNHO" | "CANCELADO" };
export const NO_FILTERS: Filters = { off: [], q: "", who: 0, state: "", high: false, side: "", event: "" };
export const countFilters = (f: Filters) => Number(Boolean(f.who)) + Number(Boolean(f.state)) + Number(f.high) + Number(Boolean(f.q)) + Number(Boolean(f.side)) + Number(Boolean(f.event));
export const passes = (f: Filters) => (item: Entry) => !f.off.includes(item.c) && (!f.who || item.w === f.who) && (!f.state || (item.c === "ta" && item.raw.status === f.state)) && (!f.high || (item.c === "ta" && item.pr === 1))
  && (!f.event || (item.c === "ev" && item.raw.status === f.event)) && (!f.q || norm([item.t, item.l, item.who].join(" ")).includes(norm(f.q)));

/** O calendário já lido, do jeito que as telas consultam. */
export function makeBook(all: Entry[], shown: Entry[], now: number, me: number, fresh: string) {
  const today = keyOf(now), nowMin = minuteOf(now), days = byDay(shown), full = byDay(all), clash = clashMap(all);
  const day = (key: string) => days.get(key) || [];
  return {
    today, nowMin, now, me, fresh, all, shown, day,
    whole: (key: string) => full.get(key) || [],
    clash: (item: Entry) => clash.get(item.id) || [],
    past: (item: Entry) => item.a1 <= now || (item.part === true && item.d < today),
    next: (key: string) => day(key).find((item) => !item.done && !item.off && !item.day && (key !== today || item.s >= nowMin)),
    at: (key: string, minute: number) => day(key).find((item) => !item.day && item.s <= minute && item.e > minute),
    after: (key: string, minute: number) => day(key).find((item) => !item.day && item.s > minute),
  };
}
export type Book = ReturnType<typeof makeBook>;
export const when = (item: Entry) => item.day ? "Dia inteiro" : `${hx(item.s)} às ${hx(item.e)}`;
