"use client";
import { useCallback, useEffect, useState } from "react";
import { ask, isAbort } from "../api";
import { Av, face, first } from "../face";
import { k } from "../k";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { Block, Btn, Chips, Empty, Hold, Ic, Icn, Note, Opt, Tag, Wait } from "../ui";
import { FillLinks } from "./CheckSongs";
import SongFinder from "./SongFinder";
import SongLine from "./SongLine";
import { guess } from "./songs";
import { linkLabel } from "./song-files";
import { LINK_NAMES, plural, type LibraryItem, type Link, type Ministry } from "./model";
import type { Store } from "./store";

const ADDRESS = "/api/pilot/ministerios/recursos", SONGS = "/api/pilot/ministerios/repertorios";
type Song = { id: number; titulo: string; links: Link[]; versao: number };
type Lists = { me: number; owner: number; songs: Song[]; members: { id: number; nome: string; total: number }[]; grants: { dono_id: number; destinatario_id: number; status: string }[] };
const fresh = (): Link => ({ id: crypto.randomUUID(), tipo: "YOUTUBE", titulo: "", url: "" });

/** Campos de links: a plataforma é reconhecida pelo endereço colado. */
function Links({ list, set }: { list: Link[]; set: (list: Link[]) => void }) {
  const change = (id: Link["id"], url: string) => set(list.map((item) => item.id === id ? { ...item, url, tipo: guess(url) } : item));
  return <><b className={k("b")}>Links</b>{list.map((item, index) => <div key={item.id} className={k("row")} style={{ gap: 4, alignItems: "flex-end" }}><label className={k("field g")}><span>{item.url ? linkLabel(item) : `Endereço ${index + 1}`}</span><input type="url" inputMode="url" maxLength={800} value={item.url} placeholder="https://" onChange={(event) => change(item.id, event.target.value)} /></label>
    <button type="button" className={k("ib")} style={{ marginBottom: 4 }} aria-label={`Tirar endereço ${index + 1}`} onClick={() => set(list.filter((other) => other.id !== item.id))}><Ic n="x" s={18} /></button></div>)}
    {list.length < 20 && <Btn c="s w" i="plus" onClick={() => set([...list, fresh()])}>Link</Btn>}</>;
}
const clean = (title: string, links: Link[]) => links.filter((item) => item.url.trim()).map((item) => ({ id: String(item.id), tipo: item.tipo, titulo: item.titulo || title, url: item.url.trim() }));
const same = (left: string, right: string) => left.trim().toLocaleLowerCase("pt-BR") === right.trim().toLocaleLowerCase("pt-BR");

