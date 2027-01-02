/**
 * Procura músicas fora do Vínkulo. Os endereços são fixos e só o nome digitado
 * sai daqui, sem dizer quem perguntou nem de qual igreja.
 */
export type FoundSong = { id: string; titulo: string; artista: string; segundos: number; apple: string; /** Trecho oficial de 30 segundos, para ouvir direto da Apple. */ trecho: string };
export type FoundVideo = { titulo: string; canal: string; url: string };
type Answer<T> = { ok: true; value: T } | { ok: false };
const kept = new Map<string, { value: unknown; until: number }>();
const HOUR = 3600000, MOST = 400;
const text = (value: unknown, most: number) => typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, most) : "";
const plain = (value: unknown, most: number) => text(typeof value === "string" ? value.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&") : "", most);
const normal = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").replace(/\s+/g, " ").trim();
export const cleanSongQuery = (value: unknown) => text(value, 80);

async function read(address: string, headers: Record<string, string> = {}): Promise<Answer<Record<string, unknown>>> {
  try {
    const response = await fetch(address, { headers: { Accept: "application/json", ...headers }, redirect: "manual", signal: AbortSignal.timeout(6000) });
    if (!response.ok) { await response.body?.cancel(); return { ok: false }; }
    const raw = await response.text();
    return raw.length > 600000 ? { ok: false } : { ok: true, value: JSON.parse(raw) as Record<string, unknown> };
  } catch { return { ok: false }; }
}
/** Guarda a resposta boa por um tempo: a mesma busca não sai duas vezes. */
async function once<T>(key: string, find: () => Promise<Answer<T>>, time = 6 * HOUR): Promise<Answer<T>> {
  const before = kept.get(key);
  if (before && before.until > Date.now()) return { ok: true, value: before.value as T };
  const result = await find();
  if (result.ok) { if (kept.size >= MOST) kept.delete(kept.keys().next().value!); kept.set(key, { value: result.value, until: Date.now() + time }); }
  return result;
}
const appleAddress = (value: unknown) => {
  try { const url = new URL(String(value || "")); return url.protocol === "https:" && url.hostname === "music.apple.com" ? `https://music.apple.com${url.pathname}${/^\d+$/.test(url.searchParams.get("i") || "") ? `?i=${url.searchParams.get("i")}` : ""}` : ""; } catch { return ""; }
};

/** O navegador só aceita áudio deste endereço (ver a política de conteúdo em worker/index.ts). */
const sampleAddress = (value: unknown) => {
  try { const url = new URL(String(value || "")); return url.protocol === "https:" && url.host === "audio-ssl.itunes.apple.com" && !url.username && !url.search && /\.(m4a|mp3)$/.test(url.pathname) ? `https://audio-ssl.itunes.apple.com${url.pathname}` : ""; } catch { return ""; }
};

/** Catálogo público da Apple: nome certo, artista e duração, sem chave. */
export const searchSongs = (query: string) => once<FoundSong[]>(`busca:${normal(query)}`, async () => {
  const result = await read(`https://itunes.apple.com/search?${new URLSearchParams({ term: query, country: "BR", media: "music", entity: "song", limit: "25" })}`);
  if (!result.ok || !Array.isArray(result.value.results)) return { ok: false };
  const seen = new Set<string>(), list: FoundSong[] = [];
  for (const item of result.value.results as Record<string, unknown>[]) {
    const titulo = text(item.trackName, 90), artista = text(item.artistName, 80), key = normal(`${titulo}|${artista}`);
    if (!titulo || !artista || seen.has(key)) continue;
    seen.add(key);
    list.push({ id: String(Number(item.trackId) || list.length), titulo, artista, segundos: Math.min(7200, Math.max(0, Math.round(Number(item.trackTimeMillis) / 1000) || 0)), apple: appleAddress(item.trackViewUrl), trecho: sampleAddress(item.previewUrl) });
    if (list.length === 12) break;
  }
  return { ok: true, value: list };
});
export const videoKept = (query: string) => (kept.get(`video:${normal(query)}`)?.until || 0) > Date.now();
/** Vídeo exato no YouTube. Só funciona com a chave do proprietário. */
export const findVideo = (query: string, key: string) => once<FoundVideo | null>(`video:${normal(query)}`, async () => {
  const result = await read(`https://www.googleapis.com/youtube/v3/search?${new URLSearchParams({ part: "snippet", type: "video", maxResults: "1", regionCode: "BR", relevanceLanguage: "pt", safeSearch: "strict", q: query })}`, { "X-Goog-Api-Key": key });
  if (!result.ok || !Array.isArray(result.value.items)) return { ok: false };
  const item = result.value.items[0] as { id?: { videoId?: unknown }; snippet?: { title?: unknown; channelTitle?: unknown } } | undefined, id = String(item?.id?.videoId || "");
  return { ok: true, value: /^[\w-]{11}$/.test(id) ? { titulo: plain(item?.snippet?.title, 100), canal: plain(item?.snippet?.channelTitle, 80), url: `https://www.youtube.com/watch?v=${id}` } : null };
});

/** Reconhece um link colado e devolve o endereço limpo, sem rastreio. */
export function songLink(value: unknown): { tipo: "YOUTUBE" | "SPOTIFY"; url: string } | null {
  let url: URL; try { url = new URL(String(value || "").trim().slice(0, 800)); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.port) return null;
  const host = url.hostname.replace(/^(www|m|music)\./, "");
  const video = host === "youtu.be" ? url.pathname.slice(1) : host === "youtube.com" ? url.searchParams.get("v") || url.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]+)/)?.[1] || "" : "";
  if (/^[\w-]{11}$/.test(video)) return { tipo: "YOUTUBE", url: `https://www.youtube.com/watch?v=${video}` };
  const track = host === "open.spotify.com" ? url.pathname.match(/^\/(?:intl-[a-z]{2}\/)?track\/([A-Za-z0-9]{22})$/)?.[1] : "";
  return track ? { tipo: "SPOTIFY", url: `https://open.spotify.com/track/${track}` } : null;
}
/** Nome da música de um link colado, pelo serviço público de cada site. */
export const nameFromLink = (link: NonNullable<ReturnType<typeof songLink>>) => once<string>(`link:${link.url}`, async () => {
  const query = new URLSearchParams({ url: link.url, format: "json" });
  const result = await read(link.tipo === "YOUTUBE" ? `https://www.youtube.com/oembed?${query}` : `https://open.spotify.com/oembed?${query}`);
  const title = result.ok ? plain(result.value.title, 100) : "";
  return title ? { ok: true, value: title } : { ok: false };
});
