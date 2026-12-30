"use client";
import { useEffect, useState } from "react";
import type { CentralData } from "../../lib/community-central";
import { openArea } from "../../lib/open-area";
import { ask, isAbort } from "../api";
import { k } from "../k";
import { answered, Confirmations, downloadCsv } from "../manage/Chart";
import { openSection, type SectionId } from "../manage/sections";
import { Block, Btn, Chips, Empty, Ic, Item, Wait } from "../ui";

const PERIODS = [["7", "7 dias"], ["30", "30 dias"], ["90", "90 dias"], ["3650", "Tudo"]] as const;
type Period = (typeof PERIODS)[number][0];

/** Aba Gestão da Central: números do período e os caminhos de quem administra. */
export default function Manage({ unread, onNotices, sections }: { unread: number; onNotices: () => void; sections: SectionId[] }) {
  const [period, setPeriod] = useState<Period>("30");
  const [state, setState] = useState<{ period: Period; data?: CentralData; error?: string }>({ period: "30" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    ask<CentralData>(`/api/pilot/central?days=${period}`, { signal: controller.signal, fallback: "Os números não abriram agora." })
      .then((data) => setState({ period, data })).catch((cause) => { if (!isAbort(cause)) setState({ period, error: (cause as Error).message }); });
    return () => controller.abort();
  }, [period, attempt]);

  const data = state.data, waiting = state.period !== period || (!data && !state.error);
  const total = (key: "confirmed" | "pending" | "absent") => data?.ministries.reduce((sum, team) => sum + team[key], 0) || 0;
  const canReports = sections.includes("relatorios"), reports = () => canReports ? openSection("relatorios") : openArea("ministerios");
  const metrics: [number, string, () => void][] = [[unread, "Precisam de você", onNotices], [total("pending"), "Confirmações pendentes", reports], [total("absent"), "Ausências", reports], [total("confirmed"), "Confirmações", reports]];
  return <div style={{ paddingTop: 4 }}>
    <Chips label="Período" at={period} go={setPeriod} items={PERIODS.map(([id, t]) => ({ id, t }))} />
    {state.error && !waiting ? <Empty i="chart" t="Não abriu agora" s={state.error}><Btn c="s sml" onClick={() => { setState({ period }); setAttempt(attempt + 1); }}>Tentar de novo</Btn></Empty> : <>
      <div className={k("met")} style={{ marginTop: 16 }} aria-busy={waiting}>{metrics.map(([value, label, run], index) => <button key={label} type="button" className={index ? undefined : k("on")} onClick={run}><b className={k("num")}>{waiting && !data ? "–" : value}</b><span>{label}</span></button>)}</div>
      {data?.capabilities.schedules !== false && <Block t="Confirmações por ministério" link={data && answered(data).length > 0 && <button type="button" className={k("link")} onClick={() => downloadCsv(data, "central-da-comunidade")}><Ic n="dl" s={18} />CSV</button>}>
        <div className={k("narrow")}>{!data ? <Wait label="Somando as confirmações" rows={3} /> : <><Confirmations data={data} />{answered(data).length > 0 && <p className={k("mute sm")} style={{ marginTop: 14 }}>{period === "3650" ? "Todos os registros disponíveis." : `Últimos ${period} dias.`} {data.scope === "community" ? "" : `${data.scopeLabel}. `}Pendentes contam as escalas que ainda vão acontecer.</p>}</>}</div></Block>}</>}
    <Block t="Ferramentas"><div className={k("narrow list")}>
      {sections.length > 0 && <Item i="gear" t="Gestão da comunidade" s="Acessos, aparência, módulos e segurança" onClick={() => openArea("comunidade")} />}
      {canReports && <Item i="chart" t="Relatórios completos" s="Por ministério, com exportação e agendamento" onClick={() => openSection("relatorios")} />}
      {sections.includes("lideranca") && <Item i="shield" t="Liderança e acesso pastoral" s="Responsáveis e funções" onClick={() => openSection("lideranca")} />}</div></Block>
  </div>;
}
