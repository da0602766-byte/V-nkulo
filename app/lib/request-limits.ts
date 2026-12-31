import type { getD1 } from "../../db";
import { privateHash } from "./access-security";
import { countSend, DAY, HOUR, limitResponse, peekSend, whenAgain, type SendWindow } from "./send-limits";

/**
 * Quantos pedidos cada pessoa envia por hora e por dia, com pausas que terminam
 * sozinhas. Fica em `configuracoes`, uma linha por comunidade, e vale também
 * para quem pede pelo link de fora.
 */
type D1 = ReturnType<typeof getD1>;
export const REQUEST_GROUPS = ["ORACAO", "VISITA", "OUTROS"] as const;
export type RequestGroup = (typeof REQUEST_GROUPS)[number];
export type GroupLimit = { hora: number; dia: number };
export type Pause = "HORA" | "DIA" | "";
export type RequestLimits = { grupos: Record<RequestGroup, GroupLimit>; pausas: Partial<Record<RequestGroup, string>>; pessoas: Record<string, string> };

export const LIMIT_CEILING: GroupLimit = { hora: 20, dia: 50 };
export const LIMIT_DEFAULT: Record<RequestGroup, GroupLimit> = { ORACAO: { hora: 3, dia: 8 }, VISITA: { hora: 2, dia: 3 }, OUTROS: { hora: 3, dia: 6 } };
const PREFIX = "limites_pedidos:", MAX_PEOPLE = 200;
const WHAT: Record<RequestGroup, string> = { ORACAO: "pedidos de oração", VISITA: "pedidos de visita", OUTROS: "pedidos" };
export const requestGroup = (type: string): RequestGroup => (type === "ORACAO" || type === "VISITA" ? type : "OUTROS");

const whole = (value: unknown, most: number, usual: number) => { const number = Number(value); return Number.isInteger(number) && number >= 1 ? Math.min(number, most) : usual; };
const future = (value: unknown, now: number) => { const at = Date.parse(String(value || "")); return Number.isFinite(at) && at > now ? new Date(at).toISOString() : ""; };

export function parseRequestLimits(raw: unknown, now = Date.now()): RequestLimits {
  let data: Partial<RequestLimits> = {};
  try { data = (typeof raw === "string" ? JSON.parse(raw) : raw) || {}; } catch { /* Valor inválido volta ao padrão. */ }
  const grupos = Object.fromEntries(REQUEST_GROUPS.map((group) => {
    const dia = whole(data.grupos?.[group]?.dia, LIMIT_CEILING.dia, LIMIT_DEFAULT[group].dia);
    return [group, { hora: Math.min(dia, whole(data.grupos?.[group]?.hora, LIMIT_CEILING.hora, LIMIT_DEFAULT[group].hora)), dia }];
  })) as Record<RequestGroup, GroupLimit>;
  // Pausa vencida some na leitura: ninguém precisa lembrar de reabrir.
  const pausas = Object.fromEntries(REQUEST_GROUPS.map((group) => [group, future(data.pausas?.[group], now)]).filter(([, until]) => until));
  const pessoas = Object.fromEntries(Object.entries(data.pessoas && typeof data.pessoas === "object" ? data.pessoas : {}).filter(([id]) => /^[1-9]\d{0,9}$/.test(id)).map(([id, until]) => [id, future(until, now)]).filter(([, until]) => until).slice(-MAX_PEOPLE));
  return { grupos, pausas, pessoas };
}
export async function readRequestLimits(db: D1, communityId: number) {
  const row = await db.prepare("SELECT valor FROM configuracoes WHERE chave=?").bind(PREFIX + communityId).first<{ valor: string }>();
  return parseRequestLimits(row?.valor);
}
export async function saveRequestLimits(db: D1, communityId: number, userId: number, next: RequestLimits) {
  const clean = parseRequestLimits(next);
  await db.prepare("INSERT INTO configuracoes(chave,valor,atualizado_por) VALUES(?,?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor,atualizado_por=excluded.atualizado_por,atualizado_em=CURRENT_TIMESTAMP").bind(PREFIX + communityId, JSON.stringify(clean), String(userId)).run();
  return clean;
}

