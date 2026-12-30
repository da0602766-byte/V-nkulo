"use client";
import { useEffect, useRef, useState } from "react";
import AppIcon, { type AppIconName } from "../../components/AppIcon";
import { k } from "../k";
import { visit } from "../nav";
import { say } from "../say";
import { moment } from "../time";
import { Block, Btn, Empty, Ic, Note, Swipe, Tag, Wait } from "../ui";
import { Code, LotView, type Look, type Stage } from "./Map";
import { carOf, finds, free, hour, since, vehicleName, type Movement, type Reservation, type Space } from "./model";
import type { Plan } from "./plan";
import Scan from "./Scan";
import { BookingSheet, EntrySheet, ExitSheet, OccurrenceSheet, SpaceSheet } from "./Sheets";
import type { Gate as Store } from "./store";

export type Area = "mapa" | "historico" | "reservas" | "ocorrencias" | "relatorios" | "equipe";
type Open = { k: "scan" } | { k: "entry"; space?: Space } | { k: "exit"; item: Movement } | { k: "occur" } | { k: "space"; space: Space } | { k: "booking"; item: Parameters<typeof BookingSheet>[0]["item"]; code: string };

export default function Gate({ gate, plan, stage, look, setLook, reports }: { gate: Store; plan: Plan; stage: Stage; look: Look; setLook: (change: Partial<Look>) => void; reports: boolean }) {
  const { lot, me, can } = gate, [open, setOpen] = useState<Open | null>(null), [term, setTerm] = useState(""), [all, setAll] = useState(false), close = () => setOpen(null);
  // O atalho "Registrar entrada" pode chegar antes de as vagas carregarem.
  const ready = Boolean(lot), entry = can("entry"), latest = useRef({ ready, entry });
  useEffect(() => { latest.current = { ready, entry }; });
  useEffect(() => {
    const start = (event: Event) => { if (!latest.current.ready) return; event.preventDefault(); if (latest.current.entry) setOpen({ k: "entry" }); else say({ i: "info", t: "A entrada é registrada por quem está de plantão" }); };
    window.addEventListener("vinkulo:parking-action", start);
    return () => window.removeEventListener("vinkulo:parking-action", start);
  }, []);
  if (!lot) return gate.error ? <Empty i={gate.denied ? "clock" : "alert"} t={gate.denied ? "Fora do horário do plantão" : "Não deu para carregar"} s={gate.denied ? "A operação abre durante o seu plantão confirmado em Escalas." : gate.error}>{!gate.denied && <Btn c="s" run={async () => { await gate.refresh(); }}>Tentar de novo</Btn>}</Empty> : <Wait label="Carregando o estacionamento" />;

  const total = lot.vagas.length, left = lot.vagas.filter(free).length, taken = lot.vagas.filter((space) => space.status === "OCUPADA").length, percent = total ? Math.round(taken / total * 100) : 0;
  const shift = me?.escala, now = gate.at, ends = shift ? moment(shift.termina_em).getTime() : 0, over = Boolean(shift) && now >= ends, minutes = Math.ceil((ends - now) / 60000);
  const live = lot.eventos?.find((item) => { const start = moment(item.inicia_em).getTime(), end = item.termina_em ? moment(item.termina_em).getTime() : start + 7200000; return start - 5400000 < now && now < end; });
  const line = shift ? `${shift.titulo} · plantão ${over ? "encerrado" : `até ${hour(shift.termina_em)}`}` : live ? live.titulo : "Ocupação de agora", stats = me?.shiftStats;
  const cars = gate.inside, found = cars.filter((item) => finds(term, item.placa, item.responsavel, item.vaga_codigo)), shown = all || term ? found : found.slice(0, 12);

  function pick(space: Space) {
    const car = cars.find((item) => item.vaga_id === space.id), held = lot?.reservasVagas?.find((item) => item.vaga_id === space.id && item.status !== "CHECKIN");
    if (car) { if (can("exit")) setOpen({ k: "exit", item: car }); else say({ i: "car", t: `Vaga ${space.codigo} ocupada`, s: car.placa }); }
    else if (space.status === "OCUPADA") say({ i: "info", t: `Vaga ${space.codigo} ocupada` });
    else if (space.reservada && held) setOpen({ k: "booking", item: held, code: space.codigo });
    else if (free(space) && entry) setOpen({ k: "entry", space });
    else setOpen({ k: "space", space });
  }
  const areas: [Area, AppIconName, string, boolean][] = [["mapa", "grid", "Editor 2D e 3D do mapa", can("configure")], ["reservas", "ticks", "Reservas", true], ["historico", "list", "Histórico de movimentações", entry || can("exit") || can("edit")], ["ocorrencias", "alert", "Ocorrências", can("edit")], ["relatorios", "chart", "Relatórios de plantão", reports], ["equipe", "people", "Equipe e configuração", can("configure") || can("helpers.manage")]];
  const actions = [entry && ["scan", "qr", 30, "Ler QR Code"], entry && ["entry", "in", 26, "Entrada"], can("edit") && ["occur", "alert", 26, "Ocorrência"]].filter(Boolean) as ["scan" | "entry" | "occur", AppIconName, number, string][];
  return <><div className={k("cols")}><div>
    <div className={k("row between")} style={{ margin: "14px 0 14px", alignItems: "flex-end" }}><div><p className={k("mute")}>{line}</p><b className={k("d occ num")}>{left}</b> <span className={k("b")}>{left === 1 ? "vaga livre" : "vagas livres"}</span></div><Tag c={percent > 80 ? "warn" : "ok"}>{percent}% ocupado</Tag></div>
    <div className={k("bar")} style={{ marginBottom: 18 }}><i style={{ width: `${percent}%` }} /></div>
    {gate.stale && gate.error && <div style={{ marginBottom: 14 }}><Note i="alert">{gate.error} <button type="button" className={k("link")} onClick={() => void gate.refresh()}>Atualizar</button></Note></div>}
    {shift && (over || minutes <= 15) && <div style={{ marginBottom: 14 }}><Note i="clock" c={over ? "" : "v"}>{over ? <>Plantão encerrado{stats ? `: ${stats.entradas} entradas, ${stats.saidas} saídas e ${stats.ocorrencias} ocorrências` : ""}. {cars.length > 0 && `${cars.length === 1 ? "Ainda há 1 veículo" : `Ainda há ${cars.length} veículos`} no local. `}{gate.report && <button type="button" className={k("link")} onClick={() => visit({ aba: "relatorios", relatorio: gate.report!.id })}>Abrir relatório</button>}</> : `Seu plantão termina em ${minutes} min.`}</Note></div>}
    {actions.length > 0 && <div className={k("big3")} style={actions.length < 3 ? { gridTemplateColumns: `repeat(${actions.length},1fr)` } : undefined}>{actions.map(([id, icon, size, title]) => <button key={id} type="button" onClick={() => setOpen({ k: id })}><AppIcon name={icon} size={size} />{title}</button>)}</div>}
    {shift && !over && stats && <p className={k("mute sm")} style={{ marginTop: 12 }}>Neste plantão: {stats.entradas} {stats.entradas === 1 ? "entrada" : "entradas"}, {stats.saidas} {stats.saidas === 1 ? "saída" : "saídas"} e {stats.ocorrencias} {stats.ocorrencias === 1 ? "ocorrência" : "ocorrências"}.</p>}
    {gate.asking.length > 0 && can("edit") && <Block t="Aprovar reservas" link={gate.askingMore > 0 && <button type="button" className={k("link")} onClick={() => visit({ aba: "reservas" })}>Ver todas</button>}><div className={k("list")}>{gate.asking.map((item) => <Asking key={item.id} item={item} gate={gate} onOpen={() => setOpen({ k: "booking", item, code: item.vaga_codigo })} />)}</div></Block>}
    <Block t="Mapa ao vivo">{total ? <LotView mode={1} stage={stage} plan={plan} sectors={gate.sectors} look={look} setLook={setLook} sel={0} onPick={pick} cars={cars} />
      : <Empty i="car" t="Nenhuma vaga cadastrada" s={can("configure") ? "Desenhe o terreno e crie os setores no editor." : "A gestão ainda não cadastrou as vagas."}>{can("configure") && <Btn onClick={() => visit({ aba: "mapa" })}>Abrir o editor</Btn>}</Empty>}</Block>
    {(entry || can("exit") || can("edit")) && <Block t="No local agora"><label className={k("search")} style={{ marginBottom: 6 }}><Ic n="search" /><input type="search" value={term} placeholder="Placa, pessoa ou vaga" aria-label="Buscar veículo" onChange={(event) => setTerm(event.target.value)} /></label>
      <div className={k("list")}>{shown.map((item) => <CarRow key={item.id} item={item} now={now} onExit={can("exit") ? () => setOpen({ k: "exit", item }) : undefined} />)}</div>
      {!found.length && <p className={k("mute")} style={{ padding: "18px 0" }}>{term ? "Nenhum veículo encontrado." : "Nenhum veículo no local."}</p>}
      {shown.length < found.length && <button type="button" className={k("link")} onClick={() => setAll(true)}>Ver todos os {found.length}</button>}</Block>}</div>
    <aside><Block t="Gestão"><div className={k("list")}>{areas.filter((area) => area[3]).map(([id, icon, title]) => <button key={id} type="button" className={k("item")} style={{ minHeight: 58 }} onClick={() => visit({ aba: id })}><span className={k("icn")} style={{ width: 40, height: 40 }}><Ic n={icon} s={20} /></span><b className={k("b g")}>{title}</b><Ic n="next" s={18} c="mute" /></button>)}</div></Block></aside></div>
    {open?.k === "scan" && <Scan gate={gate} onClose={close} />}
    {open?.k === "entry" && <EntrySheet gate={gate} plan={plan} space={open.space} onClose={close} />}
    {open?.k === "exit" && <ExitSheet gate={gate} item={open.item} onClose={close} />}
    {open?.k === "occur" && <OccurrenceSheet gate={gate} onClose={close} />}
    {open?.k === "space" && <SpaceSheet gate={gate} space={open.space} onClose={close} />}
    {open?.k === "booking" && <BookingSheet gate={gate} item={open.item} code={open.code} onScan={() => setOpen({ k: "scan" })} onClose={close} />}
  </>;
}

