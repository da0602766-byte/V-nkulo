"use client";
import { useEffect, useRef, useState } from "react";
import { useBrowserStorage } from "../../components/useBrowserStorage";
import { safeCentralDestination, type CentralData, type CentralMinistry } from "../../lib/community-central";
import { reportDestination, reportStatuses, rollingReportPeriod, type ReportArchiveResult, type ReportStatus } from "../../lib/management-reports";
import { ask, isAbort } from "../api";
import { k } from "../k";
import { visit } from "../nav";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { cap, moment } from "../time";
import { Block, Btn, Chips, Empty, Ic, Item, Note, Seg, Tag, Tog, Wait } from "../ui";
import { Confirmations, downloadCsv } from "./Chart";
import { Failed, Loading, Section } from "./parts";

const PERIODS = [["7", "7 dias"], ["30", "30 dias"], ["90", "90 dias"]] as const;
type Period = (typeof PERIODS)[number][0];
type Filter = { from: string; to: string; area: string; group: string; status: string };
type Saved = { name: string; filter: Filter };
type Plan = { frequencia: "SEMANAL" | "MENSAL"; dias: number; area: string; grupo: string; situacao: string; proxima_execucao: string };
const NONE: Filter = { from: "", to: "", area: "", group: "", status: "" };
const AREAS = [["", "Tudo"], ["cells", "Células"], ["parking", "Estacionamento"]] as const;
const TONE: Record<ReportStatus, string> = { RECEBIDO: "ok", PENDENTE: "bad", AGUARDANDO_LIDER: "warn", CORRECAO_SOLICITADA: "warn", ENVIADO_PASTOR: "v" };
const day = (value: string, year = false) => moment(value).toLocaleDateString("pt-BR", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}) }).replace(/\./g, "");
const query = (filter: Filter) => new URLSearchParams(Object.entries(filter).filter(([, value]) => value));
const people = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
function readSaved(raw: string | null): Saved[] {
  try {
    const list: unknown = JSON.parse(raw || "[]");
    if (Array.isArray(list)) return list.filter((item) => typeof item?.name === "string" && item.name.length <= 60 && Object.keys(NONE).every((key) => typeof item.filter?.[key] === "string")).slice(0, 8);
  } catch { /* preferência ilegível conta como nenhuma */ }
  return [];
}
/** Avisos e relatórios agendados chegam aqui com o recorte no endereço. */
function fromAddress(): Filter | null {
  if (typeof window === "undefined") return null;
  const values = new URLSearchParams(window.location.search), filter = Object.fromEntries(Object.keys(NONE).map((key) => [key, values.get(key) || ""])) as Filter;
  return Object.values(filter).some(Boolean) ? filter : null;
}

