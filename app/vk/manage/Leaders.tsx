"use client";
import { useCallback, useEffect, useState } from "react";
import { ask, isAbort } from "../api";
import { Av, first, HqM, LEVELS } from "../face";
import { AccessSheet } from "../Hier";
import { k } from "../k";
import LevelSheet from "../people/Level";
import { abilities, personFace, serviceLine, serviceName, type People, type Person } from "../people/model";
import { formatOfficialTitle } from "../../lib/official-badge";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { agoLong, moment } from "../time";
import { Block, Btn, Empty, Ic, Note, Tag, Tog, Wait } from "../ui";
import { Bars } from "./Chart";
import { Failed, Loading, Section } from "./parts";

type Leader = { vinculo: number; id: number; nome: string; foto: string; titulo: string; nivel: number; funcao: string; ministerio: string; lidera: boolean; administra: boolean; responsavel: boolean };
type Data = { pessoas: Leader[]; pastoral: string[]; history: { id: number; evento: string; criado_em: string; autor_nome: string | null }[]; canManage: boolean };
const EVENTS: Record<string, string> = { OFICIAL_COMUNIDADE_ATUALIZADO: "mudou uma função ou permissão", PERFIL_DA_COMUNIDADE_ATUALIZADO: "atualizou o perfil da comunidade", TEMA_DA_COMUNIDADE_ATUALIZADO: "mudou a aparência", PROPRIETARIO_REMOVEU_MEMBRO_DA_COMUNIDADE: "removeu uma pessoa da comunidade" };
const names = (list: string[]) => { const some = list.slice(0, 6).map(first), more = list.length - some.length; return more ? `${some.join(", ")} e mais ${more}` : some.join(", ").replace(/, ([^,]*)$/, " e $1"); };

/** Quem conduz o quê, do nível mais alto para o mais simples. */
export default function Leaders({ now, canPeople, canCharts, onChanged }: { now: number; canPeople: boolean; canCharts: boolean; onChanged: () => void }) {
  const [data, setData] = useState<Data | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0);
  const [picked, setPicked] = useState<{ person: Person; data: People } | null>(null), [opening, setOpening] = useState(0), [adding, setAdding] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    ask<Data>("/api/pilot/leadership", { signal: controller.signal, fallback: "A liderança não abriu agora." }).then((next) => { setData(next); setError(""); }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, [turn]);
  const reload = useCallback(() => setTurn((value) => value + 1), []);
  const open = async (membership: number) => {
    if (opening) return;
    setOpening(membership);
    try {
      const result = await ask<People>(`/api/pilot/pessoas?aba=todos&pessoa=${membership}`, { fallback: "Não foi possível abrir esta pessoa." }), person = result.people?.[0];
      if (!person) throw new Error("Esta pessoa não está mais na comunidade.");
      setAdding(false); setPicked({ person, data: result });
    } catch (cause) { sayError(cause); } finally { setOpening(0); }
  };
  const line = (item: Leader) => { const title = item.titulo ? formatOfficialTitle(item.titulo) : ""; return [title && title !== LEVELS[item.nivel] ? title : "", item.funcao && serviceName(item.funcao), item.ministerio].filter(Boolean).join(" · ") || (data?.pastoral.includes(item.nome) ? "Liderança pastoral" : item.lidera ? "Liderança" : item.administra ? "Administração" : "Sem função de serviço"); };
  const row = (item: Leader) => {
    const inner = <><Av p={{ id: item.id, nome: item.nome, foto: item.foto || null, h: item.nivel }} z={42} /><span className={k("g")}><b className={k("b")}>{item.nome}</b><span className={k("mute sm")}>{line(item)}</span></span>{item.responsavel ? <Tag c="v">Responsável</Tag> : item.administra ? <Tag>Administra</Tag> : canPeople && <Ic n="next" s={16} c="mute" />}</>;
    return canPeople ? <button key={item.vinculo} type="button" className={k("item ln2")} aria-busy={opening === item.vinculo || undefined} onClick={() => void open(item.vinculo)}>{inner}</button> : <div key={item.vinculo} className={k("item ln2")}>{inner}</div>;
  };
  const canAdd = Boolean(data?.canManage) && canPeople;
  return <Section t="Lideranças e funções">
    {!data ? error ? <Failed error={error} retry={reload} /> : <Loading label="Carregando a liderança" rows={6} /> : <>
      {[5, 4, 3, 2, 1, 0].map((level) => { const list = data.pessoas.filter((item) => item.nivel === level); return list.length ? <div key={level}><div className={k("hqgl")}><HqM h={level} z={26} /><b>{level ? LEVELS[level] : "Sem nível"}</b><span className={k("mute sm num")}>{list.length}</span></div><div className={k("list")}>{list.map(row)}</div></div> : null; })}
      {!data.pessoas.length && <Empty i="medalha" t="Ninguém recebeu uma função ainda" s="Dê um nível ou uma função para quem ajuda a conduzir a comunidade." />}
      {canAdd && <div style={{ marginTop: 14 }}><Btn c="s sml" i="plus" onClick={() => setAdding(true)}>Adicionar liderança</Btn></div>}
      {data.pastoral.length > 0 && <div style={{ marginTop: 18 }}><Note c="v" i="lock">Assuntos pastorais hoje abrem para {names(data.pastoral)}.</Note></div>}
      {canCharts && <Charts />}
      {data.history.length > 0 && <Block t="Mudanças recentes"><ol className={k("thread")}>{data.history.slice(0, 8).map((item) => <li key={item.id} className={k("done")}><span className={k("dt")}><Ic n="check" s={14} /></span><b className={k("b")}>{item.autor_nome || "Vínkulo"} {EVENTS[item.evento] || "fez uma mudança"}</b><p className={k("mute sm")}>{agoLong(item.criado_em, now)}</p></li>)}</ol></Block>}</>}
    {adding && <PickSheet busy={opening} onPick={(id) => void open(id)} onClose={() => setAdding(false)} />}
    {picked && (picked.person.canEditHierarchy ? <LevelSheet person={picked.person} data={picked.data} onSaved={async () => { reload(); onChanged(); }} onClose={() => setPicked(null)} />
      : <AccessSheet p={personFace(picked.person)} keys={abilities(picked.person, picked.data.hierarchy || null)} mine={picked.data.me?.id === picked.person.usuario_id} note={serviceLine(picked.person)} onClose={() => setPicked(null)} />)}
  </Section>;
}

