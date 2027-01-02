import type { FoundSong, FoundVideo } from "../../lib/song-search";
import { ask } from "../api";
import type { Link, LinkType } from "./model";

const ADDRESS = "/api/pilot/ministerios/musicas";
export const MAX_LINKS = 40;
export const flat = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
export const clock = (seconds: number) => seconds ? `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}` : "";
/** Pesquisa pronta em cada site: abre já na música, sem digitar de novo. */
const SEARCH: Partial<Record<LinkType, (query: string) => string>> = {
  YOUTUBE: (query) => `https://www.youtube.com/results?${new URLSearchParams({ search_query: query })}`,
  CIFRA_CLUB: (query) => `https://www.cifraclub.com.br/?${new URLSearchParams({ q: query })}`,
  SPOTIFY: (query) => `https://open.spotify.com/search/${encodeURIComponent(query)}`,
};
export const isSearchLink = (url: string) => /youtube\.com\/results\?|cifraclub\.com\.br\/\?q=|open\.spotify\.com\/search\//.test(url);
export const videoOf = (url: string) => { try { const at = new URL(url); return /^(www\.|m\.|music\.)?youtube\.com$/.test(at.hostname) && /^[\w-]{11}$/.test(at.searchParams.get("v") || "") ? at.searchParams.get("v")! : at.hostname === "youtu.be" && /^\/[\w-]{11}$/.test(at.pathname) ? at.pathname.slice(1) : ""; } catch { return ""; } };
export const guess = (url: string): LinkType => /youtu/i.test(url) ? "YOUTUBE" : /spotify/i.test(url) ? "SPOTIFY" : /cifraclub/i.test(url) ? "CIFRA_CLUB" : /(drive|docs)\.google/i.test(url) ? "GOOGLE_DRIVE" : "PERSONALIZADO";
/** O nome guardado leva o artista: há muitas músicas com o mesmo título. */
export const nameOf = (song: FoundSong) => `${song.titulo} – ${song.artista}`.slice(0, 100).trim();
export const searchLinks = (text: string, kinds: LinkType[]): Link[] => kinds.filter((kind) => SEARCH[kind]).map((kind) => ({ id: crypto.randomUUID(), tipo: kind, titulo: "", url: SEARCH[kind]!(text) }));
const appleLink = (song: FoundSong): Link[] => song.apple ? [{ id: crypto.randomUUID(), tipo: "PERSONALIZADO", titulo: "", url: song.apple }] : [];

type Answer = { songs: FoundSong[]; video: boolean };
const kept = new Map<string, Promise<Answer>>();
/** A mesma busca serve para achar o link e para ouvir: sai uma vez só. */
export function lookup(ministryId: number, query: string, signal?: AbortSignal): Promise<Answer> {
  const text = query.replace(/\s+[–-]\s+/g, " ").trim().slice(0, 80), key = `${ministryId}:${flat(text)}`, before = kept.get(key);
  if (before) return before;
  const job = ask<Answer>(`${ADDRESS}?${new URLSearchParams({ ministerioId: String(ministryId), q: text })}`, { signal, fallback: "A busca não respondeu agora. Você pode adicionar só pelo nome." });
  // Busca cancelada não pode ser reaproveitada por outra tela.
  if (!signal) { kept.set(key, job); job.catch(() => kept.delete(key)); if (kept.size > 80) kept.delete(kept.keys().next().value!); }
  return job;
}
export const pasteLink = (ministryId: number, link: string) => ask<{ link: { tipo: LinkType; url: string }; titulo: string }>(`${ADDRESS}?${new URLSearchParams({ ministerioId: String(ministryId), link })}`);
const exactVideo = (ministryId: number, text: string) => ask<{ video: FoundVideo | null }>(`${ADDRESS}?${new URLSearchParams({ ministerioId: String(ministryId), video: text })}`).then((found) => found.video).catch(() => null);

/** Links de uma música do catálogo. Sem o vídeo exato, fica a pesquisa pronta do YouTube. */
export async function linksFor(ministryId: number, song: FoundSong, kinds: LinkType[], exact: boolean): Promise<{ links: Link[]; video: FoundVideo | null }> {
  const text = `${song.titulo} ${song.artista}`, links = searchLinks(text, kinds), video = exact && kinds.includes("YOUTUBE") ? await exactVideo(ministryId, text) : null;
  if (video) for (const link of links) if (link.tipo === "YOUTUBE") link.url = video.url;
  return { links: [...links, ...appleLink(song)], video };
}
export type Guess = { song: FoundSong | null; songs: FoundSong[]; links: Link[]; video: FoundVideo | null; exact: boolean };
/** Procura sozinho os links de uma música que só tem o nome. */
export async function findLinks(ministryId: number, title: string): Promise<Guess> {
  const found = await lookup(ministryId, title), song = found.songs[0] || null;
  if (!song) return { song, songs: [], links: searchLinks(title, ["YOUTUBE", "CIFRA_CLUB"]), video: null, exact: found.video };
  return { song, songs: found.songs.slice(0, 6), exact: found.video, ...await linksFor(ministryId, song, ["YOUTUBE", "CIFRA_CLUB"], found.video) };
}
