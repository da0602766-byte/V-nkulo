"use client";
import { useState, type CSSProperties } from "react";
import { k } from "../k";
import { sayError } from "../say";
import Sheet from "../Sheet";
import { Btn, Ic, Note, Tag, Tog } from "../ui";
import type { Book, Filters } from "./book";
import { NO_FILTERS } from "./book";
import { addDays, at6, dayName, hourMin, hx, keyOf, KINDS, minuteOf, openSlots, STATE_IDS, STATES, type Entry, type Person } from "./model";
import type { Option, Reminder, Store } from "./store";

export function FilterSheet({ value, people, leads, manage, onClose, onApply }: { value: Filters; people: Person[]; leads: boolean; manage: boolean; onClose: () => void; onApply: (value: Filters) => void }) {
  const [draft, setDraft] = useState(value), set = (change: Partial<Filters>) => setDraft((was) => ({ ...was, ...change }));
  const wrap: CSSProperties = { flexWrap: "wrap", margin: "8px 0 0", padding: 0 };
  return <Sheet pop t="Buscar e filtrar" onClose={onClose} foot={<><Btn c="s fix" onClick={() => onApply(NO_FILTERS)}>Limpar</Btn><Btn onClick={() => onApply({ ...draft, q: draft.q.trim() })}>Ver resultados</Btn></>}>
    <form onSubmit={(event) => { event.preventDefault(); onApply({ ...draft, q: draft.q.trim() }); }}><label className={k("search")}><Ic n="search" /><input type="search" maxLength={80} placeholder="Título, pessoa ou lugar" aria-label="Buscar no calendário" value={draft.q} onChange={(event) => set({ q: event.target.value })} /></label></form>
    {leads && people.length > 1 && <label className={k("field")} style={{ marginTop: 16 }}><span>Responsável</span><select value={draft.who || ""} onChange={(event) => set({ who: Number(event.target.value) })}><option value="">Todas as pessoas</option>{people.map((person) => <option key={person.id} value={person.id}>{person.nome}</option>)}</select></label>}
    <div className={k("lab")} style={{ marginTop: 16 }}>Situação das tarefas</div>
    <div className={k("chips")} style={wrap}><button type="button" className={k("chip", !draft.state && "on")} onClick={() => set({ state: "" })}>Todas</button>{STATE_IDS.map((id) => <button key={id} type="button" className={k("chip", draft.state === id && "on")} onClick={() => set({ state: id })}>{STATES[id]}</button>)}</div>
    {manage && <><div className={k("lab")} style={{ marginTop: 16 }}>Situação dos eventos</div><div className={k("chips")} style={wrap}>{([["", "Todos"], ["PUBLICADO", "Publicados"], ["RASCUNHO", "Rascunhos"], ["CANCELADO", "Cancelados"]] as const).map(([id, text]) => <button key={id} type="button" className={k("chip", draft.event === id && "on")} onClick={() => set({ event: id })}>{text}</button>)}</div></>}
    <div className={k("lab")} style={{ marginTop: 16 }}>Período</div>
    <div className={k("chips")} style={wrap}>{([["", "Tudo"], ["depois", "Próximos"], ["antes", "Anteriores"]] as const).map(([id, text]) => <button key={id} type="button" className={k("chip", draft.side === id && "on")} onClick={() => set({ side: id })}>{text}</button>)}</div>
    <Tog t="Só prioridade alta" on={draft.high} go={(high) => set({ high })} />
  </Sheet>;
}

const alarm = (item: Reminder, today: string) => {
  const start = Date.parse(item.inicio), at = start - item.minutos * 60000, day = keyOf(at);
  return `${day === today ? "Hoje" : day === addDays(today, 1) ? "Amanhã" : dayName(day)}, ${item.minutos === 1440 ? hx(minuteOf(at)) : hourMin(minuteOf(at))}`;
};
const KIND = { evento: "ev", escala: "es", pessoal: "co", tarefa: "ta" } as const;
export function Reminders({ store, book, onClose }: { store: Store; book: Book; onClose: () => void }) {
  const { reminders } = store, list = reminders.lista.filter((item) => Date.parse(item.inicio) > book.now);
  const prefer = (option: Option) => (on: boolean) => { store.prefer(option, on).catch(sayError); };
  return <Sheet pop t="Lembretes" onClose={onClose}>
    {list.length ? <div className={k("list")}>{list.map((item) => <div key={item.id} className={k("item ln2")}><span className={k("icn")} style={{ color: KINDS[KIND[item.id.split("-")[0] as keyof typeof KIND]].ink }}><Ic n="bell" s={19} /></span><span className={k("g")}><b className={k("b cut")}>{item.titulo}</b><span className={k("mute sm")}>{alarm(item, book.today)}</span></span>
      <button type="button" className={k("ib")} aria-label={`Tirar lembrete de ${item.titulo}`} onClick={() => { store.remind(item.id, 0).catch(sayError); }}><Ic n="x" s={17} /></button></div>)}</div>
      : <Note i="bell">Abra um compromisso e escolha quando quer ser lembrado.</Note>}
    <div className={k("card")} style={{ padding: "4px 16px", marginTop: 14 }}><Tog t="Resumo da manhã" s="Às 7h, o que você tem no dia" on={reminders.man} go={prefer("man")} /><Tog t="Avisar conflitos" s="Quando dois horários baterem" on={reminders.conf} go={prefer("conf")} /><Tog t="Avisar mudanças" s="Se um evento trocar de hora ou lugar" on={reminders.mud} go={prefer("mud")} /></div>
  </Sheet>;
}

/** Dois compromissos no mesmo horário: mostra saídas antes de gravar. `item` já vem com o horário pretendido. */
export function ClashSheet({ item, book, onClose, onPick, onKeep, onOther }: { item: Entry; book: Book; onClose: () => void; onPick: (minute: number) => void; onKeep: () => void; onOther: () => void }) {
  const others = book.all.filter((other) => other.id !== item.id && other.w === item.w && other.a0 && other.c !== "ev" && !other.day && !other.done && other.raw.status !== "INDISPONIVEL" && other.a0 < item.a1 && item.a0 < other.a1);
  const length = item.e - item.s, free = openSlots(item, item.d, item.s, length, book.all, book.now);
  return <Sheet t="Dois no mesmo horário" onClose={onClose} foot={<><Btn c="s" onClick={onKeep}>Manter os dois</Btn><Btn c="k" onClick={onOther}>Outro dia</Btn></>}>
    <div className={k("bts")}>{[item, ...others].map((entry) => <div key={entry.id} style={{ "--c": KINDS[entry.c].ink, "--a": `${at6(entry.s)}%`, "--w": `${at6(entry.e) - at6(entry.s)}%` } as CSSProperties}><b className={k("b")}>{entry.t}</b><span className={k("mute sm")}>{hx(entry.s)} às {hx(Math.min(1440, entry.e))}</span><i /></div>)}</div>
    <div className={k("lab")} style={{ margin: "18px 0 8px" }}>Mudar {item.t.toLowerCase()} para</div>
    <div className={k("stack")} style={{ gap: 8 }}>{free.length ? free.map((minute) => <button key={minute} type="button" className={k("opt")} style={{ minHeight: 54, padding: "8px 14px" }} onClick={() => onPick(minute)}><b className={k("b num g")}>{hx(minute)} às {hx(minute + length)}</b><Tag c="ok">Livre</Tag></button>) : <p className={k("mute")}>Não sobrou espaço neste dia.</p>}</div>
  </Sheet>;
}
