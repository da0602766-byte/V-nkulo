"use client";
import { useEffect, useRef, useState } from "react";
import type { FoundSong } from "../../lib/song-search";
import { fileLink, fileOf } from "../../lib/ministry-file-link";
import { k } from "../k";
import { buzz } from "../nav";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { Btn, Ic } from "../ui";
import { LINK_NAMES, plural, type Link } from "./model";
import { ACCEPT, linkLabel, openFile, sendFile } from "./song-files";
import SongLine from "./SongLine";
import { clock, findLinks, guess, isSearchLink, linksFor, MAX_LINKS, nameOf, type Guess } from "./songs";

export type Item = { title: string; links: Link[] };
const linkName = (link: Link) => isSearchLink(link.url) ? `Pesquisa no ${LINK_NAMES[link.tipo]}` : linkLabel(link);
const linkIcon = (link: Link) => isSearchLink(link.url) ? "search" : fileOf(link.url) ? "doc" : link.tipo === "YOUTUBE" ? "play" : "link";

/**
 * Procura sozinho os links das músicas que ainda não têm e pede que a pessoa
 * confira cada uma: dá para ouvir, abrir o link e trocar a versão.
 */
export default function CheckSongs({ ministryId, items, ok, onLinks, onOk }: { ministryId: number; items: Item[]; ok: string[]; onLinks: (title: string, links: Link[]) => void; onOk: (title: string, on: boolean) => void }) {
  const [found, setFound] = useState<Record<string, Guess | "erro">>({}), [open, setOpen] = useState(""), [adding, setAdding] = useState(""), [sending, setSending] = useState(""), picker = useRef<HTMLInputElement>(null), [pasted, setPasted] = useState("");
  const asked = useRef(new Set<string>()), latest = useRef({ items, onLinks }), alive = useRef(true);
  useEffect(() => { latest.current = { items, onLinks }; });
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const names = items.map((item) => item.title).join("\n");
  const find = async (title: string) => {
    asked.current.add(title);
    try {
      const guessed = await findLinks(ministryId, title);
      if (!alive.current) { asked.current.delete(title); return; }
      setFound((was) => ({ ...was, [title]: guessed }));
      if (!latest.current.items.find((item) => item.title === title)?.links.length) latest.current.onLinks(title, guessed.links);
    } catch { if (alive.current) setFound((was) => ({ ...was, [title]: "erro" })); asked.current.delete(title); }
  };
  const search = useRef(find);
  useEffect(() => { search.current = find; });
  // Duas buscas por vez, para não esgotar o catálogo quando o repertório é longo.
  useEffect(() => {
    const list = latest.current.items.filter((item) => !item.links.length && !asked.current.has(item.title)).map((item) => item.title);
    const next = async () => { for (let title = list.shift(); title && alive.current; title = list.shift()) await search.current(title); };
    const timer = window.setTimeout(() => { void next(); void next(); }, 0);
    return () => { window.clearTimeout(timer); list.length = 0; };
  }, [names]);

  const swap = async (title: string, song: FoundSong, guessed: Guess) => {
    try {
      const { links, video } = await linksFor(ministryId, song, ["YOUTUBE", "CIFRA_CLUB"], guessed.exact);
      setFound((was) => ({ ...was, [title]: { ...guessed, song, video, links } }));
      onLinks(title, links); onOk(title, false); setOpen("");
    } catch (error) { sayError(error); }
  };
  const paste = (item: Item) => {
    const url = pasted.trim();
    if (!/^https:\/\/[^\s/]+\.[^\s/]+/i.test(url)) { say({ i: "link", snd: "cuidado", t: "Cole um endereço que comece com https://" }); return; }
    const tipo = guess(url);
    if (url.length > 800) { say({ i: "link", snd: "cuidado", t: "Este endereço é longo demais" }); return; }
    if (add(item.title, { id: crypto.randomUUID(), tipo, titulo: "", url })) { setPasted(""); say({ i: "link", t: "Link adicionado", s: item.title }); }
  };
  /** O link certo ocupa o lugar da pesquisa pronta do mesmo site; os outros ficam. */
  const add = (title: string, link: Link) => {
    const now = latest.current.items.find((item) => item.title === title)?.links;
    if (!now) return false;
    const kept = now.filter((other) => other.url !== link.url && !(other.tipo === link.tipo && isSearchLink(other.url)));
    if (latest.current.items.reduce((sum, item) => sum + (item.title === title ? kept.length : item.links.length), 1) > MAX_LINKS) { say({ i: "link", snd: "cuidado", t: `Cabem até ${MAX_LINKS} links`, s: "Tire algum antes de adicionar" }); return false; }
    latest.current.onLinks(title, [link, ...kept]);
    return true;
  };
  const attach = async (title: string, file: File) => {
    setSending(title);
    try {
      const id = await sendFile(ministryId, file, true);
      if (alive.current && add(title, { id: crypto.randomUUID(), tipo: "PERSONALIZADO", titulo: "", url: fileLink(window.location.host, ministryId, id, file.name) })) say({ i: "doc", snd: "env", t: "Arquivo adicionado", s: "Também fica em Arquivos da equipe" });
    } catch (error) { sayError(error); } finally { if (alive.current) setSending(""); }
  };
  return <div className={k("cfs")}><input ref={picker} type="file" hidden accept={ACCEPT} aria-label="Escolher arquivo da música" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file && adding) void attach(adding, file); }} />{items.map((item) => {
    const guessed = found[item.title], known = guessed && guessed !== "erro" ? guessed : null, song = known?.song, done = ok.includes(item.title), waiting = !guessed && !item.links.length, swapping = open === item.title, more = adding === item.title, others = known?.songs.filter((other) => other.id !== song?.id) || [];
    const sub = waiting ? "Procurando os links…" : guessed === "erro" && !item.links.length ? "A busca não respondeu agora" : known?.video ? `${known.video.titulo} · ${known.video.canal}` : song ? `${song.titulo}, ${song.artista}${song.segundos ? ` · ${clock(song.segundos)}` : ""}` : known ? "Não achamos esta música no catálogo" : plural(item.links.length, "link", "links");
    return <section key={item.title} className={k("cfi", done && "ok")} aria-label={item.title}>
      <SongLine id={`conferir:${item.title}`} ministryId={ministryId} title={item.title} sub={sub} links={item.links} sample={song?.trecho ? { trecho: song.trecho, apple: song.apple, titulo: item.title } : undefined} end={done && <span className={k("cfo")}><Ic n="check" s={18} /></span>} />
      {item.links.length > 0 && <div className={k("cfl2")}>{item.links.map((link) => <a key={link.id} href={link.url} target="_blank" rel="noopener noreferrer" onClick={(event) => openFile(event, link.url)} aria-label={`${linkName(link)}: ${item.title}, abre em outra aba`}><Ic n={linkIcon(link)} s={15} /><span className={k("cut")}>{linkName(link).replace("Pesquisa no ", "")}</span></a>)}</div>}
      {guessed === "erro" && !item.links.length && <button type="button" className={k("link")} onClick={() => { setFound((was) => { const next = { ...was }; delete next[item.title]; return next; }); void find(item.title); }}>Procurar de novo</button>}
      {!waiting && <div className={k("cfa", !others.length && "dois")}><button type="button" className={k("cft")} aria-expanded={more} onClick={() => { setPasted(""); setOpen(""); setAdding(more ? "" : item.title); }}><Ic n="plus" s={17} />Adicionar</button>
        {others.length > 0 && <button type="button" className={k("cft")} aria-expanded={swapping} onClick={() => { setAdding(""); setOpen(swapping ? "" : item.title); }}><Ic n="swap" s={17} />Trocar</button>}
        <button type="button" className={k("cft sim", done && "on")} aria-pressed={done} onClick={() => { buzz(10); if (!done) snd("ok"); onOk(item.title, !done); }}><Ic n="check" s={17} />{done ? "Conferida" : item.links.length ? "Está certa" : "Seguir sem link"}</button></div>}
      {swapping && <div className={k("cfx")}>{known && others.map((other) => <SongLine key={other.id} id={`troca:${item.title}:${other.id}`} ministryId={ministryId} title={nameOf(other)} name={other.titulo} sub={`${other.artista}${other.segundos ? ` · ${clock(other.segundos)}` : ""}`} soft={false} sample={{ trecho: other.trecho, apple: other.apple, titulo: nameOf(other) }} end={<button type="button" className={k("link")} onClick={() => void swap(item.title, other, known)}>Usar</button>} />)}</div>}
      {more && <div className={k("cfx")}><form className={k("row")} style={{ gap: 8 }} onSubmit={(event) => { event.preventDefault(); paste(item); }}><label className={k("field g")}><span className={k("sr")}>Link para {item.title}</span><input type="url" inputMode="url" value={pasted} placeholder="Cole um link" onChange={(event) => setPasted(event.target.value)} /></label><button className={k("ib fill")} aria-label="Adicionar este link" disabled={!pasted.trim()}><Ic n="plus" s={19} /></button></form>
        <button type="button" className={k("cft cfq")} disabled={Boolean(sending)} onClick={() => picker.current?.click()}><Ic n="doc" s={17} />{sending === item.title ? "Enviando…" : "Anexar arquivo"}</button><p className={k("mute sm")}>Cifra, partitura, letra ou áudio de até 20 MB. Só a equipe abre.</p>
        {item.links.length > 0 && <ul className={k("cfr")}>{item.links.map((link) => <li key={link.id}><Ic n={linkIcon(link)} s={16} /><span className={k("g cut")}>{linkName(link)}</span><button type="button" className={k("ib")} aria-label={`Tirar ${linkName(link)} de ${item.title}`} onClick={() => onLinks(item.title, item.links.filter((other) => other.id !== link.id))}><Ic n="x" s={17} /></button></li>)}</ul>}</div>}
    </section>; })}</div>;
}