/** Quem vai receber um nível ou uma função: só gente que já participa. */
function PickSheet({ busy, onPick, onClose }: { busy: number; onPick: (membership: number) => void; onClose: () => void }) {
  const [term, setTerm] = useState(""), [list, setList] = useState<{ term: string; people: Person[] } | null>(null), [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController(), timer = window.setTimeout(() => {
      const query = new URLSearchParams({ aba: "todos", limite: "30", ...(term.trim() ? { busca: term.trim() } : {}) });
      ask<People>(`/api/pilot/pessoas?${query}`, { signal: controller.signal, fallback: "Não foi possível buscar pessoas." }).then((data) => { setList({ term, people: data.people }); setError(""); }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    }, term ? 300 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [term]);
  return <Sheet full t="Adicionar liderança" onClose={onClose}>
    <label className={k("search")}><Ic n="search" /><input type="search" placeholder="Nome da pessoa" aria-label="Buscar pessoa" value={term} onChange={(event) => setTerm(event.target.value)} /></label>
    {error ? <p className={k("mute")} role="alert" style={{ padding: "18px 4px" }}>{error}</p> : !list || list.term !== term ? <div style={{ marginTop: 12 }}><Wait label="Buscando pessoas" rows={5} /></div> : list.people.length ? <div className={k("list")} style={{ marginTop: 8 }}>{list.people.map((person) => <button key={person.membership_id} type="button" className={k("item ln2")} aria-busy={busy === person.membership_id || undefined} disabled={!person.canEditHierarchy} onClick={() => onPick(person.membership_id)}>
      <Av p={personFace(person)} z={42} /><span className={k("g")}><b className={k("b")}>{person.nome}</b><span className={k("mute sm")}>{person.canEditHierarchy ? serviceLine(person) || LEVELS[personFace(person).h || 0] : "Só quem está acima pode mudar"}</span></span><Ic n="next" s={16} c="mute" /></button>)}</div> : <p className={k("mute")} style={{ padding: "22px 4px" }}>Ninguém com esse nome.</p>}
  </Sheet>;
}

type Pastoral = { canViewCharts: boolean; canManageAccess: boolean; metrics?: { members: number; visitors: number; posts30d: number; upcomingEvents: number; ministries: number; cells: number }; series?: { month: string; label: string; posts: number; events: number }[];
  pastors?: { usuario_id: number; nome: string; acesso_concedido: number }[]; cellReports?: { id: number; data_reuniao: string; aconteceu: number; presentes: number; visitantes: number; observacoes: string; celula_nome: string; enviado_por_nome: string }[] };
/** Indicadores pastorais: só quem criou a comunidade e os pastores liberados por ela. */
function Charts() {
  const [data, setData] = useState<Pastoral | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0), [report, setReport] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    ask<Pastoral>("/api/pilot/pastoral-dashboard", { signal: controller.signal, fallback: "Os indicadores não abriram agora." }).then((next) => { setData(next); setError(""); }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, [turn]);
  if (!data) return <Block t="Indicadores pastorais">{error ? <Failed error={error} retry={() => setTurn(turn + 1)} /> : <Loading label="Somando os indicadores" rows={2} />}</Block>;
  if (!data.canViewCharts || !data.metrics) return <Block t="Indicadores pastorais"><Note i="lock">Somente quem criou esta comunidade pode liberar os gráficos para outros pastores.</Note></Block>;
  const { metrics } = data, months = (data.series || []).filter((item) => item.posts + item.events > 0), chosen = data.cellReports?.find((item) => item.id === report);
  const grant = async (id: number, enabled: boolean) => {
    const put = (value: boolean) => setData((current) => current && { ...current, pastors: current.pastors?.map((item) => item.usuario_id === id ? { ...item, acesso_concedido: value ? 1 : 0 } : item) });
    put(enabled);
    try { await ask("/api/pilot/pastoral-dashboard", { method: "PATCH", body: { userId: id, enabled } }); say({ i: enabled ? "chart" : "lock", t: enabled ? "Acesso aos indicadores liberado" : "Acesso aos indicadores retirado" }); }
    catch (cause) { put(!enabled); sayError(cause); }
  };
  return <>
    <Block t="Indicadores pastorais"><div className={k("nst seis")}>{([[metrics.members, "Membros ativos"], [metrics.visitors, "Visitantes"], [metrics.posts30d, "Publicações em 30 dias"], [metrics.upcomingEvents, "Próximos eventos"], [metrics.ministries, "Ministérios"], [metrics.cells, "Células"]] as const).map(([value, label]) => <div key={label}><b className={k("num")}>{value}</b><span>{label}</span></div>)}</div>
      {months.length > 0 && <div style={{ marginTop: 22 }}><h3 style={{ marginBottom: 12 }}>Atividade nos últimos seis meses</h3><Bars series={[{ color: "var(--act)", name: "Publicações", unit: "publicações" }, { color: "#D99A2B", name: "Eventos", unit: "eventos" }]} rows={months.map((item) => ({ id: item.month, name: item.label, note: `${item.posts} e ${item.events}`, values: [item.posts, item.events] }))} /></div>}</Block>
    {(data.cellReports || []).length > 0 && <Block t="Relatórios das células"><div className={k("list")}>{data.cellReports!.slice(0, 10).map((item) => <button key={item.id} type="button" className={k("item ln2")} onClick={() => setReport(item.id)}><span className={k("icn")}><Ic n="circle3" s={20} /></span><span className={k("g")}><b className={k("b")}>{item.celula_nome}</b><span className={k("mute sm")}>{moment(item.data_reuniao).toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(".", "")} · {item.aconteceu ? `${item.presentes} presentes, ${item.visitantes} visitantes` : "Encontro não realizado"}</span></span><Ic n="next" s={16} c="mute" /></button>)}</div></Block>}
    {data.canManageAccess && (data.pastors || []).length > 0 && <Block t="Quem vê os indicadores"><p className={k("mute sm")} style={{ marginBottom: 6 }}>Você vê sempre. Cada liberação vale só para esta comunidade.</p><div className={k("card")} style={{ padding: "4px 16px" }}>{data.pastors!.map((item) => <Tog key={item.usuario_id} t={item.nome} on={Boolean(item.acesso_concedido)} go={(value) => void grant(item.usuario_id, value)} />)}</div></Block>}
    {chosen && <Sheet t={chosen.celula_nome} onClose={() => setReport(0)}><p className={k("mute")}>{moment(chosen.data_reuniao).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })} · {chosen.enviado_por_nome}</p><div className={k("card")} style={{ marginTop: 14 }}><p>{chosen.aconteceu ? `${chosen.presentes} presentes e ${chosen.visitantes} visitantes.` : "O encontro não aconteceu."}</p>{chosen.observacoes && <p className={k("mute")} style={{ marginTop: 8, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{chosen.observacoes}</p>}</div></Sheet>}
  </>;
}
