"use client";
import { useEffect, useState } from "react";
import { centralCsv, centralReportRows, type CentralData } from "../../lib/community-central";
import { openArea } from "../../lib/open-area";
import { ask, isAbort } from "../api";
import { k } from "../k";
import { say } from "../say";
import { Block, Btn, Chips, Empty, Ic, Item, Wait } from "../ui";

const PERIODS = [["7", "7 dias"], ["30", "30 dias"], ["90", "90 dias"], ["3650", "Tudo"]] as const;
type Period = (typeof PERIODS)[number][0];
const SERIES = [["confirmed", "var(--act)", "confirmadas", "Confirmadas"], ["pending", "#D99A2B", "pendentes", "Pendentes"], ["absent", "#D4506A", "ausências", "Ausências"]] as const;

export function downloadCsv(data: CentralData, name: string) {
  const url = URL.createObjectURL(new Blob([centralCsv(centralReportRows(data))], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url; link.download = `${name}-${new Date().toLocaleDateString("en-CA")}.csv`; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  say({ i: "dl", t: "Planilha pronta", s: "O arquivo foi para os seus downloads" });
}

/** Aba Gestão da Central: números do período e os caminhos de quem administra. */
export default function Manage({ unread, onNotices, canReports, canLead, canAdmin }: { unread: number; onNotices: () => void; canReports: boolean; canLead: boolean; canAdmin: boolean }) {
  const [period, setPeriod] = useState<Period>("30");
  const [state, setState] = useState<{ period: Period; data?: CentralData; error?: string }>({ period: "30" });
  const [attempt, setAttempt] = useState(0);
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    ask<CentralData>(`/api/pilot/central?days=${period}`, { signal: controller.signal, fallback: "Os números não abriram agora." })
      .then((data) => setState({ period, data })).catch((cause) => { if (!isAbort(cause)) setState({ period, error: (cause as Error).message }); });
    return () => controller.abort();
  }, [period, attempt]);
  useEffect(() => { if (!tip) return; const timer = window.setTimeout(() => setTip(null), 2200); return () => window.clearTimeout(timer); }, [tip]);

  const data = state.data, waiting = state.period !== period || (!data && !state.error);
  const teams = data?.ministries.filter((team) => team.confirmed + team.pending + team.absent > 0) || [];
  const top = Math.max(1, ...teams.map((team) => team.confirmed + team.pending + team.absent));
  const total = (key: "confirmed" | "pending" | "absent") => data?.ministries.reduce((sum, team) => sum + team[key], 0) || 0;
  const reports = () => canReports ? openArea("relatorios") : openArea("ministerios");
  const show = (text: string, node: Element) => { const box = node.getBoundingClientRect(); setTip({ text, x: Math.max(90, Math.min(window.innerWidth - 90, box.left + box.width / 2)), y: box.top }); };
  const metrics: [number, string, () => void][] = [[unread, "Precisam de você", onNotices], [total("pending"), "Confirmações pendentes", reports], [total("absent"), "Ausências", reports], [total("confirmed"), "Confirmações", reports]];
  return <div style={{ paddingTop: 4 }}>
    <Chips label="Período" at={period} go={setPeriod} items={PERIODS.map(([id, t]) => ({ id, t }))} />
    {state.error && !waiting ? <Empty i="chart" t="Não abriu agora" s={state.error}><Btn c="s sml" onClick={() => { setState({ period }); setAttempt(attempt + 1); }}>Tentar de novo</Btn></Empty> : <>
      <div className={k("met")} style={{ marginTop: 16 }} aria-busy={waiting}>{metrics.map(([value, label, run], index) => <button key={label} type="button" className={index ? undefined : k("on")} onClick={run}><b className={k("num")}>{waiting && !data ? "–" : value}</b><span>{label}</span></button>)}</div>
      {data?.capabilities.schedules !== false && <Block t="Confirmações por ministério" link={data && teams.length > 0 && <button type="button" className={k("link")} onClick={() => downloadCsv(data, "central-da-comunidade")}><Ic n="dl" s={18} />CSV</button>}>
        <div className={k("narrow")}>{!data ? <Wait label="Somando as confirmações" rows={3} /> : teams.length ? <>
          <div className={k("lg")} style={{ marginBottom: 16 }}>{SERIES.map(([key, color, , name]) => <span key={key}><i style={{ background: color }} />{name}</span>)}</div>
          <div className={k("hb")}>{teams.map((team) => { const sum = team.confirmed + team.pending + team.absent; return <div key={team.id}><div className={k("row between")} style={{ marginBottom: 6 }}><b className={k("b")}>{team.name}</b><span className={k("mute sm num")}>{team.confirmed} de {sum} confirmadas</span></div>
            <div className={k("ln")} role="img" aria-label={`${team.name}: ${SERIES.map(([key, , unit]) => `${team[key]} ${unit}`).join(", ")}`}>{SERIES.map(([key, color, unit]) => team[key] > 0 && <i key={key} style={{ width: `${team[key] / top * 100}%`, background: color }} onPointerEnter={(event) => show(`${team.name}: ${team[key]} ${unit}`, event.currentTarget)} onPointerLeave={() => setTip(null)} />)}</div></div>; })}</div>
          <p className={k("mute sm")} style={{ marginTop: 14 }}>{period === "3650" ? "Todos os registros disponíveis." : `Últimos ${period} dias.`} {data.scope === "community" ? "" : `${data.scopeLabel}. `}Pendentes contam as escalas que ainda vão acontecer.</p>
        </> : <Empty i="flag" t="Nenhuma confirmação no período" s="Quando uma escala for publicada, as respostas aparecem aqui." />}</div></Block>}</>}
    <Block t="Ferramentas"><div className={k("narrow list")}>
      {canAdmin && <Item i="gear" t="Gestão da comunidade" s="Acessos, aparência, módulos e segurança" onClick={() => openArea("comunidade")} />}
      {canReports && <Item i="chart" t="Relatórios completos" s="Por ministério, com exportação e agendamento" onClick={() => openArea("relatorios")} />}
      {canLead && <Item i="shield" t="Liderança e acesso pastoral" s="Responsáveis e funções" onClick={() => openArea("lider")} />}</div></Block>
    {tip && <div className={k("tip")} role="status" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
  </div>;
}
