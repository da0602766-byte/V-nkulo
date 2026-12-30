"use client";
import { useEffect, useState } from "react";
import { ask, isAbort } from "../api";
import { k } from "../k";
import { say } from "../say";
import Sheet from "../Sheet";
import { cap, moment } from "../time";
import { Btn, Count, Empty, Note, Tag, Wait } from "../ui";
import { dayKey, longDay, plural, reportDay, type Cell, type Report } from "./model";
import type { Store } from "./store";

/** Relatório do encontro, novo ou corrigido. A versão anterior fica preservada. */
export function ReportSheet({ store, cell, report = null, day = "", onClose, onBack, onFix }: { store: Store; cell: Cell; report?: Report | null; day?: string; onClose: () => void; onBack?: () => void; onFix?: (report: Report) => void }) {
  const last = cell.relatorios.find((item) => item.aconteceu);
  const [date, setDate] = useState(() => report?.data_reuniao || day || reportDay(cell, store.now || Date.now()));
  const [picking, setPicking] = useState(false);
  const [happened, setHappened] = useState<boolean | null>(report ? Boolean(report.aconteceu) : null);
  const [people, setPeople] = useState(report?.presentes ?? last?.presentes ?? cell.membros_total);
  const [guests, setGuests] = useState(report?.visitantes ?? 0);
  const [notes, setNotes] = useState(report?.observacoes || "");
  const sent = report ? undefined : cell.relatorios.find((item) => item.data_reuniao === date);
  async function send() {
    await store.act(cell.id, { acao: report ? "RELATORIO_CORRIGIR" : "RELATORIO_CRIAR", relatorioId: report?.id, versao: report?.versao, dataReuniao: date, aconteceu: happened, presentes: happened ? people : 0, visitantes: happened ? guests : 0, observacoes: notes.trim() });
    return () => { onClose(); say({ i: "circle3", snd: "ok", t: report ? "Relatório corrigido" : "Relatório enviado", s: happened ? `${plural(people, "presente", "presentes")} e ${plural(guests, "visitante", "visitantes")}` : "Encontro não realizado" }); };
  }
  return <Sheet full t={report ? "Corrigir relatório" : `Encontro da ${cell.nome}`} onClose={onClose} onBack={onBack} foot={<Btn i="send" disabled={happened === null || Boolean(sent) || !date} run={send}>{report ? "Salvar correção" : "Enviar relatório"}</Btn>}>
    <div className={k("stack")}>
      {picking ? <label className={k("field")}><span>Dia do encontro</span><input type="date" autoFocus value={date} max={store.now ? dayKey(new Date(store.now)) : undefined} onChange={(event) => setDate(event.target.value)} /></label>
        : <div className={k("row between")}><p className={k("mute")}>{longDay(date)}</p>{!report && <button type="button" className={k("link")} onClick={() => setPicking(true)}>Outro dia</button>}</div>}
      {sent ? <><Note i="info">Este dia já tem relatório: {sent.aconteceu ? `${plural(sent.presentes, "presente", "presentes")} e ${plural(sent.visitantes, "visitante", "visitantes")}` : "o encontro não aconteceu"}.</Note>{onFix && <Btn c="s" i="edit" onClick={() => onFix(sent)}>Corrigir este relatório</Btn>}</> : <>
        <h3>O encontro aconteceu?</h3>
        <div className={k("duo")} role="radiogroup" aria-label="O encontro aconteceu?">{([["Sim", true], ["Não", false]] as const).map(([name, value]) => <button key={name} type="button" role="radio" aria-checked={happened === value} className={k("opt", happened === value && "on")} style={{ justifyContent: "center" }} onClick={() => setHappened(value)}><b className={k("b")}>{name}</b></button>)}</div>
        {happened && <div className={k("rise stack")}><div><div className={k("lab")} style={{ marginBottom: 8 }}>Presentes</div><Count label="Presentes" value={people} set={setPeople} /></div><div><div className={k("lab")} style={{ marginBottom: 8 }}>Visitantes</div><Count label="Visitantes" value={guests} set={setGuests} /></div></div>}
        {happened !== null && <label className={k("field")}><span>{happened ? "Como foi?" : "O que houve?"} <span className={k("mute")}>(opcional)</span></span><textarea style={{ minHeight: 92 }} maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>}</>}
    </div></Sheet>;
}

