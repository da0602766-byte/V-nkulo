"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { ask, isAbort } from "../api";
import { face, Av } from "../face";
import { k } from "../k";
import { leave, visit } from "../nav";
import Page from "../page";
import { say } from "../say";
import { moduleWait } from "../module-wait";
import Sheet from "../Sheet";
import { Block, Btn, Chips, Empty, Head, Hold, Ic, Item, Note, Tag, Wait } from "../ui";
import { CarRow, type Area } from "./Gate";
import { clockRange, dayHour, named, OCCURRENCES, statusOf, vehicleName, type Movement, type ParkingReport, type Reservation } from "./model";
import Scan from "./Scan";
import { BookingSheet, levelTag, OccurrenceSheet } from "./Sheets";
import type { Gate } from "./store";

const Editor = dynamic(() => import("./Editor"), { loading: moduleWait("Abrindo o editor") });
const BASE = "/api/pilot/estacionamento", SIZE = 40;
export const AREA_TITLE: Record<Area, string> = { mapa: "Editor do mapa", historico: "Histórico", reservas: "Reservas", ocorrencias: "Ocorrências", relatorios: "Relatórios de plantão", equipe: "Equipe e configuração" };

export default function More({ area, gate, reports, onLock, onBack }: { area: Area; gate: Gate; reports: boolean; onLock: (dirty: boolean) => void; onBack: () => void }) {
  const [occur, setOccur] = useState(false), report = area === "ocorrencias" && gate.can("edit");
  return <Page title={AREA_TITLE[area]} back={onBack} nodock={area === "mapa"} action={report ? <Btn i="plus" onClick={() => setOccur(true)}>Relatar ocorrência</Btn> : null}>
    <Content area={area} gate={gate} reports={reports} onLock={onLock} onReport={() => setOccur(true)} />{occur && <OccurrenceSheet gate={gate} onClose={() => setOccur(false)} />}</Page>;
}
function Content({ area, gate, reports, onLock, onReport }: { area: Area; gate: Gate; reports: boolean; onLock: (dirty: boolean) => void; onReport: () => void }) {
  if (area === "relatorios") return reports ? <Reports /> : <Denied />;
  if (!gate.lot) return gate.error ? <Empty i="alert" t="Não deu para carregar" s={gate.error}><Btn c="s" run={async () => { await gate.refresh(); }}>Tentar de novo</Btn></Empty> : <Wait label="Carregando" />;
  if (area === "mapa") return gate.can("configure") ? <Editor spaces={gate.lot.vagas} onChanged={() => void gate.refresh()} onLock={onLock} onBack={() => leave({ aba: "operacao" })} /> : <Denied />;
  if (area === "historico") return gate.can("entry") || gate.can("exit") || gate.can("edit") ? <History gate={gate} /> : <Denied />;
  if (area === "reservas") return <Bookings gate={gate} />;
  if (area === "ocorrencias") return gate.can("edit") ? <Occurrences gate={gate} onReport={onReport} /> : <Denied />;
  return gate.can("configure") || gate.can("helpers.manage") ? <Team gate={gate} /> : <Denied />;
}
const Denied = () => <Empty i="lock" t="Área da gestão" s="Seu acesso não inclui esta parte do estacionamento." />;