/** Confirmações do período e o histórico de Células e Estacionamento. */
export default function Reports({ preferenceKey, canSchedule, areas }: { preferenceKey: string; canSchedule: boolean; areas: string[] }) {
  const [period, setPeriod] = useState<Period>("30"), [state, setState] = useState<{ period: Period; data?: CentralData; cells?: ReportArchiveResult["metrics"] | null; error?: string } | null>(null), [turn, setTurn] = useState(0);
  const [picked, setPicked] = useState<CentralMinistry | null>(null), [planning, setPlanning] = useState(false), [filter, setFilter] = useState<Filter | null>(fromAddress);
  useEffect(() => {
    const controller = new AbortController(), { signal } = controller, range = rollingReportPeriod(Number(period), new Date());
    Promise.all([ask<CentralData>(`/api/pilot/central?days=${period}&view=reports`, { signal, fallback: "Os relatórios não abriram agora." }), ask<ReportArchiveResult>(`/api/pilot/relatorios?${new URLSearchParams({ ...range, area: "cells" })}`, { signal }).then((result) => result.metrics).catch((cause) => { if (isAbort(cause)) throw cause; return null; })])
      .then(([data, cells]) => setState({ period, data, cells })).catch((cause) => { if (!isAbort(cause)) setState({ period, error: (cause as Error).message }); });
    return () => controller.abort();
  }, [period, turn]);
  const data = state?.data, waiting = state?.period !== period, sum = (key: "confirmed" | "pending" | "absent") => data?.ministries.reduce((total, team) => total + team[key], 0) ?? 0;
  const teams = areas.includes("ministerios"), schedules = teams ? () => visit({ view: "ministerios", secao: null, tab: "escalas" }) : undefined;
  const history = () => document.getElementById("historico-relatorios")?.scrollIntoView({ behavior: "smooth", block: "start" });
  const numbers: [string | number, string, (() => void) | undefined][] = data ? [
    ...(data.capabilities.schedules ? [[sum("confirmed"), "Confirmações", schedules], [sum("pending"), "Pendentes", schedules], [sum("absent"), "Ausências", schedules]] as [number, string, (() => void) | undefined][] : []),
    ...(state?.cells ? [[`${state.cells.received}/${state.cells.expected}`, "Células com relatório", history] as [string, string, () => void]] : [])] : [];
  // O agendamento guarda o recorte que a pessoa está vendo no histórico.
  const shown = filter || { ...NONE, ...rollingReportPeriod(Number(period), new Date()) };
  return <Section t="Relatórios">
    <Chips label="Período" at={period} go={setPeriod} items={PERIODS.map(([id, t]) => ({ id, t }))} />
    {state?.error && !waiting ? <Failed error={state.error} retry={() => { setState(null); setTurn(turn + 1); }} /> : !data ? <Loading label="Somando os relatórios" rows={5} /> : <div aria-busy={waiting}>
      {numbers.length > 0 && <div className={k("nst")} style={{ margin: "16px 0 24px" }}>{numbers.map(([value, label, run]) => run ? <button key={label} type="button" onClick={run}><b className={k("num")}>{value}</b><span>{label}</span></button> : <div key={label}><b className={k("num")}>{value}</b><span>{label}</span></div>)}</div>}
      {data.errors.map((item) => <div key={item.section} style={{ marginBottom: 12 }}><Note i="alert">{item.message}</Note></div>)}
      {data.capabilities.schedules && <Confirmations data={data} />}
      <p className={k("mute sm")} style={{ marginTop: 14 }}>Últimos {period} dias{data.scope === "community" ? "" : `, ${data.scopeLabel.toLocaleLowerCase("pt-BR")}`}. Pendentes contam as escalas que ainda vão acontecer, e confirmar não comprova presença.</p>
      <div className={k("duo")} style={{ marginTop: 18, maxWidth: 420 }}><Btn c="s" i="dl" disabled={data.errors.length > 0} onClick={() => downloadCsv(data, "relatorio-da-comunidade")}>Baixar CSV</Btn>{canSchedule ? <Btn c="s" i="clock" onClick={() => setPlanning(true)}>Agendar</Btn> : <Btn c="s" i="note" onClick={() => window.print()}>Imprimir</Btn>}</div>
      {data.capabilities.ministries && data.ministries.length > 0 && <Block t="Por ministério"><div className={k("list")}>{data.ministries.map((team) => <Item key={team.id} i="flag" t={team.name} s={[team.leader || "Sem responsável", team.volunteers !== null && people(team.volunteers, "pessoa", "pessoas")].filter(Boolean).join(" · ")} end={data.capabilities.schedules ? <span className={k("mute sm num")}>{people(team.schedules, "escala", "escalas")}</span> : undefined} onClick={() => setPicked(team)} />)}</div>{data.limits.ministries && <p className={k("mute sm")} style={{ marginTop: 10 }}>Estes são os primeiros 200 ministérios.</p>}</Block>}
      <Archive key={filter ? JSON.stringify(filter) : period} days={Number(period)} filter={shown} custom={Boolean(filter)} setFilter={setFilter} preferenceKey={preferenceKey} />
      {data.areas.length > 0 && <Block t="Consultas por área"><div className={k("list")}>{data.areas.map((area) => <Item key={area.href} i="chart" t={area.label} s={area.description} href={safeCentralDestination(area.href)} />)}{canSchedule && <Item i="note" t="Imprimir ou salvar em PDF" s="Leva o que está nesta tela" onClick={() => window.print()} />}</div></Block>}
    </div>}
    {picked && data && <Sheet t={picked.name} onClose={() => setPicked(null)} foot={<><Btn c="s" i="dl" onClick={() => downloadCsv(data, `relatorio-${picked.id}`, picked)}>Baixar CSV</Btn>{teams && <Btn c="s" i="flag" onClick={() => { setPicked(null); visit({ view: "ministerios", secao: null, ministry: picked.id }); }}>Abrir</Btn>}</>}>
      <p className={k("mute")}>{picked.leader || "Sem responsável"} · {day(data.period.from)} a {day(data.period.to)}</p>
      <dl className={k("dados")}>{([["Pessoas na equipe", picked.volunteers], ...(data.capabilities.schedules ? [["Escalas no período", picked.schedules], ["Confirmações", picked.confirmed], ["Ausências", picked.absent], ["Pendentes, nas próximas", picked.pending], ["Substituições pedidas", picked.replacements]] : [])] as [string, number | null][]).map(([label, value]) => <div key={label}><dt>{label}</dt><dd className={k("num")}>{value ?? "Não disponível"}</dd></div>)}</dl></Sheet>}
    {planning && <PlanSheet filter={shown} days={Number(period)} onClose={() => setPlanning(false)} />}
  </Section>;
}

