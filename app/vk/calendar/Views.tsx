"use client";
import type { CSSProperties } from "react";
import { k } from "../k";
import { Block, Btn, Empty, Ic, Swipe, Tag } from "../ui";
import type { Book } from "./book";
import { dragEntry } from "./drag";
import { addDays, at6, dateOf, dayName, DAYS, first, gapDays, hx, KINDS, lanes, lasts, monthGrid, MONTHS, month3, WEEK, weekOf, type Entry } from "./model";
import { Mini } from "./Ring";

/** O que as telas pedem para a página fazer. */
export type Acts = {
  open: (id: string) => void; fresh: (day: string, start?: number) => void; go: (day: string, node?: HTMLElement | null) => void;
  done: (item: Entry) => void; move: (item: Entry) => void; place: (item: Entry, day: string, minute: number) => void; solve: (item: Entry) => void; clear: () => void;
};
type Props = { day: string; book: Book; acts: Acts };
const canMove = (item: Entry) => item.edit && !item.day && !item.part;
const tint = (value: string) => ({ "--c": value }) as CSSProperties;

function Mark({ item, book }: { item: Entry; book: Book }) {
  if (book.clash(item).length) return <Tag c="warn">Conflito</Tag>;
  if (item.wait) return <Tag c="warn">{item.mine ? "Em análise" : "Aprovar"}</Tag>;
  if (item.off) return <Tag c="bad">Cancelado</Tag>;
  if (item.c === "ta") return item.done ? null : item.pr === 1 ? <Tag c="bad">Prioridade</Tag> : item.st === "BLOQUEADO" ? <Tag c="warn">Bloqueada</Tag> : null;
  if (item.goes === "s") return <Tag c="ok">Você vai</Tag>;
  if (item.c === "ev" && item.st === "RASCUNHO") return <Tag>Rascunho</Tag>;
  return item.c === "es" && item.st ? <Tag>{item.st}</Tag> : null;
}
export function Line({ item, book, acts }: { item: Entry; book: Book; acts: Acts }) {
  const mine = item.edit, task = item.c === "ta";
  return <Swipe c={`li${book.fresh === item.id ? " nova" : ""}`} r={task && mine ? { t: item.done ? "Reabrir" : "Concluir", i: "check", bg: "var(--ok)", go: () => acts.done(item) } : undefined} l={mine ? { t: "Remarcar", i: "swap", bg: "var(--solid)", ink: "var(--solid-ink)", go: () => acts.move(item) } : undefined}>
    <button type="button" className={k("cli", book.past(item) && "pas", (item.done || item.off) && "fei")} onClick={() => acts.open(item.id)}>
      <span className={k("num")}>{item.day ? <><b>Dia</b><span>inteiro</span></> : <><b>{hx(item.s)}</b><span>{hx(item.e)}</span></>}</span><i style={{ background: KINDS[item.c].ink }} />
      <span className={k("g")}><b className={k("b cut")}>{item.t}</b><span className={k("mute sm cut")}>{item.c === "fo" ? item.raw.calendario : KINDS[item.c].t}{item.l && ` · ${item.l}`}{item.w && item.w !== book.me && item.c !== "ev" && item.who ? ` · ${first(item.who)}` : ""}</span></span>
      {item.lb > 0 && <Ic n="bell" s={15} c="mute" />}<Mark item={item} book={book} /></button>
  </Swipe>;
}
/** A lista do dia mostra também os espaços livres de uma hora ou mais. */
export function DayList({ day, book, acts }: Props) {
  const list = book.day(day), rows: React.ReactNode[] = [];
  let from = day === book.today ? book.nowMin : 480;
  for (const item of list) {
    if (!item.day && item.s - from >= 60 && from >= 480 && from < 1260 && day >= book.today) {
      const start = from;
      rows.push(<button key={`v${start}`} type="button" className={k("vao")} onClick={() => acts.fresh(day, Math.ceil(start / 30) * 30)}><Ic n="plus" s={15} /><span>Livre por {lasts(item.s - Math.ceil(start / 5) * 5)}</span></button>);
    }
    rows.push(<Line key={item.id} item={item} book={book} acts={acts} />);
    if (!item.day) from = Math.max(from, item.e);
  }
  return <div className={k("list cls")}>{rows.length ? rows : <Empty i="cal" t="Dia livre" s={day >= book.today ? "Toque no anel ou marque algo." : "Nada foi registrado neste dia."} />}</div>;
}
export function ClashCard({ day, book, acts }: Props) {
  const item = book.whole(day).find((entry) => entry.w === book.me && !book.past(entry) && entry.edit && book.clash(entry).length);
  if (!item) return null;
  const others = book.clash(item), chosen = others.find((other) => other.c === "ta" && other.edit) || item;
  return <button type="button" className={k("cfl")} onClick={() => acts.solve(chosen)}><Ic n="alert" s={20} /><span className={k("g")}><b>Dois compromissos no mesmo horário</b><span>{item.t} e {others[0].t.toLowerCase()}</span></span><span className={k("rz")}>Resolver</span></button>;
}
export function Pending({ items, book, acts }: { items: Entry[]; book: Book; acts: Acts }) {
  if (!items.length) return null;
  return <Block t="Sem data" link={<span className={k("mute sm")}>{items.length} {items.length > 1 ? "pendências" : "pendência"}</span>}><div className={k("pnd")}>{items.map((item) =>
    <div key={item.id} className={k("pdc")} style={tint(item.pr === 1 ? "var(--bad)" : "var(--k4)")} onPointerDown={item.edit ? (event) => dragEntry(event, item, true, (day, minute) => acts.place(item, day, minute)) : undefined}>
      <button type="button" className={k("g")} onClick={() => acts.open(item.id)}><b className={k("b")}>{item.t}</b><span className={k("mute sm")}>{item.st === "BLOQUEADO" ? `Bloqueada: ${item.why.toLowerCase()}` : item.due ? `Até ${Number(item.due.slice(8))} de ${month3(item.due)}` : item.w !== book.me && item.who ? first(item.who) : item.done ? "Concluída" : "Quando der"}</span></button>
      {item.edit && <button type="button" className={k("link")} onClick={() => acts.move(item)}><Ic n="cal" s={17} />Agendar</button>}</div>)}</div></Block>;
}
export function Strip({ day, book, acts }: Props) {
  return <>{weekOf(day).map((key) => <button key={key} type="button" className={k(key === day && "on", key === book.today && "hj")} aria-pressed={key === day} aria-label={`${dayName(key)}, ${book.day(key).length} itens`} onClick={() => acts.go(key)}>
    <span>{DAYS[dateOf(key).getDay()]}</span><span className={k("mnw")}><Mini day={key} book={book} /><b className={k("num")}>{Number(key.slice(8))}</b></span></button>)}</>;
}
export function Month({ day, book, acts, wide }: Props & { wide: boolean }) {
  return <><div className={k("mesh")} aria-hidden="true">{DAYS.map((name) => <span key={name}>{name}</span>)}</div>
    <div className={k("mes")}>{monthGrid(day).map((key, index) => {
      const list = book.day(key), clash = list.some((item) => book.clash(item).length);
      return <button key={key} type="button" data-d={key} className={k(key.slice(0, 7) !== day.slice(0, 7) && "fora", key === book.today && "hj", key === day && "on")} style={{ "--i": index } as CSSProperties} aria-label={`${dayName(key)}, ${list.length} itens${clash ? ", com conflito" : ""}`} onClick={(event) => acts.go(key, event.currentTarget)}>
        <span className={k("mnw")}><Mini day={key} book={book} /><b className={k("num")}>{Number(key.slice(8))}</b>{clash && <i className={k("cf")} />}</span>
        {wide && <span className={k("mtx")}>{list.slice(0, 2).map((item) => <span key={item.id} style={tint(KINDS[item.c].ink)}>{!item.day && `${hx(item.s)} `}{item.t}</span>)}{list.length > 2 && <span className={k("mais2")}>mais {list.length - 2}</span>}</span>}</button>;
    })}</div></>;
}
export function Week({ day, book, acts }: Props) {
  return <><div className={k("smn")}><div className={k("smh num")} aria-hidden="true"><span>6h</span><span>12h</span><span>18h</span><span>24h</span></div>
    {weekOf(day).map((key) => { const rows = lanes(book.day(key)); return <div key={key} className={k("sln", key === book.today && "hj", key === day && "on")}>
      <button type="button" className={k("smd")} aria-label={dayName(key)} onClick={() => acts.go(key)}><span>{DAYS[dateOf(key).getDay()]}</span><b className={k("num")}>{Number(key.slice(8))}</b></button>
      <div className={k("smt")} data-d={key} style={{ "--n": Math.max(1, ...rows.map((row) => row.n)) } as CSSProperties}>{rows.map(({ i, l, n }) => <button key={i.id} type="button" className={k("blk", book.past(i) && "pas", (i.done || i.off) && "fei", book.clash(i).length > 0 && "cf", canMove(i) && "mv")}
        style={{ left: `${Math.min(97, at6(i.s))}%`, width: `calc(${Math.max(at6(i.e) - at6(i.s), 2.4)}% - 2px)`, top: `calc(${l / n * 100}% + 1px)`, height: `calc(${100 / n}% - 2px)`, "--c": KINDS[i.c].ink } as CSSProperties} aria-label={`${i.t}, ${i.day ? "dia inteiro" : `${hx(i.s)} às ${hx(i.e)}`}`}
        onPointerDown={canMove(i) ? (event) => dragEntry(event, i, false, (to, minute) => acts.place(i, to, minute)) : undefined} onClick={() => acts.open(i.id)}><span>{i.t}</span></button>)}
        {key === book.today && book.nowMin >= 360 && <i className={k("ag2")} style={{ left: `${at6(book.nowMin)}%` }} />}</div></div>; })}</div>
    <p className={k("mute sm")} style={{ marginTop: 10 }}>Arraste seus compromissos e tarefas para mudar o dia ou o horário.</p></>;
}
const heading = (day: string, today: string) => day === today ? "Hoje" : day === addDays(today, 1) ? "Amanhã" : WEEK[dateOf(day).getDay()];
/** Próximos vinte dias, ou tudo o que a busca encontrou. */
export function AllList({ day, book, acts, items, back }: Props & { items: Entry[] | null; back: boolean }) {
  const days = new Map<string, Entry[]>();
  if (items) for (const item of items) { if (item.d) days.set(item.d, [...(days.get(item.d) || []), item]); }
  else for (let index = 0; index <= 20; index++) { const key = addDays(day, index), list = book.day(key); if (list.length) days.set(key, list); }
  const keys = [...days.keys()].sort();
  if (back) keys.reverse();
  const year = book.today.slice(0, 4);
  return keys.length ? <>{keys.map((key) => <div key={key} className={k("ldg")}><button type="button" className={k("ldh")} onClick={() => acts.go(key)}><b className={k("d")}>{heading(key, book.today)}</b><span className={k("mute sm")}>{Number(key.slice(8))} de {month3(key)}{key.slice(0, 4) !== year && ` de ${key.slice(0, 4)}`}</span></button>
    <div className={k("list")}>{days.get(key)!.sort((a, b) => a.s - b.s).map((item) => <Line key={item.id} item={item} book={book} acts={acts} />)}</div></div>)}</>
    : <Empty i="search" t="Nada encontrado" s="Tente outra palavra ou limpe os filtros."><Btn c="s" onClick={acts.clear}>Limpar filtros</Btn></Empty>;
}
export function titleOf(view: number, day: string, today: string, searching: boolean) {
  const date = dateOf(day), week = weekOf(day), last = week[6];
  if (view === 0) return `${WEEK[date.getDay()]}, ${date.getDate()}`;
  if (view === 1) return `${Number(week[0].slice(8))}${week[0].slice(5, 7) !== last.slice(5, 7) ? ` ${month3(week[0])}` : ""} a ${Number(last.slice(8))} ${month3(last)}`;
  if (view === 2) return `${MONTHS[date.getMonth()]}${day.slice(0, 4) !== today.slice(0, 4) ? ` ${day.slice(0, 4)}` : ""}`;
  return searching ? "Resultados" : "Próximos dias";
}
export const farFrom = (day: string, today: string) => Math.abs(gapDays(today, day));