/** Biblioteca da equipe e, no Louvor, a lista pessoal de cada integrante. */
export default function Repertoire({ store, ministry, canManage, onOpen }: { store: Store; ministry: Ministry; canManage: boolean; onOpen: (title: string, links: Link[]) => void }) {
  const worship = ministry.categoria === "LOUVOR";
  const [view, setView] = useState<"equipe" | "minhas" | "listas">("equipe"), [query, setQuery] = useState(""), [item, setItem] = useState<LibraryItem | "nova" | null>(null), [filling, setFilling] = useState(false);
  const library = store.library.filter((entry) => entry.ministerio_id === ministry.id), visible = library.filter((entry) => entry.titulo.toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR")));
  const bare = worship && canManage ? library.filter((entry) => !entry.links.length).map((entry) => entry.titulo) : [];
  if (!worship && !library.length && !canManage) return null;
  return <Block t={worship ? "Biblioteca" : "Materiais da equipe"} link={canManage && view === "equipe" ? <button type="button" className={k("link")} onClick={() => setItem("nova")}><Ic n="plus" s={18} />{worship ? "Música" : "Material"}</button> : undefined}>
    {worship && <Chips label="Repertórios" at={view} go={setView} items={[{ id: "equipe", t: "Da equipe" }, { id: "minhas", t: "Minha lista" }, { id: "listas", t: "Dos integrantes" }]} />}
    {view === "equipe" && <>{library.length > 8 && <label className={k("search")} style={{ margin: "10px 0" }}><Ic n="search" /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar pelo nome" aria-label="Buscar na biblioteca" /></label>}
      <Bare titles={bare} onFill={() => setFilling(true)} />
      {visible.length ? <div className={k("list")}>{visible.map((entry) => worship ? <SongLine key={entry.id} id={`biblioteca:${entry.id}`} ministryId={ministry.id} title={entry.titulo} links={entry.links} sub={linkText(entry.links)} end={<>{entry.links.length > 0 && <button type="button" className={k("ib")} aria-label={`Abrir links de ${entry.titulo}`} onClick={() => onOpen(entry.titulo, entry.links)}><Ic n="share" s={20} /></button>}{canManage && <button type="button" className={k("ib")} aria-label={`Editar ${entry.titulo}`} onClick={() => setItem(entry)}><Ic n="more" s={20} /></button>}</>} /> : <div key={entry.id} className={k("item")}><Icn n="book" c="v" /><span className={k("g")}><b className={k("b")}>{entry.titulo}</b><span className={k("mute sm")}>{linkText(entry.links)}</span></span>
        {entry.links.length > 0 && <button type="button" className={k("ib")} aria-label={`Abrir links de ${entry.titulo}`} onClick={() => onOpen(entry.titulo, entry.links)}><Ic n="share" s={20} /></button>}{canManage && <button type="button" className={k("ib")} aria-label={`Editar ${entry.titulo}`} onClick={() => setItem(entry)}><Ic n="more" s={20} /></button>}</div>)}</div>
        : <Empty i={worship ? "music" : "book"} t={query ? "Nada com esse nome" : "Biblioteca vazia"} s={query ? "" : canManage ? "Guarde aqui o que a equipe usa sempre. Na hora da escala é só tocar." : "O que a equipe usa sempre aparece aqui."} />}</>}
    {worship && view !== "equipe" && <Personal key={view} store={store} ministry={ministry} canManage={canManage} mode={view} onOpen={onOpen} />}
    {filling && <FillLinks ministryId={ministry.id} titles={bare} onClose={() => setFilling(false)} save={(title, links) => store.act(ADDRESS, { acao: "SALVAR_LINKS_REUTILIZAVEIS", ministerioId: ministry.id, item: title, links }, "POST", "Não foi possível guardar os links.")} />}
    {item && <LibrarySheet store={store} ministry={ministry} item={item === "nova" ? null : item} worship={worship} onClose={() => setItem(null)} />}
  </Block>;
}
const linkText = (links: Link[]) => links.length ? [...new Set(links.map((link) => linkLabel(link)))].join(" · ") : "Sem links · toque para ouvir";
/** Aparece só quando há música sem link: um toque procura todos. */
const Bare = ({ titles, onFill }: { titles: string[]; onFill: () => void }) => titles.length ? <button type="button" className={k("lch")} style={{ width: "100%", margin: "10px 0 4px" }} onClick={onFill}><Ic n="link" s={19} /><span className={k("g")}><b>{plural(titles.length, "música sem link", "músicas sem links")}</b><small>A busca é automática, você só confere</small></span><em>Achar</em></button> : null;
function LibrarySheet({ store, ministry, item, worship, onClose }: { store: Store; ministry: Ministry; item: LibraryItem | null; worship: boolean; onClose: () => void }) {
  const [title, setTitle] = useState(item?.titulo || ""), [links, setLinks] = useState<Link[]>(item ? item.links : [fresh()]);
  const save = async () => {
    const name = title.trim(), ready = clean(name, links);
    if (item && !same(item.titulo, name)) await store.act(ADDRESS, { acao: "RENOMEAR_ITEM_BIBLIOTECA", id: item.id, titulo: name }, "POST", "Não foi possível mudar o nome.");
    for (const old of item?.links || []) if (!ready.some((link) => link.url === old.url)) await store.act(ADDRESS, { acao: "EXCLUIR_LINK_REUTILIZAVEL", id: old.id }, "POST", "Não foi possível tirar um link.");
    const added = ready.filter((link) => !item?.links.some((old) => old.url === link.url));
    if (!item || added.length) await store.act(ADDRESS, { acao: "SALVAR_LINKS_REUTILIZAVEIS", ministerioId: ministry.id, item: name, links: added.map((link) => ({ ...link, titulo: name })) }, "POST", "Não foi possível salvar na biblioteca.");
    return () => { onClose(); say({ i: worship ? "music" : "book", t: "Biblioteca atualizada", s: name }); };
  };
  return <Sheet t={item ? "Editar" : worship ? "Nova música" : "Novo material"} onClose={onClose} foot={<Btn disabled={!title.trim()} run={save}>Salvar</Btn>}><div className={k("stack")}>{worship && !item && <SongFinder single ministryId={ministry.id} onPick={(name, found) => { setTitle(name); setLinks(found.length ? found : [fresh()]); }} />}<label className={k("field")}><span>Nome</span><input value={title} maxLength={140} autoFocus={!item && !worship} onChange={(event) => setTitle(event.target.value)} /></label><Links list={links} set={setLinks} />
    {item && <Hold i="trash" onDone={() => { void store.act(ADDRESS, { acao: "EXCLUIR_ITEM_BIBLIOTECA", id: item.id }, "POST", "Não foi possível excluir.").then(() => { onClose(); say({ i: "trash", t: "Tirado da biblioteca", s: item.titulo }); }).catch(sayError); }}>Segure para excluir</Hold>}</div></Sheet>;
}

const GRANT: Record<string, string> = { PENDENTE: "Pediu para ver sua lista", APROVADO: "Pode ver e copiar", RECUSADO: "Pedido recusado", REVOGADO: "Acesso retirado" };
function Personal({ store, ministry, canManage, mode, onOpen }: { store: Store; ministry: Ministry; canManage: boolean; mode: "minhas" | "listas"; onOpen: (title: string, links: Link[]) => void }) {
  const [data, setData] = useState<Lists | null>(null), [error, setError] = useState(""), [owner, setOwner] = useState(0);
  const [song, setSong] = useState<Song | "nova" | null>(null), [filling, setFilling] = useState(false), [sharing, setSharing] = useState(false), [picking, setPicking] = useState(false), [query, setQuery] = useState("");
  const load = useCallback(async (signal?: AbortSignal) => {
    try { setData(await ask<Lists>(`${SONGS}?ministerioId=${ministry.id}${owner ? `&donoId=${owner}` : ""}`, { signal, fallback: "As listas não abriram agora." })); setError(""); }
    catch (cause) { if (!isAbort(cause)) { setData(null); setError((cause as Error).message); } }
  }, [ministry.id, owner]);
  useEffect(() => { const controller = new AbortController(), timer = window.setTimeout(() => void load(controller.signal), 0); return () => { window.clearTimeout(timer); controller.abort(); }; }, [load]);
  const act = async (body: Record<string, unknown>) => { const result = await ask<{ copied?: number }>(SONGS, { method: "POST", body: { ministerioId: ministry.id, ...body }, fallback: "Não foi possível concluir." }); await load(); return result; };
  if (error) return <Empty i="lock" t="Lista indisponível" s={error}><Btn c="s sml" onClick={() => { if (owner) setOwner(0); else void load(); }}>{owner ? "Voltar" : "Tentar de novo"}</Btn></Empty>;
  if (!data) return <Wait label="Carregando músicas" rows={3} />;
  const own = data.owner === data.me, requests = data.grants.filter((grant) => grant.dono_id === data.me && grant.status === "PENDENTE").length;
  if (mode === "listas" && own) {
    const others = data.members.filter((person) => person.id !== data.me && person.total > 0);
    return others.length ? <><p className={k("mute sm")} style={{ margin: "10px 0" }}>Você vê o nome e quantas músicas. A lista só abre com a autorização de quem é dono.</p><div className={k("list")}>{others.map((person) => { const status = data.grants.find((grant) => grant.dono_id === person.id && grant.destinatario_id === data.me)?.status; return <div key={person.id} className={k("item")}><Av p={face(person)} /><span className={k("g")}><b className={k("b")}>{person.nome}</b><span className={k("mute sm")}>{plural(person.total, "música", "músicas")}</span></span>
      {status === "APROVADO" ? <Btn c="s sml" onClick={() => { setData(null); setOwner(person.id); }}>Abrir</Btn> : status === "PENDENTE" ? <Tag c="warn">Aguardando</Tag> : <Btn c="s sml" run={async () => { await act({ action: "REQUEST", userId: person.id }); say({ i: "send", t: "Pedido enviado", s: `${first(person.nome)} decide se libera a lista` }); }}>Pedir</Btn>}</div>; })}</div></>
      : <Empty i="music" t="Ninguém tem lista ainda" s="Quando alguém do Louvor montar a própria lista, ela aparece aqui." />;
  }
  const songs = data.songs.filter((item) => item.titulo.toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR"))), name = data.members.find((person) => person.id === data.owner)?.nome || "", bare = own ? data.songs.filter((item) => !item.links.length).map((item) => item.titulo) : [];
  return <><div className={k("row between")} style={{ margin: "12px 0 4px", gap: 8, flexWrap: "wrap" }}>{own ? <><span className={k("mute sm")}>{plural(data.songs.length, "música sua", "músicas suas")}. Acompanham você em qualquer comunidade.</span><span className={k("row")} style={{ gap: 14 }}><button type="button" className={k("link")} onClick={() => setSharing(true)}>Compartilhar{requests ? ` (${requests})` : ""}</button><button type="button" className={k("link")} onClick={() => setSong("nova")}><Ic n="plus" s={18} />Música</button></span></>
    : <><button type="button" className={k("link")} onClick={() => { setData(null); setOwner(0); }}><Ic n="back" s={18} />Lista de {first(name)}</button><Btn c="s sml" run={async () => { const result = await act({ action: "COPY", userId: data.owner }); say({ i: "music", t: "Lista copiada", s: `${plural(result.copied || 0, "música nova", "músicas novas")} na sua lista` }); }}>Copiar para mim</Btn></>}</div>
    {data.songs.length > 8 && <label className={k("search")} style={{ margin: "8px 0" }}><Ic n="search" /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Título da música" aria-label="Buscar música" /></label>}
    {own && <Bare titles={bare} onFill={() => setFilling(true)} />}
    {songs.length ? <div className={k("list")}>{songs.map((item) => <SongLine key={item.id} id={`lista:${item.id}`} ministryId={ministry.id} title={item.titulo} links={item.links} sub={linkText(item.links)} end={<>{item.links.length > 0 && <button type="button" className={k("ib")} aria-label={`Abrir links de ${item.titulo}`} onClick={() => onOpen(item.titulo, item.links)}><Ic n="share" s={20} /></button>}{own && <button type="button" className={k("ib")} aria-label={`Editar ${item.titulo}`} onClick={() => setSong(item)}><Ic n="more" s={20} /></button>}</>} />)}</div>
      : <Empty i="music" t={query ? "Nenhuma música com esse nome" : "Lista vazia"} s={query || !own ? "" : "Adicione as músicas que você toca ou canta."} />}
    {canManage && data.songs.length > 0 && <div style={{ marginTop: 12 }}><Btn c="s w" i="book" onClick={() => setPicking(true)}>Levar para a biblioteca da equipe</Btn></div>}
    {filling && <FillLinks ministryId={ministry.id} titles={bare} onClose={() => setFilling(false)} save={async (title, links) => { const mine = data.songs.find((item) => item.titulo === title); if (mine) await act({ action: "SAVE", id: mine.id, versao: mine.versao, titulo: title, links: links.map((link) => ({ ...link, titulo: LINK_NAMES[link.tipo] })) }); }} />}
    {song && <SongSheet ministryId={ministry.id} song={song === "nova" ? null : song} act={act} onClose={() => setSong(null)} />}
    {picking && <ToLibrary store={store} ministry={ministry} songs={data.songs} onClose={() => setPicking(false)} />}
    {sharing && <Sheet t="Compartilhar minha lista" onClose={() => setSharing(false)}><div className={k("stack")}><Note i="lock">Quem você liberar pode ver e copiar. Dá para retirar depois, mas as cópias já feitas continuam com a pessoa.</Note>
      {data.members.filter((person) => person.id !== data.me).map((person) => { const status = data.grants.find((grant) => grant.dono_id === data.me && grant.destinatario_id === person.id)?.status || ""; return <div key={person.id} className={k("item")}><Av p={face(person)} z={42} /><span className={k("g")}><b className={k("b")}>{person.nome}</b><span className={k("mute sm")}>{GRANT[status] || "Sem acesso"}</span></span>
        {status === "PENDENTE" ? <span className={k("row")} style={{ gap: 6 }}><Btn c="s sml" run={async () => { await act({ action: "DECLINE", userId: person.id }); }}>Recusar</Btn><Btn c="sml" run={async () => { await act({ action: "APPROVE", userId: person.id }); }}>Liberar</Btn></span>
          : status === "APROVADO" ? <Btn c="s sml" run={async () => { await act({ action: "REVOKE", userId: person.id }); }}>Retirar</Btn> : <Btn c="s sml" run={async () => { await act({ action: "SHARE", userId: person.id }); }}>Liberar</Btn>}</div>; })}
      {data.members.length < 2 && <Empty i="people" t="Só você por enquanto" s="Outros integrantes do Louvor aparecem aqui." />}</div></Sheet>}</>;
}
function SongSheet({ ministryId, song, act, onClose }: { ministryId: number; song: Song | null; act: (body: Record<string, unknown>) => Promise<unknown>; onClose: () => void }) {
  const [title, setTitle] = useState(song?.titulo || ""), [links, setLinks] = useState<Link[]>(song ? song.links : [fresh()]);
  return <Sheet t={song ? "Editar música" : "Nova música"} onClose={onClose} foot={<Btn disabled={!title.trim()} run={async () => { await act({ action: "SAVE", id: song?.id, versao: song?.versao, titulo: title.trim(), links: clean(title.trim(), links).map((link) => ({ ...link, titulo: LINK_NAMES[link.tipo] })) }); return () => { onClose(); say({ i: "music", t: "Música salva", s: title.trim() }); }; }}>Salvar</Btn>}>
    <div className={k("stack")}>{!song && <SongFinder single ministryId={ministryId} onPick={(name, found) => { setTitle(name); setLinks(found.length ? found : [fresh()]); }} />}<label className={k("field")}><span>Título</span><input value={title} maxLength={140} onChange={(event) => setTitle(event.target.value)} /></label><Links list={links} set={setLinks} />
      {song && <Hold i="trash" onDone={() => { void act({ action: "DELETE", id: song.id, versao: song.versao }).then(() => { onClose(); say({ i: "trash", t: "Música excluída", s: song.titulo }); }).catch(sayError); }}>Segure para excluir</Hold>}</div></Sheet>;
}
function ToLibrary({ store, ministry, songs, onClose }: { store: Store; ministry: Ministry; songs: Song[]; onClose: () => void }) {
  const [picked, setPicked] = useState<number[]>([]);
  const save = async () => {
    let done = 0;
    try { for (const song of songs.filter((item) => picked.includes(item.id))) { await ask(ADDRESS, { method: "POST", body: { acao: "SALVAR_LINKS_REUTILIZAVEIS", ministerioId: ministry.id, item: song.titulo, links: song.links }, fallback: "Não foi possível adicionar." }); done += 1; } }
    catch (error) { await store.load(["resources"]); throw new Error(`${plural(done, "música adicionada", "músicas adicionadas")}. ${(error as Error).message}`); }
    await store.load(["resources"]);
    return () => { onClose(); say({ i: "book", t: "Biblioteca atualizada", s: plural(done, "música adicionada", "músicas adicionadas") }); };
  };
  return <Sheet t="Levar para a biblioteca" onClose={onClose} foot={<Btn disabled={!picked.length} run={save}>{picked.length ? `Adicionar ${picked.length}` : "Adicionar"}</Btn>}><div className={k("stack")}><div className={k("row between")}><p className={k("mute")}>Escolha o que a equipe vai usar.</p><button type="button" className={k("link")} onClick={() => setPicked(picked.length === songs.length ? [] : songs.map((song) => song.id))}>{picked.length === songs.length ? "Limpar" : "Todas"}</button></div>
    {songs.map((song) => <Opt key={song.id} on={picked.includes(song.id)} go={() => setPicked((current) => current.includes(song.id) ? current.filter((id) => id !== song.id) : [...current, song.id])}><Icn n="music" /><b className={k("b g")}>{song.titulo}</b></Opt>)}</div></Sheet>;
}