function Asking({ item, gate, onOpen }: { item: Reservation; gate: Store; onOpen: () => void }) {
  const yes = () => gate.decide(item, true), no = () => gate.decide(item, false);
  return <Swipe c="li" r={{ t: "Aprovar", i: "check", go: yes }} l={{ t: "Recusar", i: "x", go: no, bad: true }}><div className={k("item")}><Code on>{item.vaga_codigo}</Code>
    <button type="button" className={k("g toque")} onClick={onOpen}><b className={k("b cut")}>{item.nome_completo}</b><span className={k("mute sm")}>{vehicleName({ modelo: item.modelo_veiculo, cor: item.cor_veiculo, tipo: item.tipo_veiculo })} · {item.placa_veiculo}</span></button>
    <button type="button" className={k("ib")} style={{ background: "var(--bad-soft)", color: "var(--bad)" }} aria-label={`Recusar reserva de ${item.nome_completo}`} onClick={no}><Ic n="x" s={20} /></button>
    <button type="button" className={k("ib")} style={{ background: "var(--ok-soft)", color: "var(--ok)" }} aria-label={`Aprovar reserva de ${item.nome_completo}`} onClick={yes}><Ic n="check" s={20} /></button></div></Swipe>;
}
export function CarRow({ item, now, onExit }: { item: Movement; now: number; onExit?: () => void }) {
  const inner = <><Code>{item.vaga_codigo || "—"}</Code><span className={k("g")}><span className={k("row")} style={{ gap: 8 }}><span className={k("plate")}>{item.placa}</span><span className={k("sm mute")}>{carOf(item)}</span></span><span className={k("mute sm")}>{item.responsavel || "Visitante"} · {item.saida_em ? `${since(item.entrada_em, now)} até ${since(item.saida_em, now)}` : `desde ${since(item.entrada_em, now)}`}</span></span></>;
  return onExit ? <button type="button" className={k("item")} onClick={onExit}>{inner}<Tag><Ic n="out" s={15} />Saída</Tag></button> : <div className={k("item")}>{inner}{item.saida_em ? <Tag>Saiu</Tag> : <Tag c="ok">No local</Tag>}</div>;
}
