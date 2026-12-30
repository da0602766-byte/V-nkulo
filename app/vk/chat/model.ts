import { face, type Face } from "../face";
import { daysBetween, moment } from "../time";

export type Person = {
  id: number; vinculo_id?: number; nome: string; foto_perfil: string | null; hierarquia: string; grupo?: "MEMBRO" | "OFICIAL";
  titulo?: string | null; ministerio: string; online: number; last_seen: string | null;
};
export type Conversation = {
  id: number; participante_id: number; participante_nome: string; participante_foto: string | null; vinculo_id?: number; grupo?: "MEMBRO" | "OFICIAL";
  titulo?: string | null; hierarquia: string; ministerio: string; ultima_mensagem: string | null; ultimo_remetente_id: number | null;
  nao_lidas: number; atualizado_em: string; online: number; last_seen: string | null; pausado?: boolean;
};
export type Message = { id: number; remetente_id: number; remetente_nome: string; mensagem: string; criado_em: string; entregue_em: string | null; lida_em: string | null };
/** Mensagem na tela: a mesma linha do envio até a confirmação, sem piscar. */
export type Line = Message & { key: string; state?: "sending" | "failed" };

const role = (value: string) => value === "Pastor" ? "PASTOR" : "MEMBRO";
export const personFace = (person: Person): Face => face({ nome: person.nome, foto_perfil: person.foto_perfil, titulo: person.titulo, papel: role(person.hierarquia), id: person.id, on: Boolean(Number(person.online)) });
export const talkFace = (talk: Conversation): Face => face({ nome: talk.participante_nome, foto_perfil: talk.participante_foto, titulo: talk.titulo, papel: role(talk.hierarquia), id: talk.participante_id, on: Boolean(Number(talk.online)) });
export const asTalk = (id: number, person: Person): Conversation => ({
  id, participante_id: person.id, participante_nome: person.nome, participante_foto: person.foto_perfil, vinculo_id: person.vinculo_id, grupo: person.grupo,
  titulo: person.titulo, hierarquia: person.hierarquia, ministerio: person.ministerio, ultima_mensagem: null, ultimo_remetente_id: null,
  nao_lidas: 0, atualizado_em: "", online: person.online, last_seen: person.last_seen,
});

export const plain = (value: string) => value.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/\p{Diacritic}/gu, "");
export const onlyEmoji = (text: string) => /^\p{Extended_Pictographic}\uFE0F?$/u.test(text);
export const time = (value: string) => moment(value).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

/** Hora na lista: hoje mostra a hora, depois "Ontem", depois a data. */
export function listTime(value: string, now: number) {
  const date = moment(value);
  if (!now || Number.isNaN(date.getTime())) return "";
  const past = daysBetween(date, new Date(now));
  return past < 1 ? time(value) : past === 1 ? "Ontem" : date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}
export function dayName(value: string, now: number) {
  const date = moment(value), past = daysBetween(date, new Date(now));
  if (past < 1) return "Hoje";
  if (past === 1) return "Ontem";
  return date.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }).replace(/^./, (letter) => letter.toUpperCase());
}
export const sameDay = (a: string, b: string) => daysBetween(moment(a), moment(b)) === 0;

/** "online agora", "visto hoje às 18:20" ou nada, quando a pessoa não compartilha. */
export function presence(person: { online: number; last_seen: string | null }, now: number) {
  if (Number(person.online)) return "online agora";
  const date = moment(person.last_seen);
  if (!now || Number.isNaN(date.getTime())) return "offline";
  const past = daysBetween(date, new Date(now)), at = time(person.last_seen!);
  return past < 1 ? `visto hoje às ${at}` : past === 1 ? `visto ontem às ${at}` : `visto em ${date.toLocaleDateString("pt-BR", { day: "numeric", month: "long" })}`;
}

/** Quanto falta para a limpeza da semana. */
export function purgeIn(value: string | null, now: number) {
  const date = moment(value);
  if (!now || Number.isNaN(date.getTime())) return "Limpeza semanal";
  const days = daysBetween(new Date(now), date);
  return `Limpeza semanal ${days < 1 ? `hoje às ${time(value!)}` : days === 1 ? "amanhã" : `em ${days} dias`}`;
}
export function purgeAt(value: string | null) {
  const date = moment(value);
  if (Number.isNaN(date.getTime())) return "na virada da semana";
  return `${date.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}, às ${time(value!)}`;
}

/* Aparência: escolha de cada pessoa, guardada neste aparelho. */
export const COLORS = ["", "#0A5FB4", "#0B7A53", "#B02A63", "#33303F"] as const;
export const COLOR_NAMES = ["Violeta", "Azul", "Verde", "Rosa", "Grafite"];
export const BACKS = [["liso", "Liso"], ["brisa", "Brisa"], ["jardim", "Jardim"], ["lavanda", "Lavanda"], ["areia", "Areia"], ["aurora", "Aurora"], ["oceano", "Oceano"], ["por-do-sol", "Pôr do sol"], ["cosmos", "Cosmos"], ["sakura", "Sakura"], ["montanhas", "Montanhas"], ["confete", "Confete"]] as const;
export type Look = { cor: string; fundo: string; livre: string };
export const PLAIN: Look = { cor: "", fundo: "liso", livre: "#e8edf5" };
const HEX = /^#[0-9a-f]{6}$/i;
export function readLook(user: number): Look {
  const read = (key: string) => { try { return JSON.parse(window.localStorage.getItem(key) || "null") as Record<string, unknown> | null; } catch { return null; } };
  const known = (value: unknown) => value === "sua" || BACKS.some(([id]) => id === value);
  const saved = read(`vinkulo:chat-look:${user}`);
  if (saved) return { cor: (COLORS as readonly unknown[]).includes(saved.cor) ? String(saved.cor) : "", fundo: known(saved.fundo) ? String(saved.fundo) : "liso", livre: HEX.test(String(saved.livre)) ? String(saved.livre) : PLAIN.livre };
  // Quem já tinha escolhido um fundo no chat anterior continua com ele.
  const old = read(`vinkulo:chat-appearance:${user}`);
  if (!old || old.wallpaper === "brisa") return PLAIN;
  const fundo = old.wallpaper === "custom" ? "sua" : String(old.wallpaper);
  return { cor: "", fundo: known(fundo) ? fundo : "liso", livre: HEX.test(String(old.color)) ? String(old.color) : PLAIN.livre };
}
export function saveLook(user: number, look: Look) {
  try { window.localStorage.setItem(`vinkulo:chat-look:${user}`, JSON.stringify(look)); } catch { /* Vale nesta visita. */ }
}