type Page = { key: string; list: Report[]; more: boolean; error?: string };
/** Histórico completo, em lotes; `only` abre direto o relatório de um link. */
export function HistorySheet({ store, cell, only = 0, onNew, onClose }: { store: Store; cell: Cell; only?: number; onNew: () => void; onClose: () => void }) {
  const [single, setSingle] = useState(only), [page, setPage] = useState(1), [turn, setTurn] = useState(0), [fixing, setFixing] = useState<Report | null>(null);
  const [data, setData] = useState<Page | null>(null);
  const scope = `${single}:${turn}`;
  useEffect(() => {
    const controller = new AbortController();
    ask<{ relatorios: Report[]; hasMore: boolean }>(`/api/pilot/celulas/${cell.id}?${new URLSearchParams({ pagina: String(page), ...(single ? { relatorio: String(single) } : {}) })}`, { signal: controller.signal, fallback: "Não foi possível abrir o histórico." })
      .then((result) => { if (!controller.signal.aborted) setData((current) => ({ key: scope, more: result.hasMore, list: page > 1 && current?.key === scope ? [...current.list, ...result.relatorios.filter((item) => !current.list.some((other) => other.id === item.id))] : result.relatorios })); })
      .catch((error) => { if (!isAbort(error) && !controller.signal.aborted) setData((current) => ({ key: scope, more: false, list: current?.key === scope ? current.list : [], error: (error as Error).message })); });
    return () => controller.abort();
  }, [cell.id, page, scope, single]);
  if (fixing) return <ReportSheet store={store} cell={cell} report={fixing} onBack={() => setFixing(null)} onClose={() => { setFixing(null); setPage(1); setTurn((value) => value + 1); }} />;
  const current = data?.key === scope ? data : null;
  return <Sheet full t="Relatórios" onClose={onClose} foot={<Btn i="note" onClick={onNew}>Novo relatório</Btn>}><div className={k("stack")}>
    <p className={k("mute")}>{cell.nome}</p>
    {single > 0 && <button type="button" className={k("link")} style={{ justifySelf: "start" }} onClick={() => { setSingle(0); setPage(1); }}>Ver todos os relatórios</button>}
    {!current ? <Wait label="Abrindo o histórico" rows={3} /> : <>
      {current.error && <Note i="alert" c="bad">{current.error}</Note>}
      {current.list.map((report) => <article key={report.id} className={k("card")}><div className={k("row between")}><b className={k("b")}>{cap(moment(report.data_reuniao).toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "short", year: "numeric" }))}</b>{report.versao > 1 && <Tag>Versão {report.versao}</Tag>}</div>
        <p style={{ marginTop: 6 }}>{report.aconteceu ? `${plural(report.presentes, "presente", "presentes")} · ${plural(report.visitantes, "visitante", "visitantes")}` : "Encontro não realizado"}</p>
        {report.observacoes && <p className={k("mute sm")} style={{ marginTop: 6, whiteSpace: "pre-wrap" }}>{report.observacoes}</p>}
        <div className={k("row between")} style={{ marginTop: 10 }}><span className={k("mute sm")}>{report.enviado_por_nome || "Enviado pela liderança"}</span><button type="button" className={k("link")} onClick={() => setFixing(report)}>Corrigir</button></div></article>)}
      {!current.list.length && !current.error && <Empty i="note" t="Nenhum relatório ainda" s="O primeiro aparece aqui assim que for enviado." />}
      {current.more && <Btn c="s" onClick={() => setPage((value) => value + 1)}>Ver mais</Btn>}</>}
  </div></Sheet>;
}
