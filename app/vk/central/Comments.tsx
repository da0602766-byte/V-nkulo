"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import VerifiedOwnerName from "../../components/VerifiedOwnerName";
import { ask, isAbort } from "../api";
import { Av, face, HqL } from "../face";
import { k } from "../k";
import { sayError } from "../say";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { agoLong } from "../time";
import { Btn, Empty, Ic, Note, Wait } from "../ui";

type Comment = { id: number; texto: string; criadoEm: string; autor: string; foto: string; papel: string; ownerVerified?: boolean; officialTitle?: string | null; isOwner?: boolean; pending?: boolean };
// O servidor guarda até 600 caracteres; o campo para antes para nada se perder.
const MAX = 600, COUNTER_FROM = 520;

/** Lista e campo de escrever, usados na folha e ao lado da foto ampliada. */
export function useComments({ postId, open, onCount }: { postId: number; open: boolean; onCount: (total: number) => void }) {
  const [list, setList] = useState<Comment[] | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [now, setNow] = useState(0);
  const sending = useRef(false);
  const end = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    const data = await ask<{ comentarios?: Comment[]; comentariosHabilitados?: boolean }>(`/api/pilot/publicacoes/${postId}/comentarios`, { signal, fallback: "Não foi possível carregar os comentários." });
    setList(data.comentarios || []); setEnabled(Boolean(data.comentariosHabilitados)); setError(""); setNow(Date.now());
    onCount((data.comentarios || []).length);
  }, [onCount, postId]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => { load(controller.signal).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); }); }, 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [load]);

  async function send() {
    const texto = text.trim();
    if (sending.current || texto.length < 2) return;
    sending.current = true;
    // Aparece na hora e se acerta com o servidor depois.
    const draft: Comment = { id: -Date.now(), texto, criadoEm: new Date().toISOString(), autor: "Você", foto: "", papel: "", isOwner: true, pending: true };
    setList((current) => [...(current || []), draft]); setText("");
    if (field.current) field.current.style.height = "";
    window.requestAnimationFrame(() => end.current?.scrollIntoView({ behavior: "smooth", block: "end" }));
    try {
      await ask(`/api/pilot/publicacoes/${postId}/comentarios`, { body: { texto, perfilVisivel: true }, fallback: "Não foi possível comentar." });
      snd("env");
      setList((current) => (current || []).map((item) => item.id === draft.id ? { ...item, pending: false } : item));
      await load().catch(() => undefined);
    } catch (cause) {
      setList((current) => (current || []).filter((item) => item.id !== draft.id)); setText(texto); sayError(cause);
    } finally { sending.current = false; }
  }

  const foot = enabled && list ? <form className={k("cmf")} onSubmit={(event) => { event.preventDefault(); void send(); }}>
    <textarea ref={field} name="texto" rows={1} maxLength={MAX} aria-label="Comentário" placeholder="Escreva um comentário" value={text}
      onChange={(event) => { setText(event.target.value); event.target.style.height = "auto"; event.target.style.height = `${Math.min(event.target.scrollHeight, 130)}px`; }}
      onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); } }} />
    <button type="submit" className={k("send")} disabled={text.trim().length < 2} aria-label="Enviar comentário"><Ic n="send" s={21} /></button>
    {text.length >= COUNTER_FROM && <small className={k("mute sm")} aria-live="polite">{MAX - text.length} restantes</small>}</form> : undefined;
  const body = <>
    {open && <div style={{ marginBottom: 12 }}><Note i="share">Esta publicação tem página pública. Os comentários também aparecem para quem recebe o link.</Note></div>}
    {error ? <Empty i="alert" t="Não abriu agora" s={error}><Btn c="s sml" onClick={() => { setError(""); void load().catch((cause) => setError((cause as Error).message)); }}>Tentar de novo</Btn></Empty>
      : !list ? <Wait label="Carregando comentários" rows={3} />
        : list.length ? <div className={k("cms")} aria-live="polite">{list.map((comment) => {
          const person = face({ nome: comment.autor, foto: comment.foto, titulo: comment.officialTitle, papel: comment.papel });
          return <article key={comment.id} data-pending={comment.pending || undefined}><Av p={person} z={40} /><div className={k("g")}><b className={k("b")}><VerifiedOwnerName name={comment.autor} verified={Boolean(comment.ownerVerified)} /></b>
            <HqL p={person} x={comment.pending ? "enviando" : agoLong(comment.criadoEm, now)} /><p>{comment.texto}</p></div></article>;
        })}<div ref={end} /></div>
          : <Empty i="chat" t="Nenhum comentário ainda" s={enabled ? "Seja a primeira pessoa a comentar." : "Quem publicou desligou os comentários."} />}
    {!enabled && Boolean(list?.length) && <p className={k("mute sm")} style={{ marginTop: 14 }}>Quem publicou desligou novos comentários.</p>}
  </>;
  return { body, foot };
}

export default function CommentsSheet({ postId, open, onClose, onCount }: { postId: number; open: boolean; onClose: () => void; onCount: (total: number) => void }) {
  const { body, foot } = useComments({ postId, open, onCount });
  return <Sheet t="Comentários" onClose={onClose} foot={foot}>{body}</Sheet>;
}
