import type { CSSProperties } from "react";
import type { AppIconName } from "../../components/AppIcon";
import type { Repertoire, SongLink } from "../../lib/schedule-reading";
import { k } from "../k";
import { Ic } from "../ui";
import { openFile } from "../ministry/song-files";
import { fileOf } from "../../lib/ministry-file-link";

const KINDS: Record<string, [string, AppIconName, string]> = { YOUTUBE: ["YouTube", "play", "#D3211C"], SPOTIFY: ["Spotify", "music", "#147A3A"], CIFRA_CLUB: ["Cifra Club", "book", "#B04A08"], GOOGLE_DRIVE: ["Google Drive", "doc", "#1D62C9"] };
const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return "Abrir link"; } };

function Go({ link, song = "" }: { link: SongLink; song?: string }) {
  const file = fileOf(link.url), [name, icon, color] = file ? [file, "doc" as const, "#5B5568"] : KINDS[link.tipo] || [host(link.url), "link" as const, "#5B5568"];
  return <a className={k("sgl")} href={link.url} target="_blank" rel="noopener noreferrer" onClick={(event) => openFile(event, link.url)} aria-label={`${song ? `${song}: ${name}` : `${link.titulo || name}`}, abre em outra aba`} style={{ "--lc": color } as CSSProperties}><i><Ic n={icon} s={15} /></i><span>{song ? name : link.titulo || name}</span></a>;
}
/** Músicas da escala com os links à mostra: um toque e já está ouvindo. */
export default function Songs({ data }: { data: Repertoire }) {
  return <>{data.musicas.length > 0 && <ol className={k("sgs")}>{data.musicas.map((song, index) => <li key={`${song.titulo}:${index}`} style={{ "--i": index } as CSSProperties}><em aria-hidden="true">{index + 1}</em><div><b>{song.titulo}</b>{song.links.length ? <div>{song.links.map((link, at) => <Go key={`${link.id}:${at}`} link={link} song={song.titulo} />)}</div> : <small>Ainda sem link</small>}</div></li>)}</ol>}
    {data.outros.length > 0 && <div className={k("sgo")}>{data.musicas.length > 0 && <h3>Outros materiais</h3>}<div>{data.outros.map((link, at) => <Go key={`${link.id}:${at}`} link={link} />)}</div></div>}</>;
}
export const hasSongs = (data: Repertoire | null | undefined) => Boolean(data && (data.musicas.length || data.outros.length));
