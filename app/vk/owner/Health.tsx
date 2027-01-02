"use client";
import { useState } from "react";
import type { OperationalDashboard } from "../../lib/operational-dashboard-types";
import { ask } from "../api";
import { k } from "../k";
import { say } from "../say";
import Sheet from "../Sheet";
import { agoLong, moment } from "../time";
import { Btn, Chips, Empty, Head, Ic, Icn, Note, Tabs, Tag, Tog, Wait } from "../ui";
import { Deliveries } from "./charts";
import { readAudit, useLoad } from "./data";
import { date, has, human, plural, safeJson, text, type Go, type OwnerOverview, type Row } from "./model";

const TABS = [["resumo", "Resumo"], ["entregas", "Notificações"], ["registro", "Registro de ações"], ["limpeza", "Limpeza"]] as const;
type Tab = (typeof TABS)[number][0];
const SETTINGS = ["integracoes", "email"];
/** Se o sistema está de pé, o que falhou e quem fez o quê. */
export default function Health({ sub, go, now, overview, onChanged }: { sub: string; go: Go; now: number; overview: OwnerOverview | undefined; onChanged: () => void }) {
  const at: Tab = TABS.some(([id]) => id === sub) ? sub as Tab : "resumo";
  return <><Head t="Saúde" s="O que está funcionando e o que precisa de cuidado." /><Tabs label="Partes da saúde" items={TABS} at={at} go={(id) => go("saude", id === "resumo" ? "" : id)} />
    <div style={{ marginTop: 18 }}>{at === "resumo" ? overview ? <div className={k("list olist")}>{overview.saude.map((item) => <button key={item.id} type="button" className={k("item")} onClick={() => SETTINGS.includes(item.sub) ? go("ajustes", "integracoes") : go("saude", item.sub)}><Icn n={item.estado === "ok" ? "check" : item.estado === "atencao" ? "alert" : "minus"} c={item.estado === "ok" ? "ok" : item.estado === "atencao" ? "bad" : ""} /><span className={k("g")}><b className={k("b")}>{item.nome}</b><span className={k("mute sm")}>{item.texto}</span></span><Tag c={item.estado === "ok" ? "ok" : item.estado === "atencao" ? "bad" : ""}>{item.estado === "ok" ? "Certo" : item.estado === "atencao" ? "Atenção" : "Desligado"}</Tag></button>)}</div> : <Wait label="Conferindo o sistema" rows={5} />
      : at === "entregas" ? <Deliver now={now} /> : at === "registro" ? <Log now={now} /> : <Cleanup now={now} onChanged={onChanged} />}</div></>;
}
const Failed = ({ error, load }: { error: string; load: () => Promise<unknown> }) => <Note i="alert" c="warn">{error} <button type="button" className={k("link")} onClick={() => void load()}>Tentar de novo</button></Note>;
const length = (seconds: number | null) => seconds == null ? "Sem medida" : seconds < 60 ? `${Math.round(seconds)} s` : `${Math.round(seconds / 60)} min`;
const PUSH: Record<string, [string, string]> = { ACEITO: ["Entregue", "ok"], FALHA: ["Falhou", "bad"], EXPIRADA: ["Expirou", ""], PENDENTE: ["Na fila", "warn"], PROCESSANDO: ["Enviando", "warn"], CANCELADA: ["Cancelada", ""] };
function Deliver({ now }: { now: number }) {
  const [period, setPeriod] = useState<"24h" | "7d">("24h"), [channel, setChannel] = useState<"all" | "web" | "android">("all");
  const { data, error, load } = useLoad((signal) => ask<OperationalDashboard>(`/api/proprietario/operacao?period=${period}&channel=${channel}`, { signal, fallback: "Não foi possível medir agora." }), `${period}${channel}`, 30000);
  const at = (value: string) => { const time = moment(value); return period === "24h" ? time.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : time.toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(/ de |\./g, " ").trim(); };
  return <><Chips label="Período" at={period} go={setPeriod} items={[{ id: "24h", t: "24 horas" }, { id: "7d", t: "7 dias" }]} /><Chips label="Aparelho" at={channel} go={setChannel} items={[{ id: "all", t: "Todos" }, { id: "web", t: "Navegador" }, { id: "android", t: "Android" }]} />
    <div style={{ height: 16 }} />{error && <Failed error={error} load={load} />}{!data ? !error && <Wait label="Medindo as entregas" rows={5} /> : <>
      <section className={k("okpi")} aria-label="Notificações no celular"><div><span>Entregues</span><b className={k("num")}>{data.acceptanceRate == null ? "Sem envio" : `${Math.round(data.acceptanceRate)}%`}</b><small>{plural(data.counts.ACEITO, "aceita", "aceitas")}</small></div><div><span>Falharam</span><b className={k("num")}>{data.counts.FALHA}</b><small>{plural(data.retried, "tentada de novo", "tentadas de novo")}</small></div><div><span>Na fila</span><b className={k("num")}>{data.queue.pending}</b><small>{data.queue.oldestPendingAt ? `Desde ${agoLong(data.queue.oldestPendingAt, now)}` : "Nada esperando"}</small></div><div><span>Tempo médio</span><b className={k("num")}>{length(data.meanAcceptanceSeconds)}</b><small>{data.maxAcceptanceSeconds == null ? "Ainda sem medida" : `O maior foi ${length(data.maxAcceptanceSeconds)}`}</small></div></section>
      {!data.schedulerHealthy && <div style={{ marginTop: 14 }}><Note i="alert" c="warn">O envio automático não rodou nos últimos minutos.{data.lastScheduledAt ? ` A última vez foi ${agoLong(data.lastScheduledAt, now)}.` : ""}</Note></div>}
      <section className={k("ocard")} style={{ marginTop: 16 }}><header><div><h2>Entregas</h2><p>{period === "24h" ? "Últimas 24 horas" : "Últimos 7 dias"}</p></div></header><Deliveries points={data.series.map((item) => ({ label: at(item.at), full: date(item.at, true), ok: item.accepted, bad: item.failed }))} /></section>
      <section className={k("ocard")} style={{ marginTop: 16 }}><header><div><h2>Últimos envios</h2></div></header>{data.recent.length ? <div className={k("list")}>{data.recent.map((item) => <div key={item.id} className={k("item ln2")}><Icn n={item.channel === "android" ? "phone" : "grid"} s={20} /><span className={k("g")}><b className={k("b")}>{item.channel === "android" ? "Android" : "Navegador"}</b><span className={k("mute sm")}>{[agoLong(item.updatedAt, now), item.attempts > 1 && `${item.attempts} tentativas`, item.reason && human(item.reason)].filter(Boolean).join(" · ")}</span></span><Tag c={PUSH[item.state]?.[1]}>{PUSH[item.state]?.[0] || human(item.state)}</Tag></div>)}</div> : <p className={k("mute sm")}>Nenhum envio neste período.</p>}</section></>}</>;
}
const bad = (row: Row) => !["SUCESSO", "OK", "INICIADO", ""].includes(text(row.resultado)), SAFE = /SENHA|LOGIN|ACESSO|SESSAO|CREDENCIA|PASSWORD/;
const LOG = { tudo: ["Tudo", () => true], falhas: ["Falhas", bad], acesso: ["Senhas e acesso", (row: Row) => SAFE.test(text(row.evento))], comunidades: ["Comunidades e planos", (row: Row) => /COMUNIDADE|PLANO|ASSINATURA|LOG1/.test(text(row.evento))], exclusoes: ["Exclusões", (row: Row) => /EXCLU|REMOV|APAG/.test(text(row.evento))] } as const;
/** Nunca mostra o que parece segredo, mesmo que alguém tenha gravado por engano. */
const details = (row: Row) => Object.entries(safeJson(row.metadados)).filter(([key, value]) => !/senha|token|hash|secret|chave|cpf|password/i.test(key) && ["string", "number", "boolean"].includes(typeof value)).slice(0, 12);
const label = (key: string) => human(key.replace(/([a-z])([A-Z])/g, "$1_$2"));
function Log({ now }: { now: number }) {
  const { data, error, load } = useLoad(readAudit), [query, setQuery] = useState(""), [at, setAt] = useState<keyof typeof LOG>("tudo"), [shown, setShown] = useState(30), [picked, setPicked] = useState<Row | null>(null);
  const list = data?.audit.filter((row) => LOG[at][1](row) && has({ ...row, nome: human(row.evento) }, query, ["nome", "evento", "usuario_nome", "comunidade_nome"])) || [];
  return <><label className={k("search")}><Ic n="search" /><input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setShown(30); }} placeholder="Buscar ação, pessoa ou comunidade" aria-label="Buscar no registro" /></label>
    {data && <Chips label="Mostrar" at={at} go={(id) => { setAt(id); setShown(30); }} items={(Object.keys(LOG) as (keyof typeof LOG)[]).map((id) => ({ id, t: LOG[id][0], n: id === "tudo" ? null : data.audit.filter(LOG[id][1]).length || null }))} />}
    <div style={{ height: 8 }} />{error && <Failed error={error} load={load} />}{!data ? !error && <Wait label="Carregando registro" rows={7} /> : list.length ? <div className={k("list olist")}>{list.slice(0, shown).map((row) => <button key={text(row.id)} type="button" className={k("item ln2")} onClick={() => setPicked(row)}><Icn n={bad(row) ? "alert" : SAFE.test(text(row.evento)) ? "lock" : "check"} c={bad(row) ? "bad" : ""} s={20} /><span className={k("g")}><b className={k("b cut")}>{human(row.evento)}</b><span className={k("mute sm cut")}>{[text(row.usuario_nome, "Sistema"), text(row.comunidade_nome)].filter(Boolean).join(" · ")}</span></span><small className={k("mute sm")}>{agoLong(text(row.criado_em), now)}</small></button>)}</div> : <Empty i="search" t="Nada registrado aqui" s="Troque o filtro ou a busca." />}
    {list.length > shown && <div style={{ marginTop: 14 }}><Btn c="s w" onClick={() => setShown(shown + 30)}>Mostrar mais</Btn></div>}
    {data && <p className={k("mute sm")} style={{ marginTop: 14 }}>Ficam guardados {data.auditRetention.days} dias. A tela mostra os {data.auditRetention.visibleLimit} mais recentes.</p>}
    {picked && <Sheet t={human(picked.evento)} onClose={() => setPicked(null)}><dl className={k("dados")} style={{ margin: 0 }}><div><dt>Resultado</dt><dd>{bad(picked) ? human(picked.resultado) : "Deu certo"}</dd></div><div><dt>Quem fez</dt><dd>{text(picked.usuario_nome, "Sistema")}</dd></div><div><dt>Comunidade</dt><dd>{text(picked.comunidade_nome, "Plataforma")}</dd></div><div><dt>Quando</dt><dd>{date(picked.criado_em, true)}</dd></div>{details(picked).map(([key, value]) => <div key={key}><dt>{label(key)}</dt><dd>{String(value)}</dd></div>)}</dl></Sheet>}</>;
}
type Counts = Record<"expiredSessions" | "expiredPasswordResets" | "resolvedJoinRequests" | "oldAuditRecords" | "expiredInvites" | "expiredTemporaryAccesses", number>;
type Cleaner = { config: { enabled: boolean; intervalHours: 24 | 168 | 720; lastRunAt: string | null; nextRunAt: string | null; lastErrorAt: string | null; lastResult: { counts: Counts } | null }; candidates: Counts; retention: { auditDays: number; resolvedJoinRequestDays: number } };
const CLEAN = "/api/proprietario/otimizacao", TASKS: [keyof Counts, string][] = [["expiredSessions", "Entradas vencidas"], ["expiredPasswordResets", "Links de senha vencidos"], ["resolvedJoinRequests", "Pedidos de entrada já respondidos"], ["oldAuditRecords", "Registros antigos"], ["expiredInvites", "Convites vencidos"], ["expiredTemporaryAccesses", "Acessos temporários encerrados"]];
function Cleanup({ now, onChanged }: { now: number; onChanged: () => void }) {
  const { data, error, load } = useLoad((signal) => ask<Cleaner>(CLEAN, { signal, fallback: "A limpeza não abriu agora." })), waiting = data ? TASKS.reduce((total, [key]) => total + (data.candidates[key] || 0), 0) : 0;
  const save = (enabled: boolean, intervalHours: number) => ask(CLEAN, { method: "PATCH", body: { action: "CONFIGURAR", enabled, intervalHours } }).then(async () => { say({ i: "check", t: "Limpeza programada" }); await load(); }).catch((cause) => say({ i: "alert", t: (cause as Error).message }));
  if (!data) return error ? <Failed error={error} load={load} /> : <Wait label="Conferindo a limpeza" rows={5} />;
  return <div className={k("stack")} style={{ maxWidth: 620 }}>{data.config.lastErrorAt && <Note i="alert" c="warn">A última limpeza falhou {agoLong(data.config.lastErrorAt, now)}.</Note>}
    <Tog t="Limpeza automática" s="Remove só o que já venceu. Dados das igrejas não entram." on={data.config.enabled} go={(on) => void save(on, data.config.intervalHours)} />
    {data.config.enabled && <Chips label="De quanto em quanto tempo" at={String(data.config.intervalHours) as "24" | "168" | "720"} go={(id) => void save(true, Number(id))} items={[{ id: "24", t: "Todo dia" }, { id: "168", t: "Toda semana" }, { id: "720", t: "Todo mês" }]} />}
    <dl className={k("dados")} style={{ margin: 0 }}>{TASKS.map(([key, name]) => <div key={key}><dt>{name}</dt><dd className={k("num")}>{data.candidates[key] || 0}</dd></div>)}<div><dt>Última limpeza</dt><dd>{data.config.lastRunAt ? agoLong(data.config.lastRunAt, now) : "Ainda não rodou"}</dd></div>{data.config.enabled && data.config.nextRunAt && <div><dt>Próxima</dt><dd>{date(data.config.nextRunAt, true)}</dd></div>}</dl>
    <div><Btn c="k" i="sun" disabled={!waiting} run={async () => { await ask(CLEAN, { method: "PATCH", body: { action: "EXECUTAR_AGORA" }, fallback: "A limpeza não terminou." }); return () => { say({ i: "check", t: "Limpeza feita", s: plural(waiting, "item vencido", "itens vencidos") }); onChanged(); void load(); }; }}>{waiting ? `Limpar ${plural(waiting, "item", "itens")} agora` : "Nada para limpar"}</Btn></div>
    <p className={k("mute sm")}>Registros ficam {data.retention.auditDays} dias e pedidos respondidos ficam {data.retention.resolvedJoinRequestDays} dias antes de sair.</p></div>;
}
