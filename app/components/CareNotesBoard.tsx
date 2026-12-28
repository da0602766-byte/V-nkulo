"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "./StableLink";
import { Dialog } from "./visitors/Dialog";
import "./care-note-quick.css";

type ChecklistItem = { id: string; texto: string; concluido: boolean };
type CareNote = {
  id: string;
  titulo: string;
  texto: string;
  cor: "amarelo" | "rosa" | "azul" | "verde";
  visitanteId: number | null;
  visitanteNome: string;
  eventoId: number | null;
  eventoTitulo: string;
  checklist: ChecklistItem[];
  lembreteEm?: string | null;
  lembreteEnviadoEm?: string | null;
  criadoEm: string;
  atualizadoEm: string;
};
type Option = { id: number; nome?: string; nome_completo?: string; titulo?: string; inicia_em?: string };

export default function CareNotesBoard({
  compact = false,
  side = false,
  editorDialog = false,
  mobileQuickAdd = false,
}: {
  compact?: boolean;
  side?: boolean;
  editorDialog?: boolean;
  mobileQuickAdd?: boolean;
}) {
  const [notes, setNotes] = useState<CareNote[]>([]);
  const [events, setEvents] = useState<Option[]>([]);
  const [visitors, setVisitors] = useState<Option[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [quickEditor, setQuickEditor] = useState(false);
  const [editing, setEditing] = useState<CareNote | null>(null);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/pilot/anotacoes", { cache: "no-store" });
      const payload = await response.json() as { anotacoes?: CareNote[]; eventos?: Option[]; visitantes?: Option[]; error?: string };
      if (!response.ok) throw new Error(payload.error || "Não foi possível carregar as anotações.");
      setNotes(payload.anotacoes || []);
      setEvents(payload.eventos || []);
      setVisitors(payload.visitantes || []);
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (loading) return;
    const id = new URLSearchParams(window.location.search).get("anotacao");
    if (id) document.getElementById(`care-note-${id}`)?.focus();
  }, [loading]);

  const visibleNotes = useMemo(() => compact ? notes.slice(0, 3) : notes, [compact, notes]);

  async function createNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true); setError(""); setFeedback("");
    const form = event.currentTarget;
    const data = new FormData(form);
    const visitorId = Number(data.get("visitanteId")) || null;
    const eventId = Number(data.get("eventoId")) || null;
    const visitor = visitors.find((item) => item.id === visitorId);
    const linkedEvent = events.find((item) => item.id === eventId);
    const checklist = String(data.get("checklist") || "").split(/\r?\n/).map((texto) => texto.trim()).filter(Boolean).slice(0, 16).map((texto, index) => ({ id: editing?.checklist.find(item => item.texto === texto)?.id || `item-${Date.now()}-${index}`, texto, concluido: editing?.checklist.find(item => item.texto === texto)?.concluido || false }));
    try {
      const response = await fetch("/api/pilot/anotacoes", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editing?.id,
          lembreteEm: data.get("lembreteEm") ? new Date(String(data.get("lembreteEm"))).toISOString() : null,
          titulo: data.get("titulo"), texto: data.get("texto"), cor: data.get("cor"),
          visitanteId: visitorId, visitanteNome: visitor?.nome_completo || "",
          eventoId: eventId, eventoTitulo: linkedEvent?.titulo || "", checklist,
        }),
      });
      const payload = await response.json() as { anotacao?: CareNote; error?: string };
      if (!response.ok || !payload.anotacao) throw new Error(payload.error || "Não foi possível salvar a anotação.");
      setNotes((current) => editing ? current.map(note => note.id === editing.id ? payload.anotacao! : note) : [payload.anotacao!, ...current]);
      form.reset(); setComposerOpen(false); setEditing(null); setQuickEditor(false); setFeedback("Post-it salvo. Ele também aparece no Fio do dia.");
    } catch (caught) { setError((caught as Error).message); }
    finally { setSaving(false); }
  }

  async function updateNote(note: CareNote) {
    setNotes((current) => current.map((item) => item.id === note.id ? note : item));
    try {
      const response = await fetch("/api/pilot/anotacoes", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(note) });
      const payload = await response.json() as { anotacao?: CareNote; error?: string };
      if (!response.ok || !payload.anotacao) throw new Error(payload.error || "Não foi possível atualizar o checklist.");
      setNotes((current) => current.map((item) => item.id === note.id ? payload.anotacao! : item));
    } catch (caught) { setError((caught as Error).message); void load(); }
  }

  async function removeNote(note: CareNote) {
    if (!window.confirm(`Excluir o post-it “${note.titulo}”?`)) return;
    setSaving(true); setError("");
    try {
      const response = await fetch(`/api/pilot/anotacoes?id=${encodeURIComponent(note.id)}`, { method: "DELETE" });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Não foi possível excluir a anotação.");
      setNotes((current) => current.filter((item) => item.id !== note.id));
      setFeedback("Post-it removido.");
    } catch (caught) { setError((caught as Error).message); }
    finally { setSaving(false); }
  }

  const inDialog = editorDialog || quickEditor;
  function closeEditor() {
    if (saving) return;
    setComposerOpen(false);
    setEditing(null);
    setQuickEditor(false);
  }

  const composer = <form key={editing?.id || "new"} className="care-note-composer" onSubmit={createNote}>
        <label>Título<input name="titulo" defaultValue={editing?.titulo || ""} maxLength={100} required placeholder="Ex.: Ligar para a família Oliveira" /></label>
        <label>Cor<select name="cor" defaultValue={editing?.cor || "amarelo"}><option value="amarelo">Amarelo</option><option value="rosa">Rosa</option><option value="azul">Azul</option><option value="verde">Verde</option></select></label>
        <label className="wide">Anotação<textarea name="texto" defaultValue={editing?.texto || ""} rows={3} maxLength={1200} placeholder="Contexto que você quer lembrar…" /></label>
          <details className="care-note-options" data-keep-open-on-outside><summary>Vínculos e checklist <small>opcional</small></summary><div>
        <label>Vincular visitante <small>opcional</small><select name="visitanteId" defaultValue={editing?.visitanteId || ""}><option value="">Sem vínculo</option>{visitors.map((item) => <option value={item.id} key={item.id}>{item.nome_completo}</option>)}</select></label>
        <label>Vincular evento <small>opcional</small><select name="eventoId" defaultValue={editing?.eventoId || ""}><option value="">Sem vínculo</option>{events.map((item) => <option value={item.id} key={item.id}>{item.titulo}</option>)}</select></label>
        <label className="wide">Checklist <small>uma tarefa por linha</small><textarea name="checklist" defaultValue={editing?.checklist.map(item => item.texto).join("\n") || ""} rows={2} maxLength={1800} placeholder={"Enviar mensagem\nConfirmar presença\nRegistrar retorno"} /></label>
        </div></details>
        <label className="wide">Lembrete <small>opcional · horário deste aparelho</small><input type="datetime-local" name="lembreteEm" defaultValue={editing?.lembreteEm ? localReminder(editing.lembreteEm) : ""} /><small>Aviso privado na central. No dispositivo, ative as notificações nas configurações. Pode levar alguns minutos.</small></label>
        {inDialog && error && <p className="wide vp-error" role="alert">{error}</p>}
        <footer><span>{editing ? "Editar anotação" : "Nova anotação privada"}</span><button type="button" className="care-note-cancel" disabled={saving} onClick={closeEditor}>Cancelar</button><button disabled={saving}>{saving ? "Salvando…" : editing ? "Salvar alterações" : "Criar post-it"}</button></footer>
      </form>;

  return (
    <section className={`care-notes-board ${compact ? "is-compact" : ""} ${side ? "is-side" : ""}`} aria-labelledby={compact ? "care-notes-title-compact" : "care-notes-title"}>
      <header>
        <div><span aria-hidden="true">▰</span><div><p className="pilot-kicker">POST-ITS</p><h2 id={compact ? "care-notes-title-compact" : "care-notes-title"}>Minhas anotações de cuidado</h2><small>Privadas para você · vínculos opcionais</small></div></div>
        <button type="button" className={mobileQuickAdd ? "care-note-desktop-add" : undefined} onClick={() => { setEditing(null); setQuickEditor(false); setComposerOpen((open) => !open); }} aria-expanded={composerOpen}>{composerOpen ? "Fechar" : "＋ Novo post-it"}</button>
      </header>
      {mobileQuickAdd && <button type="button" className="care-note-quick-add" aria-label="Novo post-it privado" aria-haspopup="dialog" aria-expanded={composerOpen && quickEditor} onClick={() => {
        setEditing(null); setError(""); setQuickEditor(true); setComposerOpen(true);
      }}><PostItIcon /></button>}
      {composerOpen && (inDialog ? <Dialog
        title={quickEditor ? "Novo post-it" : editing ? "Editar anotação" : "Nova anotação"}
        onClose={closeEditor} busy={saving} className={quickEditor ? "care-note-paper" : undefined}
        leading={quickEditor ? <PostItIcon /> : undefined}
      >{composer}</Dialog> : composer)}
      {(feedback || error) && <p className={`care-note-feedback ${error ? "is-error" : ""}`} role="status">{error || feedback}</p>}
      <div className="care-notes-grid" aria-busy={loading}>
        {visibleNotes.map((note) => {
          const completed = note.checklist.filter((item) => item.concluido).length;
          return <article id={`care-note-${note.id}`} className="care-note" tabIndex={-1} data-color={note.cor} key={note.id}>
            <header><span aria-hidden="true">●</span><small>{note.checklist.length ? `${completed}/${note.checklist.length} concluídos` : "Anotação"}</small><button type="button" onClick={() => { setEditing(note); setComposerOpen(true); }} aria-label={`Editar ${note.titulo}`}>Editar</button><button type="button" disabled={saving} onClick={() => void removeNote(note)} aria-label={`Excluir ${note.titulo}`}>×</button></header>
            <h3>{note.titulo}</h3>{note.lembreteEm && <time className="care-note-reminder" dateTime={note.lembreteEm}>{note.lembreteEnviadoEm ? "Lembrete enviado · " : "Lembrar · "}{new Date(note.lembreteEm).toLocaleString("pt-BR", {day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}</time>}{note.texto && <p>{note.texto}</p>}
            {(note.visitanteNome || note.eventoTitulo) && <nav aria-label="Vínculos do post-it">{note.visitanteNome && <Link href={`/painel/visitantes?visitante=${note.visitanteId}`}>Pessoa · {note.visitanteNome}</Link>}{note.eventoTitulo && <Link href={`/painel?view=eventos&evento=${note.eventoId}`}>Evento · {note.eventoTitulo}</Link>}</nav>}
            {note.checklist.length > 0 && <div className="care-note-checklist">{note.checklist.map((item) => <label className={item.concluido ? "done" : ""} key={item.id}><input type="checkbox" checked={item.concluido} onChange={() => void updateNote({ ...note, checklist: note.checklist.map((entry) => entry.id === item.id ? { ...entry, concluido: !entry.concluido } : entry) })} /><span>{item.texto}</span></label>)}</div>}
          </article>;
        })}
        {!loading && !notes.length && <div className="care-notes-empty"><span aria-hidden="true">▱</span><strong>Nenhum post-it ainda</strong><p>Crie uma lembrança livre ou, se desejar, relacione uma pessoa ou evento.</p></div>}
        {loading && <div className="care-notes-empty"><strong>Organizando suas anotações…</strong></div>}
      </div>
      {compact && notes.length > visibleNotes.length && <Link className="care-notes-more" href="/painel/visitantes?section=anotacoes">Ver todos os {notes.length} post-its em Visitantes →</Link>}
    </section>
  );
}

function PostItIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 3.5h14A1.5 1.5 0 0 1 20.5 5v9l-6.5 6.5H5A1.5 1.5 0 0 1 3.5 19V5A1.5 1.5 0 0 1 5 3.5Z" />
    <path d="M14 20.5v-5a1.5 1.5 0 0 1 1.5-1.5h5M8 8h8M8 11.5h5" />
  </svg>;
}

function localReminder(value: string) { const date = new Date(value); return new Date(date.getTime() - date.getTimezoneOffset()*60000).toISOString().slice(0,16); }
