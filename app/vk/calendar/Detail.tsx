"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { parkingOpen } from "../../lib/event-parking";
import { Av } from "../face";
import { k } from "../k";
import { buzz } from "../nav";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { Btn, Empty, Hold, Ic, Item, Seg, Tag } from "../ui";
import type { Book } from "./book";
import { CATEGORIES, dayName, hasParking, hx, keyOf, KINDS, LEADS, minuteOf, norm, span, STATE_IDS, STATES, type Entry, type TaskState } from "./model";
import type { Store } from "./store";

export type Can = { manage: boolean; answer: boolean; park: boolean; schedules: boolean };
type Acts = {
  close: () => void; edit: (item: Entry) => void; move: (item: Entry) => void; done: (item: Entry) => void; remove: (item: Entry) => void; solve: (item: Entry) => void; share: (item: Entry) => void; menu: (item: Entry) => void;
  approve: (item: Entry) => Promise<() => void>; refuse: (item: Entry) => void; publish: (item: Entry) => void; park: (item: Entry) => void; schedule: (item: Entry) => void;
};
const moment = (value: string) => { const time = Date.parse(value); return `${dayName(keyOf(time))}, ${hx(minuteOf(time))}`; };

export default function Detail({ item, book, store, can, acts }: { item: Entry; book: Book; store: Store; can: Can; acts: Acts }) {
  const clash = book.clash(item), past = item.a1 > 0 && item.a1 <= book.now, event = item.ev, task = item.c === "ta", publicEvent = item.c === "ev" && item.raw.status === "PUBLICADO";
  const [state, setState] = useState<TaskState>(item.raw.status as TaskState), [why, setWhy] = useState(item.why);
  const [seen, setSeen] = useState(item.raw.status);
  if (seen !== item.raw.status) { setSeen(item.raw.status); setState(item.raw.status as TaskState); }
  const saved = useRef({ why: item.why, state: item.raw.status });
  useEffect(() => { saved.current = { why: item.why, state: item.raw.status }; }, [item.why, item.raw.status]);

  const write = (change: Parameters<Store["save"]>[1]) => { store.save(item.id, change).catch(sayError); };
  function pick(next: TaskState) {
    snd("toque"); buzz(8); setState(next);
    // Bloquear pede o motivo; só depois dele a mudança é guardada.
    if (next !== "BLOQUEADO") write({ status: next, motivoBloqueio: "" });
    else if (why.trim()) write({ status: next, motivoBloqueio: why.trim() });
  }
  const keepWhy = () => { const text = why.trim(); if (state === "BLOQUEADO" && text && (text !== saved.current.why || saved.current.state !== "BLOQUEADO")) write({ status: "BLOQUEADO", motivoBloqueio: text }); };
  const leaving = useRef(keepWhy);
  useEffect(() => { leaving.current = keepWhy; });
  useEffect(() => () => leaving.current(), []);
  async function remind(minutes: number) {
    snd("toque"); buzz(8);
    try { await store.remind(item.id, minutes); if (minutes) say({ i: "bell", t: "Lembrete marcado", s: LEADS.find(([lead]) => lead === minutes)?.[1] }); } catch (cause) { sayError(cause); }
  }
  async function reply(yes: boolean) { snd(yes ? "ok" : "desf"); buzz(8); try { await store.answer(item, yes); } catch (cause) { sayError(cause); } }

  const canRemind = item.c !== "fo" && item.a0 > 0 && !past && !item.done && !item.off && (item.c === "ev" ? publicEvent : item.c === "es" ? item.mine : true);
  const poll = event?.enquete, going = Number(event?.confirmacoes || 0), full = Boolean(event?.capacidade && going >= event.capacidade && item.goes !== "s"), park = can.park && publicEvent && !past && hasParking(event);
  const fixable = item.edit ? item : clash.find((other) => other.edit);
  const foot = item.wait && can.manage ? <><Btn c="bad" onClick={() => acts.refuse(item)}>Recusar</Btn><Btn i="check" run={() => acts.approve(item)}>Aprovar</Btn></>
    : item.c === "ev" ? publicEvent ? <><Btn c="s" i="share" onClick={() => acts.share(item)}>Compartilhar</Btn>{park && event && parkingOpen(event, book.now) ? <Btn i="car" onClick={() => acts.park(item)}>Reservar vaga</Btn> : can.manage && <Btn c="k" onClick={() => acts.edit(item)}>Editar</Btn>}</>
      : can.manage ? <><Btn c="s" onClick={() => acts.edit(item)}>Editar</Btn>{item.raw.status === "RASCUNHO" && !past && <Btn i="mega" onClick={() => acts.publish(item)}>Publicar</Btn>}</> : <Btn c="s" onClick={acts.close}>Fechar</Btn>
    : item.c === "es" ? can.schedules ? <Btn i="right" onClick={() => acts.schedule(item)}>Abrir escala</Btn> : <Btn c="s" onClick={acts.close}>Fechar</Btn>
    : item.edit ? <>{item.drop && <Hold c="bad fix" i="trash" onDone={() => acts.remove(item)}>Segure</Hold>}<Btn c="s" onClick={() => acts.move(item)}>{item.d ? "Remarcar" : "Agendar"}</Btn>{task && <Btn onClick={() => acts.done(item)}>{item.done ? "Reabrir" : "Concluir"}</Btn>}</>
    : <Btn c="s" onClick={acts.close}>Fechar</Btn>;
  const tools = item.c === "ev" ? (can.manage || Boolean(event?.can_view_registrants)) && <button type="button" className={k("ib")} aria-label="Mais opções do evento" onClick={() => acts.menu(item)}><Ic n="more" /></button>
    : item.edit && <button type="button" className={k("ib")} aria-label="Editar" onClick={() => acts.edit(item)}><Ic n="edit" /></button>;

  return <Sheet t={item.t} x={tools} foot={foot} onClose={acts.close}>
    <div className={k("row")} style={{ flexWrap: "wrap", gap: 7 }}><Tag><i className={k("pt")} style={{ background: KINDS[item.c].ink }} />{KINDS[item.c].t}</Tag>
      {task && <Tag c={item.done ? "ok" : item.raw.status === "BLOQUEADO" ? "warn" : ""}>{STATES[item.raw.status as TaskState]}</Tag>}
      {item.c === "ev" && event && event.categoria !== "OUTRO" && <Tag>{CATEGORIES[event.categoria] || event.categoria}</Tag>}
      {item.off && <Tag c="bad">Cancelado</Tag>}{item.c === "ev" && item.raw.status === "RASCUNHO" && <Tag c="warn">Rascunho, só a gestão vê</Tag>}
      {item.c === "es" && item.st && <Tag>{item.st}</Tag>}
      {item.c === "fo" && <><Tag>{item.raw.calendario}</Tag><Tag><Ic n="lock" s={13} />Só você</Tag></>}{item.c === "co" ? item.pub ? <Tag c={item.wait ? "warn" : ""}>{item.wait ? "Aguardando aprovação" : "Comunidade vê"}</Tag> : <Tag><Ic n="lock" s={13} />Só você</Tag> : task && item.pub && <Tag>Liderança acompanha</Tag>}
      {item.c === "co" && item.done && <Tag c="ok">Feito</Tag>}</div>
    <dl className={k("kv")} style={{ marginTop: 6 }}><div><dt>Quando</dt><dd>{item.d ? <>{dayName(item.d)}<br />{span(item.d, item.s, item.e, item.day)}</> : "Sem data"}</dd></div>
      {item.l && <div><dt>Onde</dt><dd>{item.l}</dd></div>}{(event?.responsavel || (item.who && item.c !== "ev" && item.c !== "es" && item.c !== "fo")) && <div><dt>Responsável</dt><dd>{event?.responsavel || item.who}</dd></div>}
      {item.c === "es" && item.note && <div><dt>Sua função</dt><dd>{item.note}</dd></div>}
      {item.due && <div><dt>Prazo</dt><dd>{dayName(item.due)}</dd></div>}
      {event?.reservas_abrem_em && park && !parkingOpen(event, book.now) && <div><dt>Reserva de vagas</dt><dd>Abre {moment(event.reservas_abrem_em).toLowerCase()}</dd></div>}
      {can.manage && event?.escalas_abrem_em && <div><dt>Escalas</dt><dd>A partir de {moment(event.escalas_abrem_em).toLowerCase()}</dd></div>}
      {item.note && item.c !== "es" && <div><dt>{item.c === "ev" ? "Sobre" : "Observação"}</dt><dd style={{ whiteSpace: "pre-wrap" }}>{item.note}</dd></div>}</dl>
    {clash.length > 0 && <button type="button" className={k("cfl")} style={{ marginTop: 12 }} disabled={!fixable} onClick={() => fixable && acts.solve(fixable)}><Ic n="alert" s={20} /><span className={k("g")}><b>Bate com {clash[0].t.toLowerCase()}</b><span>{span(clash[0].d, clash[0].s, clash[0].e)}</span></span>{fixable && <span className={k("rz")}>Resolver</span>}</button>}
    {publicEvent && <>{!past && can.answer && <><div className={k("lab")} style={{ margin: "16px 0 8px" }}>Você vai?</div><div className={k("duo")}>
      <button type="button" className={k("opt", item.goes === "s" && "on")} style={{ justifyContent: "center", minHeight: 52 }} aria-pressed={item.goes === "s"} disabled={!event || full} onClick={() => void reply(true)}><Ic n="check" s={19} /><b className={k("b")}>{full ? "Lotado" : "Vou"}</b></button>
      <button type="button" className={k("opt", item.goes === "n" && "on")} style={{ justifyContent: "center", minHeight: 52 }} aria-pressed={item.goes === "n"} disabled={!event} onClick={() => void reply(false)}><b className={k("b")}>Não vou</b></button></div></>}
      {event && <p className={k("mute sm")} style={{ marginTop: 8 }}><span className={k("num")}>{going}</span> {going === 1 ? "pessoa confirmada" : "pessoas confirmadas"}{event.capacidade ? `, limite de ${event.capacidade}` : ""}</p>}</>}
    {poll && publicEvent && <div className={k("card")} style={{ marginTop: 12, padding: "14px 16px" }}><b className={k("b")}>{poll.pergunta}</b><div className={k("stack")} style={{ gap: 8, marginTop: 10 }}>{poll.opcoes.map((option) => {
      const share = poll.total_votos ? Math.round(option.votos / poll.total_votos * 100) : 0, voted = poll.minha_opcao != null || !can.answer;
      return <button key={option.id} type="button" className={k("voto", poll.minha_opcao === option.id && "on")} style={{ "--p": `${voted ? share : 0}%` } as CSSProperties} aria-pressed={poll.minha_opcao === option.id} disabled={!can.answer} onClick={() => { snd("amem"); buzz(10); store.vote(item, option.id).catch(sayError); }}><span>{option.label}</span>{voted && <b className={k("num")}>{share}%</b>}</button>;
    })}</div></div>}
    {task && item.edit && <><div className={k("lab")} style={{ margin: "16px 0 8px" }}>Situação</div><div className={k("chips")} style={{ margin: 0, padding: 0, flexWrap: "wrap" }}>{STATE_IDS.map((id) => <button key={id} type="button" className={k("chip", state === id && "on")} aria-pressed={state === id} onClick={() => pick(id)}>{STATES[id]}</button>)}</div>
      {state === "BLOQUEADO" && <label className={k("field rise")} style={{ marginTop: 12 }}><span>O que está impedindo?</span><input maxLength={500} value={why} placeholder="Obrigatório para bloquear" onChange={(change) => setWhy(change.target.value)} onBlur={keepWhy} onKeyDown={(press) => { if (press.key === "Enter") press.currentTarget.blur(); }} /></label>}
      <div className={k("lab")} style={{ margin: "16px 0 8px" }}>Prioridade</div><Seg label="Prioridade" items={["Alta", "Média", "Baixa"]} at={item.pr - 1} go={(index) => { snd("toque"); write({ prioridade: `P${index + 1}` as "P1" }); }} /></>}
    {canRemind && <Leads value={item.lb} left={(item.a0 - book.now) / 60000} go={(minutes) => void remind(minutes)} top={16} />}
  </Sheet>;
}
/** Só aparece o lembrete que ainda dá tempo de chegar. */
export function Leads({ value, left, go, top = 0 }: { value: number; left: number; go: (minutes: number) => void; top?: number }) {
  if (!value && left <= 15) return null;
  return <><div className={k("lab")} style={top ? { margin: `${top}px 0 0` } : undefined}>Lembrar</div><div className={k("chips")} style={{ margin: "6px -20px 0", padding: "2px 20px" }}>{LEADS.filter(([minutes]) => !minutes || minutes < left || minutes === value).map(([minutes, text]) => <button key={minutes} type="button" className={k("chip", value === minutes && "on")} aria-pressed={value === minutes} onClick={() => go(minutes)}>{text}</button>)}</div></>;
}