/** Lista paginada no servidor: a busca espera a pessoa terminar de digitar. */
function usePages<T extends { id: number }>(address: string, field: string) {
  const [state, setState] = useState<{ address: string; items: T[]; total: number; page: number; error: string }>({ address: "", items: [], total: 0, page: 0, error: "" }), running = useRef<AbortController | null>(null);
  const load = useCallback(async (page: number) => {
    running.current?.abort();
    const control = running.current = new AbortController();
    try {
      const data = await ask<Record<string, unknown> & { total: number }>(`${address}&page=${page}`, { signal: control.signal, fallback: "Não foi possível carregar a lista." }), items = (data[field] || []) as T[];
      setState((was) => ({ address, page, total: Number(data.total) || 0, error: "", items: page > 1 && was.address === address ? [...was.items, ...items.filter((item) => !was.items.some((one) => one.id === item.id))] : items }));
    } catch (error) { if (!isAbort(error)) setState((was) => ({ ...was, address, error: (error as Error).message })); }
  }, [address, field]);
  useEffect(() => { const timer = window.setTimeout(() => void load(1), 220), pending = running; return () => { window.clearTimeout(timer); pending.current?.abort(); }; }, [load]);
  return { ...state, ready: state.page > 0 || Boolean(state.error), fresh: state.address === address, reload: () => load(1), more: state.items.length < state.total ? () => load(state.page + 1) : null };
}
const Pages = ({ list }: { list: { more: (() => Promise<void>) | null; items: unknown[]; total: number } }) => list.more && <div style={{ marginTop: 14 }}><Btn c="s w" run={list.more}>{`Ver mais (${list.total - list.items.length})`}</Btn></div>;

const WHERE = [["", "Tudo"], ["NO_LOCAL", "No local"], ["ENCERRADA", "Já saíram"]] as const;
function History({ gate }: { gate: Gate }) {
  const [term, setTerm] = useState(""), [status, setStatus] = useState(""), list = usePages<Movement>(`${BASE}/movimentacoes?${new URLSearchParams({ q: term.trim(), status })}`, "movimentacoes"), [cleaning, setCleaning] = useState(false);
  return <><Head t="Histórico" s="Entradas e saídas de todos os encontros" />
    <div className={k("half")}><label className={k("search")}><Ic n="search" /><input type="search" value={term} placeholder="Placa, pessoa ou vaga" aria-label="Buscar no histórico" onChange={(event) => setTerm(event.target.value)} /></label>
      <Chips label="Situação" items={WHERE.map(([id, title]) => ({ id: id as string, t: title }))} at={status} go={setStatus} />
      {!list.ready ? <Wait /> : list.error ? <Empty i="alert" t="Não deu para carregar" s={list.error}><Btn c="s" run={list.reload}>Tentar de novo</Btn></Empty> : <>
        <div className={k("list")} aria-busy={!list.fresh}>{list.items.map((item) => <CarRow key={item.id} item={item} now={gate.at} />)}</div>
        {!list.items.length && <Empty i="list" t={term || status ? "Nada com esses filtros" : "Nenhuma movimentação ainda"} s={term || status ? "Mude a busca ou a situação." : "As entradas e saídas aparecem aqui."} />}<Pages list={list} />
        {gate.can("edit") && list.items.length > 0 && !term && !status && <div style={{ marginTop: 26 }}>{cleaning ? <Hold c="bad w" onDone={() => void gate.clear("movimentacoes").then(({ removidos }) => { say({ i: "trash", t: `${removidos} ${removidos === 1 ? "registro excluído" : "registros excluídos"}` }); setCleaning(false); void list.reload(); }).catch((error: Error) => say({ i: "alert", snd: "erro", t: error.message }))}>Segure para excluir quem já saiu</Hold> : <button type="button" className={k("link")} onClick={() => setCleaning(true)}><Ic n="trash" s={17} />Limpar histórico encerrado</button>}</div>}</>}</div></>;
}

