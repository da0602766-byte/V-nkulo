"use client";
import { useCallback, useEffect, useState } from "react";
import { ask } from "../api";
import { k } from "../k";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { Btn, Count, Empty, Icn, Item, Note, Seg, Tag, Wait } from "../ui";

type Group = "ORACAO" | "VISITA" | "OUTROS";
type Amount = { hora: number; dia: number };
type Closed = Partial<Record<Group, { until: string; error: string }>>;
type State = { canEdit: boolean; fechados: Closed; grupos?: Record<Group, Amount>; pausas?: Partial<Record<Group, string>>; teto?: Amount; pessoas?: { id: number; nome: string; ate: string }[] };
const PATH = "/api/pilot/solicitacoes/limites";
const LOOK: Record<Group, { t: string; i: "hands" | "walk" | "note"; s: string }> = { ORACAO: { t: "Oração", i: "hands", s: "Pedidos de oração" }, VISITA: { t: "Visita", i: "walk", s: "Pedidos de visita" }, OUTROS: { t: "Outros pedidos", i: "note", s: "Apoio, aconselhamento e demais" } };
export const groupOf = (kind: string): Group => (kind === "ORACAO" || kind === "VISITA" ? kind : "OUTROS");

/** "hoje às 15:40" ou "amanhã às 00:00": quando a pausa termina. */
export function pauseEnds(iso: string, now = new Date()) {
  const at = new Date(iso), days = Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000);
  return `${days <= 0 ? "hoje" : days === 1 ? "amanhã" : at.toLocaleDateString("pt-BR", { day: "numeric", month: "short" })} às ${at.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
}

/** O que está fechado para mim agora, antes de escrever o pedido inteiro. */
export function useClosed(when: unknown) {
  const [closed, setClosed] = useState<Closed>({});
  useEffect(() => {
    if (!when) return;
    let live = true;
    // Sem resposta o formulário abre normalmente: quem decide é o servidor, no envio.
    ask<State>(PATH).then((data) => { if (live) setClosed(data.fechados || {}); }).catch(() => undefined);
    return () => { live = false; };
  }, [when]);
  return closed;
}
export const pausePerson = (id: number, pausa: "HORA" | "DIA" | "") => ask<State>(PATH, { body: { pessoa: id, pausa }, fallback: "Não foi possível pausar agora." });

/** Quantos pedidos cada pessoa envia e pausas que terminam sozinhas. */
export default function LimitsSheet({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<State | null>(null), [failure, setFailure] = useState(""), [group, setGroup] = useState<Group | "">(""), [draft, setDraft] = useState<Amount>({ hora: 1, dia: 1 });
  const load = useCallback(() => { ask<State>(PATH, { fallback: "Não foi possível abrir os limites." }).then((next) => { setState(next); setFailure(""); }).catch((error: Error) => setFailure(error.message)); }, []);
  useEffect(load, [load]);
  const save = async (body: Record<string, unknown>) => setState(await ask<State>(PATH, { body, fallback: "Não foi possível salvar." }));
  const open = (id: Group) => { setDraft(state!.grupos![id]); setGroup(id); };
  if (group && state?.grupos && state.teto) {
    const look = LOOK[group], paused = state.pausas?.[group], same = draft.hora === state.grupos[group].hora && draft.dia === state.grupos[group].dia, most = state.teto;
    const pause = (pausa: "HORA" | "DIA" | "") => { save({ grupo: group, pausa }).then(() => say(pausa ? { i: "clock", t: `${look.t}: pausado`, s: pausa === "HORA" ? "Volta sozinho em 1 hora" : "Volta sozinho à meia-noite" } : { i: "check", t: "Recebendo de novo" })).catch(sayError); };
    return <Sheet t={look.t} stepKey={group} onBack={() => setGroup("")} onClose={onClose} foot={<Btn disabled={same} run={async () => { await save({ grupo: group, ...draft }); return () => { setGroup(""); say({ i: "check", t: "Limite salvo", s: "Já vale para os próximos pedidos" }); }; }}>Salvar limite</Btn>}>
      <p className={k("mute")}>Vale para cada pessoa. Ao chegar no limite, ela vê quando pode enviar de novo.</p>
      <div className={k("two")} style={{ margin: "16px 0 22px", rowGap: 18 }}>
        <div><b className={k("b")} style={{ display: "block", marginBottom: 8 }}>Por hora</b><Count label="pedidos por hora" value={draft.hora} min={1} max={Math.min(most.hora, draft.dia)} set={(hora) => setDraft({ ...draft, hora })} /></div>
        <div><b className={k("b")} style={{ display: "block", marginBottom: 8 }}>Por dia</b><Count label="pedidos por dia" value={draft.dia} min={draft.hora} max={most.dia} set={(dia) => setDraft({ ...draft, dia })} /></div></div>
      <b className={k("b")} style={{ display: "block", marginBottom: 8 }}>Pausar para todos</b>
      {paused ? <><Note i="clock" c="warn">Pausado. Volta {pauseEnds(paused)}.</Note><Btn c="s w" i="check" onClick={() => pause("")}>Receber agora</Btn></>
        : <div className={k("row")} style={{ gap: 10 }}><Btn c="s w" onClick={() => pause("HORA")}>Por 1 hora</Btn><Btn c="s w" onClick={() => pause("DIA")}>Até amanhã</Btn></div>}
    </Sheet>;
  }
  return <Sheet t="Limites de envio" stepKey="lista" onClose={onClose}>
    {failure ? <Empty i="alert" t="Não deu para carregar" s={failure}><Btn c="s" onClick={load}>Tentar de novo</Btn></Empty> : !state?.grupos ? <Wait label="Abrindo os limites" rows={3} /> : <>
      <p className={k("mute")}>Evita que uma pessoa encha a fila. Vale também para os pedidos de fora.</p>
      <div className={k("list")} style={{ marginTop: 10 }}>{(Object.keys(LOOK) as Group[]).map((id) => <Item key={id} i={LOOK[id].i} t={LOOK[id].t} s={state.pausas?.[id] ? `Volta ${pauseEnds(state.pausas[id])}` : `${state.grupos![id].hora} por hora · ${state.grupos![id].dia} por dia`} onClick={() => open(id)} end={state.pausas?.[id] ? <Tag c="warn">Pausado</Tag> : undefined} />)}</div>
      {state.pessoas!.length > 0 && <><h3 style={{ margin: "22px 0 6px" }}>Pessoas pausadas</h3><div className={k("list")}>{state.pessoas!.map((person) => <div key={person.id} className={k("item")}><Icn n="people" /><span className={k("g")}><b className={k("b")}>{person.nome}</b><span className={k("mute sm")}>Volta {pauseEnds(person.ate)}</span></span><Btn c="s sml" run={async () => { await save({ pessoa: person.id, pausa: "" }); say({ i: "check", t: `${person.nome} pode pedir de novo` }); }}>Liberar</Btn></div>)}</div></>}</>}
  </Sheet>;
}

/** Pausar os pedidos de uma pessoa, a partir do pedido dela. */
export function PausePersonSheet({ id, name, onClose }: { id: number; name: string; onClose: () => void }) {
  const [at, setAt] = useState(0);
  return <Sheet t={`Pausar pedidos de ${name}`} onClose={onClose} foot={<Btn i="clock" run={async () => { await pausePerson(id, at ? "DIA" : "HORA"); return () => { onClose(); say({ i: "clock", t: "Pedidos pausados", s: at ? "Voltam sozinhos à meia-noite" : "Voltam sozinhos em 1 hora" }); }; }}>Pausar</Btn>}>
    <p className={k("mute")} style={{ marginBottom: 14 }}>A pessoa não envia pedidos novos nesse tempo e vê quando pode voltar. Os pedidos que já chegaram continuam na fila.</p>
    <Seg label="Por quanto tempo" items={["1 hora", "Até amanhã"]} at={at} go={setAt} /></Sheet>;
}