/** Fim da pausa: daqui a uma hora, ou a próxima meia-noite no horário de Brasília. */
export function pauseUntil(pause: Pause, now = Date.now()) {
  if (pause === "HORA") return new Date(now + HOUR * 1000).toISOString();
  if (pause !== "DIA") return "";
  const today = new Date(now).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  return new Date(Date.parse(`${today}T00:00:00-03:00`) + DAY * 1000).toISOString();
}

const seconds = (iso: string) => Math.ceil(Date.parse(iso) / 1000);
const windows = (limit: GroupLimit, times = 1): SendWindow[] => [{ max: limit.hora * times, seconds: HOUR }, { max: limit.dia * times, seconds: DAY }];
const purpose = (communityId: number, group: RequestGroup) => `pedido:${communityId}:${group}`;

/** Por que esta pessoa não pode enviar agora, ou `null`. Só olha; não gasta o limite. */
export async function requestBlock(db: D1, communityId: number, group: RequestGroup, userId: number, limits: RequestLimits) {
  const paused = limits.pausas[group], person = limits.pessoas[String(userId)];
  if (paused) return { until: paused, error: `A comunidade pausou ${WHAT[group]} e volta a receber ${whenAgain(seconds(paused))}. Se for urgente, fale com um pastor.` };
  if (person) return { until: person, error: `Seus pedidos estão pausados e voltam ${whenAgain(seconds(person))}. Se for urgente, fale com um pastor.` };
  const spent = await peekSend(db, purpose(communityId, group), userId, windows(limits.grupos[group]));
  return spent ? { until: new Date(spent.until * 1000).toISOString(), error: `Você chegou ao limite ${spent.window.seconds >= DAY ? "de hoje" : "desta hora"} de ${WHAT[group]}. Dá para enviar outro ${whenAgain(spent.until)}. Se for urgente, fale com um pastor.` } : null;
}

const refusal = (block: { until: string; error: string }) => Response.json({ error: block.error, until: block.until }, { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(Math.max(1, seconds(block.until) - Math.floor(Date.now() / 1000))) } });

/** Conta o pedido de quem tem conta. Devolve a resposta de recusa ou `null`. */
export async function memberRequestLimit(db: D1, communityId: number, type: string, userId: number) {
  const group = requestGroup(type), limits = await readRequestLimits(db, communityId), block = await requestBlock(db, communityId, group, userId, limits);
  if (block) return refusal(block);
  const result = await countSend(db, purpose(communityId, group), userId, windows(limits.grupos[group]));
  return result.ok ? null : limitResponse(result, `enviar ${WHAT[group]}`);
}

/**
 * Conta o pedido de fora. O celular informado segue o limite de uma pessoa; a
 * rede ganha folga, porque uma igreja inteira usa o mesmo Wi-Fi.
 */
export async function outsideRequestLimit(db: D1, communityId: number, type: string, network: string, phone: string) {
  const group = requestGroup(type), limits = await readRequestLimits(db, communityId), paused = limits.pausas[group];
  if (paused) return refusal({ until: paused, error: `A comunidade pausou ${WHAT[group]} e volta a receber ${whenAgain(seconds(paused))}.` });
  const name = purpose(communityId, group), counts: [string, string, SendWindow[]][] = [
    ...(phone ? [[`${name}:celular`, await privateHash("celular", phone), windows(limits.grupos[group])] as [string, string, SendWindow[]]] : []),
    [`${name}:rede`, network, windows(limits.grupos[group], 5)], [`${name}:todos`, "comunidade", [{ max: 200, seconds: HOUR }, { max: 1000, seconds: DAY }]],
  ];
  for (const [key, who, rule] of counts) { const result = await countSend(db, key, who, rule); if (!result.ok) return limitResponse(result, `enviar ${WHAT[group]}`); }
  return null;
}
