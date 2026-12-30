"use client";
import { useEffect, useState } from "react";
import { centralCsv, centralReportRows, type CentralData, type CentralMinistry } from "../../lib/community-central";
import { k } from "../k";
import { say } from "../say";
import { Empty } from "../ui";

/** Baixa a planilha do período mostrado, inteira ou de um ministério só. */
export function downloadCsv(data: CentralData, name: string, only?: CentralMinistry) {
  const url = URL.createObjectURL(new Blob([centralCsv(only ? centralReportRows(data, [only], true) : centralReportRows(data))], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url; link.download = `${name}-${new Date().toLocaleDateString("en-CA")}.csv`; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  say({ i: "dl", t: "Planilha pronta", s: "O arquivo foi para os seus downloads" });
}

export type Series = { color: string; name: string; unit: string };
export type Bar = { id: string | number; name: string; note: string; values: number[] };
/** Barras empilhadas por linha, com o valor exato ao apontar ou tocar. */
export function Bars({ series, rows }: { series: Series[]; rows: Bar[] }) {
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  useEffect(() => { if (!tip) return; const timer = window.setTimeout(() => setTip(null), 2200); return () => window.clearTimeout(timer); }, [tip]);
  const top = Math.max(1, ...rows.map((row) => row.values.reduce((sum, value) => sum + value, 0)));
  const show = (text: string, node: Element) => { const box = node.getBoundingClientRect(); setTip({ text, x: Math.max(90, Math.min(window.innerWidth - 90, box.left + box.width / 2)), y: box.top }); };
  return <><div className={k("lg")} style={{ marginBottom: 16 }}>{series.map((item) => <span key={item.name}><i style={{ background: item.color }} />{item.name}</span>)}</div>
    <div className={k("hb")}>{rows.map((row) => <div key={row.id}><div className={k("row between")} style={{ marginBottom: 6 }}><b className={k("b")}>{row.name}</b><span className={k("mute sm num")}>{row.note}</span></div>
      <div className={k("ln")} role="img" aria-label={`${row.name}: ${series.map((item, index) => `${row.values[index]} ${item.unit}`).join(", ")}`}>{series.map((item, index) => row.values[index] > 0 && <i key={item.name} style={{ width: `${row.values[index] / top * 100}%`, background: item.color }}
        onPointerEnter={(event) => show(`${row.name}: ${row.values[index]} ${item.unit}`, event.currentTarget)} onPointerLeave={() => setTip(null)} />)}</div></div>)}</div>
    {tip && <div className={k("tip")} role="status" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}</>;
}

const ANSWERS: Series[] = [{ color: "var(--act)", name: "Confirmadas", unit: "confirmadas" }, { color: "#D99A2B", name: "Pendentes", unit: "pendentes" }, { color: "#D4506A", name: "Ausências", unit: "ausências" }];
export const answered = (data: CentralData) => data.ministries.filter((team) => team.confirmed + team.pending + team.absent > 0);
/** Respostas às escalas, por ministério. */
export function Confirmations({ data }: { data: CentralData }) {
  const teams = answered(data);
  if (!teams.length) return <Empty i="flag" t="Nenhuma confirmação no período" s="Quando uma escala for publicada, as respostas aparecem aqui." />;
  return <Bars series={ANSWERS} rows={teams.map((team) => ({ id: team.id, name: team.name, note: `${team.confirmed} de ${team.confirmed + team.pending + team.absent} confirmadas`, values: [team.confirmed, team.pending, team.absent] }))} />;
}
