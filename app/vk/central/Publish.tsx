"use client";
import { useEffect, useRef, useState } from "react";
import SafeImage from "../../components/SafeImage";
import { saveImageOutsidePlatform } from "../../lib/media-upload-client";
import { ask } from "../api";
import { Av, HqL, type Face } from "../face";
import { k } from "../k";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { cap, moment } from "../time";
import { Btn, Chips, Ic, Note, Seg, Tog } from "../ui";
import CropSheet, { type Cropped } from "./Crop";
import { shape } from "./Photo";
import { extraTitle, REACTIONS } from "./Post";
import type { GroupChoice } from "../../lib/post-audience";
import { postLinks, type EventItem, type FeedItem } from "./feed";
import { groupLook, groupStyle, type Space } from "./Spaces";

const CATEGORIES = [["COMUNIDADE", "Comunidade"], ["CULTO", "Culto"], ["EVENTO", "Evento"], ["TESTEMUNHO", "Testemunho"], ["ACAO_SOCIAL", "Ação social"], ["JUVENTUDE", "Juventude"], ["AVISO", "Aviso"]] as const;
const CHANNELS = [["feed", "Só no mural"], ["both", "Mural e lateral"], ["sidebar", "Só na lateral"]] as const;
const MAX = 3000;
type Channel = (typeof CHANNELS)[number][0];
export type Draft = {
  text: string; title: string; image: string; /** Largura e altura, para o mural mostrar a foto inteira. */ size: { w: number; h: number }; alt: string; /** 0 é a comunidade toda, 1 são ministérios e 2 são células. */ audience: 0 | 1 | 2; teams: number[]; cells: number[]; category: string; links: string; event: number;
  comments: boolean; moment: boolean; channel: Channel;
};
const NO_SIZE = { w: 0, h: 0 };
export const blankDraft = (): Draft => ({ text: "", title: "", image: "", size: NO_SIZE, alt: "", audience: 0, teams: [], cells: [], category: "COMUNIDADE", links: "", event: 0, comments: true, moment: false, channel: "feed" });
const draftOf = (post: FeedItem): Draft => ({ ...blankDraft(), text: post.conteudo || post.resumo, title: extraTitle(post), image: post.imagem_url || "", size: { w: Number(post.imagem_width) || 0, h: Number(post.imagem_height) || 0 }, alt: post.imagem_alt || "", category: post.categoria, links: postLinks(post.links_json).join("\n"), comments: post.comentarios_habilitados !== 0 });
/** Sem título escrito, a primeira frase vira o título usado nos avisos e no link. */
export const titleFrom = (text: string) => { const line = text.trim().split(/\n/)[0].trim(), end = line.search(/[.!?](\s|$)/), phrase = end > 7 ? line.slice(0, end) : line; return phrase.length > 90 ? `${phrase.slice(0, 88).replace(/\s+\S*$/, "")}…` : phrase; };

type Result = { id?: number; status?: string; message?: string };
/**
 * Escrever para a comunidade. O texto fica guardado se a folha fechar sem
 * querer. `edit` troca a criação pela edição da mesma publicação.
 */
