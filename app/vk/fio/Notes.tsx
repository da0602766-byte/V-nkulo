"use client";
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { ask, isAbort } from "../api";
import { k } from "../k";
import { buzz } from "../nav";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { moment } from "../time";
import { Block, Btn, Chips, Empty, Hold, Ic, Wait } from "../ui";

type Check = { id: string; texto: string; concluido: boolean };
type StickyNote = { id: string; titulo: string; texto: string; cor: Color; visitanteId: number | null; visitanteNome: string; eventoId: number | null; eventoTitulo: string; checklist: Check[]; lembreteEm?: string | null; lembreteEnviadoEm?: string | null };
type Options = { eventos: { id: number; titulo: string }[]; visitantes: { id: number; nome_completo: string }[] };
const COLORS = { amarelo: ["#FFE58A", "#4A3800", "amarela"], rosa: ["#FFC9DD", "#5E1236", "rosa"], azul: ["#BFE3FF", "#0A3A5E", "azul"], verde: ["#C4F0CF", "#0E4524", "verde"] } as const;
type Color = keyof typeof COLORS;
const paint = (color: Color) => ({ "--pb": (COLORS[color] || COLORS.amarelo)[0], "--pk": (COLORS[color] || COLORS.amarelo)[1] }) as CSSProperties;
const at = (days: number, hour: number) => { const date = new Date(); date.setDate(date.getDate() + days); date.setHours(hour, 0, 0, 0); return date; };
const local = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const reminderText = (value: string) => { const date = moment(value), days = Math.round((new Date(date).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000), hour = date.getMinutes() ? date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : `${date.getHours()}h`; return `${days === 0 ? "Hoje" : days === 1 ? "Amanhã" : date.toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(".", "")}, ${hour}`; };

/** Post-its: anotações que só a própria pessoa vê, com lista e lembrete. */
export default function Notes({ openSignal, full = false }: { openSignal: number; full?: boolean }) {
  const [notes, setNotes] = useState<StickyNote[] | null>(null);
  const [options, setOptions] = useState<Options>({ eventos: [], visitantes: [] });
  const [error, setError] = useState("");
  const [all, setAll] = useState(false);
  const [editing, setEditing] = useState<StickyNote | "novo" | null>(null);
  const [seen, setSeen] = useState(openSignal);
  // O botão Criar pede um post-it novo de qualquer tela.
  if (seen !== openSignal) { setSeen(openSignal); setAll(false); setEditing("novo"); }

  const load = useCallback((signal?: AbortSignal) => ask<{ anotacoes?: StickyNote[] } & Partial<Options>>("/api/pilot/anotacoes", { signal, fallback: "Seus post-its não abriram agora." })
    .then((data) => { setNotes(data.anotacoes || []); setOptions({ eventos: data.eventos || [], visitantes: data.visitantes || [] }); setError(""); }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); }), []);
  useEffect(() => { const controller = new AbortController(); const timer = window.setTimeout(() => void load(controller.signal), 0); return () => { window.clearTimeout(timer); controller.abort(); }; }, [load]);
  // Um lembrete aponta para o post-it dele.
  useEffect(() => { const id = new URLSearchParams(window.location.search).get("anotacao"), note = id && notes?.find((item) => item.id === id); if (!note) return; const timer = window.setTimeout(() => setEditing(note), 0); return () => window.clearTimeout(timer); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(notes)]);

  async function check(note: StickyNote, id: string) {
    const next = { ...note, checklist: note.checklist.map((item) => item.id === id ? { ...item, concluido: !item.concluido } : item) };
    setNotes((current) => (current || []).map((item) => item.id === note.id ? next : item));
    snd(next.checklist.find((item) => item.id === id)?.concluido ? "ok" : "toque"); buzz(8);
    try { await ask("/api/pilot/anotacoes", { method: "PATCH", body: next, fallback: "Não foi possível guardar a marcação." }); } catch (cause) { sayError(cause); void load(); }
  }
  async function remove(note: StickyNote) {
    try {
      await ask(`/api/pilot/anotacoes?id=${encodeURIComponent(note.id)}`, { method: "DELETE", fallback: "Não foi possível excluir o post-it." });
      setNotes((current) => (current || []).filter((item) => item.id !== note.id)); setEditing(null);
      say({ i: "trash", t: "Post-it excluído", l: "Desfazer", f: () => { void ask<{ anotacao: StickyNote }>("/api/pilot/anotacoes", { body: { ...note, id: undefined } }).then((data) => setNotes((current) => [data.anotacao, ...(current || [])])).catch(sayError); } });
    } catch (cause) { sayError(cause); }
  }
  const card = (note: StickyNote) => {
    const done = note.checklist.filter((item) => item.concluido).length;
    return <article key={note.id} id={`care-note-${note.id}`} className={k("pi")} style={paint(note.cor)}>
      <button type="button" className={k("pio")} onClick={() => { setAll(false); setEditing(note); }} aria-label={`Abrir o post-it ${note.titulo}`}><b className={k("d")}>{note.titulo}</b>{note.texto && <span className={k("pix")}>{note.texto}</span>}</button>
      {note.checklist.length > 0 && <div className={k("pic2")}>{note.checklist.slice(0, all ? 16 : 2).map((item) => <button key={item.id} type="button" role="checkbox" aria-checked={item.concluido} className={k(item.concluido && "on")} onClick={() => void check(note, item.id)}><i><Ic n="check" s={12} /></i><span className={k("cut")}>{item.texto}</span></button>)}</div>}
      <span className={k("pif xs")}>{note.lembreteEm ? <><Ic n="bell" s={13} />{note.lembreteEnviadoEm ? "Lembrete enviado" : reminderText(note.lembreteEm)}</> : note.checklist.length ? `${done} de ${note.checklist.length}` : note.visitanteNome || note.eventoTitulo || "Só você vê"}</span></article>;
  };
  const editor = editing && <Editor key={editing === "novo" ? "novo" : editing.id} note={editing === "novo" ? null : editing} options={options} onClose={() => setEditing(null)} onRemove={remove}
    onSaved={(note, isNew) => { setNotes((current) => isNew ? [note, ...(current || [])] : (current || []).map((item) => item.id === note.id ? note : item)); setEditing(null); say({ i: "note", t: isNew ? "Post-it guardado" : "Post-it atualizado", s: note.lembreteEm ? `Lembrete: ${reminderText(note.lembreteEm)}` : "Só você vê" }); }} />;
  if (full) return <>{error && !notes ? <Empty i="alert" t="Seus post-its não abriram" s={error}><Btn c="s sml" onClick={() => void load()}>Tentar de novo</Btn></Empty> : !notes ? <Wait label="Buscando seus post-its" rows={3} />
    : <><div className={k("pis all")}>{notes.map(card)}<button type="button" className={k("pin2")} aria-label="Novo post-it" onClick={() => setEditing("novo")}><Ic n="plus" s={24} /></button></div>{!notes.length && <p className={k("mute")} style={{ marginTop: 14 }}>Ligue uma anotação a um visitante e receba um lembrete na hora certa.</p>}</>}{editor}</>;
  return <Block t="Seus post-its" link={notes && notes.length > 0 && <button type="button" className={k("link")} onClick={() => setAll(true)}>Ver todos</button>}>
    {error && !notes ? <p className={k("mute sm")}>{error} <button type="button" className={k("link")} onClick={() => void load()}>Tentar de novo</button></p> : !notes ? <Wait label="Buscando seus post-its" rows={1} />
      : <div className={k("pis")}>{notes.slice(0, 3).map(card)}<button type="button" className={k("pin2")} aria-label="Novo post-it" onClick={() => setEditing("novo")}><Ic n="plus" s={24} /></button></div>}
    {all && notes && <Sheet pop t="Seus post-its" onClose={() => setAll(false)} foot={<Btn i="plus" onClick={() => { setAll(false); setEditing("novo"); }}>Novo post-it</Btn>}>
      <p className={k("mute sm row")} style={{ gap: 6, marginBottom: 12 }}><Ic n="lock" s={15} />Só você vê estas anotações</p>{notes.length ? <div className={k("pis all")}>{notes.map(card)}</div> : <Empty i="note" t="Nenhum post-it" s="Crie lembretes rápidos do seu dia." />}</Sheet>}
    {editing && <Editor key={editing === "novo" ? "novo" : editing.id} note={editing === "novo" ? null : editing} options={options} onClose={() => setEditing(null)} onRemove={remove}
      onSaved={(note, isNew) => { setNotes((current) => isNew ? [note, ...(current || [])] : (current || []).map((item) => item.id === note.id ? note : item)); setEditing(null); say({ i: "note", t: isNew ? "Post-it guardado" : "Post-it atualizado", s: note.lembreteEm ? `Lembrete: ${reminderText(note.lembreteEm)}` : "Só você vê" }); }} />}
  </Block>;
}

