export type RequestType = "ORACAO" | "VISITA" | "ACONSELHAMENTO" | "APOIO" | "MINISTERIO" | "OUTRO" | "INFORMACAO";
export type RequestKind = RequestType;
export type RequestReader = { id: number; nome: string; foto: string; titulo: string };
/** Quem recebe: a equipe de cuidado, só os pastores ou pessoas escolhidas. */
export type RequestReach = "EQUIPE" | "PASTORES" | "ESCOLHER";

type Look = { label: string; icon: "hands" | "walk" | "chat" | "people" | "flag" | "note" | "info"; hint: string };
export const REQUEST_LOOK: Record<RequestType, Look> = {
  ORACAO: { label: "Oração", icon: "hands", hint: "Vamos orar com você" },
  VISITA: { label: "Visita", icon: "walk", hint: "Receba alguém da equipe" },
  ACONSELHAMENTO: { label: "Aconselhamento", icon: "chat", hint: "Conversa com a liderança" },
  APOIO: { label: "Apoio", icon: "people", hint: "Ajuda prática" },
  MINISTERIO: { label: "Servir em um ministério", icon: "flag", hint: "Quero participar" },
  OUTRO: { label: "Outro", icon: "note", hint: "Conte do seu jeito" },
  INFORMACAO: { label: "Informação", icon: "info", hint: "Tirar uma dúvida" },
};
export const REQUEST_KINDS: RequestKind[] = ["ORACAO", "VISITA", "ACONSELHAMENTO", "APOIO", "MINISTERIO", "INFORMACAO", "OUTRO"];

export const isCare = (type: RequestType) => type === "ORACAO" || type === "VISITA";
/** Aconselhamento começa nos pastores; o resto, na equipe de cuidado. */
export const defaultReach = (type: RequestType): RequestReach => (type === "ACONSELHAMENTO" ? "PASTORES" : "EQUIPE");
/** O nome que o servidor dá a cada alcance. */
export const reachVisibility = (type: RequestType, reach: RequestReach) =>
  reach === "PASTORES" ? "PASTORAL" : reach === "EQUIPE" && !isCare(type) ? "GESTORES" : "PRIVADA";

const FINAL = new Set(["CONCLUIDA", "FINALIZADO", "ORACAO_ATENDIDA", "VISITA_CONCLUIDA"]);
export const isFinished = (status: string) => FINAL.has(status);

/** Etapas do pedido em palavras simples e até onde ele chegou. */
export function requestProgress(item: { tipo: RequestType; status: string; operacional_status?: string | null; responsavel_usuario_id?: number | null }) {
  const status = item.operacional_status || item.status;
  const labels = item.tipo === "ORACAO" ? ["Recebido", "Assumido", "Em oração", "Concluído"]
    : item.tipo === "VISITA" ? ["Recebido", "Assumido", "Visita marcada", "Concluído"]
      : ["Recebido", "Em análise", "Em andamento", "Concluído"];
  const last = labels.length - 1;
  if (isFinished(status)) return { labels, at: last, done: true };
  const moving = !isCare(item.tipo) ? ["EM_ACOMPANHAMENTO", "AGUARDANDO_CONTATO", "AGUARDANDO_RETORNO"].includes(status) : item.tipo === "ORACAO"
    ? ["EM_ORACAO", "EM_ACOMPANHAMENTO", "AGUARDANDO_RETORNO"].includes(status)
    : ["VISITA_AGENDADA", "VISITA_REALIZADA"].includes(status);
  return { labels, at: moving ? 2 : item.responsavel_usuario_id || (!isCare(item.tipo) && item.status === "EM_ANALISE") ? 1 : 0, done: false };
}

/** O banco guarda em UTC sem fuso; sem isto, a hora aparece adiantada em três horas. */
export function requestTime(value: string | null | undefined) {
  const raw = String(value || "");
  return new Date(/Z$|[+-]\d{2}:\d{2}$/.test(raw) || !raw.includes(":") ? raw : `${raw.replace(" ", "T")}Z`);
}
export function requestAgo(value: string, now = Date.now()) {
  const minutes = Math.max(0, Math.round((now - requestTime(value).getTime()) / 60_000));
  if (Number.isNaN(minutes)) return "";
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `há ${hours} ${hours === 1 ? "hora" : "horas"}`;
  const days = Math.round(hours / 24);
  if (days < 31) return days === 1 ? "ontem" : `há ${days} dias`;
  return requestTime(value).toLocaleDateString("pt-BR", { day: "numeric", month: "short" });
}
export function requestWhen(value: string | null | undefined) {
  if (!value) return "";
  const date = requestTime(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("pt-BR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || "";