/** O que só a gestão faz num evento; cancelar e excluir pedem o botão segurado. */
export function EventMenu({ item, can, onClose, onEdit, onGuests, onCancel, onDelete }: { item: Entry; can: Can; onClose: () => void; onEdit: () => void; onGuests: () => void; onCancel: () => void; onDelete: () => void }) {
  const [step, setStep] = useState<"" | "cancelar" | "excluir">(""), guests = item.ev?.inscritos.length || 0;
  if (step) return <Sheet pop t={step === "cancelar" ? "Cancelar o evento?" : "Excluir o evento?"} onClose={onClose} onBack={() => setStep("")} foot={<Hold c="bad" i={step === "cancelar" ? "x" : "trash"} onDone={step === "cancelar" ? onCancel : onDelete}>{step === "cancelar" ? "Segure para cancelar" : "Segure para excluir"}</Hold>}>
    <p className={k("mute")}>{step === "cancelar" ? "O evento continua no histórico como cancelado." : "Some do calendário junto com as confirmações e a enquete."} {guests > 0 ? `${guests === 1 ? "A pessoa que confirmou recebe" : `As ${guests} pessoas que confirmaram recebem`} um aviso.` : "Ninguém confirmou presença ainda."}</p></Sheet>;
  return <Sheet pop t={item.t} onClose={onClose}><div className={k("list")}>
    {Boolean(item.ev?.can_view_registrants) && <Item i="people" t="Ver inscritos" s={guests === 1 ? "1 pessoa" : `${guests} pessoas`} onClick={onGuests} />}
    {can.manage && <><Item i="edit" t="Editar" s="Horário, lugar, vagas e enquete" onClick={onEdit} />{item.raw.status === "PUBLICADO" && <Item i="x" ic="bad" t="Cancelar evento" s="Avisa quem confirmou" onClick={() => setStep("cancelar")} />}<Item i="trash" ic="bad" t="Excluir" s="Apaga confirmações e enquete" onClick={() => setStep("excluir")} /></>}</div></Sheet>;
}
export function Guests({ item, onClose, onBack }: { item: Entry; onClose: () => void; onBack: () => void }) {
  const [term, setTerm] = useState(""), all = item.ev?.inscritos || [], list = all.filter((person) => norm(person.nome).includes(norm(term.trim())));
  return <Sheet t="Inscritos" onClose={onClose} onBack={onBack}>
    {all.length > 5 && <label className={k("search")}><Ic n="search" s={20} /><input type="search" value={term} maxLength={80} aria-label="Buscar inscrito" placeholder="Buscar pessoa" onChange={(event) => setTerm(event.target.value)} /></label>}
    <p className={k("mute sm")} style={{ margin: "10px 0 2px" }}>{all.length === 1 ? "1 pessoa confirmou" : `${all.length} pessoas confirmaram`}{item.ev?.capacidade ? `, limite de ${item.ev.capacidade}` : ""}</p>
    {list.length ? <div className={k("list")}>{list.map((person) => <div key={person.usuario_id} className={k("item ln2")}><Av p={{ nome: person.nome, id: person.usuario_id }} z={40} /><span className={k("g")}><b className={k("b cut")}>{person.nome}</b></span>{!person.is_member && <Tag>Visitante</Tag>}</div>)}</div>
      : <Empty i="people" t={all.length ? "Ninguém com esse nome" : "Ninguém confirmou ainda"} s={all.length ? "Tente outra parte do nome." : "Compartilhe o evento para chamar as pessoas."} />}</Sheet>;
}
