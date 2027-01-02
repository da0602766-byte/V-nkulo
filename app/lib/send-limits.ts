import type { getD1 } from "../../db";
import { privateHash } from "./access-security";

type Database = ReturnType<typeof getD1>;
/** `max` envios a cada `seconds`, contados por pessoa e nunca pela rede: uma igreja inteira usa o mesmo Wi-Fi. */
export type SendWindow = { max: number; seconds: number };
export const HOUR = 3600, DAY = 86400, MINUTE = 60;
export const per = (minute: number, hour: number, day: number): SendWindow[] => [[minute, MINUTE], [hour, HOUR], [day, DAY]].filter(([max]) => max > 0).map(([max, seconds]) => ({ max, seconds }));

/** Limite de cada ação. Fica folgado para o uso normal e curto para quem dispara em série. */
export const LIMITS = {
  comentario: per(10, 60, 250), reacao: per(40, 400, 2000), publicacao: per(4, 20, 60), edicao: per(20, 200, 800), imagem: per(12, 80, 250),
  documento: per(12, 40, 100), mensagem: per(40, 240, 1200), fio: per(10, 30, 60), comunidade: per(2, 4, 8), feedback: per(2, 6, 15), evento: per(15, 80, 250), grupo: per(12, 60, 150), inscricao: per(6, 40, 120),
  escala: per(8, 60, 200), cadastro: per(20, 300, 1500), convite: per(10, 60, 200), copia: per(60, 300, 800), drive: per(20, 120, 600), entrega: per(8, 60, 200), sincronizar: per(12, 240, 2400), limpeza: per(6, 40, 120), fixar: per(6, 30, 100), musica: per(20, 150, 500), agenda_fora: per(4, 15, 40), agenda_fora_ler: per(10, 60, 400),
} as const satisfies Record<string, SendWindow[]>;
export type LimitName = keyof typeof LIMITS;

export type SendResult = { ok: true } | { ok: false; until: number; window: SendWindow };
const clock = (until: number) => new Date(until * 1000).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const day = (value: number) => new Date(value * 1000).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

/** Quando a pessoa pode enviar de novo, em palavras. */
export function whenAgain(until: number, now = Math.floor(Date.now() / 1000)) {
  const minutes = Math.max(1, Math.ceil((until - now) / 60));
  if (minutes < 60) return minutes === 1 ? "em 1 minuto" : `em ${minutes} minutos`;
  return day(until) === day(now) ? `hoje às ${clock(until)}` : `amanhã às ${clock(until)}`;
}

/**
 * Conta um envio em todas as janelas de uma vez. Se alguma estourou, as outras
 * voltam ao que eram: tocar no botão bloqueado não gasta o limite do dia.
 */
export async function countSend(db: Database, purpose: string, who: number | string, windows: readonly SendWindow[]): Promise<SendResult> {
  const now = Math.floor(Date.now() / 1000);
  const keys = await Promise.all(windows.map((window) => privateHash("envio", `${purpose}:${window.seconds}:${who}`)));
  const rows = await db.batch(keys.map((key, index) => db.prepare(
    `INSERT INTO controlled_auth_rate_limits(chave,tentativas,expira_em) VALUES (?,1,?)
     ON CONFLICT(chave) DO UPDATE SET tentativas = CASE WHEN expira_em <= ? THEN 1 ELSE tentativas + 1 END,
     expira_em = CASE WHEN expira_em <= ? THEN excluded.expira_em ELSE expira_em END RETURNING tentativas, expira_em`,
  ).bind(key, now + windows[index].seconds, now, now)));
  const counts = rows.map((row) => row.results?.[0] as { tentativas: number; expira_em: number } | undefined);
  const over = windows.map((window, index) => ({ window, until: Number(counts[index]?.expira_em ?? now + window.seconds), hit: Number(counts[index]?.tentativas ?? Infinity) > window.max })).filter((item) => item.hit);
  if (!over.length) return { ok: true };
  await db.batch(keys.map((key) => db.prepare("UPDATE controlled_auth_rate_limits SET tentativas = MAX(0, tentativas - 1) WHERE chave = ?").bind(key)));
  const worst = over.reduce((left, right) => right.until > left.until ? right : left);
  return { ok: false, until: worst.until, window: worst.window };
}

/** Olha a janela que já estourou, sem contar nada. */
export async function peekSend(db: Database, purpose: string, who: number | string, windows: readonly SendWindow[]) {
  const now = Math.floor(Date.now() / 1000), keys = await Promise.all(windows.map((window) => privateHash("envio", `${purpose}:${window.seconds}:${who}`)));
  const rows = await db.batch(keys.map((key) => db.prepare("SELECT tentativas, expira_em FROM controlled_auth_rate_limits WHERE chave = ? AND expira_em > ?").bind(key, now)));
  const spent = windows.map((window, index) => { const row = rows[index].results?.[0] as { tentativas: number; expira_em: number } | undefined; return { window, until: Number(row?.expira_em || 0), full: Number(row?.tentativas || 0) >= window.max }; }).filter((item) => item.full);
  return spent.length ? spent.reduce((left, right) => right.until > left.until ? right : left) : null;
}

export function limitResponse(result: Extract<SendResult, { ok: false }>, what: string) {
  const now = Math.floor(Date.now() / 1000), span = result.window.seconds >= DAY ? "de hoje" : result.window.seconds >= HOUR ? "desta hora" : "de agora";
  return Response.json({ error: `Você chegou ao limite ${span} para ${what}. Dá para continuar ${whenAgain(result.until, now)}.`, until: new Date(result.until * 1000).toISOString() },
    { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(Math.max(1, result.until - now)) } });
}

const WHAT: Record<LimitName, string> = {
  comentario: "comentar", reacao: "reagir", publicacao: "publicar", edicao: "alterar", imagem: "enviar imagens", documento: "enviar documentos", mensagem: "enviar mensagens", fio: "compartilhar no Fio do dia", comunidade: "criar comunidades", feedback: "falar com o suporte",
  evento: "criar eventos", grupo: "criar grupos", inscricao: "confirmar presença", escala: "montar escalas", cadastro: "cadastrar", convite: "criar convites", copia: "enviar cópias ao Drive", drive: "consultar o Drive", entrega: "baixar arquivos", sincronizar: "atualizar", limpeza: "limpar o Drive", fixar: "fixar publicações", musica: "buscar músicas", agenda_fora: "trazer calendários", agenda_fora_ler: "atualizar calendários",
};
/** Resposta pronta quando a pessoa passou do limite, ou `null` quando pode seguir. */
export async function overLimit(db: Database, name: LimitName, userId: number) {
  const result = await countSend(db, name, userId, LIMITS[name]);
  return result.ok ? null : limitResponse(result, WHAT[name]);
}
