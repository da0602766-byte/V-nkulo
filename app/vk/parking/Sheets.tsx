"use client";
import { useState } from "react";
import { k } from "../k";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { Block, Btn, Chips, Hold, Ic, Note, Seg, Slide, Tag } from "../ui";
import { PlateField } from "./Book";
import { bayName, carOf, dayHour, free, hour, LINKS, named, nearest, OCCURRENCES, SEVERITY, since, statusOf, VEHICLES, vehicleName, where, type Movement, type Reservation, type Space } from "./model";
import type { Plan } from "./plan";
import type { Gate } from "./store";

type Base = { gate: Gate; onClose: () => void };
export function ExitSheet({ gate, item, onClose }: Base & { item: Movement }) {
  return <Sheet t="Registrar saída" onClose={onClose} foot={<Slide onDone={() => { onClose(); gate.exit(item); }}>Deslize para liberar a saída</Slide>}>
    <div className={k("card")} style={{ textAlign: "center" }}><span className={k("plate")} style={{ fontSize: 26, padding: "8px 16px" }}>{item.placa}</span><p style={{ marginTop: 12 }}><b className={k("b")}>{carOf(item)}</b></p>
      <p className={k("mute")}>{[item.responsavel || "Visitante", item.vaga_codigo && `vaga ${item.vaga_codigo}`, `desde ${since(item.entrada_em, gate.at)}`].filter(Boolean).join(" · ")}</p></div></Sheet>;
}

export function EntrySheet({ gate, plan, space, onClose }: Base & { plan: Plan; space?: Space }) {
  const list = nearest(gate.sectors, plan);
  const [chosen, setChosen] = useState(space?.id || 0), [placa, setPlaca] = useState(""), [tipo, setTipo] = useState("CARRO"), [link, setLink] = useState(0), [name, setName] = useState(""), [step, setStep] = useState(1);
  const spot = list.find((item) => item.id === chosen) || list[0];
  async function enter() {
    if (!spot) return false as const;
    await gate.enter({ placa, responsavel: name.trim() || LINKS[link][1], tipoVeiculo: tipo, vinculo: LINKS[link][0], vagaId: spot.id });
    return () => { onClose(); say({ i: "in", t: "Entrada registrada", s: `${placa} na vaga ${spot.codigo}` }); };
  }
  return <Sheet t={step === 1 ? "Registrar entrada" : "Escolher a vaga"} onClose={onClose} step={step} stepKey={step} onBack={step > 1 ? () => setStep(1) : undefined}
    foot={step === 1 ? <Btn c="w" i="in" disabled={placa.length < 6 || !spot} run={enter}>Confirmar entrada</Btn> : <Btn c="w" i="check" onClick={() => setStep(1)}>Usar a vaga {spot?.codigo}</Btn>}>
    {step === 1 ? <div className={k("stack")}><PlateField value={placa} set={setPlaca} />
      <Chips c="solto" label="Tipo de veículo" items={VEHICLES.map(([id, title]) => ({ id: id as string, t: title }))} at={tipo} go={setTipo} />
      <label className={k("field")}><span>Responsável</span><input value={name} maxLength={120} autoComplete="off" placeholder="Nome do visitante ou membro" onChange={(event) => setName(event.target.value)} /></label>
      <Seg label="Vínculo" className={k("peq")} items={LINKS.map(([, title]) => title)} at={link} go={setLink} />
      {spot ? <Note i="car" c="v">{chosen === spot.id ? "Vaga escolhida" : "Vaga sugerida"}: <b>{spot.codigo}</b>, {where(spot, plan, plan.bays.find((bay) => bay.id === spot.id))}. {list.length > 1 && <button type="button" className={k("link")} onClick={() => setStep(2)}>Trocar</button>}</Note> : <Note i="alert">Não há vagas livres agora. Registre uma saída para liberar.</Note>}
      {space && free(space) && gate.can("configure") && <button type="button" className={k("link")} onClick={() => { onClose(); void toggle(gate, space, true); }}><Ic n="lock" s={17} />Bloquear a vaga {space.codigo}</button>}</div>
      : gate.sectors.map((sector) => { const open = sector.spaces.filter(free); return open.length > 0 && <Block key={sector.id} t={sector.name}><div className={k("lane")}>{open.map((item) => <button key={item.id} type="button" className={k("sp", item.id === spot?.id && "on", item.codigo.length > 5 && "longo")} aria-pressed={item.id === spot?.id} onClick={() => setChosen(item.id)}>{item.codigo}</button>)}</div></Block>; })}
  </Sheet>;
}
async function toggle(gate: Gate, space: Space, closed: boolean) {
  try { await gate.block(space, closed); say({ i: closed ? "lock" : "check", t: closed ? `Vaga ${space.codigo} bloqueada` : `Vaga ${space.codigo} liberada`, l: closed ? "Desfazer" : undefined, f: closed ? () => void toggle(gate, space, false) : undefined }); }
  catch (error) { sayError(error); }
}
/** Vaga sem veículo e sem entrada para registrar: bloqueada ou só consulta. */
export function SpaceSheet({ gate, space, onClose }: Base & { space: Space }) {
  const open = free(space), can = gate.can("configure");
  return <Sheet t={`Vaga ${space.codigo}`} onClose={onClose} foot={can ? <Btn c={open ? "s" : ""} i={open ? "lock" : "check"} onClick={() => { onClose(); void toggle(gate, space, open); }}>{open ? "Bloquear vaga" : "Liberar vaga"}</Btn> : undefined}>
    <p className={k("mute")}>{open ? `${bayName(space)} em ${space.setor_nome}, livre agora.` : "Bloqueada pela gestão. Não aparece para reserva nem para entrada."}</p></Sheet>;
}

