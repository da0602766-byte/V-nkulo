"use client";
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { motionAllowed } from "../../lib/internal-motion";
import { openArea } from "../../lib/open-area";
import { ask, isAbort } from "../api";
import { Av, face, HqL } from "../face";
import { k } from "../k";
import { useWide } from "../nav";
import PraySheet from "../Pray";
import { say } from "../say";
import Sheet, { sheetsOpen } from "../Sheet";
import { snd } from "../sound";
import { markSignalsSeen, useSignalsOn, markPrayed } from "../signals";
import { cap, clock, moment } from "../time";
import { Block, Btn, Empty, Ic, Tag, Wait } from "../ui";
import ComposeSheet, { blankThread, type ThreadDraft } from "./Compose";
import { Line, minutesOf } from "./line";
import { addDays, AUDIENCES, dayKey, LAYERS, layerOf, ORIGINS, type Audience, type Layer, type ThreadItem, type ThreadSummary } from "./model";
import Notes from "./Notes";

const longDay = (key: string) => { const date = new Date(`${key}T12:00:00`); return `${cap(date.toLocaleDateString("pt-BR", { weekday: "long" }).split("-")[0])}, ${date.toLocaleDateString("pt-BR", { day: "numeric", month: "long" })}`; };
const until = (minutes: number) => minutes < 1 ? "agora" : minutes < 60 ? `em ${minutes} min` : `em ${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60}` : ""}`;
const REMINDED = "vinkulo:sinais-convite";
/** Um convite por dia, no máximo: some se a pessoa já viu hoje. */
const firstInviteToday = () => { const today = dayKey(new Date()); try { if (localStorage.getItem(REMINDED) === today) return false; localStorage.setItem(REMINDED, today); return true; } catch { return false; } };

export default function Fio({ permissions, hierarchyActive, areas }: { permissions: string[]; hierarchyActive: boolean; areas: string[] }) {
  const can = (permission: string) => permissions.includes(permission), has = (area: string) => areas.includes(area);
  const canRegister = can("fio.register"), attends = can("requests.manage"), wide = useWide(), signalsOn = useSignalsOn();
  // Com a hierarquia, quem registra sempre pode falar só com a pastoral; falar
  // com todos exige publicar no mural ou liderar. Igual ao servidor.
  const audiences = useMemo(() => (["COMUNIDADE", "LIDERANCA", "PASTORAL"] as Audience[]).filter((id) => id === "PASTORAL" ? hierarchyActive || permissions.includes("pastoral.panel.view") || permissions.includes("community.admin.view")
    : id !== "COMUNIDADE" || !hierarchyActive || permissions.includes("feed.publish") || permissions.includes("leadership.panel.view")), [hierarchyActive, permissions]);
  const [today, setToday] = useState(() => dayKey(new Date()));
  const [day, setDay] = useState(today);
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<{ day: string; itens: ThreadItem[]; resumo: ThreadSummary | null } | null>(null);
  const [failure, setFailure] = useState<{ day: string; message: string } | null>(null);
  const [layers, setLayers] = useState<Layer[]>([]);
  const [now, setNow] = useState(0);
  const [fresh, setFresh] = useState("");
  const [open, setOpen] = useState<ThreadItem | null>(null);
  const [removing, setRemoving] = useState(false);
  const [picking, setPicking] = useState("");
  const [composing, setComposing] = useState(false);
  const [draft, setDraft] = useState<ThreadDraft>(() => blankThread(audiences));
  const [praying, setPraying] = useState(false), [prayed, setPrayed] = useState(false);
  const [prayers, setPrayers] = useState(0);
  const [noteSignal, setNoteSignal] = useState(0);
  const isToday = day === today;

  useEffect(() => {
    const tick = () => { setNow(Date.now()); setToday(dayKey(new Date())); };
    const start = window.setTimeout(tick, 0), timer = window.setInterval(tick, 60_000);
    return () => { window.clearTimeout(start); window.clearInterval(timer); };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    ask<{ itens?: ThreadItem[]; resumo?: ThreadSummary | null }>(`/api/pilot/fio?dia=${day}`, { signal: controller.signal, fallback: "O fio não abriu agora." })
      .then((data) => { if (!Array.isArray(data.itens)) throw new Error("Não foi possível ler os registros. Tente de novo."); setResult({ day, itens: data.itens, resumo: data.resumo || null }); setFailure(null); })
      .catch((cause) => { if (!isAbort(cause)) setFailure({ day, message: (cause as Error).message }); });
    return () => controller.abort();
  }, [day, reload]);
  const refresh = useCallback(() => setReload((value) => value + 1), []);

  // Outras telas pedem um registro ou um post-it: abre direto, sem segundo toque.
  useEffect(() => {
    const entry = (event: Event) => { if (!canRegister) return; event.preventDefault(); setDay(dayKey(new Date())); setOpen(null); setComposing(true); };
    const note = (event: Event) => { event.preventDefault(); setNoteSignal((value) => value + 1); };
    window.addEventListener("vinkulo:new-thread-entry", entry); window.addEventListener("vinkulo:new-note", note);
    return () => { window.removeEventListener("vinkulo:new-thread-entry", entry); window.removeEventListener("vinkulo:new-note", note); };
  }, [canRegister]);

  // Sinais: conta quantos pedem oração, marca como visto e convida uma vez no dia.
  const canRequest = has("solicitacoes");
  useEffect(() => {
    const controller = new AbortController();
    let count = 0;
    ask<{ oracoes: number }>("/api/pilot/fio?sinais=1", { signal: controller.signal }).then((data) => { count = Number(data.oracoes) || 0; setPrayers(count); }).catch(() => undefined);
    const seen = window.setTimeout(markSignalsSeen, 2600);
    const invite = signalsOn ? window.setTimeout(() => {
      if (sheetsOpen() || document.visibilityState !== "visible" || !firstInviteToday()) return;
      if (attends && count) say({ snd: "cuidado", i: "hands", t: `${count} pessoas esperam uma oração`, s: "Leva um minuto", l: "Orar", f: () => setPraying(true) });
      else if (canRequest) say({ snd: "cuidado", i: "hands", t: "Podemos orar por você?", s: "Só a equipe de cuidado lê", l: "Pedir", f: () => openArea("solicitacoes", "vinkulo:new-request") });
    }, 6500) : 0;
    return () => { controller.abort(); window.clearTimeout(seen); window.clearTimeout(invite); };
  }, [attends, canRequest, signalsOn]);

  const ready = result?.day === day ? result : null, error = failure?.day === day && !ready ? failure.message : "";
  const items = useMemo(() => ready?.itens || [], [ready]), summary = ready?.resumo;
  const visible = layers.length ? items.filter((item) => layers.includes(item.camada)) : items;
  const ahead = (item: ThreadItem) => isToday && now > 0 && !item.manual && moment(item.ocorreEm).getTime() > now;
  const past = visible.filter((item) => !ahead(item)), future = visible.filter(ahead);
  const next = isToday ? items.find((item) => ahead(item) && ["Evento", "Escala"].includes(item.origem)) || items.find(ahead) : undefined;
  const week = Array.from({ length: 7 }, (_, index) => addDays(today, index - 6));
  const compose = () => { setOpen(null); setComposing(true); };
  const go = (key: string) => { setDay(key); setLayers([]); setPicking(""); };
  const manages = attends || can("leadership.panel.view");
  const stats: [string | number, string, (() => void) | undefined][] = summary ? [
    [summary.registros, manages ? summary.registros === 1 ? "Registro" : "Registros" : summary.registros === 1 ? "Acontecimento" : "Acontecimentos", () => document.getElementById("fio-lista")?.scrollIntoView({ behavior: motionAllowed() ? "smooth" : "auto", block: "center" })],
    ...(summary.visitantes !== null ? [[summary.visitantes, summary.visitantes === 1 ? "Visitante" : "Visitantes", has("visitantes") ? () => openArea("visitantes") : undefined] as [number, string, (() => void) | undefined]] : []),
    ...(manages ? [[summary.pedidos, summary.pedidos === 1 ? "Pedido" : "Pedidos", canRequest ? () => openArea("solicitacoes") : undefined] as [number, string, (() => void) | undefined]] : []),
    [summary.escalas.total ? `${summary.escalas.confirmadas}/${summary.escalas.total}` : 0, "Escalas", has("ministerios") ? () => openArea("ministerios") : undefined]] : [];

  const entry = (item: ThreadItem) => { const layer = layerOf(item.camada); return <li key={item.id} id={item.id} className={k(ahead(item) ? "fut" : "done")}><button type="button" className={k("fe", fresh === item.id && "nova")} onClick={() => { setRemoving(false); setOpen(item); }}>
    <time className={k("num")} dateTime={item.ocorreEm}>{clock(item.ocorreEm)}</time><span className={k("kn")} style={{ "--kc": layer.c } as CSSProperties}><Ic n={layer.i} s={15} /></span>
    <span className={k("g")}><b className={k("b")}>{item.titulo}</b><span className={k("mute sm")}>{item.detalhe || (item.manual ? item.autor || "Registro" : item.origem)}</span></span>
    {item.visibilidade && item.visibilidade !== "COMUNIDADE" && <span className={k("vz")} title={AUDIENCES[item.visibilidade].t}><Ic n="lock" s={14} /><span className={k("sr")}>{AUDIENCES[item.visibilidade].t}</span></span>}</button></li>; };
  const origin = open && !open.manual ? ORIGINS[open.origem] : undefined, person = open?.pessoa ? face(open.pessoa) : open?.autor ? face({ nome: open.autor }) : null;

  return <>
    <div className={k("fdh")}><div className={k("g")}><h1>{longDay(day)}</h1></div><button type="button" className={k("ib fill")} onClick={() => setPicking(day)} aria-label="Escolher outra data"><Ic n="cal" s={21} /></button></div>
    <div className={k("dias")} role="group" aria-label="Últimos sete dias">{week.map((key) => <button key={key} type="button" className={k(key === day && "on")} aria-pressed={key === day} aria-label={longDay(key)} onClick={() => go(key)}><span>{key === today ? "Hoje" : cap(new Date(`${key}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", ""))}</span><b>{Number(key.slice(8))}</b></button>)}</div>
    <div className={k("cols")}><div aria-busy={!ready && !error}>
      {next && <button type="button" className={k("seg2")} onClick={() => { setRemoving(false); setOpen(next); }}><span className={k("g")}><span className={k("sm")}>A seguir, {until(Math.round((moment(next.ocorreEm).getTime() - now) / 60000))}</span><b className={k("d")}>{next.titulo}</b><span className={k("sm")}>{clock(next.ocorreEm)}{next.detalhe ? ` · ${next.detalhe}` : ""}</span></span><Ic n="right" s={24} /></button>}
      <Line key={day} ready={Boolean(ready) && now > 0} now={isToday ? minutesOf(new Date(now || 0)) : null} knots={visible.map((item) => ({ id: item.id, at: minutesOf(moment(item.ocorreEm)), color: layerOf(item.camada).c, ahead: ahead(item) }))} />
      {stats.length > 0 && <div className={k("nst")}>{stats.map(([value, label, run]) => <button key={label} type="button" onClick={run} disabled={!run}><b className={k("num")}>{value}</b><span>{label}</span></button>)}</div>}
      {isToday && <div className={k("sins", !signalsOn && "quieto")}>
        <button type="button" onClick={() => setPraying(true)}><span className={k("png", prayed && "ok")}><Ic n={prayed ? "check" : "hands"} s={21} /></span><span className={k("g")}><b>{prayed ? "Você já orou hoje" : prayers ? `${prayers} pessoas pediram oração` : "Um minuto para orar"}</b><span>{prayed ? "Obrigado por cuidar" : "Orar leva um minuto"}</span></span></button>
        {canRequest && <button type="button" onClick={() => openArea("solicitacoes", "vinkulo:new-visit-request")}><span className={k("png b")}><Ic n="walk" s={21} /></span><span className={k("g")}><b>Quer receber uma visita?</b><span>Alguém da equipe vai até você</span></span></button>}</div>}
      {!wide && <Notes openSignal={noteSignal} />}
      <Block t={isToday ? "O dia até aqui" : "O que aconteceu"} link={canRegister && <button type="button" className={k("link")} onClick={compose}><Ic n="plus" s={18} />Registrar</button>}>
        <div className={k("chips")} style={{ marginTop: 0, marginBottom: 6 }} role="group" aria-label="Assuntos do dia">{LAYERS.map((layer) => <button key={layer.id} type="button" className={k("chip", layers.includes(layer.id) && "on")} aria-pressed={layers.includes(layer.id)} onClick={() => setLayers((current) => current.includes(layer.id) ? current.filter((id) => id !== layer.id) : [...current, layer.id])}><i className={k("pt")} style={{ background: layer.c }} />{layer.t}</button>)}</div>
        {error ? <Empty i="alert" t="Não abriu agora" s={error}><Btn c="s sml" onClick={refresh}>Tentar de novo</Btn></Empty> : !ready ? <Wait label="Organizando o dia" rows={4} />
          : visible.length || (isToday && !layers.length) ? <ol className={k("fio")} id="fio-lista">{past.map(entry)}{isToday && now > 0 && <li className={k("ago")}><span className={k("num")}>{clock(new Date(now).toISOString())}</span><i />{canRegister && <button type="button" onClick={compose}><Ic n="plus" s={16} />Registrar agora</button>}</li>}{future.map(entry)}</ol>
            : <Empty i="clock" t="Nada por aqui" s={layers.length ? "Nenhum registro nestes assuntos." : "Nenhum registro neste dia."}>{layers.length > 0 && <Btn c="s sml" onClick={() => setLayers([])}>Mostrar tudo</Btn>}</Empty>}
        {has("eventos") && <button type="button" className={k("link")} style={{ marginTop: 8 }} onClick={() => openArea("eventos")}>Ver o calendário completo<Ic n="next" s={16} /></button>}
      </Block></div>
      <aside>{wide && <Notes openSignal={noteSignal} />}
        {summary && summary.visitantesPorCategoria.length > 0 && <Block t={isToday ? "Visitantes de hoje" : "Visitantes do dia"}><div className={k("vb")}>{summary.visitantesPorCategoria.map((line) => <div key={line.nome}><span className={k("row between sm")}><span>{line.nome}</span><b className={k("num")}>{line.total}</b></span><div className={k("bar")}><i style={{ width: `${line.total / Math.max(1, ...summary.visitantesPorCategoria.map((item) => item.total)) * 100}%` }} /></div></div>)}</div></Block>}</aside></div>

    {open && !removing && <Sheet t={open.titulo} onClose={() => setOpen(null)} foot={<>{open.podeRetirar && <Btn c="bad fix" i="trash" onClick={() => setRemoving(true)}>Excluir</Btn>}{origin && has(origin.view) ? <Btn i="right" onClick={() => { setOpen(null); openArea(origin.view); }}>Abrir {origin.t}</Btn> : <Btn c="s" onClick={() => setOpen(null)}>Fechar</Btn>}</>}>
      <div className={k("row")} style={{ flexWrap: "wrap", gap: 7 }}><Tag c="num"><Ic n="clock" s={14} />{clock(open.ocorreEm)}</Tag><Tag><i className={k("pt")} style={{ background: layerOf(open.camada).c }} />{layerOf(open.camada).t}</Tag>{open.visibilidade && <Tag><Ic n={open.visibilidade === "COMUNIDADE" ? "eye" : "lock"} s={14} />{AUDIENCES[open.visibilidade].t}</Tag>}</div>
      {open.detalhe && <p className={k("ptx")} style={{ margin: "16px 0", fontSize: 16.5 }}>{open.detalhe}</p>}
      <div className={k("row card")} style={{ padding: "12px 14px", marginTop: 16 }}>{person ? <><Av p={person} z={40} /><span className={k("g")}><b className={k("b")} style={{ display: "block" }}>{person.nome}</b><HqL p={person} x="Registrou no fio" /></span></> : <><span className={k("icn")}><Ic n={layerOf(open.camada).i} s={20} /></span><span className={k("g")}><b className={k("b")} style={{ display: "block" }}>Entrou sozinho no fio</b><span className={k("mute sm")}>Veio de {origin?.t || open.origem}</span></span></>}</div></Sheet>}
    {open && removing && <Sheet t="Excluir este registro?" stepKey="excluir" onClose={() => setOpen(null)} onBack={() => setRemoving(false)} foot={<><Btn c="s" onClick={() => setRemoving(false)}>Manter</Btn><Btn c="bad" i="trash" run={async () => { await ask("/api/pilot/fio", { method: "DELETE", body: { id: open.origemId }, fallback: "Não foi possível excluir o registro." }); return () => { setOpen(null); refresh(); say({ i: "trash", t: "Registro excluído" }); }; }}>Excluir</Btn></>}>
      <p className={k("mute")}>“{open.titulo}” sai do fio de todo mundo. Quem já recebeu o aviso deixa de ver o texto.</p></Sheet>}
    {picking && <Sheet t="Escolher data" onClose={() => setPicking("")} foot={<>{!isToday && <Btn c="s" onClick={() => go(today)}>Voltar para hoje</Btn>}<Btn disabled={!/^\d{4}-\d{2}-\d{2}$/.test(picking) || picking > today} onClick={() => go(picking)}>Abrir dia</Btn></>}>
      <label className={k("field")}><span>Dia</span><input type="date" max={today} value={picking} onChange={(event) => setPicking(event.target.value || day)} /></label></Sheet>}
    {composing && canRegister && <ComposeSheet day={day} today={today} dayLabel={longDay(day)} audiences={audiences} draft={draft} setDraft={setDraft} onClose={() => setComposing(false)}
      onSaved={(id) => { refresh(); setNow(Date.now()); setComposing(false); setLayers([]); if (!id) return; setDraft(blankThread(audiences)); setFresh(`fio-${id}`); window.setTimeout(() => document.getElementById(`fio-${id}`)?.scrollIntoView({ behavior: motionAllowed() ? "smooth" : "auto", block: "center" }), 700); window.setTimeout(() => setFresh(""), 3400); }} />}
    {praying && <PraySheet requests={prayers} onClose={() => setPraying(false)} onPray={() => { setPrayed(true); markPrayed(); }} onAttend={attends && canRequest ? () => { setPraying(false); openArea("solicitacoes"); } : undefined}
      onRegister={canRegister ? () => { setPraying(false); snd("toque"); setDraft(blankThread(audiences, "Tirei um minuto para orar", "CUIDADO")); setDay(today); setComposing(true); } : undefined} />}
  </>;
}
