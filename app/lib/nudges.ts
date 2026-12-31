/**
 * Balõezinhos do menu e do sininho. Regra da casa: no máximo três por dia, com
 * folga entre eles, sem repetir o assunto no mesmo dia nem no seguinte. Quem
 * fecha um deles não vê mais nenhum até amanhã.
 */
export type NudgeOption = { id: string; /** Área apontada, "avisos" ou "menu". */ at: string; text: string; /** Há mesmo algo esperando: passa na frente dos convites. */ live?: boolean; /** Aparece uma vez na vida. */ once?: boolean };
export type NudgeLog = { day: string; shown: string[]; last: number; off: boolean; /** Último dia de cada assunto. */ past: Record<string, string> };
export const NUDGES_A_DAY = 3, NUDGE_GAP = 25 * 60_000;

export function readNudgeLog(raw: string | null, day: string): NudgeLog {
  let saved: Partial<NudgeLog> = {};
  try { saved = JSON.parse(raw || "{}") as Partial<NudgeLog>; } catch { /* Começa de novo. */ }
  const past = saved.past && typeof saved.past === "object" && !Array.isArray(saved.past) ? saved.past : {};
  return saved.day === day ? { day, shown: Array.isArray(saved.shown) ? saved.shown : [], last: Number(saved.last) || 0, off: Boolean(saved.off), past } : { day, shown: [], last: 0, off: false, past };
}
const apart = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
export function pickNudge(options: readonly NudgeOption[], log: NudgeLog, now: number): NudgeOption | null {
  if (log.off || log.shown.length >= NUDGES_A_DAY || (log.last && now - log.last < NUDGE_GAP)) return null;
  const free = options.filter((item) => !log.shown.includes(item.id) && (item.once ? !log.past[item.id] : item.live || !log.past[item.id] || apart(log.past[item.id], log.day) > 1));
  const live = free.filter((item) => item.live), list = live.length ? live : free;
  // Começa em um assunto diferente a cada dia.
  return list.length ? list[(Math.floor(Date.parse(log.day) / 86_400_000) + log.shown.length) % list.length] : null;
}
export const noteNudge = (log: NudgeLog, id: string, now: number): NudgeLog => ({ ...log, shown: [...log.shown, id], last: now, past: { ...log.past, [id]: log.day } });