/** Completa os links de músicas que já estavam guardadas só com o nome. */
export function FillLinks({ ministryId, titles, save, onClose }: { ministryId: number; titles: string[]; save: (title: string, links: Link[]) => Promise<unknown>; onClose: () => void }) {
  const [list, setList] = useState<Item[]>(() => titles.slice(0, 15).map((title) => ({ title, links: [] }))), [ok, setOk] = useState<string[]>([]);
  const ready = list.filter((item) => ok.includes(item.title) && item.links.length);
  return <Sheet full t="Links das músicas" onClose={onClose} foot={<Btn disabled={!ready.length} run={async () => {
    let done = 0;
    try { for (const item of ready) { await save(item.title, item.links.map((link) => ({ ...link, titulo: item.title }))); done += 1; } }
    catch (error) { throw new Error(done ? `${plural(done, "música salva", "músicas salvas")}. ${(error as Error).message}` : (error as Error).message); }
    return () => { onClose(); say({ i: "music", t: "Links guardados", s: plural(done, "música pronta para ouvir", "músicas prontas para ouvir") }); };
  }}>{ready.length ? `Guardar ${plural(ready.length, "música", "músicas")}` : "Confira para guardar"}</Btn>}>
    <p className={k("mute")} style={{ marginBottom: 12 }}>Procuramos os links de cada música. Ouça e confirme as que estão certas. A lupa abre uma pesquisa pronta.</p>
    <CheckSongs ministryId={ministryId} items={list} ok={ok} onLinks={(title, links) => setList((was) => was.map((item) => item.title === title ? { ...item, links } : item))} onOk={(title, on) => setOk((was) => on ? [...was.filter((name) => name !== title), title] : was.filter((name) => name !== title))} />
  </Sheet>;
}
