import { getD1 } from "../../db";
import { getRuntimeEnv } from "../../db/runtime-env";
import { secureToken } from "./access-security";
import { expandIcs, isIcs, parseIcs, type IcsEvent, type OutsideEvent } from "./ical";
import { OUTSIDE_PREFIX } from "./outside-calendar-key";

/**
 * Calendários que a pessoa já usa fora do Vínkulo. O link dá acesso à agenda
 * inteira dela, então link e eventos ficam cifrados e só ela lê.
 */
export const MAX_CALENDARS = 5;
export const MAX_ICS_BYTES = 4 * 1024 * 1024;
const FRESH = 30 * 60000, encoder = new TextEncoder(), decoder = new TextDecoder(), ID = /^[a-z0-9]{12}$/;
export type Provider = "GOOGLE" | "OUTLOOK" | "APPLE" | "ARQUIVO";
type Saved = { nome: string; tipo: Provider; link: string; em: string; erro: string; itens: IcsEvent[] };
export type OutsideCalendar = { id: string; nome: string; tipo: Provider; em: string; erro: string; total: number; /** Já pode buscar de novo. */ velho: boolean };

/**
 * Só estes serviços, pelo endereço exato. Aceitar qualquer link deixaria alguém
 * usar o servidor para alcançar máquinas internas.
 */
export function calendarLink(value: unknown): { tipo: Provider; url: string } | null {
  let url: URL; try { url = new URL(String(value || "").trim().slice(0, 1000).replace(/^webcals?:\/\//i, "https://")); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash) return null;
  const host = url.hostname.toLowerCase(), ics = /\.ics$/i.test(url.pathname);
  if (host === "calendar.google.com" && url.pathname.startsWith("/calendar/ical/") && ics) return { tipo: "GOOGLE", url: url.href };
  if (["outlook.live.com", "outlook.office365.com", "outlook.office.com"].includes(host) && url.pathname.startsWith("/owa/calendar/") && ics) return { tipo: "OUTLOOK", url: url.href };
  if (/^(p\d{1,3}-)?(caldav|calendars|calendarws)\.icloud\.com$/.test(host) && /^\/published\/\d\//.test(url.pathname)) return { tipo: "APPLE", url: url.href };
  return null;
}

/** Baixa o calendário. Cada desvio passa pela mesma conferência do endereço. */
export async function fetchIcs(link: string): Promise<{ text: string } | { error: string }> {
  let at = calendarLink(link)?.url;
  const limit = AbortSignal.timeout(10000);
  try {
    for (let hop = 0; at && hop < 3; hop++) {
      const response = await fetch(at, { headers: { Accept: "text/calendar, text/plain;q=0.8" }, redirect: "manual", signal: limit });
      if (response.status >= 300 && response.status < 400) { await response.body?.cancel(); at = calendarLink(new URL(response.headers.get("location") || "", at).href)?.url; continue; }
      if (!response.ok || !response.body) { await response.body?.cancel(); return { error: [401, 403, 404, 410].includes(response.status) ? "Este link não abre mais. Gere outro no seu calendário." : "O seu calendário não respondeu agora." }; }
      const reader = response.body.getReader(), parts: Uint8Array[] = [];
      let size = 0;
      for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > MAX_ICS_BYTES) { await reader.cancel(); return { error: "Este calendário é grande demais para trazer." }; } parts.push(value); }
      const whole = new Uint8Array(size); let place = 0;
      for (const part of parts) { whole.set(part, place); place += part.length; }
      const text = decoder.decode(whole);
      return isIcs(text) ? { text } : { error: "O link não mostrou um calendário. Confira se copiou o endereço certo." };
    }
    return { error: "O link levou para um endereço que não reconhecemos." };
  } catch { return { error: "O seu calendário não respondeu agora." }; }
}

const pack = (bytes: Uint8Array) => { let text = ""; for (let index = 0; index < bytes.length; index += 8192) text += String.fromCharCode(...bytes.subarray(index, index + 8192)); return btoa(text); };
const unpack = (value: string) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
async function vault() {
  const secret = getRuntimeEnv().AUTH_SECRET;
  if (!secret) throw new Error("Proteção do servidor indisponível.");
  return crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", encoder.encode(`vinkulo:agenda-fora:v1:${secret}`)), "AES-GCM", false, ["encrypt", "decrypt"]);
}
const keyFor = (userId: number, id: string) => `${OUTSIDE_PREFIX}${userId}:${id}`;
/** A chave da linha entra na cifra: o conteúdo de uma pessoa não abre na linha de outra. */
async function seal(key: string, value: Saved) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return JSON.stringify({ iv: pack(iv), texto: pack(new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: encoder.encode(key) }, await vault(), encoder.encode(JSON.stringify(value))))) });
}
async function unseal(key: string, raw: string): Promise<Saved | null> {
  try { const saved = JSON.parse(raw) as { iv: string; texto: string }; return JSON.parse(decoder.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unpack(saved.iv), additionalData: encoder.encode(key) }, await vault(), unpack(saved.texto)))) as Saved; } catch { return null; }
}
async function readAll(userId: number) {
  const rows = await getD1().prepare("SELECT chave,valor FROM configuracoes WHERE chave>=? AND chave<? ORDER BY atualizado_em,chave LIMIT 20").bind(`${OUTSIDE_PREFIX}${userId}:`, `${OUTSIDE_PREFIX}${userId};`).all<{ chave: string; valor: string }>();
  const list = await Promise.all(rows.results.map(async (row) => ({ id: row.chave.slice(keyFor(userId, "").length), saved: await unseal(row.chave, row.valor) })));
  return list.filter((item): item is { id: string; saved: Saved } => Boolean(item.saved));
}
async function write(userId: number, id: string, value: Saved) {
  const key = keyFor(userId, id);
  await getD1().prepare("INSERT INTO configuracoes(chave,valor,atualizado_por,atualizado_em) VALUES(?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor").bind(key, await seal(key, value), String(userId)).run();
}
const view = ({ id, saved }: { id: string; saved: Saved }): OutsideCalendar => ({ id, nome: saved.nome, tipo: saved.tipo, em: saved.em, erro: saved.erro, total: saved.itens.length, velho: Boolean(saved.link) && Date.now() - Date.parse(saved.em) > FRESH });
const nameOf = (value: unknown, other: string) => String(typeof value === "string" ? value : "").replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || other;
const NAMES: Record<Provider, string> = { GOOGLE: "Google Agenda", OUTLOOK: "Outlook", APPLE: "Calendário do iPhone", ARQUIVO: "Calendário do arquivo" };