export default function PublishSheet({ me, communityName, edit, draft, setDraft, events, groups, onClose, onDone }: {
  me: Face; communityName: string; edit?: FeedItem; draft: Draft; setDraft: (draft: Draft) => void; events: EventItem[]; groups: GroupChoice[]; onClose: () => void; onDone: (result: { id: number; status: string; space: Space } | null) => Promise<void>;
}) {
  const [local, setLocal] = useState<Draft>(() => edit ? draftOf(edit) : draft);
  const value = edit ? local : draft;
  const set = (change: Partial<Draft>) => (edit ? setLocal : setDraft)({ ...value, ...change });
  const [more, setMore] = useState(false);
  const [preview, setPreview] = useState(false);
  const [sending, setSending] = useState(false);
  const [dragging, setDragging] = useState(false);
  const kind = value.audience === 2 ? "c" : "m", options = groups.filter((group) => group.k === kind && group.publica);
  const chosen = value.audience === 2 ? value.cells : value.teams, names = options.filter((group) => chosen.includes(group.id)).map((group) => group.nome).join(", ");
  const choose = (id: number) => { const next = chosen.includes(id) ? chosen.filter((item) => item !== id) : [...chosen, id]; set(value.audience === 2 ? { cells: next } : { teams: next }); };
  const [framing, setFraming] = useState<File | null>(null), original = useRef<File | null>(null);
  const field = useRef<HTMLTextAreaElement>(null), file = useRef<HTMLInputElement>(null);
  const latest = useRef(value);
  useEffect(() => { latest.current = value; });
  useEffect(() => { const timer = window.setTimeout(() => field.current?.focus({ preventScroll: true }), 260); return () => window.clearTimeout(timer); }, []);

  /** Toda imagem passa pelo enquadramento antes de ir para o mural. */
  function pick(picked?: File | null) {
    if (!picked) return;
    if (!picked.type.startsWith("image/") || picked.type === "image/svg+xml") { sayError("Escolha uma foto em JPG, PNG ou WebP."); return; }
    original.current = picked; setFraming(picked);
  }
  /** Reabre a foto original; numa edição, parte da imagem já publicada. */
  async function reframe() {
    if (original.current) { setFraming(original.current); return; }
    setSending(true);
    try {
      const response = await fetch(value.image), blob = response.ok ? await response.blob() : null;
      if (!blob?.type.startsWith("image/")) throw new Error("Esta imagem não abriu para ajuste. Escolha a foto de novo.");
      setFraming(new File([blob], "imagem", { type: blob.type }));
    } catch (cause) { sayError(cause); } finally { setSending(false); }
  }
  async function use({ file: chosen, w, h }: Cropped) {
    const saved = await saveImageOutsidePlatform(chosen, "post-image");
    (edit ? setLocal : setDraft)({ ...latest.current, image: saved.url, size: { w, h } });
    setFraming(null);
  }
  function pull(id: number) {
    const event = events.find((item) => item.id === id);
    if (!event) { set({ event: 0 }); return; }
    const when = moment(event.inicia_em);
    set({ event: id, category: "EVENTO", title: event.titulo, text: value.text.trim() || `${event.descricao || event.titulo}\n\n${cap(when.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }))}, ${when.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}${event.local ? ` · ${event.local}` : ""}` });
  }
  const text = value.text.trim(), ready = text.length > 2 && !sending && (value.audience === 0 || chosen.length > 0);

  const save = (status: "PUBLICADA" | "RASCUNHO") => async () => {
    const body = { titulo: value.title.trim() || titleFrom(text), conteudo: text, categoria: value.category, status, comentariosHabilitados: value.comments, imagemUrl: value.image, imagemWidth: value.size.w, imagemHeight: value.size.h, imagemAlt: value.alt.trim(), links: value.links.split(/\r?\n/).map((link) => link.trim()).filter(Boolean) };
    if (edit) {
      await ask(`/api/pilot/publicacoes/${edit.id}`, { method: "PATCH", body, fallback: "Não foi possível salvar." });
      return () => { onClose(); void onDone(null); say({ i: "check", t: status === "RASCUNHO" ? "Voltou para rascunho" : "Publicação atualizada" }); };
    }
    const result = await ask<Result>("/api/pilot/publicacoes", { body: {
      ...body, eventId: value.event || undefined, audienciaTipo: value.audience ? "MINISTERIOS" : "PUBLICO", ministerioIds: value.audience === 1 ? value.teams : [], celulaIds: value.audience === 2 ? value.cells : [],
      mostrarMomento: value.moment && value.channel !== "sidebar", canalFeed: value.channel !== "sidebar", canalLateral: value.channel !== "feed",
    }, fallback: "Não foi possível publicar." });
    const id = Number(result.id), state = String(result.status || status), space: Space = value.audience ? `${kind}${chosen[0]}` : "comunidade";
    return () => {
      setDraft(blankDraft()); onClose(); void onDone({ id, status: state, space });
      if (state === "PUBLICADA") say({ snd: "pub", i: "mega", t: "Publicado no mural", s: value.audience ? `Só quem é de ${names} vê` : "Só a comunidade vê", l: "Desfazer", f: () => { void ask(`/api/pilot/publicacoes/${id}`, { method: "PATCH", body: { acao: "ARQUIVAR" } }).then(() => onDone(null)).catch(sayError); } });
      else say({ i: state === "RASCUNHO" ? "edit" : "clock", t: state === "RASCUNHO" ? "Rascunho salvo" : "Enviado para aprovação", s: state === "RASCUNHO" ? "Só você vê" : "Você recebe um aviso quando for ao ar" });
    };
  };

  if (framing) return <CropSheet file={framing} onUse={use} onBack={() => setFraming(null)} onClose={() => setFraming(null)} />;

  if (preview) return <Sheet full t="Como vai aparecer" stepKey="previa" onClose={onClose} onBack={() => setPreview(false)} foot={<Btn i="send" run={save("PUBLICADA")} disabled={!ready}>{edit ? "Salvar" : "Publicar"}</Btn>}>
    <article className={k("post")} style={{ paddingTop: 0 }}><div className={k("row")}><Av p={me} z={44} /><div className={k("g")}><b className={k("b")}>{me.nome}</b><HqL p={me} x="agora" /></div></div>
      {value.title.trim() && <h3 style={{ marginTop: 12 }}>{value.title}</h3>}<p className={k("ptx")} style={{ marginTop: 12 }}>{text}</p>
      {value.image && <div className={k("pic")} style={shape(value.size)}><span className={k("fot")}><SafeImage src={value.image} alt={value.alt} /></span></div>}
      <div className={k("acts")} aria-hidden="true"><button type="button" tabIndex={-1}><Ic n={REACTIONS[0].i} s={21} />Amém <span className={k("num")}>0</span></button><button type="button" tabIndex={-1}><Ic n="chat" s={21} /><span className={k("num")}>0</span></button></div></article>
    <div style={{ marginTop: 16 }}><Note i={value.audience ? "flag" : "people"}>{value.audience ? `Vai só para ${names}. Quem modera o mural também consegue ler.` : `Vai para toda a comunidade ${communityName}.`}</Note></div>
  </Sheet>;

  return <Sheet full t={edit ? "Editar publicação" : "Nova publicação"} stepKey="escrever" onClose={onClose} onBack={undefined} busy={sending}
    foot={<Btn i="send" run={save("PUBLICADA")} disabled={!ready}>{edit ? "Salvar" : "Publicar"}</Btn>}>
    <div data-drag={dragging || undefined} className={k("escreve")} onDragOver={(event) => { if (event.dataTransfer.types.includes("Files")) { event.preventDefault(); setDragging(true); } }} onDragLeave={() => setDragging(false)}
      onDrop={(event) => { if (!event.dataTransfer.files.length) return; event.preventDefault(); setDragging(false); pick(event.dataTransfer.files[0]); }}>
      <div className={k("row")} style={{ marginBottom: 12 }}><Av p={me} z={42} /><span className={k("g")}><b className={k("b")} style={{ display: "block" }}>{me.nome}</b><span className={k("mute sm")}>Mural da comunidade</span></span></div>
      <textarea ref={field} className={k("po")} maxLength={MAX} placeholder="O que você quer contar para a comunidade?" aria-label="Texto da publicação" value={value.text} onChange={(event) => set({ text: event.target.value })}
        onPaste={(event) => { const picked = [...event.clipboardData.files].find((item) => item.type.startsWith("image/")); if (picked) { event.preventDefault(); pick(picked); } }} />
      {value.text.length > MAX - 200 && <p className={k("mute sm")} aria-live="polite">{MAX - value.text.length} caracteres restantes</p>}
      {value.image && <div className={k("pic pubpic")} style={shape(value.size)}><span className={k("fot")}><SafeImage key={value.image} src={value.image} alt="Imagem escolhida" /></span><button type="button" className={k("btn k sml")} disabled={sending} onClick={() => void reframe()}><span className={k("lbl")}><Ic n="edit" s={17} />Mover ou cortar</span></button></div>}
      <div className={k("lab")} style={{ margin: "14px 0 8px" }}>Imagem</div>
      <div className={k("row")} style={{ gap: 10 }}>
        {value.image && <span className={k("th on")}><SafeImage src={value.image} alt="" /></span>}
        <button type="button" className={k("th nova")} disabled={sending} onClick={() => file.current?.click()} aria-label={value.image ? "Trocar a imagem" : "Escolher uma imagem"}>{sending ? <i className={k("gir")} /> : <Ic n={value.image ? "swap" : "img"} />}</button>
        {value.image && <button type="button" className={k("th nova")} onClick={() => { original.current = null; set({ image: "", size: NO_SIZE, alt: "" }); }} aria-label="Tirar a imagem"><Ic n="trash" /></button>}
        <input ref={file} type="file" accept="image/*" hidden onChange={(event) => { const picked = event.target.files?.[0]; event.target.value = ""; pick(picked); }} />
      </div>
      {value.image && <label className={k("field")} style={{ marginTop: 14 }}><span>O que aparece na imagem</span><input maxLength={180} value={value.alt} onChange={(event) => set({ alt: event.target.value })} placeholder="Para quem usa leitor de tela" /></label>}
      {!edit && <><div className={k("lab")} style={{ margin: "18px 0 8px" }}>Quem pode ver</div>
        <Seg label="Quem pode ver" items={["Comunidade", "Ministérios", "Células"]} at={value.audience} go={(index) => set({ audience: index as Draft["audience"] })} />
        <p className={k("mute sm")} style={{ marginTop: 9 }}>{value.audience ? `Só quem é d${value.audience === 2 ? "as células escolhidas" : "os ministérios escolhidos"}, e quem modera o mural.` : "Todas as pessoas aprovadas na comunidade."}</p>
        {value.audience > 0 && <div className={k("alvs")} role="group" aria-label={value.audience === 2 ? "Células que vão ver" : "Ministérios que vão ver"}>{options.map((group) => { const on = chosen.includes(group.id); return <button key={group.id} type="button" className={k(on && "on") || undefined} style={groupStyle(group)} aria-pressed={on} onClick={() => choose(group.id)}><span><Ic n={on ? "check" : groupLook(group).i} s={18} /></span><b>{group.nome}</b></button>; })}
          {!options.length && <p className={k("mute sm")}>{value.audience === 2 ? "Nenhuma célula disponível para você." : "Nenhum ministério ativo disponível para você."}</p>}</div>}</>}
      <button type="button" className={k("mais")} aria-expanded={more} onClick={() => setMore(!more)}><b className={k("b g")}>Mais opções</b><span className={k("mute sm")}>{CATEGORIES.find(([id]) => id === value.category)?.[1]}{value.moment ? ", momento de 24 h" : ""}</span><Ic n="down" s={19} /></button>
      {more && <div className={k("stack rise")} style={{ marginTop: 6 }}>
        <label className={k("field")}><span>Título <span className={k("mute")}>(se quiser)</span></span><input maxLength={140} value={value.title} onChange={(event) => set({ title: event.target.value })} placeholder={text ? titleFrom(text) : "Aparece em destaque"} /></label>
        <div><div className={k("lab")}>Assunto</div><Chips label="Assunto" at={value.category} go={(category) => set({ category })} items={CATEGORIES.map(([id, t]) => ({ id: id as string, t }))} /></div>
        {!edit && events.length > 0 && <label className={k("field")}><span>Puxar um evento seu</span><select value={value.event || ""} onChange={(event) => pull(Number(event.target.value))}><option value="">Nenhum evento</option>{events.map((event) => <option key={event.id} value={event.id}>{event.titulo}</option>)}</select><span className={k("mute sm")} style={{ fontWeight: 400 }}>Leva os dados e o link de inscrição do evento.</span></label>}
        <label className={k("field")}><span>Links</span><textarea rows={3} inputMode="url" maxLength={4000} style={{ minHeight: 84 }} value={value.links} onChange={(event) => set({ links: event.target.value })} placeholder={"https://\nUm por linha, até cinco"} /></label>
        {!edit && <div><div className={k("lab")}>Onde aparece</div><Chips label="Onde aparece" at={value.channel} go={(channel) => set({ channel, ...(channel === "sidebar" ? { moment: false } : {}) })} items={CHANNELS.map(([id, t]) => ({ id, t }))} /></div>}
        {!edit && <Tog t="Mostrar nos Momentos" s="Por 24 horas, no alto do mural" on={value.moment} disabled={value.channel === "sidebar"} go={(on) => set({ moment: on })} />}
        <Tog t="Permitir comentários" on={value.comments} go={(on) => set({ comments: on })} />
        <div className={k("duo")}><Btn c="s" i="edit" disabled={!ready} run={save("RASCUNHO")}>Rascunho</Btn><Btn c="s" i="eye" disabled={!ready} onClick={() => setPreview(true)}>Conferir antes</Btn></div>
      </div>}
    </div>
  </Sheet>;
}
