"use client";
import { useRef, useState } from "react";
import { saveImageOutsidePlatform } from "../../lib/media-upload-client";
import { ministryLook } from "../central/art";
import { face, Av } from "../face";
import { k } from "../k";
import { buzz } from "../nav";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { Btn, Empty, Hold, Ic, Item, Note, Opt, Tog } from "../ui";
import { CATEGORIES, fields, suggestedSteps, type Ministry } from "./model";
import type { Store } from "./store";

type Props = { store: Store; ministry: Ministry; onClose: () => void };
const saveMinistry = (store: Store, ministry: Ministry, change: Record<string, unknown>, onClose: () => void, t: string) => async () => {
  await store.act(`/api/pilot/ministerios/${ministry.id}`, { ...fields(ministry), ...change }, "PATCH", "Não foi possível salvar o ministério.");
  return () => { onClose(); say({ i: "gear", t, s: String(change.nome || ministry.nome) }); };
};

export function IdentitySheet({ store, ministry, onClose }: Props) {
  const [name, setName] = useState(ministry.nome), [about, setAbout] = useState(ministry.descricao), [banner, setBanner] = useState(ministry.banner_url), [sending, setSending] = useState(false);
  const input = useRef<HTMLInputElement>(null), look = ministryLook(ministry.categoria);
  const upload = async (file?: File) => {
    if (!file) return;
    setSending(true);
    try { const saved = await saveImageOutsidePlatform(file, "ministry-banner", ministry.id); setBanner(saved.url); if (saved.storage === "LOCAL") say({ i: "info", t: "Imagem só neste aparelho", s: "Conecte o Google Drive para todos verem a capa" }); }
    catch (error) { sayError(error); } finally { setSending(false); }
  };
  return <Sheet t="Nome, capa e descrição" onClose={onClose} busy={sending} foot={<Btn disabled={!name.trim() || sending} run={saveMinistry(store, ministry, { nome: name.trim(), descricao: about.trim(), bannerUrl: banner }, onClose, "Ministério atualizado")}>Salvar</Btn>}><div className={k("stack")}>
    <div className={k("mcover", banner && "foto")} style={{ "--mc": look.c, "--mi": look.k } as React.CSSProperties}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {banner ? <img src={banner} alt="" /> : <Ic n={look.i} s={170} c="bigi" />}<span /><div><h1>{name || "Ministério"}</h1></div></div>
    <input ref={input} type="file" accept="image/*" hidden onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void upload(file); }} />
    <div className={k("duo")}><Btn c="s" i="img" disabled={sending} onClick={() => input.current?.click()}>{sending ? "Enviando…" : banner ? "Trocar capa" : "Escolher capa"}</Btn>{banner && <Btn c="s" onClick={() => setBanner("")}>Tirar capa</Btn>}</div>
    <label className={k("field")}><span>Nome</span><input value={name} maxLength={120} onChange={(event) => setName(event.target.value)} /></label>
    <label className={k("field")}><span>Descrição</span><textarea value={about} maxLength={1200} rows={4} onChange={(event) => setAbout(event.target.value)} placeholder="O que esta equipe faz e quem pode participar" /></label></div></Sheet>;
}
export function Categories({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <div className={k("mpk")} role="radiogroup" aria-label="Categoria">{Object.entries(CATEGORIES).map(([id, name]) => { const look = ministryLook(id); return <button key={id} type="button" role="radio" aria-checked={value === id} className={k(value === id && "on")} style={{ "--mc": look.c, "--mi": look.k, minHeight: 92 } as React.CSSProperties} onClick={() => { buzz(6); onChange(id); }}>
    <Ic n={look.i} s={74} c="bigi" /><span className={k("row between")}><Ic n={look.i} s={22} /><i className={k("rk")}><Ic n="check" s={15} /></i></span><span><b style={{ fontSize: 16 }}>{name}</b></span></button>; })}</div>;
}
export function LeadSheet({ store, ministry, onClose }: Props) {
  const [lead, setLead] = useState(ministry.responsavel_usuario_id || 0), [category, setCategory] = useState(ministry.categoria);
  return <Sheet t="Liderança e categoria" onClose={onClose} foot={<Btn run={saveMinistry(store, ministry, { responsavelUsuarioId: lead || null, categoria: category }, onClose, "Ministério atualizado")}>Salvar</Btn>}><div className={k("stack")}>
    <label className={k("field")}><span>Quem lidera</span><select value={lead} onChange={(event) => setLead(Number(event.target.value))}><option value={0}>Definir depois</option>{store.users.map((user) => <option key={user.id} value={user.id}>{user.nome}</option>)}{lead > 0 && !store.users.some((user) => user.id === lead) && <option value={lead}>{ministry.responsavel_nome || "Liderança atual"}</option>}</select></label>
    <Note i="shield">Quem lidera monta as escalas deste ministério, chama substitutos e vê o contato da equipe.</Note><b className={k("b")}>Categoria</b><Categories value={category} onChange={setCategory} /></div></Sheet>;
}
export function ChannelsSheet({ store, ministry, onClose }: Props) {
  const [youtube, setYoutube] = useState(ministry.youtube_url), [spotify, setSpotify] = useState(ministry.spotify_url);
  return <Sheet t="Canais oficiais" onClose={onClose} foot={<Btn run={saveMinistry(store, ministry, { youtubeUrl: youtube.trim(), spotifyUrl: spotify.trim() }, onClose, "Canais salvos")}>Salvar</Btn>}><div className={k("stack")}>
    <label className={k("field")}><span>YouTube</span><input type="url" inputMode="url" value={youtube} maxLength={600} onChange={(event) => setYoutube(event.target.value)} placeholder="https://youtube.com/…" /></label>
    <label className={k("field")}><span>Spotify</span><input type="url" inputMode="url" value={spotify} maxLength={600} onChange={(event) => setSpotify(event.target.value)} placeholder="https://open.spotify.com/…" /></label></div></Sheet>;
}
export function ArchiveSheet({ store, ministry, onClose, onGone }: Props & { onGone: () => void }) {
  const [deleting, setDeleting] = useState(false), address = `/api/pilot/ministerios/${ministry.id}`, paused = ministry.status === "INATIVO";
  const gone = (t: string) => { onGone(); say({ i: "trash", t, s: ministry.nome }); };
  if (deleting) return <Sheet t={`Excluir ${ministry.nome}?`} onClose={onClose} onBack={() => setDeleting(false)} stepKey="excluir" step={2}><div className={k("stack")}><Note i="alert" c="warn">Integrantes, equipes, escalas e biblioteca deste ministério são excluídos para todo mundo. Isso não tem volta.</Note>
    <Hold i="trash" onDone={() => { void store.act(address, null, "DELETE", "Não foi possível excluir.").then(() => gone("Ministério excluído")).catch(sayError); }}>Segure para excluir de vez</Hold></div></Sheet>;
  return <Sheet t="Arquivar ou excluir" onClose={onClose} stepKey="opcoes" step={1}><div className={k("list")}>
    {paused ? <Item i="check" t="Reativar ministério" s="Volta a aceitar escalas" end={null} onClick={() => { void store.act(address, { ...fields(ministry), status: "ATIVO" }, "PATCH", "Não foi possível reativar.").then(() => { onClose(); say({ i: "check", t: "Ministério reativado", s: ministry.nome }); }).catch(sayError); }} />
      : ministry.can_archive ? <Item i="lock" t="Arquivar com o histórico" s="Sai das telas, e as escalas antigas ficam guardadas" end={null} onClick={() => { void store.act(address, { acao: "ARQUIVAR_DIACONIA" }, "PATCH", "Não foi possível arquivar.").then(() => gone("Ministério arquivado")).catch(sayError); }} />
        : ministry.can_delete ? <Item i="lock" t="Pausar ministério" s="Não aceita escalas novas. Cancele as escalas ativas antes" end={null} onClick={() => { void store.act(address, { acao: "DESATIVAR" }, "PATCH", "Não foi possível pausar.").then(() => { onClose(); say({ i: "lock", t: "Ministério pausado", s: ministry.nome }); }).catch(sayError); }} /> : null}
    {Boolean(ministry.can_delete) && <Item i="trash" ic="bad" t={<span style={{ color: "var(--bad)" }}>Excluir de vez</span>} onClick={() => setDeleting(true)} />}</div>
    {!ministry.can_delete && !ministry.can_archive && !paused && <Empty i="lock" t="Só a administração pode" s="Peça para quem cuida da comunidade arquivar ou excluir este ministério." />}</Sheet>;
}

/** Criar um ministério: o que é, como se chama e quem lidera. */
export function NewMinistrySheet({ store, onClose, onDone }: { store: Store; onClose: () => void; onDone: (id: number) => void }) {
  const [step, setStep] = useState(1), [category, setCategory] = useState(""), [name, setName] = useState(""), [about, setAbout] = useState(""), [lead, setLead] = useState(0), [thread, setThread] = useState(true), [query, setQuery] = useState("");
  const create = async () => {
    const result = await store.act<{ id?: number }>("/api/pilot/ministerios", { nome: name.trim(), categoria: category, responsavelUsuarioId: lead || null, descricao: about.trim(), status: "ATIVO", fioHabilitado: thread, fioEtapas: thread ? suggestedSteps(category) : [] }, "POST", "Não foi possível criar o ministério.");
    return () => { say({ i: ministryLook(category).i, snd: "pub", t: "Ministério criado", s: `${name.trim()} já aparece para a comunidade` }); if (result.id) onDone(Number(result.id)); else onClose(); };
  };
  const list = store.users.filter((user) => user.nome.toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR")));
  return <Sheet t={["Que equipe é esta?", "Como ela se chama?", "Quem lidera?"][step - 1]} onClose={onClose} onBack={step > 1 ? () => setStep(step - 1) : undefined} step={step} steps={3}
    foot={step < 3 ? <Btn disabled={step === 1 ? !category : !name.trim()} onClick={() => setStep(step + 1)}>Continuar</Btn> : <Btn i="check" run={create}>Criar ministério</Btn>}>
    {step === 1 ? <Categories value={category} onChange={(next) => { setCategory(next); if (!name) setName(next === "OUTRO" ? "" : CATEGORIES[next]); }} />
      : step === 2 ? <div className={k("stack")}><label className={k("field")}><span>Nome</span><input value={name} maxLength={120} autoFocus onChange={(event) => setName(event.target.value)} placeholder="Ex.: Louvor jovem" /></label><label className={k("field")}><span>Descrição</span><textarea value={about} maxLength={1200} rows={3} onChange={(event) => setAbout(event.target.value)} placeholder="Opcional" /></label>
        <div className={k("list")}><Tog t="Fio do Ministério" s={suggestedSteps(category).join(", ")} on={thread} go={setThread} /></div></div>
        : <div className={k("stack")}>{store.users.length > 8 && <label className={k("search")}><Ic n="search" /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar pessoa" aria-label="Buscar pessoa" /></label>}
          <Opt on={!lead} go={() => setLead(0)}><span className={k("icn")}><Ic n="clock" /></span><b className={k("b g")}>Definir depois</b></Opt>
          {list.slice(0, 30).map((user) => <Opt key={user.id} on={lead === user.id} go={() => setLead(user.id)}><Av p={face(user)} z={42} /><b className={k("b g")}>{user.nome}</b></Opt>)}</div>}
  </Sheet>;
}