function Archive({ days, filter, custom, setFilter, preferenceKey }: { days: number; filter: Filter; custom: boolean; setFilter: (filter: Filter | null) => void; preferenceKey: string }) {
  const [page, setPage] = useState(1), [compare, setCompare] = useState(false), [turn, setTurn] = useState(0), [sheet, setSheet] = useState(false), [notes, setNotes] = useState<{ title: string; text: string } | null>(null), [busy, setBusy] = useState("");
  const [saved, setSaved] = useBrowserStorage(`report-filters:${preferenceKey}`, readSaved);
  const address = `/api/pilot/relatorios?${query(filter)}&page=${page}${compare ? "&compare=1" : ""}`, [state, setState] = useState<{ address: string; data?: ReportArchiveResult; error?: string } | null>(null);
  const came = useRef(custom);
  useEffect(() => {
    const controller = new AbortController();
    ask<ReportArchiveResult>(address, { signal: controller.signal, fallback: "O histórico não abriu agora." }).then((data) => {
      setState({ address, data });
      if (came.current) { came.current = false; window.setTimeout(() => document.getElementById("historico-relatorios")?.scrollIntoView({ block: "start" }), 60); }
    }).catch((cause) => { if (!isAbort(cause)) setState({ address, error: (cause as Error).message }); });
    return () => controller.abort();
  }, [address, turn]);
  const data = state?.data, waiting = state?.address !== address;
  const apply = (next: Filter | null) => { setPage(1); setFilter(next); };
  const take = async (format: "csv" | "xlsx") => {
    if (busy) return;
    setBusy(format);
    try {
      const response = await fetch(`/api/pilot/relatorios?${query(filter)}&format=${format}`, { cache: "no-store" });
      if (!response.ok) throw new Error(((await response.json().catch(() => null)) as { error?: string } | null)?.error || "Não foi possível baixar agora.");
      const url = URL.createObjectURL(await response.blob()), link = document.createElement("a");
      link.href = url; link.download = `historico-de-relatorios.${format}`; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      say({ i: "dl", t: "Planilha pronta", s: "O arquivo foi para os seus downloads" });
    } catch (cause) { sayError(cause); } finally { setBusy(""); }
  };
  const chosen = [filter.group, AREAS.find(([id]) => id && id === filter.area)?.[1], filter.status && reportStatuses[filter.status as ReportStatus]].filter(Boolean).join(" · ");
  return <Block id="historico-relatorios" t="Histórico de Células e Estacionamento" link={<button type="button" className={k("link")} aria-haspopup="dialog" onClick={() => setSheet(true)}><Ic n="filter" s={18} />Filtrar</button>}>
    {custom && <div className={k("row between")} style={{ marginBottom: 6 }}><span className={k("mute sm")}>{[filter.from && filter.to ? `${day(filter.from, true)} a ${day(filter.to, true)}` : "", chosen].filter(Boolean).join(" · ") || "Recorte aplicado"}</span><button type="button" className={k("link")} onClick={() => apply(null)}>Limpar</button></div>}
    {state?.error && !waiting ? <Failed error={state.error} retry={() => { setState(null); setTurn(turn + 1); }} /> : !data ? <Wait label="Buscando os relatórios" rows={4} /> : <div aria-busy={waiting}>
      <div className={k("nst")} style={{ margin: "6px 0 14px" }}>{([[`${data.metrics.received}/${data.metrics.expected}`, "Recebidos"], [data.metrics.overdue, "Atrasados"], [data.metrics.reviewing, "Em revisão"], [data.metrics.correcting, "Para corrigir"]] as const).map(([value, label]) => <div key={label}><b className={k("num")}>{value}</b><span>{label}</span></div>)}</div>
      {data.rows.length ? <div className={k("list")}>{data.rows.map((row) => <div key={`${row.area}:${row.id}:${row.groupId}:${row.day}`} className={k("item ln2")}><a className={k("item ln2 g")} style={{ padding: 0, border: 0 }} href={reportDestination(row)}><span className={k("icn")}><Ic n={row.area === "cells" ? "circle3" : "car"} s={20} /></span><span className={k("g")}><b className={k("b")}>{row.area === "cells" ? row.title : row.groupName || row.title}</b><span className={k("mute sm")}>{[day(row.day), row.happened === null ? "" : row.happened ? `${row.firstCount} presentes${Number(row.secondCount) ? `, ${people(Number(row.secondCount), "visitante", "visitantes")}` : ""}` : "Não aconteceu", row.responsible || "Responsável a definir"].filter(Boolean).join(" · ")}</span></span><Tag c={TONE[row.status]}>{reportStatuses[row.status]}</Tag></a>
        {row.notes && <button type="button" className={k("ib")} aria-label={`Observações de ${row.title}`} onClick={() => setNotes({ title: row.title, text: row.notes })}><Ic n="note" s={20} /></button>}</div>)}</div>
        : <Empty i="search" t="Nenhum relatório neste recorte" s={custom ? "Mude o período ou limpe os filtros." : "Quando um encontro ou plantão terminar, o relatório aparece aqui."} />}
      {data.total > data.pageSize && <div className={k("row between")} style={{ marginTop: 10 }}><Btn c="s sml" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</Btn><span className={k("mute sm num")}>{page} de {Math.ceil(data.total / data.pageSize)}</span><Btn c="s sml" disabled={page * data.pageSize >= data.total} onClick={() => setPage(page + 1)}>Próxima</Btn></div>}
      {data.comparison && <Compare data={data} parking={filter.area === "parking"} />}
      <div className={k("row")} style={{ marginTop: 14, gap: 8, flexWrap: "wrap" }}><Btn c="s sml" i="chart" onClick={() => setCompare(!compare)}>{compare ? "Fechar comparação" : "Comparar períodos"}</Btn><Btn c="s sml" i="dl" disabled={!data.total || Boolean(busy)} onClick={() => void take("csv")}>CSV</Btn><Btn c="s sml" i="dl" disabled={!data.total || Boolean(busy)} onClick={() => void take("xlsx")}>Excel</Btn></div></div>}
    {sheet && <FilterSheet filter={filter} days={days} saved={saved} setSaved={setSaved} apply={(next) => { setSheet(false); apply(next); }} onClose={() => setSheet(false)} />}
    {notes && <Sheet t={notes.title} onClose={() => setNotes(null)}><p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{notes.text}</p></Sheet>}
  </Block>;
}

