"use client";
import { useState } from "react";
import { visitorBirthdayInYear } from "../../lib/visitor-birthday";
import { Av, first } from "../face";
import { k } from "../k";
import Sub from "./Sub";
import Sheet from "../Sheet";
import { Btn, Chips, Empty, Head, Ic, Opt, Tag } from "../ui";
import { today, type Pessoa } from "./data";
import { birthdaysIn, people, waLink, WISHES, wish, type Store } from "./model";

const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

/** Aniversários do mês, com a mensagem pronta para enviar. */
export default function Birthdays({ store, onBack, onOpen }: { store: Store; onBack: () => void; onOpen: (person: Pessoa) => void }) {
  const date = today(), [month, setMonth] = useState(Number(date.slice(5, 7))), [person, setPerson] = useState<Pessoa | null>(null), [text, setText] = useState(WISHES[0]);
  const list = birthdaysIn(store.people, month, date), link = person ? waLink(person.telefone, wish(text, person.nome)) : "";
  return <Sub title="Aniversários" back={onBack}><Head t="Aniversários" s={list.length ? `${people(list.length)} em ${MONTHS[month - 1].toLowerCase()}.` : "Uma mensagem no dia certo faz diferença."} /><div className={k("narrow")}>
    <Chips label="Mês" at={String(month)} go={(id) => setMonth(Number(id))} items={MONTHS.map((name, index) => ({ id: String(index + 1), t: name, n: birthdaysIn(store.people, index + 1, date).length || null }))} />
    {list.length ? <div className={k("vlist")}>{list.map((item) => { const day = visitorBirthdayInYear(item.nascimento!, date)!; return <div key={item.id} className={k("vcare")}><button type="button" className={k("item g")} aria-haspopup="dialog" onClick={() => onOpen(item)}><span className={k("date")}><span>{MONTHS[month - 1].slice(0, 3)}</span><b>{item.nascimento!.slice(8)}</b></span><span className={k("g")}><b className={k("b cut")}>{item.nome}</b><span className={k("mute sm")}>{day.days < 0 ? "Fez" : "Faz"} {day.age} {day.age === 1 ? "ano" : "anos"} · {day.label}{day.adjusted ? " (nasceu em 29/02)" : ""}</span></span>{day.days === 0 && <Tag c="v">Hoje</Tag>}</button>
      <button type="button" className={k("btn s sml")} onClick={() => { setText(WISHES[0]); setPerson(item); }} aria-label={`Dar parabéns a ${item.nome}`}><span className={k("lbl")}>Parabéns</span></button></div>; })}</div>
      : <Empty i="star" t={`Ninguém em ${MONTHS[month - 1].toLowerCase()}`} s="As datas de nascimento das fichas aparecem aqui sozinhas." />}
  </div>
    {person && <Sheet t={`Parabéns, ${first(person.nome)}`} onClose={() => setPerson(null)} foot={link ? <a className={k("btn")} href={link} target="_blank" rel="noopener noreferrer" onClick={() => setPerson(null)}><span className={k("lbl")}><Ic n="send" s={20} />Enviar pelo WhatsApp</span></a> : <Btn disabled>Sem telefone na ficha</Btn>}>
      <div className={k("row")} style={{ gap: 12, marginBottom: 14 }}><Av p={{ nome: person.nome }} z={44} /><span><b className={k("b")}>{person.nome}</b><span className={k("mute sm")} style={{ display: "block" }}>{visitorBirthdayInYear(person.nascimento!, date)?.label}</span></span></div>
      <div className={k("stack")} role="radiogroup" aria-label="Mensagem pronta" style={{ gap: 8 }}>{WISHES.map((item, index) => <Opt key={item} on={text === item} go={() => setText(item)} label={`Mensagem ${index + 1}`}><span className={k("g sm vclamp")}>{wish(item, person.nome)}</span></Opt>)}</div>
      <label className={k("field")} style={{ marginTop: 14 }}><span>Seu texto</span><textarea style={{ minHeight: 118 }} maxLength={900} value={text} onChange={(event) => setText(event.target.value)} /><small className={k("mute")}>{"{nome}"} vira {first(person.nome)} no envio.</small></label>
      <div className={k("vbub")} aria-label="Como vai chegar">{wish(text, person.nome) || "Escreva a mensagem"}</div></Sheet>}
  </Sub>;
}
