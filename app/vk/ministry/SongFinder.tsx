"use client";
import { useEffect, useRef, useState } from "react";
import type { FoundSong } from "../../lib/song-search";
import { isAbort } from "../api";
import { k } from "../k";
import { buzz } from "../nav";
import { sayError } from "../say";
import { snd } from "../sound";
import { Ic, Icn, Tag, Wait } from "../ui";
import { LINK_NAMES, type LibraryItem, type Link, type LinkType } from "./model";
import SongLine, { SongPick } from "./SongLine";
import { clock, flat, linksFor, lookup, nameOf, pasteLink, searchLinks } from "./songs";

const KINDS: LinkType[] = ["YOUTUBE", "CIFRA_CLUB", "SPOTIFY"];

/**
 * Procura a música pelo nome, pelo artista ou por um link colado e devolve o
 * nome certo já com os links. Tocar na linha ouve; o botão ao lado escolhe.
 * `single` é para quem cadastra uma música só.
 */
export default function SongFinder({ ministryId, library = [], chosen = [], single = false, room = 20, onPick, onDrop }: {
  ministryId: number; library?: LibraryItem[]; chosen?: string[]; single?: boolean; /** Quantos links ainda cabem. */ room?: number; onPick: (title: string, links: Link[]) => void; onDrop?: (title: string) => void;
}) {
  const [typed, setTyped] = useState(""), [kinds, setKinds] = useState<LinkType[]>(["YOUTUBE", "CIFRA_CLUB"]), [busy, setBusy] = useState("");
  const [found, setFound] = useState<{ q: string; songs: FoundSong[]; video: boolean; error: string } | null>(null);
  const field = useRef<HTMLInputElement>(null), query = typed.trim(), pasted = /^https:\/\/\S+$/i.test(query), ready = query.length >= 3 && !pasted;
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      lookup(ministryId, query, controller.signal)
        .then((result) => setFound({ q: query, songs: result.songs, video: result.video, error: "" }))
        .catch((error) => { if (!isAbort(error)) setFound({ q: query, songs: [], video: false, error: (error as Error).message }); });
    }, 450);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [ministryId, query, ready]);
  const result = ready && found?.q === query ? found : null, mine = ready ? library.filter((item) => flat(item.titulo).includes(flat(query))).slice(0, 4) : [];
  const done = (title: string, links: Link[]) => { buzz(10); snd("ok"); onPick(title, links.slice(0, Math.max(0, room))); if (single || pasted) setTyped(""); field.current?.focus({ preventScroll: true }); };
  const build = (text: string, skip?: LinkType) => searchLinks(text, kinds.filter((kind) => kind !== skip));
  const pick = async (song: FoundSong) => {
    setBusy(song.id);
    const { links } = await linksFor(ministryId, song, kinds, Boolean(found?.video));
    setBusy("");
    done(nameOf(song), links);
  };
  const paste = async () => {
    setBusy("link");
    try {
      const answer = await pasteLink(ministryId, query);
      const title = answer.titulo || "Música do link";
      done(title, [{ id: crypto.randomUUID(), tipo: answer.link.tipo, titulo: "", url: answer.link.url }, ...(answer.titulo ? build(title, answer.link.tipo) : [])]);
    } catch (error) { sayError(error); } finally { setBusy(""); }
  };
  const mark = (on: boolean, wait = false) => <span className={k("sfadd", on && "on", wait && "wait")}><Ic n={on ? "check" : "plus"} s={18} /></span>;
  return <div className={k("songf")}>
    <label className={k("search")}><Ic n="search" /><input ref={field} type="search" value={typed} maxLength={300} enterKeyHint="search" autoComplete="off" onChange={(event) => setTyped(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); if (pasted && !busy) void paste(); } }} placeholder="Música, artista ou link" aria-label="Buscar música, artista ou colar um link" />
      {typed && <button type="button" className={k("ib")} aria-label="Limpar busca" onClick={() => { setTyped(""); field.current?.focus(); }}><Ic n="x" s={18} /></button>}</label>
    {!query && <p className={k("mute sm")}>Digite um pedaço do nome ou cole um link do YouTube ou do Spotify.</p>}
    {query && <div className={k("sfk")} role="group" aria-label="Links que vão junto"><span className={k("mute sm")}>Levar links de</span>{KINDS.map((kind) => { const on = kinds.includes(kind); return <button key={kind} type="button" className={k("chip", on && "on")} aria-pressed={on} onClick={() => setKinds(on ? kinds.filter((item) => item !== kind) : KINDS.filter((item) => item === kind || kinds.includes(item)))}>{LINK_NAMES[kind]}</button>; })}</div>}
    {pasted && <button type="button" className={k("item sfi")} disabled={Boolean(busy)} onClick={() => void paste()}><Icn n="link" c="v" /><span className={k("g")}><b className={k("b")}>Usar este link</b><span className={k("mute sm")}>{busy ? "Buscando o nome da música…" : "O nome é preenchido sozinho"}</span></span>{mark(false, Boolean(busy))}</button>}
    {ready && <div className={k("sfl")} aria-live="polite">
      {mine.map((item) => <SongLine key={`b${item.id}`} id={`busca:b${item.id}`} ministryId={ministryId} title={item.titulo} sub="Já está na biblioteca da equipe" links={item.links} icon="book" end={<SongPick name={item.titulo} on={chosen.includes(item.titulo)} off={chosen.includes(item.titulo) && !onDrop} go={() => chosen.includes(item.titulo) ? onDrop?.(item.titulo) : done(item.titulo, item.links.map((link) => ({ ...link, id: String(link.id) })))} />} />)}
      {result?.songs.map((song) => { const name = nameOf(song); return <SongLine key={song.id} id={`busca:${song.id}`} ministryId={ministryId} title={name} name={song.titulo} sub={`${song.artista}${song.segundos ? ` · ${clock(song.segundos)}` : ""}`} soft={false} sample={{ trecho: song.trecho, apple: song.apple, titulo: name }} end={<SongPick name={name} on={chosen.includes(name)} off={chosen.includes(name) && !onDrop} wait={busy === song.id} go={() => chosen.includes(name) ? onDrop?.(name) : void pick(song)} />} />; })}
      {!result && <Wait label="Buscando músicas" rows={3} />}
      {result && !result.songs.length && <p className={k("mute sm")} style={{ padding: "4px 2px" }}>{result.error || "Nada com esse nome. Confira a escrita ou adicione assim mesmo."}</p>}
      {result && <button type="button" className={k("item sfi")} disabled={chosen.includes(query)} onClick={() => done(query.slice(0, 100), build(query))}><Icn n="edit" /><span className={k("g")}><b className={k("b")}>Adicionar “{query.slice(0, 60)}”</b><span className={k("mute sm")}>Do jeito que foi digitado</span></span>{mark(chosen.includes(query))}</button>}
      {Boolean(result?.songs.length) && <p className={k("mute sm sfs")}>Toque na música para ouvir. Catálogo da <a href={result?.songs[0].apple || "https://music.apple.com/br/"} target="_blank" rel="noopener noreferrer">Apple Music</a>{result?.video && <> · vídeos do <Tag>YouTube</Tag></>}</p>}
    </div>}
  </div>;
}