function Compare({ data, parking }: { data: ReportArchiveResult; parking: boolean }) {
  const { previous, visitors } = data.comparison!;
  const rows: { t: string; now: number; before: number; of?: [number, number] }[] = [
    { t: "Relatórios recebidos", now: data.metrics.received, before: previous.metrics.received, of: [data.metrics.expected, previous.metrics.expected] },
    ...(parking ? [] : [{ t: "Presenças nas células", now: data.metrics.attendance, before: previous.metrics.attendance }]),
    ...(visitors ? [{ t: "Visitantes integrados", now: visitors.current.integrated, before: visitors.previous.integrated, of: [visitors.current.registered, visitors.previous.registered] as [number, number] }] : [])];
  return <div className={k("card rise")} style={{ marginTop: 14 }}><p className={k("mute sm")} style={{ marginBottom: 14 }}>Comparado com {day(previous.period.from)} a {day(previous.period.to)}.</p>
    <div className={k("vb")}>{rows.map((row) => { const top = Math.max(1, row.now, row.before, ...(row.of || [])); return <div key={row.t}><b className={k("b sm")}>{row.t}</b>{([["Agora", row.now, row.of?.[0], "var(--act)"], ["Antes", row.before, row.of?.[1], "var(--mute)"]] as const).map(([label, value, of, color]) => <div key={label} style={{ marginTop: 6 }}><span className={k("row between sm")}><span className={k("mute")}>{label}</span><b className={k("num")}>{value}{of !== undefined && ` de ${of}`}</b></span><div className={k("bar")}><i style={{ width: `${value / top * 100}%`, background: color }} /></div></div>)}</div>; })}</div></div>;
}

