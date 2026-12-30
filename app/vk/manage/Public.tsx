"use client";
import { useEffect, useState } from "react";
import { useWorkspaceDraft } from "../../components/WorkspaceDrafts";
import type { CommunityStory } from "../../lib/community-story";
import { navigateDocument } from "../../lib/document-navigation";
import type { PublicPage } from "../../lib/public-page";
import { ask, isAbort } from "../api";
import type { Community } from "../central/Profile";
import { k } from "../k";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { Btn, Item, Note, Tog } from "../ui";
import { Failed, Loading, Section } from "./parts";

type Data = { community: Community; canDescribe: boolean; page: PublicPage; slug: string; story: CommunityStory; eligible: boolean };
const phone = (digits: string) => digits.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");

/** O que qualquer pessoa vê antes de entrar na comunidade. */
export default function Public() {
  const [data, setData] = useState<Data | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0);
  const [text, setText] = useState(""), [when, setWhen] = useState(""), [sheet, setSheet] = useState<"" | "historia" | "telefone">("");
  useEffect(() => {
    const controller = new AbortController(), { signal } = controller;
    Promise.all([ask<{ community: Community; canDescribe: boolean }>("/api/pilot/comunidades", { signal, fallback: "A página pública não abriu agora." }), ask<{ pagina: PublicPage; slug: string }>("/api/pilot/pagina-publica", { signal, fallback: "A página pública não abriu agora." }), ask<{ story: CommunityStory; eligible: boolean }>("/api/pilot/community-story", { signal, fallback: "A história da comunidade não abriu agora." })])
      .then(([about, page, story]) => { setData({ ...about, page: page.pagina, slug: page.slug, ...story }); setText(about.community.descricao); setWhen(page.pagina.horarios); setError(""); }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, [turn]);
  const told = Boolean(data && text.trim() !== data.community.descricao.trim()), dirty = told || Boolean(data && when.trim() !== data.page.horarios);
  useWorkspaceDraft(dirty, "Apresentação da página pública");
  const title = { t: "Página pública", s: "O que qualquer pessoa vê antes de entrar." };
  if (!data) return <Section {...title}>{error ? <Failed error={error} retry={() => setTurn(turn + 1)} /> : <Loading label="Carregando a página pública" />}</Section>;

  const { page, story, eligible, community } = data;
  // O interruptor muda na hora e volta sozinho se o servidor recusar.
  const store = async (next: PublicPage) => {
    const before = page;
    setData({ ...data, page: next });
    try { const saved = await ask<{ pagina: PublicPage }>("/api/pilot/pagina-publica", { method: "PATCH", body: next, fallback: "Não foi possível salvar esta escolha." }); setData((current) => current && { ...current, page: saved.pagina }); }
    catch (cause) { setData((current) => current && { ...current, page: before }); throw cause; }
  };
  const flip = (key: "eventos" | "celulas" | "contato", on: boolean) => { snd("toque"); void store({ ...page, [key]: on }).catch(sayError); };
  const saveStory = async (next: CommunityStory) => { const saved = await ask<{ story: CommunityStory }>("/api/pilot/community-story", { method: "PATCH", body: next, fallback: "Não foi possível salvar a história." }); setData((current) => current && { ...current, story: saved.story }); };
  const tell = (on: boolean) => { if (on && (!story.title || story.body.length < 20)) { setSheet("historia"); return; } snd("toque"); void saveStory({ ...story, published: on }).catch(sayError); };
  const main = dirty ? <Btn i="check" disabled={told && text.trim().length < 20} run={async () => {
    if (when.trim() !== page.horarios) await store({ ...page, horarios: when.trim() });
    if (told) await ask("/api/pilot/comunidades", { method: "PATCH", body: { nome: community.nome, cidade: community.cidade, descricao: text.trim() }, fallback: "Não foi possível salvar a apresentação." });
    return () => { setData((current) => current && { ...current, community: { ...community, descricao: text.trim() } }); say({ i: "check", t: "Apresentação atualizada", s: "Já aparece na página pública" }); };
  }}>Salvar apresentação</Btn> : <Btn c="k" i="eye" onClick={() => navigateDocument(`/comunidades/${data.slug}`)}>Ver como visitante</Btn>;
  return <Section {...title} actions={{ main }}>
    <label className={k("field")}><span>Apresentação</span><textarea style={{ minHeight: 96 }} maxLength={600} readOnly={!data.canDescribe} value={text} onChange={(event) => setText(event.target.value)} /></label>
    {told && text.trim().length < 20 && <p className={k("mute sm")} role="status" style={{ marginTop: 6 }}>Conte um pouco mais, com pelo menos 20 letras.</p>}
    <label className={k("field")} style={{ marginTop: 12 }}><span>Dias e horários</span><input maxLength={60} placeholder="Domingos, 9h e 18h" value={when} onChange={(event) => setWhen(event.target.value)} /></label>
    <div className={k("card")} style={{ padding: "4px 16px", marginTop: 16 }}>
      <Tog t="Nossa história" s={eligible ? undefined : "Disponível com uma assinatura paga ativa"} disabled={!eligible} on={eligible && story.published} go={tell} />
      <Tog t="Eventos marcados como públicos" on={page.eventos} go={(on) => flip("eventos", on)} />
      <Tog t="Quantidade de células abertas" on={page.celulas} go={(on) => flip("celulas", on)} />
      <Tog t="Telefone de contato" s={page.contato && page.telefone ? phone(page.telefone) : undefined} on={page.contato} go={(on) => on && !page.telefone ? setSheet("telefone") : flip("contato", on)} /></div>
    <div style={{ marginTop: 14 }}><Note i="lock">Membros, células, escalas e pedidos nunca aparecem aqui.</Note></div>
    {(eligible || page.telefone) && <div className={k("list")} style={{ marginTop: 10 }}>
      {eligible && <Item i="book" t={story.body ? "Editar a história" : "Escrever a história"} s={story.title || "Como a comunidade começou"} onClick={() => setSheet("historia")} />}
      {page.telefone && <Item i="phone" t="Mudar o telefone" s={phone(page.telefone)} onClick={() => setSheet("telefone")} />}</div>}
    {sheet === "historia" && <StorySheet story={story} save={saveStory} onClose={() => setSheet("")} />}
    {sheet === "telefone" && <PhoneSheet value={page.telefone} save={(telefone) => store({ ...page, telefone, contato: true })} onClose={() => setSheet("")} />}
  </Section>;
}

function PhoneSheet({ value, save, onClose }: { value: string; save: (phone: string) => Promise<void>; onClose: () => void }) {
  const [text, setText] = useState(phone(value)), digits = text.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  return <Sheet t="Telefone de contato" onClose={onClose} foot={<Btn i="check" disabled={!/^\d{10,11}$/.test(digits)} run={async () => { await save(digits); return () => { onClose(); say({ i: "phone", t: "Telefone na página pública", s: phone(digits) }); }; }}>Mostrar na página</Btn>}>
    <label className={k("field")}><span>Telefone com DDD</span><input type="tel" inputMode="tel" autoComplete="off" maxLength={20} placeholder="(19) 99999-0000" value={text} onChange={(event) => setText(event.target.value)} /></label>
    <p className={k("mute sm")} style={{ marginTop: 10 }}>Qualquer pessoa na internet vê este número. Prefira o telefone da comunidade ao de alguém.</p>
  </Sheet>;
}

function StorySheet({ story, save, onClose }: { story: CommunityStory; save: (story: CommunityStory) => Promise<void>; onClose: () => void }) {
  const [draft, setDraft] = useState({ ...story, published: story.published || !story.body }), set = (next: Partial<CommunityStory>) => setDraft((current) => ({ ...current, ...next }));
  const problem = draft.foundedYear && !/^\d{4}$/.test(draft.foundedYear) ? "Escreva o ano com quatro números." : draft.published && (!draft.title.trim() || draft.body.trim().length < 20) ? "Para publicar, escreva um título e pelo menos 20 letras da história." : "";
  return <Sheet full t="Nossa história" onClose={onClose} foot={<Btn i="check" disabled={Boolean(problem)} run={async () => { await save(draft); return () => { onClose(); say({ i: "book", t: "História salva", s: draft.published ? "Já aparece na página pública" : "Guardada, sem aparecer" }); }; }}>Salvar história</Btn>}>
    <div className={k("stack")}>
      <label className={k("field")}><span>Título</span><input maxLength={120} placeholder="Como tudo começou" value={draft.title} onChange={(event) => set({ title: event.target.value })} /></label>
      <label className={k("field")}><span>Ano de fundação</span><input inputMode="numeric" maxLength={4} placeholder="1998" value={draft.foundedYear} onChange={(event) => set({ foundedYear: event.target.value.replace(/\D/g, "") })} /></label>
      <label className={k("field")}><span>Nossa história</span><textarea style={{ minHeight: 190 }} maxLength={8000} placeholder="As origens, os encontros e os momentos que marcaram a comunidade" value={draft.body} onChange={(event) => set({ body: event.target.value })} /></label>
      <label className={k("field")}><span>Nosso propósito</span><textarea maxLength={600} placeholder="O que move a comunidade hoje" value={draft.mission} onChange={(event) => set({ mission: event.target.value })} /></label>
      <div className={k("card")} style={{ padding: "4px 16px" }}><Tog t="Mostrar na página pública" on={draft.published} go={(on) => set({ published: on })} /></div>
      {problem && <p className={k("mute sm")} role="status">{problem}</p>}
    </div>
  </Sheet>;
}