function Editor({ note, options, onClose, onSaved, onRemove }: { note: StickyNote | null; options: Options; onClose: () => void; onSaved: (note: StickyNote, isNew: boolean) => void; onRemove: (note: StickyNote) => void }) {
  const [titulo, setTitulo] = useState(note?.titulo || ""), [texto, setTexto] = useState(note?.texto || ""), [cor, setCor] = useState<Color>(note?.cor || "amarelo");
  const [checks, setChecks] = useState<Check[]>(note?.checklist || []);
  const [when, setWhen] = useState(note?.lembreteEm ? local(moment(note.lembreteEm)) : "");
  const [custom, setCustom] = useState(false);
  const [visitor, setVisitor] = useState(note?.visitanteId || 0), [event, setEvent] = useState(note?.eventoId || 0);
  const [more, setMore] = useState(false);
  const today = new Date().getDay(), presets: [string, string][] = [["", "Sem lembrete"], ...(new Date().getHours() < 18 ? [[local(at(0, 18)), "Hoje, 18h"] as [string, string]] : []), [local(at(1, 9)), "Amanhã, 9h"], [local(at((7 - today) % 7 || 7, 8)), "Domingo, 8h"]];
  const preset = !custom && presets.some(([value]) => value === when), addCheck = () => setChecks((current) => current.length < 16 ? [...current, { id: `item-${Date.now()}-${current.length}`, texto: "", concluido: false }] : current);
  const near = { visitors: options.visitantes.filter((item, index) => index < 3 || item.id === visitor), events: options.eventos.filter((item, index) => index < 3 || item.id === event) };
  const save = async () => {
    if (!titulo.trim() && !texto.trim() && !checks.some((item) => item.texto.trim())) { say({ snd: "erro", i: "note", t: "Escreva alguma coisa primeiro" }); return false; }
    const body = { id: note?.id, titulo: titulo.trim() || texto.trim().slice(0, 40) || "Sem título", texto: texto.trim(), cor, checklist: checks.filter((item) => item.texto.trim()), lembreteEm: when ? new Date(when).toISOString() : null,
      visitanteId: visitor || null, visitanteNome: options.visitantes.find((item) => item.id === visitor)?.nome_completo || (visitor ? note?.visitanteNome : "") || "", eventoId: event || null, eventoTitulo: options.eventos.find((item) => item.id === event)?.titulo || (event ? note?.eventoTitulo : "") || "" };
    const data = await ask<{ anotacao: StickyNote }>("/api/pilot/anotacoes", { method: note ? "PATCH" : "POST", body, fallback: "Não foi possível guardar o post-it." });
    return () => onSaved(data.anotacao, !note);
  };
  return <Sheet t={note ? "Editar post-it" : "Novo post-it"} onClose={onClose} foot={<>{note && <Hold c="bad fix" i="trash" onDone={() => onRemove(note)}>Segure</Hold>}<Btn i="check" run={save}>Guardar</Btn></>}>
    <div className={k("pie")} style={paint(cor)}>
      <input className={k("d")} maxLength={100} placeholder="Título" aria-label="Título" value={titulo} onChange={(input) => setTitulo(input.target.value)} />
      <textarea maxLength={1200} placeholder="Escreva aqui" aria-label="Anotação" value={texto} onChange={(input) => setTexto(input.target.value)} />
      {checks.map((item, index) => <div key={item.id} className={k("pik row")}><input value={item.texto} maxLength={180} autoFocus={!item.texto && index === checks.length - 1} placeholder="Item da lista" aria-label={`Item ${index + 1}`} onChange={(input) => setChecks((current) => current.map((entry) => entry.id === item.id ? { ...entry, texto: input.target.value } : entry))} onKeyDown={(key) => { if (key.key === "Enter") { key.preventDefault(); addCheck(); } }} /><button type="button" className={k("ib")} onClick={() => setChecks((current) => current.filter((entry) => entry.id !== item.id))} aria-label={`Remover item ${index + 1}`}><Ic n="x" s={16} /></button></div>)}
      <button type="button" className={k("link")} style={{ color: "inherit" }} onClick={addCheck}><Ic n="plus" s={17} />Item de lista</button></div>
    <div className={k("row")} style={{ gap: 12, margin: "16px 0" }} role="group" aria-label="Cor">{(Object.keys(COLORS) as Color[]).map((color) => <button key={color} type="button" className={k("cr", cor === color && "on")} style={{ "--k": COLORS[color][0] } as CSSProperties} aria-pressed={cor === color} aria-label={`Cor ${COLORS[color][2]}`} onClick={() => setCor(color)} />)}</div>
    <div className={k("lab")}>Lembrete</div>
    <Chips label="Lembrete" c="edge" at={preset ? when : "outro"} go={(value) => { if (value === "outro") { setCustom(true); if (!when) setWhen(local(at(1, 9))); } else { setCustom(false); setWhen(value); } }} items={[...presets.map(([id, t]) => ({ id, t })), { id: "outro", t: "Outro horário" }]} />
    {!preset && <label className={k("field")} style={{ marginTop: 10 }}><span>Quando lembrar</span><input type="datetime-local" value={when} min={local(new Date())} onChange={(input) => setWhen(input.target.value)} /></label>}
    {when && <p className={k("mute sm")} style={{ marginTop: 8 }}>O aviso é só seu e pode levar alguns minutos.</p>}
    <div className={k("lab")} style={{ marginTop: 16 }}>Vincular a</div>
    <div className={k("chips edge")} role="group" aria-label="Vincular a"><button type="button" className={k("chip", !visitor && !event && "on")} aria-pressed={!visitor && !event} onClick={() => { setVisitor(0); setEvent(0); }}>Nada</button>
      {near.visitors.map((item) => <button key={`v${item.id}`} type="button" className={k("chip", visitor === item.id && "on")} aria-pressed={visitor === item.id} onClick={() => setVisitor(visitor === item.id ? 0 : item.id)}>{item.nome_completo.split(" ")[0]}, visitante</button>)}
      {near.events.map((item) => <button key={`e${item.id}`} type="button" className={k("chip", event === item.id && "on")} aria-pressed={event === item.id} onClick={() => setEvent(event === item.id ? 0 : item.id)}>{item.titulo}</button>)}
      {(options.visitantes.length > 3 || options.eventos.length > 3) && <button type="button" className={k("chip", more && "on")} aria-expanded={more} onClick={() => setMore(!more)}>Escolher outro</button>}</div>
    {more && <div className={k("stack")} style={{ marginTop: 10 }}>
      {options.visitantes.length > 3 && <label className={k("field")}><span>Visitante</span><select value={visitor || ""} onChange={(input) => setVisitor(Number(input.target.value) || 0)}><option value="">Nenhum</option>{options.visitantes.map((item) => <option key={item.id} value={item.id}>{item.nome_completo}</option>)}</select></label>}
      {options.eventos.length > 3 && <label className={k("field")}><span>Evento</span><select value={event || ""} onChange={(input) => setEvent(Number(input.target.value) || 0)}><option value="">Nenhum</option>{options.eventos.map((item) => <option key={item.id} value={item.id}>{item.titulo}</option>)}</select></label>}</div>}
    {note && (note.visitanteId || note.eventoId) && <nav className={k("plk")} aria-label="Abrir o vínculo">{note.visitanteId && <a className={k("btn s sml")} href={`/painel/visitantes?visitante=${note.visitanteId}`}><span className={k("lbl")}><Ic n="sprout" s={18} />{note.visitanteNome || "Abrir visitante"}</span></a>}{note.eventoId && <a className={k("btn s sml")} href={`/painel?view=eventos&evento=${note.eventoId}`}><span className={k("lbl")}><Ic n="cal" s={18} />{note.eventoTitulo || "Abrir evento"}</span></a>}</nav>}
  </Sheet>;
}
