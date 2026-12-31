"use client";
import { memo, useCallback, useRef, useState } from "react";
import type { AppIconName } from "../../components/AppIcon";
import VerifiedOwnerName from "../../components/VerifiedOwnerName";
import { ask } from "../api";
import { Av, face, HqL } from "../face";
import { k } from "../k";
import { buzz, useWide } from "../nav";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { agoLong } from "../time";
import { Btn, Hold, Ic, Icn, Item, Tag } from "../ui";
import CommentsSheet from "./Comments";
import { postLinks, type FeedItem } from "./feed";
import Photo from "./Photo";
import ShareSheet from "./Share";
import { groupStyle, ReservedTag } from "./Spaces";
import Viewer from "./Viewer";

export const REACTIONS = [
  { type: "AMEM", label: "Amém", i: "hands" }, { type: "CORACAO", label: "Amei", i: "star" },
  { type: "ORACAO", label: "Estou orando", i: "sprout" }, { type: "ALEGRIA", label: "Que alegria", i: "smile" },
] as const satisfies readonly { type: string; label: string; i: AppIconName }[];
type Reaction = (typeof REACTIONS)[number]["type"];
const readMine = (value?: string): Reaction | null => { try { const list: unknown = JSON.parse(value || "[]"); return Array.isArray(list) ? REACTIONS.find((item) => item.type === list[list.length - 1])?.type || null : null; } catch { return null; } };
const readTotal = (value?: string) => { try { return Object.values(JSON.parse(value || "{}") as Record<string, number>).reduce((sum, count) => sum + (Number(count) || 0), 0); } catch { return 0; } };
const plain = (text: string) => text.replace(/\s+/g, " ").trim().toLocaleLowerCase("pt-BR");
/** O título só aparece quando diz algo que o texto ainda não disse. */
export const extraTitle = (post: Pick<FeedItem, "titulo" | "conteudo" | "resumo">) => plain(post.conteudo || post.resumo || "").startsWith(plain(post.titulo).replace(/…$/, "")) ? "" : post.titulo;
const host = (link: string) => { try { return new URL(link).hostname.replace(/^www\./, ""); } catch { return "link"; } };

