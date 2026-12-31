/** Cultos ao vivo: horários programados pela gestão, com o link da transmissão no YouTube. */
export type LiveService = {
  id: string; titulo: string; /** Toda semana no mesmo dia, ou uma data só. */ repete: boolean; dia: number; data: string;
  hora: string; /** Minutos. */ duracao: number; link: string; ativo: boolean; avisar: boolean;
};
export type LiveConfig = { publica: boolean; itens: LiveService[] };
export type LiveMoment = { service: LiveService; start: number; end: number };

export const LIVE_PREFIX = "cultos_vivo:";
export const LIVE_NOTICE_PREFIX = "cultos_aviso:";
export const MAX_SERVICES = 20;
export const DURATIONS = [60, 90, 120, 180, 240] as const;
export const WEEK = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"] as const;
const DAY = 86_400_000, ZONE = "America/Sao_Paulo", ID = /^[a-z0-9]{8,24}$/;
const VIDEO = /^[A-Za-z0-9_-]{11}$/;

/** Só endereço do YouTube, reescrito a partir das partes conhecidas: nada do texto original passa adiante. */
export function youtubeLink(value: unknown): string | null {
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(String(value).trim()) ? String(value).trim() : `https://${String(value).trim()}`); } catch { return null; }
  const host = url.hostname.toLowerCase().replace(/^(www|m)\./, ""), parts = url.pathname.split("/").filter(Boolean);
  if (url.username || url.password || url.port) return null;
  if (host === "youtu.be") return VIDEO.test(parts[0] || "") ? `https://www.youtube.com/watch?v=${parts[0]}` : null;
  if (host !== "youtube.com") return null;
  if (parts[0] === "watch") { const id = url.searchParams.get("v") || ""; return VIDEO.test(id) ? `https://www.youtube.com/watch?v=${id}` : null; }
  if (parts[0] === "live" || parts[0] === "embed") return VIDEO.test(parts[1] || "") ? `https://www.youtube.com/watch?v=${parts[1]}` : null;
  // O endereço do canal terminado em /live abre sempre a transmissão do momento.
  let handle = ""; try { handle = decodeURIComponent(parts[0] || ""); } catch { return null; }
  if (/^@[\p{L}\p{N}._-]{2,60}$/u.test(handle)) return `https://www.youtube.com/${encodeURI(handle)}/live`;
  if (parts[0] === "channel" && /^UC[A-Za-z0-9_-]{22}$/.test(parts[1] || "")) return `https://www.youtube.com/channel/${parts[1]}/live`;
  if ((parts[0] === "c" || parts[0] === "user") && /^[A-Za-z0-9._-]{2,60}$/.test(parts[1] || "")) return `https://www.youtube.com/${parts[0]}/${parts[1]}/live`;
  return null;
}
export const isChannelLink = (link: string) => link.endsWith("/live");

export function parseService(value: unknown): LiveService | { error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { error: "Conteúdo inválido." };
  const source = value as Record<string, unknown>, titulo = String(source.titulo ?? "").replace(/\s+/g, " ").trim(), repete = source.repete !== false;
  if (titulo.length < 3 || titulo.length > 80) return { error: "Dê um nome ao culto, com até 80 letras." };
  const dia = Number(source.dia), data = String(source.data ?? ""), hora = String(source.hora ?? ""), duracao = Number(source.duracao);
  if (repete && (!Number.isInteger(dia) || dia < 0 || dia > 6)) return { error: "Escolha o dia da semana." };
  if (!repete && (!/^\d{4}-\d{2}-\d{2}$/.test(data) || new Date(`${data}T12:00:00Z`).toISOString().slice(0, 10) !== data)) return { error: "Escolha a data do culto." };
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) return { error: "Escolha o horário." };
  if (!Number.isInteger(duracao) || duracao < 15 || duracao > 480) return { error: "Escolha quanto tempo dura." };
  const link = youtubeLink(source.link);
  if (!link) return { error: "Use um link do YouTube: o do vídeo ou o do canal." };
  const id = String(source.id ?? "");
  return { id: ID.test(id) ? id : "", titulo, repete, dia: repete ? dia : 0, data: repete ? "" : data, hora, duracao, link, ativo: source.ativo !== false, avisar: source.avisar !== false };
}

export function readLiveConfig(raw: string | null | undefined): LiveConfig {
  try {
    const source = JSON.parse(raw || "null") as { publica?: unknown; itens?: unknown } | null, list = Array.isArray(source?.itens) ? source.itens : [];
    return { publica: source?.publica === true, itens: list.slice(0, MAX_SERVICES).map(parseService).filter((item): item is LiveService => !("error" in item) && Boolean(item.id)) };
  } catch { return { publica: false, itens: [] }; }
}

const localDay = (at: number) => new Intl.DateTimeFormat("sv-SE", { timeZone: ZONE }).format(at);
const startOf = (day: string, hour: string) => Date.parse(`${day}T${hour}:00-03:00`);
/** A ocorrência em andamento ou, sem ela, a próxima. Culto que passa da meia-noite continua valendo. */
export function occurrence(service: LiveService, now: number): LiveMoment | null {
  const build = (day: string): LiveMoment => { const start = startOf(day, service.hora); return { service, start, end: start + service.duracao * 60_000 }; };
  if (!service.repete) { const only = build(service.data); return only.end > now ? only : null; }
  for (let ahead = -1; ahead <= 7; ahead += 1) {
    const day = localDay(now + ahead * DAY);
    if (new Date(`${day}T12:00:00Z`).getUTCDay() !== service.dia) continue;
    const found = build(day);
    if (found.end > now) return found;
  }
  return null;
}
const moments = (items: LiveService[], now: number) => items.filter((item) => item.ativo).map((item) => occurrence(item, now)).filter((item): item is LiveMoment => Boolean(item)).sort((a, b) => a.start - b.start);
export const liveNow = (items: LiveService[], now: number) => moments(items, now).find((item) => item.start <= now) || null;
export const nextLive = (items: LiveService[], now: number) => moments(items, now).find((item) => item.start > now) || null;
/** Hora de avisar: um pouco antes do início, e no máximo quinze minutos depois se o servidor atrasou. */
export const noticeDue = (moment: LiveMoment, now: number) => now >= moment.start - 150_000 && now < Math.min(moment.end, moment.start + 15 * 60_000);
export const hourLabel = (hour: string) => { const [h, m] = hour.split(":"); return `${Number(h)}h${m === "00" ? "" : m}`; };
export const whenLabel = (service: LiveService) => service.repete ? `${service.dia === 0 || service.dia === 6 ? "Todo" : "Toda"} ${WEEK[service.dia].toLowerCase()}, ${hourLabel(service.hora)}`
  : `${new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${service.data}T12:00:00Z`))}, ${hourLabel(service.hora)}`;
