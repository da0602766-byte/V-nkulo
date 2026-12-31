"use client";
import { useEffect, useRef, useState } from "react";
import { k } from "../k";
import { buzz, leave, useParam, visit } from "../nav";
import Page from "../page";
import { say } from "../say";
import { Block, Btn, Empty, Head, Ic, Seg, Tag, Wait } from "../ui";
import Cell from "./Cell";
import { DAYS, health, HEALTH, leaderFace, matches, nextText, plural, standing, weekly, whenText, type Cell as CellType, type HealthId } from "./model";
import { CellCard, Joining, MineCard, openCell, Spark } from "./parts";
import { CreateSheet, FilterSheet, PickSheet, VerseSheet, type Filter } from "./Sheets";
import { useCells, type Store } from "./store";

export default function Cells({ canChat }: { canChat: boolean }) {
  const store = useCells(), { cells } = store;
  const id = Number(useParam("celula")) || 0, tab = useParam("aba");
  const [report, setReport] = useState(0), [picking, setPicking] = useState(false);
  const mine = cells.filter((cell) => cell.can_operate), operates = store.canManage || mine.length > 0, manage = operates && tab === "gestao";
  const cell = cells.find((item) => item.id === id);

  // O atalho "Relatório da célula" pode chegar antes de a lista carregar.
  const latest = useRef({ mine, ready: store.ready });
  useEffect(() => { latest.current = { mine, ready: store.ready }; });
  useEffect(() => {
    const start = (event: Event) => {
      const { mine: list, ready } = latest.current;
      if (!ready) return;
      event.preventDefault();
      const active = list.filter((item) => item.ativo);
      if (!active.length) say({ i: "info", t: "Você não lidera nenhuma célula" });
      else if (active.length > 1) setPicking(true);
      else { setReport(active[0].id); openCell(active[0].id); }
    };
    window.addEventListener("vinkulo:new-cell-report", start);
    return () => window.removeEventListener("vinkulo:new-cell-report", start);
  }, []);

  const [creating, setCreating] = useState(false), canCreate = useRef({ ready: false, can: false });
  useEffect(() => { canCreate.current = { ready: store.ready, can: store.canManage }; });
  useEffect(() => {
    const start = (event: Event) => {
      if (!canCreate.current.ready) return;
      event.preventDefault();
      if (canCreate.current.can) setCreating(true);
    };
    window.addEventListener("vinkulo:new-cell", start);
    return () => window.removeEventListener("vinkulo:new-cell", start);
  }, []);

  if (!store.ready) return <Page title="Células"><Head t="Células" />{store.error ? <Empty i="alert" t="Não deu para carregar" s={store.error}><Btn c="s" onClick={store.retry}>Tentar de novo</Btn></Empty> : <Wait label="Carregando células" />}</Page>;
  if (cell) return <Cell key={cell.id} store={store} cell={cell} canChat={canChat} start={report === cell.id} onBack={() => { setReport(0); leave({ celula: null, relatorio: null, data: null, aba: manage ? "gestao" : null }); }} />;
  return <Page title="Células" action={manage && store.canManage ? <CreateButton onClick={() => setCreating(true)} /> : null}>
    {operates && <div style={{ maxWidth: 420, margin: "8px 0 4px" }}><Seg label="Escolher visão" items={["Participar", "Gestão"]} at={manage ? 1 : 0} go={(index) => visit({ aba: index ? "gestao" : null, celula: null }, "none", true)} /></div>}
    {id > 0 && <p className={k("mute")} role="status" style={{ padding: "12px 0 0" }}>Essa célula não está mais disponível.</p>}
    {manage ? <Manage store={store} mine={mine} onCreate={() => setCreating(true)} /> : <Join store={store} />}
    {creating && <CreateSheet store={store} onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); openCell(id); }} />}
    {picking && <PickSheet cells={mine.filter((item) => item.ativo)} onClose={() => setPicking(false)} onPick={(item) => { setPicking(false); setReport(item.id); openCell(item.id); }} />}
  </Page>;
}
const CreateButton = ({ onClick }: { onClick: () => void }) => <Btn i="plus" onClick={onClick}>Criar célula</Btn>;