type Props = {
  post: FeedItem; now: number; communityName: string; userId: number; moderator: boolean; canChat: boolean; fresh: boolean; readOnly: boolean;
  onEdit: (post: FeedItem) => void; onChanged: () => Promise<void>;
  /** Foto ampliada: o mural diz qual está aberta e quais são as vizinhas. */ onView: (id: number) => void; view?: { at: number; total: number; before: number; after: number; previous?: string; next?: string };
};
export default memo(function Post({ post, now, communityName, userId, moderator, canChat, fresh, readOnly, onEdit, onChanged, onView, view }: Props) {
  // O que mudou aqui vale até o mural trazer a publicação de novo do servidor.
  const [local, setLocal] = useState<{ of: FeedItem; mine?: Reaction | null; total?: number; comments?: number }>({ of: post });
  const recent = local.of === post ? local : { of: post };
  const mine = recent.mine === undefined ? readMine(post.minhas_reacoes_json) : recent.mine, total = recent.total ?? readTotal(post.reacoes_json), comments = recent.comments ?? Number(post.total_comentarios || 0);
  const update = useCallback((next: { mine?: Reaction | null; total?: number; comments?: number }) => setLocal((current) => ({ ...(current.of === post ? current : {}), of: post, ...next })), [post]);
  const [sheet, setSheet] = useState<"" | "mais" | "reagir" | "comentar" | "compartilhar" | "ocultar" | "excluir" | "imagem">("");
  const busy = useRef(false), hold = useRef(0), held = useRef(false);
  const author = post.autor_nome || communityName;
  const person = face({ nome: author, foto: post.autor_foto, titulo: post.autor_titulo_oficial, papel: post.autor_papel, id: post.criado_por });
  const published = post.status === "PUBLICADA", open = published && post.visibilidade === "PLATAFORMA" && post.audiencia_tipo === "PUBLICO";
  const own = post.criado_por === userId, links = postLinks(post.links_json), title = extraTitle(post);
  const current = REACTIONS.find((item) => item.type === mine), reserved = post.destinos?.length ? post.destinos : null, wide = useWide();

  async function react(type: Reaction) {
    if (busy.current) return;
    busy.current = true;
    const before = { mine, total }, removing = mine === type;
    update({ mine: removing ? null : type, total: total + (removing ? -1 : mine ? 0 : 1) }); setSheet("");
    buzz(10); snd(removing ? "toque" : "amem");
    try {
      const data = await ask<{ contagens?: Record<string, number>; minhas?: string[] }>(`/api/pilot/publicacoes/${post.id}/reacoes`, { method: removing ? "DELETE" : "POST", body: { tipo: type }, fallback: "Não foi possível registrar a reação." });
      update({ ...(data.contagens ? { total: readTotal(JSON.stringify(data.contagens)) } : {}), ...(data.minhas ? { mine: readMine(JSON.stringify(data.minhas)) } : {}) });
    } catch (cause) { update(before); sayError(cause); }
    finally { busy.current = false; }
  }
  const change = async (action: "APROVAR" | "ARQUIVAR" | "FIXAR" | "SOLTAR") => { await ask(`/api/pilot/publicacoes/${post.id}`, { method: "PATCH", body: { acao: action } }); await onChanged(); };
  const onCount = useCallback((value: number) => update({ comments: value }), [update]);
  const close = () => setSheet("");
  const press = () => { held.current = false; hold.current = window.setTimeout(() => { held.current = true; buzz(14); setSheet("reagir"); }, 480); };
  const release = () => window.clearTimeout(hold.current);

  const acts = (viewer = false) => <div className={k("acts")}>
      <button type="button" className={k(mine && "on")} aria-pressed={Boolean(mine)} disabled={readOnly} aria-label={`${current?.label || "Amém"}, ${total}. Segure para outras reações`}
        onPointerDown={press} onPointerUp={release} onPointerLeave={release} onPointerCancel={release} onContextMenu={(event) => event.preventDefault()}
        onClick={() => { if (!held.current) void react(mine || "AMEM"); held.current = false; }}><Ic n={current?.i || "hands"} s={21} />{current?.label || "Amém"} <span className={k("num")}>{total}</span></button>
      <button type="button" onClick={(event) => { const field = viewer && wide ? event.currentTarget.closest('[role="dialog"]')?.querySelector("textarea") : null; if (field) field.focus(); else setSheet("comentar"); }} aria-label={`Comentários, ${comments}`}><Ic n="chat" s={21} /><span className={k("num")}>{comments}</span></button>
      <button type="button" onClick={() => setSheet("compartilhar")} aria-label="Compartilhar publicação"><Ic n="share" s={21} />{viewer && <span className={k("so")}>Compartilhar</span>}</button></div>;

  return <article id={`publicacao-${post.id}`} className={k("post", fresh && "nova", reserved && "res")} style={reserved ? groupStyle(reserved[0]) : undefined} tabIndex={-1} data-post-category={post.categoria}>
    {(reserved || Boolean(post.fixada)) && <div className={k("row")} style={{ gap: 8, flexWrap: "wrap" }}>{Boolean(post.fixada) && <Tag c="v"><Ic n="fixo" s={14} />Fixada</Tag>}{reserved && <ReservedTag groups={reserved} />}</div>}
    <div className={k("row")}><Av p={person} z={44} /><div className={k("g")}><b className={k("b")}><VerifiedOwnerName name={author} verified={Boolean(post.autor_verificado)} /></b><HqL p={person} x={agoLong(post.criado_em, now)} /></div>
      {!readOnly && <button type="button" className={k("ib")} onClick={() => setSheet("mais")} aria-haspopup="dialog" aria-label={`Opções da publicação de ${author}`}><Ic n="more" /></button>}</div>
    {!published && <div className={k("row")} style={{ marginTop: 12, gap: 10 }}><Tag c={post.status === "RASCUNHO" ? "" : "warn"}><Ic n={post.status === "RASCUNHO" ? "edit" : "clock"} s={14} />{post.status === "RASCUNHO" ? "Rascunho" : "Aguardando aprovação"}</Tag>
      {post.status === "EM_ANALISE" && moderator && <Btn c="sml" i="check" run={async () => { await change("APROVAR"); say({ i: "mega", t: "Publicação aprovada", snd: "pub" }); }}>Aprovar</Btn>}</div>}
    {title && <h3 style={{ marginTop: 12 }}>{title}</h3>}
    <p className={k("ptx")} style={{ marginTop: title ? 4 : 12, maxWidth: "60ch" }}>{post.conteudo || post.resumo}</p>
    {post.imagem_url && <Photo key={post.imagem_url} src={post.imagem_url} thumbnail={post.imagem_thumbnail_url} alt={post.imagem_alt || post.titulo} width={post.imagem_width} height={post.imagem_height} optionsOpen={sheet === "imagem"} onCloseOptions={close} onOpen={() => onView(post.id)} />}
    {links.length > 0 && <nav className={k("plk")} aria-label={`Links de ${post.titulo}`}>{links.map((link) => <a key={link} className={k("btn s sml")} href={link} target="_blank" rel="noopener noreferrer" title={link}><span className={k("lbl")}><Ic n="link" s={18} />{host(link)}</span></a>)}</nav>}
    {published && acts()}
    {view && post.imagem_url && <Viewer key={post.id} postId={post.id} src={post.imagem_url} thumbnail={post.imagem_thumbnail_url} alt={post.imagem_alt || post.titulo} open={open} onCount={onCount} talk={published}
      head={<><Av p={person} z={42} /><div className={k("g")}><b className={k("b")}><VerifiedOwnerName name={author} verified={Boolean(post.autor_verificado)} /></b><HqL p={person} x={agoLong(post.criado_em, now)} /></div></>} tag={reserved && <ReservedTag groups={reserved} />}
      title={title} text={post.conteudo || post.resumo} acts={published ? acts(true) : null} at={view.at} total={view.total} before={view.previous} after={view.next} onSave={() => setSheet("imagem")} onClose={() => onView(0)}
      onBefore={view.before ? () => onView(view.before) : undefined} onAfter={view.after ? () => onView(view.after) : undefined} />}

    {sheet === "comentar" && <CommentsSheet postId={post.id} open={open} onClose={close} onCount={onCount} />}
    {sheet === "compartilhar" && <ShareSheet canChat={canChat} onClose={close} url={`${window.location.origin}${open ? `/compartilhar/publicacao/${post.id}` : `/painel?view=inicio&publicacao=${post.id}`}`}
      message={open ? `${post.titulo}\n${(post.conteudo || post.resumo).slice(0, 240)}` : `Veja esta publicação de ${communityName} no Vínkulo.`}
      note={open ? "Esta publicação é pública: quem recebe o link consegue ler, mesmo de fora da comunidade." : "Só quem participa da comunidade consegue abrir este link."} />}
    {sheet === "reagir" && <Sheet t="Um gesto de carinho" onClose={close}><div className={k("grid4")} role="group" aria-label="Reações">{REACTIONS.map((item) => <button key={item.type} type="button" className={k("gb")} aria-pressed={mine === item.type} onClick={() => void react(item.type)}><Icn n={item.i} s={25} c={mine === item.type ? "v" : ""} />{item.label}</button>)}</div>
      <p className={k("mute sm")} style={{ marginTop: 18 }}>Você escolhe uma por publicação. Toque na escolhida para tirar.</p></Sheet>}
    {sheet === "mais" && <Sheet t="Publicação" onClose={close}><div className={k("list")}>
      {post.status === "EM_ANALISE" && moderator && <Item i="check" ic="ok" t="Aprovar" s="Libera para quem pode ver" end={null} onClick={() => { close(); void change("APROVAR").then(() => say({ i: "mega", t: "Publicação aprovada", snd: "pub" })).catch(sayError); }} />}
      {(Boolean(post.can_edit) || own) && <Item i="edit" t="Editar" end={null} onClick={() => { close(); onEdit(post); }} />}
      {published && <Item i="hands" t="Reagir de outro jeito" s="Amei, estou orando ou que alegria" end={null} onClick={() => setSheet("reagir")} />}
      {post.imagem_url && <Item i="img" t="Opções da imagem" s="Ampliar, baixar ou guardar" end={null} onClick={() => setSheet("imagem")} />}
      {published && moderator && <Item i="fixo" t={post.fixada ? "Soltar do alto" : "Fixar no alto"} s={post.fixada ? "Volta para a ordem normal" : "Quem chega vê primeiro. Até 3 no mural"} end={null} onClick={() => { close(); void change(post.fixada ? "SOLTAR" : "FIXAR").then(() => say({ i: "fixo", t: post.fixada ? "Publicação solta" : "Publicação fixada" })).catch(sayError); }} />}
      {(Boolean(post.can_hide) || own || moderator) && <Item i="eye" t="Ocultar do mural" s="O histórico continua guardado" end={null} onClick={() => setSheet("ocultar")} />}
      {!own && <Item i="alert" t="Denunciar" s="A equipe responsável analisa" end={null} onClick={() => { close(); window.dispatchEvent(new CustomEvent("vinkulo:open-feedback", { detail: { type: "DENUNCIA", entityType: "PUBLICACAO", entityId: post.id } })); }} />}
      {Boolean(post.can_delete) && <Item i="trash" ic="bad" t={<span style={{ color: "var(--bad)" }}>Excluir</span>} s="Apaga também comentários e reações" end={null} onClick={() => setSheet("excluir")} />}
    </div></Sheet>}
    {sheet === "ocultar" && <Sheet t="Ocultar esta publicação?" onClose={close} onBack={() => setSheet("mais")} foot={<><Btn c="s" onClick={close}>Cancelar</Btn><Btn i="eye" run={async () => { await change("ARQUIVAR"); return () => { close(); say({ i: "eye", t: "Publicação oculta", s: "Ela saiu do mural" }); }; }}>Ocultar</Btn></>}>
      <p className={k("mute")}>Ela deixa de aparecer para todos. O texto, os comentários e as reações continuam guardados no histórico.</p></Sheet>}
    {sheet === "excluir" && <Sheet t="Excluir de vez?" onClose={close} onBack={() => setSheet("mais")} foot={<Hold i="trash" onDone={() => { void ask(`/api/pilot/publicacoes/${post.id}`, { method: "DELETE" }).then(async () => { close(); await onChanged(); say({ i: "trash", t: "Publicação excluída" }); }).catch(sayError); }}>Segure para excluir</Hold>}>
      <p className={k("mute")}>A publicação, os comentários e as reações serão apagados. Isso não pode ser desfeito.</p></Sheet>}
  </article>;
});