const edit = (gate: Gate) => gate.can("edit");
type Held = Pick<Reservation, "id" | "vaga_id" | "evento_titulo" | "nome_completo" | "placa_veiculo" | "tipo_veiculo" | "modelo_veiculo" | "cor_veiculo" | "inicio_em" | "fim_em" | "status"> & Partial<Reservation>;
export function BookingSheet({ gate, item, code, onScan, onClose, onChanged }: Base & { item: Held; code: string; onScan: () => void; onChanged?: () => void }) {
  const over = edit(gate) && (["RECUSADA", "CANCELADA"].includes(item.status) || Boolean(item.saida_em));
  const state = statusOf(item as Reservation), waiting = item.status === "PENDENTE", ready = item.status === "CONFIRMADA";
  const whole = { ...item, vaga_codigo: code } as Reservation;
  const decide = (yes: boolean) => { onClose(); gate.decide(whole, yes); };
  const facts = [["Encontro", item.evento_titulo], ["Chegada e saída", `${dayHour(item.inicio_em)} até ${hour(item.fim_em)}`], ["Celular", item.telefone], ["E-mail", item.email], ["Documento", item.documento_mascarado], ["Entrada", item.checkin_em && dayHour(item.checkin_em)], ["Saída", item.saida_em && dayHour(item.saida_em)]].filter(([, value]) => value) as [string, string][];
  return <Sheet t={`Vaga ${code}`} onClose={onClose} foot={waiting && edit(gate) ? <><Btn c="s" i="x" onClick={() => decide(false)}>Recusar</Btn><Btn i="check" onClick={() => decide(true)}>Aprovar</Btn></>
    : ready && gate.can("entry") ? <Slide onDone={async () => { const done = await gate.checkin({ id: item.id }); onClose(); onChanged?.(); say({ i: "in", snd: "vaga", t: "Entrada registrada", s: `${done.placaVeiculo} na vaga ${done.vaga}` }); }}>Deslize para registrar a entrada</Slide> : undefined}>
    <div className={k("card")} style={{ textAlign: "center" }}><span className={k("plate")} style={{ fontSize: 26, padding: "8px 16px" }}>{item.placa_veiculo || "Sem placa"}</span><p style={{ marginTop: 12 }}><b className={k("b")}>{vehicleName({ modelo: item.modelo_veiculo, cor: item.cor_veiculo, tipo: item.tipo_veiculo })}</b></p><p className={k("mute")}>{item.nome_completo}</p><div style={{ marginTop: 10 }}><Tag c={state.c}>{state.t}</Tag></div></div>
    <dl className={k("dados")}>{facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
    {ready && <div className={k("stack")} style={{ marginTop: 14 }}>{gate.can("entry") && <Btn c="s w" i="qr" onClick={onScan}>Ler QR Code</Btn>}{edit(gate) && <Hold c="bad w" onDone={() => decide(false)}>Segure para cancelar a reserva</Hold>}</div>}
    {over && <div style={{ marginTop: 14 }}><Hold c="bad w" onDone={() => { onClose(); void gate.remove(item.id).then(() => { onChanged?.(); say({ i: "trash", t: "Reserva excluída do histórico" }); }).catch(sayError); }}>Segure para excluir do histórico</Hold></div>}
  </Sheet>;
}

export function OccurrenceSheet({ gate, onClose }: Base) {
  const [tipo, setTipo] = useState(""), [level, setLevel] = useState(0), [text, setText] = useState("");
  return <Sheet t="Relatar ocorrência" onClose={onClose} foot={<Btn c="w" i="send" disabled={text.trim().length < 8} run={async () => { await gate.occurrence({ tipo: tipo || "OUTRO", gravidade: SEVERITY[level][0], descricao: text.trim() }); return () => { onClose(); say({ i: "alert", t: "Ocorrência registrada", s: "A gestão já pode consultar" }); }; }}>Registrar</Btn>}>
    <div className={k("stack")}><div className={k("grid4")} role="group" aria-label="Tipo">{OCCURRENCES.map(([id, title, icon]) => <button key={id} type="button" className={k("gb")} aria-pressed={tipo === id} onClick={() => setTipo(tipo === id ? "" : id)}><span className={k("icn", tipo === id && "v")}><Ic n={icon} s={25} /></span>{title}</button>)}</div>
      <Seg label="Gravidade" items={SEVERITY.map(([, title]) => title)} at={level} go={setLevel} />
      <label className={k("field")}><span>O que aconteceu?</span><textarea value={text} maxLength={1200} style={{ minHeight: 96 }} placeholder="Onde foi, o que aconteceu e o que já foi feito" onChange={(event) => setText(event.target.value)} /></label>
      {text.trim().length > 0 && text.trim().length < 8 && <p className={k("mute sm")}>Conte um pouco mais.</p>}</div></Sheet>;
}
export const levelTag = (id: string) => <Tag c={id === "ALTA" ? "bad" : id === "MEDIA" ? "warn" : ""}>{named(SEVERITY, id, "Baixa")}</Tag>;
