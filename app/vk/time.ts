// Datas do servidor vêm em UTC, às vezes sem dizer. Aqui viram a hora da pessoa.
export function moment(value: string | null | undefined) {
  const text = String(value || "").trim();
  if (!text) return new Date(NaN);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return new Date(`${text}T12:00:00`);
  return new Date(/(Z|[+-]\d{2}:?\d{2})$/i.test(text) ? text : `${text.replace(" ", "T")}Z`);
}
const day = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
export const daysBetween = (from: Date, to: Date) => Math.round((day(to) - day(from)) / 86400000);

/** "agora", "12 min", "3 h", "ontem", "seg", "12 de mar" */
export function ago(value: string | null | undefined, now: number) {
  const date = moment(value);
  if (!now || Number.isNaN(date.getTime())) return "";
  const minutes = Math.max(0, Math.round((now - date.getTime()) / 60000));
  if (minutes < 1) return "agora";
  if (minutes < 60) return `${minutes} min`;
  const past = daysBetween(date, new Date(now));
  if (past < 1) return `${Math.round(minutes / 60)} h`;
  if (past === 1) return "ontem";
  if (past < 7) return date.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");
  return date.toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(".", "");
}
/** Para publicações: "há 2 horas", "ontem", "12 de março" */
export function agoLong(value: string | null | undefined, now: number) {
  const date = moment(value);
  if (!now || Number.isNaN(date.getTime())) return "";
  const minutes = Math.max(0, Math.round((now - date.getTime()) / 60000)), past = daysBetween(date, new Date(now));
  if (minutes < 1) return "agora mesmo";
  if (minutes < 60) return `há ${minutes} min`;
  if (past < 1) { const hours = Math.round(minutes / 60); return `há ${hours} ${hours === 1 ? "hora" : "horas"}`; }
  if (past === 1) return "ontem";
  if (past < 7) return `há ${past} dias`;
  return date.toLocaleDateString("pt-BR", { day: "numeric", month: "long", ...(date.getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }) });
}
export const clock = (value: string | null | undefined) => { const date = moment(value); return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); };
export const cap = (text: string) => text.charAt(0).toLocaleUpperCase("pt-BR") + text.slice(1);
/** Para o que vem pela frente: "Hoje, 19:30", "Amanhã, 9:00", "Sábado, 19:30", "12 de janeiro" */
export function relativeDay(value: string, now: Date) {
  const date = moment(value), left = daysBetween(now, date);
  if (Number.isNaN(date.getTime())) return "";
  const time = date.toLocaleTimeString("pt-BR", { hour: "numeric", minute: "2-digit" });
  if (left < 0) return "Acontecendo";
  return left === 0 ? date.getTime() <= now.getTime() ? "Acontecendo agora" : `Hoje, ${time}` : left === 1 ? `Amanhã, ${time}` : left < 7 ? `${cap(date.toLocaleDateString("pt-BR", { weekday: "long" }).split("-")[0])}, ${time}` : date.toLocaleDateString("pt-BR", { day: "numeric", month: "long" });
}
