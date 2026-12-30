import { cap, moment } from "../time";

// O dia e a hora são os da comunidade, iguais no servidor e em qualquer aparelho.
const zone = "America/Sao_Paulo";
const part = (value: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pt-BR", { ...options, timeZone: zone }).format(moment(value));
export const dayOf = (value: string) => part(value, { day: "2-digit" });
export const monthOf = (value: string) => part(value, { month: "short" }).replace(".", "").toLocaleUpperCase("pt-BR");
export const hourOf = (value: string) => { const [hour, minute] = part(value, { hour: "2-digit", minute: "2-digit", hour12: false }).split(":"); return `${Number(hour)}h${minute === "00" ? "" : minute}`; };
export const weekdayOf = (value: string) => cap(part(value, { weekday: "long" }).replace("-feira", ""));
export const fullDay = (value: string) => cap(part(value, { weekday: "long", day: "numeric", month: "long" }));
