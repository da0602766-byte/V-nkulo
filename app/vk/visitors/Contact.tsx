"use client";
import { useState } from "react";
import { Av, first } from "../face";
import { k } from "../k";
import { say } from "../say";
import Sheet from "../Sheet";
import { Btn, Chips, Ic } from "../ui";
import type { Pessoa } from "./data";
import { addDays, CHANNELS, dateText, type Store } from "./model";

const RESULTS = ["Conversamos", "Não atendeu", "Deixei recado", "Marcamos uma visita", "Quer participar de uma célula", "Pediu oração"];
const NEXT = [["", "Sem data"], ["1", "Amanhã"], ["3", "Em 3 dias"], ["7", "Em 1 semana"], ["15", "Em 15 dias"], ["outro", "Outra data"]] as const;

/** Registrar um contato em poucos toques. */
export default function ContactSheet({ store, person, onClose, onDone }: { store: Store; person: Pessoa; onClose: () => void; onDone: () => void }) {
  const [type, setType] = useState<string>("WHATSAPP"), [result, setResult] = useState(""), [note, setNote] = useState(""), [next, setNext] = useState<string>(""), [date, setDate] = useState("");
  const when = next === "outro" ? date : next ? addDays(Number(next)) : "";
  const save = async () => {
    if (!result.trim()) { say({ snd: "erro", i: "note", t: "Conte como foi o contato" }); return false; }
    await store.contact(person, { tipo: type, resultado: result.trim(), descricao: note.trim(), proximoContato: when });
    return () => { onDone(); say({ i: "check", snd: "ok", t: "Contato registrado", s: when ? `Voltar a falar com ${first(person.nome)} em ${dateText(when)}` : person.nome }); };
  };
  return <Sheet t="Registrar contato" onClose={onClose} foot={<Btn i="check" run={save}>Guardar contato</Btn>}>
    <div className={k("row card")}><Av p={{ nome: person.nome }} z={44} /><span className={k("g")}><b className={k("b")}>{person.nome}</b><span className={k("mute sm")} style={{ display: "block" }}>{person.telefone || person.email || "Sem contato na ficha"}</span></span></div>
    <div className={k("lab")} style={{ margin: "18px 0 8px" }}>Por onde</div>
    <div className={k("vchan")} role="radiogroup" aria-label="Canal do contato">{CHANNELS.map(([id, name, icon]) => <button key={id} type="button" role="radio" aria-checked={type === id} className={type === id ? k("on") : undefined} onClick={() => setType(id)}><Ic n={icon} />{name}</button>)}</div>
    <div className={k("lab")} style={{ margin: "18px 0 8px" }}>Como foi</div>
    <Chips label="Resultados comuns" c="edge" at={RESULTS.includes(result) ? result : ""} go={setResult} items={RESULTS.map((item) => ({ id: item, t: item }))} />
    <label className={k("field")} style={{ marginTop: 10 }}><span className={k("vh")}>Resultado do contato</span><input value={result} maxLength={160} onChange={(event) => setResult(event.target.value)} placeholder="Ou escreva com suas palavras" /></label>
    <label className={k("field")} style={{ marginTop: 14 }}><span>Anotações <span className={k("mute")}>(opcional)</span></span><textarea style={{ minHeight: 92 }} maxLength={1500} value={note} onChange={(event) => setNote(event.target.value)} placeholder="O que vale lembrar na próxima conversa" /></label>
    <div className={k("lab")} style={{ margin: "18px 0 8px" }}>Falar de novo</div>
    <Chips label="Próximo contato" c="edge" at={next} go={(value) => { setNext(value); if (value === "outro" && !date) setDate(addDays(2)); }} items={NEXT.map(([id, t]) => ({ id: id as string, t }))} />
    {next === "outro" && <label className={k("field")} style={{ marginTop: 10 }}><span>Data do próximo contato</span><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>}
    <p className={k("mute sm")} style={{ marginTop: 14 }}>{person.retorno ? `O retorno de ${dateText(person.retorno)} ${when ? "passa a ser a nova data" : "sai da ficha"}.` : "Fica no histórico da ficha."}</p>
  </Sheet>;
}