/** O que esta pessoa trouxe, entre duas datas. Nunca recebe o id de outra pessoa vindo da tela. */
export async function outsideBetween(userId: number, from: number, until: number, search = ""): Promise<{ calendarios: OutsideCalendar[]; itens: (OutsideEvent & { calendario: string; nome: string })[] }> {
  const all = await readAll(userId), flat = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR"), wanted = flat(search);
  const itens = all.flatMap(({ id, saved }) => expandIcs(saved.itens, from, until, wanted ? 2000 : 600).filter((item) => !wanted || flat(`${item.titulo} ${item.local}`).includes(wanted)).slice(0, wanted ? 100 : 600).map((item) => ({ ...item, calendario: id, nome: saved.nome })));
  return { calendarios: all.map(view), itens };
}
type Result = { calendario: OutsideCalendar } | { error: string; status: number };
async function keep(userId: number, value: Saved): Promise<Result> {
  const all = await readAll(userId);
  if (value.link && all.some((item) => item.saved.link === value.link)) return { error: "Este calendário já está aqui.", status: 409 };
  if (all.length >= MAX_CALENDARS) return { error: `Dá para trazer até ${MAX_CALENDARS} calendários. Tire um antes.`, status: 409 };
  const id = secureToken().toLowerCase().replace(/[^a-z0-9]/g, "").padEnd(12, "0").slice(0, 12);
  await write(userId, id, value);
  return { calendario: view({ id, saved: value }) };
}
export async function addLink(userId: number, value: unknown, name: unknown): Promise<Result> {
  const link = calendarLink(value);
  if (!link) return { error: "Use o link do Google, Outlook ou iPhone. Se for outro, envie o arquivo .ics.", status: 400 };
  const got = await fetchIcs(link.url);
  if ("error" in got) return { error: got.error, status: 422 };
  const parsed = parseIcs(got.text);
  return parsed ? keep(userId, { nome: nameOf(name, parsed.nome || NAMES[link.tipo]), tipo: link.tipo, link: link.url, em: new Date().toISOString(), erro: "", itens: parsed.itens }) : { error: "O link não mostrou um calendário.", status: 422 };
}
export async function addFile(userId: number, text: unknown, name: unknown): Promise<Result> {
  const parsed = typeof text === "string" && text.length <= MAX_ICS_BYTES ? parseIcs(text) : null;
  if (!parsed) return { error: "Este arquivo não é um calendário .ics.", status: 400 };
  if (!parsed.itens.length) return { error: "O arquivo não tem compromissos recentes nem futuros.", status: 400 };
  return keep(userId, { nome: nameOf(name, parsed.nome || NAMES.ARQUIVO), tipo: "ARQUIVO", link: "", em: new Date().toISOString(), erro: "", itens: parsed.itens });
}
/** Busca de novo. Se falhar, a última leitura continua valendo. */
export async function syncCalendar(userId: number, id: string, force = false): Promise<OutsideCalendar | null> {
  const found = (await readAll(userId)).find((item) => item.id === id);
  if (!found) return null;
  const { saved } = found, wait = force ? 20000 : FRESH;
  if (!saved.link || Date.now() - Date.parse(saved.em) < wait) return view(found);
  const got = await fetchIcs(saved.link), parsed = "text" in got ? parseIcs(got.text) : null, next: Saved = { ...saved, em: new Date().toISOString(), erro: "error" in got ? got.error : parsed ? "" : "O link não mostrou um calendário.", itens: parsed ? parsed.itens : saved.itens };
  // Quem tirou o calendário enquanto ele era lido não o vê voltar.
  const key = keyFor(userId, id);
  await getD1().prepare("UPDATE configuracoes SET valor=? WHERE chave=?").bind(await seal(key, next), key).run();
  return view({ id, saved: next });
}
export async function renameCalendar(userId: number, id: string, name: unknown): Promise<OutsideCalendar | null> {
  const found = (await readAll(userId)).find((item) => item.id === id);
  if (!found) return null;
  const saved = { ...found.saved, nome: nameOf(name, found.saved.nome) };
  await write(userId, id, saved);
  return view({ id, saved });
}
export const validCalendarId = (value: unknown): value is string => typeof value === "string" && ID.test(value);
export const removeCalendar = async (userId: number, id: string) => Number((await getD1().prepare("DELETE FROM configuracoes WHERE chave=?").bind(keyFor(userId, id)).run()).meta.changes || 0) > 0;