function FilterSheet({ filter, days, saved, setSaved, apply, onClose }: { filter: Filter; days: number; saved: Saved[]; setSaved: (next: (items: Saved[]) => Saved[]) => void; apply: (filter: Filter | null) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(filter), [name, setName] = useState(""), set = (next: Partial<Filter>) => setDraft({ ...draft, ...next });
  const span = (Date.parse(draft.to) - Date.parse(draft.from)) / 86_400_000, problem = !(span >= 0) ? "A data final precisa ser depois da inicial." : span > 365 ? "Escolha até 366 dias." : "";
  return <Sheet t="Filtrar o histórico" onClose={onClose} foot={<Btn disabled={Boolean(problem)} onClick={() => apply({ ...draft, group: draft.group.trim() })}>Aplicar</Btn>}>
    <div className={k("stack")}>
      <div className={k("duo")}><label className={k("field")}><span>De</span><input type="date" value={draft.from} onChange={(event) => set({ from: event.target.value })} /></label><label className={k("field")}><span>Até</span><input type="date" value={draft.to} onChange={(event) => set({ to: event.target.value })} /></label></div>
      {problem ? <p className={k("mute sm")} role="status">{problem}</p> : null}
      <Chips c="solto" label="Área" at={draft.area as "" | "cells" | "parking"} go={(area) => set({ area })} items={AREAS.map(([id, t]) => ({ id, t }))} />
      <label className={k("field")}><span>Situação</span><select value={draft.status} onChange={(event) => set({ status: event.target.value })}><option value="">Todas</option>{Object.entries(reportStatuses).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <label className={k("field")}><span>Célula ou plantão</span><input type="search" maxLength={120} placeholder="Nome do grupo" value={draft.group} onChange={(event) => set({ group: event.target.value })} /></label>
      {saved.length > 0 && <div><div className={k("lab")}>Filtros salvos</div><div className={k("list")}>{saved.map((item) => <div key={item.name} className={k("item ln2")}><button type="button" className={k("g toque")} onClick={() => apply(item.filter)}><b className={k("b")}>{item.name}</b><span className={k("mute sm")}>{[day(item.filter.from || new Date().toISOString().slice(0, 10)), item.filter.to && day(item.filter.to)].filter(Boolean).join(" a ")}</span></button><button type="button" className={k("ib")} aria-label={`Apagar o filtro ${item.name}`} onClick={() => setSaved((items) => items.filter((other) => other.name !== item.name))}><Ic n="trash" s={19} /></button></div>)}</div></div>}
      <div className={k("row")} style={{ alignItems: "flex-end", gap: 8 }}><label className={k("field g")}><span>Salvar estes filtros como</span><input maxLength={60} placeholder={`Últimos ${days} dias`} value={name} onChange={(event) => setName(event.target.value)} /></label><Btn c="s sml" disabled={!name.trim() || Boolean(problem)} onClick={() => { const label = name.trim(); setSaved((items) => [{ name: label, filter: draft }, ...items.filter((item) => item.name !== label)].slice(0, 8)); setName(""); say({ i: "check", t: "Filtro salvo", s: "Fica guardado neste aparelho" }); }}>Salvar</Btn></div>
    </div>
  </Sheet>;
}

const hourOf = (run: string) => new Date(run).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
/** O resumo automático chega nos avisos de quem assina. */
function PlanSheet({ filter, days, onClose }: { filter: Filter; days: number; onClose: () => void }) {
  const [plan, setPlan] = useState<Plan | null>(null), [ready, setReady] = useState(false), [error, setError] = useState(""), [every, setEvery] = useState(0), [hour, setHour] = useState("09:00"), [span, setSpan] = useState(String(days)), [same, setSame] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    ask<{ schedule: Plan | null }>("/api/pilot/relatorios/agendamento", { signal: controller.signal, fallback: "O agendamento não abriu agora." }).then(({ schedule }) => {
      if (schedule) { setPlan(schedule); setEvery(schedule.frequencia === "MENSAL" ? 1 : 0); setHour(hourOf(schedule.proxima_execucao)); setSpan(String(schedule.dias)); setSame(Boolean(schedule.area || schedule.grupo || schedule.situacao)); }
      setReady(true);
    }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, []);
  const total = Number(span), scoped = Boolean(filter.area || filter.group || filter.status), bad = !Number.isInteger(total) || total < 1 || total > 366 || !/^\d{2}:\d{2}$/.test(hour);
  const kept = same && plan && !scoped ? { area: plan.area, grupo: plan.grupo, situacao: plan.situacao } : same ? { area: filter.area, grupo: filter.group, situacao: filter.status } : { area: "", grupo: "", situacao: "" };
  const save = async () => {
    const result = await ask<{ schedule: Plan }>("/api/pilot/relatorios/agendamento", { method: "PUT", body: { frequencia: every ? "MENSAL" : "SEMANAL", dias: total, horario: hour, ...kept }, fallback: "Não foi possível agendar." });
    const next = new Date(result.schedule.proxima_execucao);
    return () => { onClose(); say({ i: "clock", t: "Relatório agendado", s: `Chega ${cap(next.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" })).toLocaleLowerCase("pt-BR")}` }); };
  };
  const stop = async () => { await ask("/api/pilot/relatorios/agendamento", { method: "PUT", body: { frequencia: "DESATIVADO" }, fallback: "Não foi possível desativar." }); return () => { onClose(); say({ i: "x", t: "Agendamento desativado" }); }; };
  return <Sheet t="Agendar relatório" onClose={onClose} foot={ready ? <>{plan && <Btn c="s" run={stop}>Desativar</Btn>}<Btn disabled={bad} run={save}>{plan ? "Salvar" : "Agendar"}</Btn></> : undefined}>
    {error ? <Note i="alert">{error}</Note> : !ready ? <Wait label="Consultando o agendamento" rows={2} /> : <div className={k("stack")}>
      <Seg label="Frequência" items={["Toda semana", "Todo mês"]} at={every} go={setEvery} />
      <label className={k("field")}><span>Horário</span><input type="time" value={hour} onChange={(event) => setHour(event.target.value)} /></label>
      <label className={k("field")}><span>Dias que entram no resumo</span><input type="number" inputMode="numeric" min={1} max={366} value={span} onChange={(event) => setSpan(event.target.value)} /></label>
      {(scoped || (plan && (plan.area || plan.grupo || plan.situacao))) && <div className={k("card")} style={{ padding: "4px 16px" }}><Tog t="Usar os filtros do histórico" s="Área, grupo e situação" on={same} go={setSame} /></div>}
      <p className={k("mute sm")}>{every ? "Chega nos seus avisos no primeiro dia do mês" : "Chega nos seus avisos toda segunda-feira"}, no horário de Brasília.{plan && ` O próximo sai em ${new Date(plan.proxima_execucao).toLocaleDateString("pt-BR", { day: "numeric", month: "long", timeZone: "America/Sao_Paulo" })}, às ${hourOf(plan.proxima_execucao)}.`}</p></div>}
  </Sheet>;
}