const STATES = [["", "Todas"], ["PENDENTE", "Aguardando"], ["CONFIRMADA", "Aprovadas"], ["CHECKIN", "Com entrada"], ["RECUSADA", "Recusadas"], ["CANCELADA", "Canceladas"]] as const, TYPES = [["", "Todos"], ["COMUM", "Comum"], ["PCD", "PCD"], ["IDOSO", "60+"], ["RESERVADA", "Especial"]] as const;
function Bookings({ gate }: { gate: Gate }) {
  const [term, setTerm] = useState(""), [status, setStatus] = useState(""), [filter, setFilter] = useState({ eventoId: "", setorId: "", tipo: "" }), [sheet, setSheet] = useState(false), [open, setOpen] = useState<Reservation | null>(null), [scan, setScan] = useState(false);
  const list = usePages<Reservation>(`${BASE}/reservas?${new URLSearchParams({ q: term.trim(), status, ...filter, pageSize: String(SIZE) })}`, "reservas"), active = Object.values(filter).filter(Boolean).length;
  // Aprovar ou recusar aqui também pode ser desfeito: a lista relê quando a fila muda.
  const version = gate.version, reload = useRef(list.reload), rows = list.items.filter((item) => item.status !== "PENDENTE" || !gate.decided.includes(item.id));
  useEffect(() => { reload.current = list.reload; });
  useEffect(() => { const timer = window.setTimeout(() => void reload.current(), 0); return () => window.clearTimeout(timer); }, [version]);
  return <><Head t="Reservas" s={`${list.total} ${list.total === 1 ? "reserva" : "reservas"} nesta busca`} />
    <div className={k("half")}><div className={k("filt")}><label className={k("search")}><Ic n="search" /><input type="search" value={term} placeholder="Pessoa, placa ou vaga" aria-label="Buscar reserva" onChange={(event) => setTerm(event.target.value)} /></label><button type="button" className={k("ib fill")} aria-label={active ? `Filtros, ${active} em uso` : "Filtros"} onClick={() => setSheet(true)}><Ic n="filter" s={20} />{active > 0 && <span className={k("badge")}>{active}</span>}</button></div>
      <Chips label="Situação" items={STATES.map(([id, title]) => ({ id: id as string, t: title }))} at={status} go={setStatus} />
      {!list.ready ? <Wait /> : list.error ? <Empty i="alert" t="Não deu para carregar" s={list.error}><Btn c="s" run={list.reload}>Tentar de novo</Btn></Empty> : <>
        <div className={k("list")} aria-busy={!list.fresh}>{rows.map((item) => { const state = statusOf(item); return <Item key={item.id} lead={<span className={k("icn", item.status === "PENDENTE" && "v")} style={{ fontWeight: 700, fontSize: item.vaga_codigo.length > 4 ? 10 : undefined }}>{item.vaga_codigo}</span>} t={item.nome_completo} s={`${dayHour(item.inicio_em)} · ${item.placa_veiculo} · ${vehicleName({ modelo: item.modelo_veiculo, cor: item.cor_veiculo, tipo: item.tipo_veiculo })}`} end={<Tag c={state.c}>{state.t}</Tag>} onClick={() => setOpen(item)} />; })}</div>
        {!list.items.length && <Empty i="ticks" t="Nenhuma reserva aqui" s={term || status || active ? "Mude a busca ou os filtros." : "Os pedidos de vaga aparecem aqui."} />}<Pages list={list} /></>}</div>
    {sheet && <Sheet t="Filtros" onClose={() => setSheet(false)} foot={<><Btn c="s" onClick={() => setFilter({ eventoId: "", setorId: "", tipo: "" })}>Limpar</Btn><Btn onClick={() => setSheet(false)}>Ver reservas</Btn></>}><div className={k("stack")}>
      <label className={k("field")}><span>Encontro</span><select value={filter.eventoId} onChange={(event) => setFilter({ ...filter, eventoId: event.target.value })}><option value="">Todos</option>{gate.lot?.eventos?.map((item) => <option key={item.id} value={item.id}>{item.titulo} · {dayHour(item.inicia_em)}</option>)}</select></label>
      <label className={k("field")}><span>Setor</span><select value={filter.setorId} onChange={(event) => setFilter({ ...filter, setorId: event.target.value })}><option value="">Todos</option>{gate.sectors.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <div><span className={k("lab")}>Tipo de vaga</span><div style={{ marginTop: 7 }}><Chips c="solto" label="Tipo de vaga" items={TYPES.map(([id, title]) => ({ id: id as string, t: title }))} at={filter.tipo} go={(tipo) => setFilter({ ...filter, tipo })} /></div></div></div></Sheet>}
    {open && <BookingSheet gate={gate} item={open} code={open.vaga_codigo} onScan={() => { setOpen(null); setScan(true); }} onClose={() => setOpen(null)} onChanged={() => void list.reload()} />}
    {scan && <Scan gate={gate} onClose={() => { setScan(false); void list.reload(); }} />}</>;
}

function Occurrences({ gate, onReport }: { gate: Gate; onReport: () => void }) {
  const list = gate.lot?.ocorrencias || [];
  return <><Head t="Ocorrências" s="Os 20 registros mais recentes"><span className={k("deskact")}><Btn i="plus" onClick={onReport}>Relatar</Btn></span></Head>
    <div className={k("half")}><div className={k("list")}>{list.map((item) => { const solved = item.status === "RESOLVIDA", icon = OCCURRENCES.find(([id]) => id === item.tipo)?.[2] || "alert"; return <div key={item.id} className={k("item")} style={{ alignItems: "flex-start", padding: "14px 0", opacity: solved ? .62 : undefined }}><span className={k("icn", item.gravidade === "ALTA" && !solved && "bad")}><Ic n={icon} /></span><span className={k("g")}><span className={k("row")} style={{ gap: 8 }}><b className={k("b")}>{named(OCCURRENCES, item.tipo)}</b>{levelTag(item.gravidade)}</span><span style={{ display: "block", margin: "4px 0", overflowWrap: "anywhere" }}>{item.descricao}</span><span className={k("mute sm")}>{[item.criado_por_nome, dayHour(item.criado_em)].filter(Boolean).join(" · ")}</span></span>
      <Btn c="s sml" run={async () => { await gate.solve(item.id, !solved); }}>{solved ? "Reabrir" : "Resolver"}</Btn></div>; })}</div>
      {!list.length && <Empty i="shield" t="Nenhuma ocorrência" s="O que for relatado durante os encontros aparece aqui." />}</div></>;
}

const REPORT: Record<string, [string, string]> = { AGUARDANDO_MEMBRO: ["Aguardando envio", "warn"], AGUARDANDO_LIDER: ["Em revisão", "v"], CORRECAO_SOLICITADA: ["Correção pedida", "bad"], ENVIADO_PASTOR: ["Enviado ao pastor", "ok"] };
function useReports(id = 0) {
  const [state, setState] = useState<{ list: ParkingReport[] | null; error: string }>({ list: null, error: "" });
  const load = useCallback(async (signal?: AbortSignal) => {
    try { const { relatorios } = await ask<{ relatorios?: ParkingReport[] }>(`${BASE}/relatorios${id ? `?id=${id}` : ""}`, { signal, fallback: "Não foi possível consultar os relatórios." }); setState({ list: relatorios || [], error: "" }); }
    catch (error) { if (!isAbort(error)) setState((was) => ({ ...was, error: (error as Error).message })); }
  }, [id]);
  useEffect(() => { const control = new AbortController(), timer = window.setTimeout(() => void load(control.signal), 0); return () => { window.clearTimeout(timer); control.abort(); }; }, [load]);
  return { ...state, load, send: async (body: Record<string, unknown>) => { await ask(`${BASE}/relatorios`, { method: "PATCH", body, fallback: "Não foi possível atualizar o relatório." }); await load(); } };
}
function Reports() {
  const { list, error, load } = useReports();
  if (!list) return error ? <Empty i="alert" t="Não deu para carregar" s={error}><Btn c="s" run={() => load()}>Tentar de novo</Btn></Empty> : <Wait label="Carregando os relatórios" />;
  const waiting = list.filter((item) => (item.pode_revisar && item.status === "AGUARDANDO_LIDER") || (item.proprio && item.status === "CORRECAO_SOLICITADA")), rest = list.filter((item) => !waiting.includes(item));
  const row = (item: ParkingReport) => { const [title, color] = REPORT[item.status] || [item.status, ""]; return <Item key={item.id} i="chart" ic={waiting.includes(item) ? "v" : ""} t={item.titulo} s={`${item.membro_nome} · ${dayHour(item.inicia_em)}`} end={<Tag c={color}>{title}</Tag>} onClick={() => visit({ relatorio: item.id })} />; };
  return <><Head t="Relatórios de plantão" s="O fechamento de cada escala do estacionamento" /><div className={k("half")}>
    {waiting.length > 0 && <Block t="Precisam de você"><div className={k("list")}>{waiting.map(row)}</div></Block>}
    {rest.length > 0 && (waiting.length ? <Block t="Todos"><div className={k("list")}>{rest.map(row)}</div></Block> : <div className={k("list")}>{rest.map(row)}</div>)}
    {!list.length && <Empty i="chart" t="Nenhum relatório ainda" s="Cada plantão do ministério gera um relatório quando termina." />}</div></>;
}
export function Report({ id }: { id: number }) {
  const { list, error, load, send } = useReports(id), item = list?.[0], [fixing, setFixing] = useState(false), [text, setText] = useState<string | null>(null);
  if (!list) return error ? <Empty i="alert" t="Não deu para carregar" s={error}><Btn c="s" run={() => load()}>Tentar de novo</Btn></Empty> : <Wait label="Carregando o relatório" />;
  if (!item) return <Empty i="chart" t="Relatório indisponível" s="Ele não existe mais ou seu acesso não inclui esta escala." />;
  const [title, color] = REPORT[item.status] || [item.status, ""], review = Boolean(item.pode_revisar) && item.status === "AGUARDANDO_LIDER", mine = Boolean(item.proprio) && item.status === "CORRECAO_SOLICITADA";
  return <><Head t={item.titulo} s={`${item.membro_nome} · ${clockRange(item.inicia_em, item.termina_em)}`}><Tag c={color}>{title}</Tag></Head><div className={k("half")}>
    <div className={k("stats")} style={{ gridTemplateColumns: "repeat(3,1fr)" }}>{[[item.entradas, "Entradas"], [item.saidas, "Saídas"], [item.ocorrencias, "Ocorrências"]].map(([value, name]) => <div key={name}><b>{value}</b><span>{name}</span></div>)}</div>
    {item.motivo_correcao && <Note i="edit">Correção pedida: {item.motivo_correcao}</Note>}
    {mine ? <div className={k("stack")} style={{ marginTop: 16 }}><label className={k("field")}><span>Resumo corrigido</span><textarea value={text ?? item.resumo} maxLength={1200} onChange={(event) => setText(event.target.value)} /></label><Btn c="w" i="send" disabled={!(text ?? item.resumo).trim()} run={async () => { await send({ id: item.id, acao: "ENVIAR", resumo: (text ?? item.resumo).trim() }); say({ i: "check", t: "Correção enviada", s: "A liderança recebe um aviso" }); }}>Enviar correção</Btn></div>
      : <Block t="Resumo"><p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{item.resumo || <span className={k("mute")}>Nenhum resumo informado.</span>}</p></Block>}
    {review && <div className={k("duo")} style={{ marginTop: 20 }}><Btn c="s" i="edit" onClick={() => { setText(""); setFixing(true); }}>Pedir correção</Btn><Btn i="check" run={async () => { await send({ id: item.id, acao: "CONFIRMAR" }); say({ i: "check", t: "Relatório enviado ao pastor" }); }}>Confirmar</Btn></div>}</div>
    {fixing && <Sheet t="Pedir correção" onClose={() => { setFixing(false); setText(null); }} foot={<Btn c="w" i="send" disabled={!text?.trim()} run={async () => { await send({ id: item.id, acao: "CORRIGIR", motivo: text?.trim() }); return () => { setFixing(false); setText(null); say({ i: "send", t: "Correção pedida", s: item.membro_nome }); }; }}>Enviar</Btn>}><label className={k("field")}><span>O que precisa ser corrigido?</span><textarea value={text || ""} maxLength={1200} onChange={(event) => setText(event.target.value)} /></label></Sheet>}</>;
}

function Team({ gate }: { gate: Gate }) {
  const lot = gate.lot!, shift = lot.operator.escala, [sheet, setSheet] = useState<"" | "invite" | "rules">(""), [term, setTerm] = useState(""), [boss, setBoss] = useState(String(lot.config.responsavelUsuarioId || "")), [text, setText] = useState(lot.config.instrucoes || "");
  const team = lot.ministryMembers, others = team.filter((person) => person.id !== lot.operator.id && person.nome.toLocaleLowerCase("pt-BR").includes(term.trim().toLocaleLowerCase("pt-BR")));
  return <><Head t="Equipe e configuração" s={`${team.length} ${team.length === 1 ? "pessoa" : "pessoas"} no ministério`} /><div className={k("cols")}><div>
    {gate.can("configure") && <div className={k("list")} style={{ marginBottom: 6 }}><Item i="gear" t="Responsável e orientações" s={lot.config.responsavel?.nome || "Responsável automático pelo ministério"} onClick={() => setSheet("rules")} /></div>}
    {lot.config.instrucoes && <Note i="info"><span style={{ whiteSpace: "pre-wrap" }}>{lot.config.instrucoes}</span></Note>}
    <Block t="Integrantes" link={gate.can("helpers.manage") && shift && team.length > 1 && <button type="button" className={k("link")} onClick={() => setSheet("invite")}><Ic n="plus" s={17} />Escalar auxiliar</button>}><div className={k("list")}>{team.map((person) => <div key={person.id} className={k("item")}><Av p={face({ nome: person.nome, id: person.id })} /><span className={k("g")}><b className={k("b")}>{person.nome}</b><span className={k("mute sm")}>{person.papel === "LIDER" ? "Líder" : "Voluntário"}</span></span></div>)}</div>
      {!team.length && <Empty i="people" t="Ninguém no ministério ainda" s="Cadastre os integrantes em Ministérios para montar a equipe." />}</Block></div>
    <aside>{gate.can("helpers.manage") && !shift && <Note i="clock">Durante um plantão confirmado você pode chamar auxiliares por aqui.</Note>}</aside></div>
    {sheet === "invite" && shift && <Sheet t="Escalar auxiliar" onClose={() => setSheet("")}><p className={k("mute")} style={{ marginBottom: 12 }}>O convite vale para {shift.titulo}. Só pessoas do ministério aparecem aqui.</p>{team.length > 8 && <label className={k("search")}><Ic n="search" /><input type="search" value={term} placeholder="Nome" aria-label="Buscar pessoa" onChange={(event) => setTerm(event.target.value)} /></label>}
      <div className={k("list")}>{others.map((person) => <div key={person.id} className={k("item")}><Av p={face({ nome: person.nome, id: person.id })} /><b className={k("b g cut")}>{person.nome}</b><Btn c="s sml" run={async () => { await gate.invite(person.id, shift.escala_id); return () => { setSheet(""); say({ i: "send", t: "Convite enviado", s: person.nome }); }; }}>Convidar</Btn></div>)}</div></Sheet>}
    {sheet === "rules" && <Sheet t="Responsável e orientações" onClose={() => setSheet("")} foot={<Btn c="w" i="check" run={async () => { await gate.configure({ responsavelUsuarioId: Number(boss) || null, instrucoes: text.trim() }); return () => { setSheet(""); say({ i: "check", t: "Configuração salva" }); }; }}>Salvar</Btn>}><div className={k("stack")}>
      <label className={k("field")}><span>Responsável</span><select value={boss} onChange={(event) => setBoss(event.target.value)}><option value="">Automático pelo ministério</option>{lot.availableUsers.map((person) => <option key={person.id} value={person.id}>{person.nome}</option>)}</select></label>
      <label className={k("field")}><span>Orientações para a equipe</span><textarea value={text} maxLength={600} onChange={(event) => setText(event.target.value)} /></label></div></Sheet>}</>;
}
