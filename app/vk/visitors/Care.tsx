"use client";
import { useEffect, useMemo, useState } from "react";
import { buildVisitorNotices, noticeGroups, relevantVisitorNotes, type VisitorCareNote } from "../../lib/visitor-notices";
import { Av } from "../face";
import { k } from "../k";
import Sub from "./Sub";
import { say, sayError } from "../say";
import { moment } from "../time";
import { Block, Btn, Chips, Empty, Head, Ic, Item, Note, Tag } from "../ui";
import { api, today, type Pessoa } from "./data";
import { caretaker, inCut, newThisWeek, people as total, plain, waLink, type Store } from "./model";
import { talkLater } from "./Record";

type Group = "todos" | typeof noticeGroups[number]["id"] | "notas";
const TONE: Record<string, string> = { atrasado: "bad", hoje: "warn", proximos: "v" };
export const careCount = (store: Store) => buildVisitorNotices(store.people, store.categories, today(), store.can.history).filter((item) => item.priority < 2).length;

/** Cuidado: a fila de quem precisa de atenção, em ordem de urgência, e por quê. */
export default function Care({ store, onBack, onOpen, onContact, onNote }: { store: Store; onBack: () => void; onOpen: (person: Pessoa) => void; onContact: (person: Pessoa) => void; onNote: (id: string) => void }) {
  const [group, setGroup] = useState<Group>("todos"), [term, setTerm] = useState(""), [limit, setLimit] = useState(30), [notes, setNotes] = useState<VisitorCareNote[]>([]), [failed, setFailed] = useState(false), [turn, setTurn] = useState(0);
  const date = today(), { people, categories, can } = store;
  const notices = useMemo(() => buildVisitorNotices(people, categories, date, can.history), [people, categories, date, can.history]);
  useEffect(() => {
    if (!can.notes) return;
    let on = true;
    api<{ anotacoes: VisitorCareNote[] }>("/api/pilot/anotacoes").then((result) => { if (on) { setNotes(result.anotacoes || []); setFailed(false); } }).catch(() => { if (on) setFailed(true); });
    return () => { on = false; };
  }, [can.notes, turn]);
  const active = people.filter((person) => !person.arquivado), mine = can.notes ? relevantVisitorNotes(notes, people, date) : [], query = plain(term.trim());
  const shown = notices.filter((item) => (group === "todos" || item.reasons.some((reason) => reason.group === group)) && (!query || plain([item.person.nome, item.person.categoria, item.person.responsavel, ...item.reasons.map((reason) => reason.text)].join(" ")).includes(query)));
  const shownNotes = group === "todos" || group === "notas" ? mine.filter((note) => !query || plain(`${note.titulo} ${note.visitanteNome}`).includes(query)) : [];
  const load = Object.entries(active.reduce<Record<string, number>>((all, person) => { const name = caretaker(person, categories) || "Ninguém ainda"; all[name] = (all[name] || 0) + 1; return all; }, {})).sort((a, b) => b[1] - a[1]), most = load[0]?.[1] || 1;
  const gaps: [string, number][] = [["Sem telefone", active.filter((person) => !person.telefone).length], ["Sem nascimento", active.filter((person) => !person.nascimento).length], ["Sem categoria", active.filter((person) => !person.categoria).length], ["Sem célula", active.filter((person) => !person.celula).length]];
  const waiting = active.filter((person) => inCut(person, "pendencias", date) || !person.ultimo || inCut(person, "sem15", date));
  const save = async () => { try { const rows = await store.exportFile(store.kind === "personal" ? "xlsx" : "csv", waiting.map((person) => person.id)); say({ i: "dl", snd: "ok", t: "Planilha pronta", s: `${total(rows)} com pendência` }); } catch (error) { sayError(error); return false; } };
  const facts: [string, number][] = [["Ativos", active.length], ["Nesta semana", active.filter((person) => newThisWeek(person, date)).length], ["Acompanhando", active.filter((person) => person.status === "Em acompanhamento").length], ["Há 15 dias sem contato", active.filter((person) => inCut(person, "sem15", date)).length]];
  return <Sub title="Cuidado" back={onBack}><Head t="Cuidado" s="Quem precisa de uma palavra, começando pelo mais urgente." /><div className={k("cols")}><div>
    <div className={k("stats")}>{facts.map(([name, value]) => <div key={name}><b className={k("num")}>{value}</b><span>{name}</span></div>)}</div>
    <label className={k("search")}><Ic n="search" /><input type="search" value={term} maxLength={80} placeholder="Pessoa, responsável ou motivo" aria-label="Buscar na fila de cuidado" onChange={(event) => { setTerm(event.target.value); setLimit(30); }} /></label>
    <Chips<Group> label="Motivos" at={group} go={(next) => { setGroup(next); setLimit(30); }} items={[{ id: "todos", t: "Todos", n: notices.length + mine.length }, ...noticeGroups.map((item) => ({ id: item.id as Group, t: item.label, n: notices.filter((notice) => notice.reasons.some((reason) => reason.group === item.id)).length })), ...(can.notes ? [{ id: "notas" as Group, t: "Post-its", n: mine.length }] : [])]} />
    {!can.history && <Note i="lock">Os retornos combinados aparecem só para quem pode ver o histórico de contatos.</Note>}
    {failed && <p className={k("mute sm")}>Seus post-its não abriram agora. <button type="button" className={k("link")} onClick={() => setTurn(turn + 1)}>Tentar de novo</button></p>}
    <div className={k("vlist")}>{shownNotes.map((note) => <Item key={note.id} i="note" ic="v" t={note.titulo} s={[note.visitanteNome, `${note.checklist.filter((item) => !item.concluido).length} por fazer`, note.lembreteEm ? moment(note.lembreteEm).toLocaleString("pt-BR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""].filter(Boolean).join(" · ")} onClick={() => onNote(note.id)} />)}
      {group !== "notas" && shown.slice(0, limit).map((notice) => { const person = people.find((item) => item.id === notice.person.id)!, link = waLink(person.telefone), later = (reason: { group: string }) => reason.group === "cadastro" || reason.group === "integracao";
        // Dado que falta na ficha só aparece aqui quando não há nada mais urgente.
        const reasons = notice.reasons.filter((reason) => group === "todos" ? !later(reason) || notice.reasons.every(later) : reason.group === group); return <div key={person.id} className={k("vcare")}>
        <button type="button" className={k("item g")} aria-haspopup="dialog" onClick={() => onOpen(person)}><Av p={{ nome: person.nome }} z={44} /><span className={k("g")}><b className={k("b")}>{person.nome}</b>{person.proximaAcao && <span className={k("sm")}>{person.proximaAcao}</span>}<span className={k("vwhy")}>{reasons.slice(0, 3).map((reason) => <Tag key={reason.text} c={TONE[reason.group] || ""}>{reason.text}</Tag>)}{reasons.length > 3 && <Tag>+{reasons.length - 3}</Tag>}</span></span></button>
        {link ? <a className={k("ntb y")} href={link} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp de ${person.nome}`} onClick={() => { if (can.contact) talkLater(person, () => onContact(person)); }}><Ic n="chat" s={18} /></a> : can.contact && <button type="button" className={k("ntb")} aria-label={`Registrar contato com ${person.nome}`} onClick={() => onContact(person)}><Ic n="note" s={18} /></button>}</div>; })}</div>
    {group !== "notas" && shown.length > limit && <Btn c="s w" onClick={() => setLimit(limit + 30)}>Ver mais {total(shown.length - limit)}</Btn>}
    {!shownNotes.length && (group === "notas" || !shown.length) && <Empty i="check" t={query ? "Nada com essa busca" : "Tudo em dia"} s={query ? "Tente outro nome ou motivo." : "Ninguém esperando por aqui."} />}
  </div><aside><Block t="Quem está cuidando">{load.length ? <div className={k("vb")}>{load.slice(0, 8).map(([name, value]) => <div key={name}><span className={k("row between sm")}><span>{name}</span><b className={k("num")}>{value}</b></span><div className={k("bar")}><i style={{ width: `${value / most * 100}%` }} /></div></div>)}</div> : <p className={k("mute sm")}>Sem fichas ativas.</p>}</Block>
    <Block t="Fichas para completar"><dl className={k("kv")}>{gaps.map(([name, value]) => <div key={name}><dt>{name}</dt><dd className={k("num")}>{value}</dd></div>)}</dl></Block>
    <Btn c="s w" i="dl" disabled={!waiting.length} run={async () => { await save(); }}>Baixar pendências</Btn></aside></div></Sub>;
}