function Join({ store }: { store: Store }) {
  const all = store.cells.filter((cell) => cell.ativo);
  const [day, setDay] = useState(""), [term, setTerm] = useState(""), [filter, setFilter] = useState<Filter>({ rede: "", status: "" }), [sheet, setSheet] = useState<"" | "filter" | "verse">("");
  const mine = all.filter((cell) => cell.minha_participacao), redes = [...new Set(all.map((cell) => cell.rede).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const list = all.filter((cell) => (!day || cell.dias_reuniao.includes(day)) && (!filter.rede || cell.rede === filter.rede) && (!filter.status || standing(cell) === filter.status) && matches(cell, term));
  const filtered = Boolean(day || term.trim() || filter.rede || filter.status);
  const clear = () => { setDay(""); setTerm(""); setFilter({ rede: "", status: "" }); };
  return <>
    <div className={k("pagehead")}><h1>Perto de você, todo dia da semana</h1></div>
    {mine.length > 0 && <div className={k("stack")}>{mine.map((cell) => <MineCard key={cell.id} cell={cell} soon={nextText(cell, store.now)} />)}</div>}
    <div className={k("half")}><Block t="Que dia funciona para você?" link={filtered && <button type="button" className={k("link")} onClick={clear}>Ver todas</button>}>
      <div className={k("week")}>{DAYS.map(([id, name]) => { const total = all.filter((cell) => cell.dias_reuniao.includes(id)).length; return <button key={id} type="button" data-a="ceDay" className={day === id ? k("on") : undefined} aria-pressed={day === id} aria-label={`${name}, ${plural(total, "célula", "células")}`} onClick={() => { buzz(8); setDay(day === id ? "" : id); }}><span>{name}</span><b>{total}</b><span className={k("dots")}>{Array.from({ length: Math.min(total, 5) }, (_, index) => <i key={index} />)}</span></button>; })}</div></Block>
      {(all.length > 4 || Boolean(term) || Boolean(filter.rede || filter.status)) && <div className={k("filt")}><label className={k("search")}><Ic n="search" s={20} /><input type="search" value={term} aria-label="Buscar célula, líder ou bairro" placeholder="Célula, líder ou bairro" onChange={(event) => setTerm(event.target.value)} /><button type="button" className={k("ib")} style={filter.rede || filter.status ? { background: "var(--act-soft)", color: "var(--act-text)" } : undefined} aria-label={filter.rede || filter.status ? "Filtros ligados. Mudar filtros" : "Filtrar células"} onClick={() => setSheet("filter")}><Ic n="filter" s={20} /></button></label></div>}</div>
    <div className={k("cells rise")} key={`${day}:${filter.rede}:${filter.status}`} style={{ marginTop: 18 }}>{list.map((cell) => <CellCard key={cell.id} cell={cell} />)}</div>
    {!list.length && (all.length ? <Empty i="cal" t={day && !term ? "Nenhuma célula neste dia" : "Nenhuma célula encontrada"} s={day && !term ? "Escolha outro dia da semana." : "Mude a busca ou os filtros."} /> : <Empty i="circle3" t="Nenhuma célula ainda" s="Quando a comunidade criar a primeira, ela aparece aqui." />)}
    <figure className={k("verso")}><blockquote>“{store.highlight.mensagem}”</blockquote><figcaption>{store.highlight.titulo}{store.highlight.podeEditar && <button type="button" className={k("ib")} aria-label="Editar mensagem das células" onClick={() => setSheet("verse")}><Ic n="edit" s={18} /></button>}</figcaption></figure>
    <span className={k("vh")} role="status">{filtered ? plural(list.length, "célula encontrada", "células encontradas") : ""}</span>
    {sheet === "filter" && <FilterSheet redes={redes} value={filter} onChange={setFilter} onClose={() => setSheet("")} />}
    {sheet === "verse" && <VerseSheet store={store} onClose={() => setSheet("")} />}
  </>;
}

function Manage({ store, mine, onCreate }: { store: Store; mine: CellType[]; onCreate: () => void }) {
  const [only, setOnly] = useState<HealthId | "">(""), [term, setTerm] = useState("");
  const active = mine.filter((cell) => cell.ativo), archived = mine.filter((cell) => !cell.ativo), state = new Map(active.map((cell) => [cell.id, health(cell, store.now)]));
  const list = active.filter((cell) => (!only || state.get(cell.id) === only) && matches(cell, term));
  const asking = mine.flatMap((cell) => cell.solicitacoes.map((item) => ({ cell, item }))), people = active.reduce((sum, cell) => sum + cell.membros_total + Number(cell.visitantes_ativos || 0), 0);
  return <>
    <Head t="Gestão de células" s={`${plural(active.length, "célula", "células")}, ${plural(people, "pessoa", "pessoas")}, ${plural(asking.length, "pedido", "pedidos")} para entrar`}>{store.canManage && <span className={k("deskact")}><CreateButton onClick={onCreate} /></span>}</Head>
    <div className={k("met")}>{(Object.keys(HEALTH) as HealthId[]).map((id) => <button key={id} type="button" className={only === id ? k("on") : undefined} aria-pressed={only === id} onClick={() => { buzz(6); setOnly(only === id ? "" : id); }}><b className={k("num")}>{active.filter((cell) => state.get(cell.id) === id).length}</b><span>{HEALTH[id][1]}</span></button>)}</div>
    {asking.length > 0 && <Joining store={store} items={asking} />}
    <Block t="Presença nas últimas 6 semanas">
      {active.length > 6 && <label className={k("search narrow")} style={{ marginBottom: 8 }}><Ic n="search" s={20} /><input type="search" value={term} aria-label="Buscar célula, líder ou bairro" placeholder="Célula, líder ou bairro" onChange={(event) => setTerm(event.target.value)} /></label>}
      <div className={k("narrow list")}>{list.map((cell) => { const id = state.get(cell.id); return <button key={cell.id} type="button" className={k("item")} style={{ padding: "14px 0" }} onClick={() => openCell(cell.id)}><span className={k("g")}><b className={k("b")}>{cell.nome}</b><span className={k("mute sm")}>{leaderFace(cell).nome} · {whenText(cell)}</span>{id && <Tag c={HEALTH[id][0]} style={{ display: "inline-flex", marginTop: 8 }}><Ic n={HEALTH[id][2]} s={14} />{HEALTH[id][1]}</Tag>}</span><Spark bars={weekly(cell, store.now)} /></button>; })}</div>
      {!list.length && <Empty i="circle3" t={active.length ? "Nenhuma célula assim" : "Nenhuma célula ainda"} s={active.length ? "Escolha outra situação ou mude a busca." : store.canManage ? "Crie a primeira e escolha quem lidera." : "As células que você lidera aparecem aqui."}>{!active.length && store.canManage && <CreateButton onClick={onCreate} />}</Empty>}
      {active.length > 0 && <p className={k("mute sm")} style={{ marginTop: 12 }}>Uma célula sem relatório por 60 dias é arquivada sozinha.</p>}</Block>
    {archived.length > 0 && <Block t="Arquivadas"><div className={k("narrow list")}>{archived.map((cell) => <button key={cell.id} type="button" className={k("item")} onClick={() => openCell(cell.id)}><span className={k("g")}><b className={k("b")}>{cell.nome}</b><span className={k("mute sm")}>{leaderFace(cell).nome}</span></span><Ic n="next" s={18} c="mute" /></button>)}</div></Block>}
  </>;
}
