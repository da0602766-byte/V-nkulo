"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Av } from "../face";
import { k } from "../k";
import { visit } from "../nav";
import Page from "../page";
import Sheet from "../Sheet";
import { Block, Btn, Chips, Empty, Head, Ic, Item, Opt, Swipe, Tag, Wait } from "../ui";
import { today, type Pessoa } from "./data";
import { birthdaysSoon, caretaker, CUTS, inCut, lateReturn, lineOf, NO_FILTERS, ORDERS, people, plain, quiet, select, STATUS_TONE, waLink, whenText, type Change, type Cut, type Filters, type Order, type Store } from "./model";
import { talkLater } from "./Record";
import type { Part } from "./Visitors";

const STEP = 30;
type Props = { store: Store; parts: { id: Part; t: string; s?: string; i: React.ComponentProps<typeof Ic>["n"]; n?: number }[]; canSwitch: boolean; onPart: (part: Part) => void; onOpen: (person: Pessoa) => void; onNew: () => void; onEdit: (person: Pessoa) => void; onContact: (person: Pessoa) => void; onChange: (list: Pessoa[], action: Change) => void };

/** Quem chegou, quem precisa de uma palavra hoje e a lista inteira, com busca. */
export default function VisitorList({ store, category, parts, canSwitch, onPart, onOpen, onNew, onEdit, onContact, onChange }: Props & { category: string }) {
  const { can, categories } = store, date = today();
  const [term, setTerm] = useState(""), [cut, setCut] = useState<Cut>("ativos"), [filters, setFilters] = useState<Filters>(NO_FILTERS), [order, setOrder] = useState<Order>("az");
  const [sheet, setSheet] = useState<"" | "filtro" | "mais">(""), [open, setOpen] = useState(""), [limit, setLimit] = useState(STEP), [picked, setPicked] = useState<string[] | null>(null);
  const active = useMemo(() => store.people.filter((person) => !person.arquivado), [store.people]);
  const list = useMemo(() => select(store.people, categories, { term, cut, category, filters, order }, date), [store.people, categories, term, cut, category, filters, order, date]);
  // Cada busca nova volta ao começo da lista e solta o que estava marcado.
  const key = JSON.stringify([term, cut, category, filters, order]), [seen, setSeen] = useState(key);
  if (seen !== key) { setSeen(key); setLimit(STEP); setOpen(""); if (picked) setPicked([]); }
  const end = useRef<HTMLDivElement>(null), more = list.length > limit;
  useEffect(() => {
    const node = end.current;
    if (!node || !more) return;
    const watch = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) setLimit((value) => value + STEP); }, { rootMargin: "600px" });
    watch.observe(node);
    return () => watch.disconnect();
  }, [more, limit]);
  const count = (id: Cut) => store.people.filter((person) => inCut(person, id, date) && (!category || (category === "__sem" ? !person.categoria : person.categoria === category))).length;
  const urgent = active.filter((person) => lateReturn(person, date)).sort((a, b) => ([a.prazo, a.retorno].filter(Boolean).sort()[0] || "").localeCompare([b.prazo, b.retorno].filter(Boolean).sort()[0] || ""));
  const next = urgent[0] || active.filter((person) => !person.ultimo && person.status === "Novo").sort((a, b) => a.entrada.localeCompare(b.entrada))[0] || active.filter((person) => quiet(person, date) && person.status !== "Integrado").sort((a, b) => (a.ultimo || a.entrada).localeCompare(b.ultimo || b.entrada))[0];
  const extra = Object.values(filters).filter(Boolean).length + (category ? 1 : 0) + (order !== "az" ? 1 : 0), clean = !term && cut === "ativos" && !extra;
  const clear = () => { setTerm(""); setCut("ativos"); setFilters(NO_FILTERS); setOrder("az"); if (category) visit({ categoria: null }, "none", true); };
  const add = can.create && !picked ? <Btn i="plus" onClick={onNew}>Novo visitante</Btn> : null;
  const chosen = list.filter((person) => picked?.includes(person.id));
  const bar = picked ? <div className={k("row")} style={{ gap: 8, width: "100%" }}><span className={k("deskact")}><Btn c="s" onClick={() => setPicked(null)}>Cancelar</Btn></span>{cut !== "arquivados" && <Btn i="out" disabled={!chosen.length} onClick={() => onChange(chosen, "arquivar")}>Arquivar {chosen.length || ""}</Btn>}{can.remove && <button type="button" className={k("ib vtrash")} aria-label={`Excluir ${people(chosen.length)}`} disabled={!chosen.length} onClick={() => onChange(chosen, "excluir")}><Ic n="trash" /></button>}</div> : null;
  const pick = (id: string) => setPicked((current) => current && (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  const soon = birthdaysSoon(active, date), name = category === "__sem" ? "Sem categoria" : category;

  const row = (person: Pessoa) => {
    const link = waLink(person.telefone), on = open === person.id, late = !person.arquivado && lateReturn(person, date);
    const body = <><Av p={{ nome: person.nome }} z={46} /><span className={k("g")}><b className={k("b cut")}>{person.nome}</b><span className={k("mute sm cut")}>{lineOf(person, date)}</span></span>{late ? <Tag c="bad">Retorno</Tag> : <Tag c={STATUS_TONE[person.status]}>{person.status === "Em acompanhamento" ? "Acompanhando" : person.status}</Tag>}</>;
    if (picked) { const marked = picked.includes(person.id); return <button key={person.id} type="button" role="checkbox" aria-checked={marked} className={k("item vpick", marked && "on")} onClick={() => pick(person.id)}><span className={k("bx")}><Ic n="check" s={16} /></span>{body}</button>; }
    const talk = () => { window.open(link, "_blank", "noopener"); if (can.contact) talkLater(person, () => onContact(person)); };
    return <div key={person.id} className={k("vrow")}><Swipe r={link ? { t: "WhatsApp", i: "chat", go: talk, bg: "#0B7A53", ink: "#fff" } : undefined} l={can.contact && !person.arquivado ? { t: "Contato", i: "note", go: () => onContact(person), bg: "#6B3FE0", ink: "#fff" } : undefined}>
      <div className={k("row")} style={{ gap: 4 }}><button type="button" className={k("item g")} aria-haspopup="dialog" onClick={() => onOpen(person)}>{body}</button><button type="button" className={k("ib")} aria-expanded={on} aria-controls={`vo-${person.id}`} aria-label={`Opções de ${person.nome}`} onClick={() => setOpen(on ? "" : person.id)}><Ic n="more" /></button></div>
      <div className={k("more", on && "on")} id={`vo-${person.id}`}><div><div className={k("in")}><Btn c="s sml" onClick={() => onOpen(person)}>Ver ficha</Btn>{link && <Btn c="s sml" onClick={talk}>WhatsApp</Btn>}{can.contact && !person.arquivado && <Btn c="s sml" onClick={() => onContact(person)}>Registrar contato</Btn>}{can.edit && !person.arquivado && <Btn c="s sml" onClick={() => onEdit(person)}>Editar</Btn>}{can.archive && (!person.arquivado || can.edit) && <Btn c="s sml" onClick={() => onChange([person], person.arquivado ? "reativar" : "arquivar")}>{person.arquivado ? "Reativar" : "Arquivar"}</Btn>}</div></div></div></Swipe></div>;
  };
  const tile = (id: Cut, label: string) => <button key={id} type="button" className={cut === id ? k("on") : undefined} aria-pressed={cut === id} onClick={() => setCut(cut === id ? "ativos" : id)}><b className={k("num")}>{count(id)}</b><span>{label}</span></button>;
  return <Page title={picked ? "Selecionar" : "Visitantes"} back={picked ? () => setPicked(null) : null} action={bar || add}>
    <Head t={name || "Visitantes"} s={store.ready ? `${people(count("ativos"))} · ${store.name}` : store.name}><span className={k("row")} style={{ gap: 4 }}>{canSwitch && <button type="button" className={k("link deskact")} onClick={() => onPart("listas")}>Trocar lista</button>}<button type="button" className={k("ib")} aria-label="Mais de Visitantes" aria-haspopup="dialog" onClick={() => setSheet("mais")}><Ic n="more" /></button>{add && <span className={k("deskact")}>{add}</span>}</span></Head>
    {store.error && <div style={{ marginBottom: 12 }}><Empty i="alert" t={store.ready ? "A lista pode estar desatualizada" : "A lista não abriu"} s={store.error}><Btn c="s sml" run={store.reload}>Tentar de novo</Btn></Empty></div>}
    {!store.ready ? !store.error && <Wait label="Abrindo a lista" rows={7} /> : <div className={k("cols")}><div>
      {!category && next && !picked && <button type="button" className={k("vhero")} onClick={() => onOpen(next)}><span className={k("vring")}><Av p={{ nome: next.nome }} z={56} /></span><span className={k("g")}><small>{urgent.length ? "Esperando seu retorno" : next.ultimo ? "Faz tempo que ninguém fala com" : "Ainda sem o primeiro contato"}</small><b>{next.nome}</b><span>{next.proximaAcao || (next.ultimo ? lineOf(next, date) : `Chegou ${whenText(next.entrada, date)}`)}</span></span><Ic n="right" /></button>}
      <div className={k("met")} style={{ margin: "12px 0" }}>{tile("pendencias", "Retorno pendente")}{tile("semana", "Chegaram na semana")}{tile("primeiro", "Sem 1º contato")}{tile("Integrado", "Integrados")}</div>
      <label className={k("search")}><Ic n="search" /><input type="search" value={term} maxLength={80} onChange={(event) => setTerm(event.target.value)} placeholder="Nome, telefone ou responsável" aria-label="Buscar visitante" autoComplete="off" /><button type="button" className={k("ib", extra > 0 && "vdot")} aria-label={extra ? `Filtros, ${extra} em uso` : "Filtros"} aria-haspopup="dialog" onClick={(event) => { event.preventDefault(); setSheet("filtro"); }}><Ic n="filter" /></button></label>
      <Chips label="Recortes da lista" at={cut} go={setCut} items={CUTS.map((item) => ({ ...item, n: count(item.id) })).filter((item) => item.n || item.id === cut || item.id === "ativos")} />
      <span className={k("vh")} role="status">{people(list.length)}</span>
      {picked && <p className={k("mute sm row between")} style={{ margin: "10px 0" }}><span>{chosen.length ? `${people(chosen.length)} na seleção` : "Toque em quem quer selecionar"}</span><button type="button" className={k("link")} onClick={() => setPicked(chosen.length === list.length ? [] : list.map((person) => person.id))}>{chosen.length === list.length ? "Limpar" : `Marcar ${list.length === 1 ? "1" : `os ${list.length}`}`}</button></p>}
      {bar && <div className={k("vbulk")}>{bar}</div>}
      {list.length ? <div className={k("vlist")}>{list.slice(0, limit).map(row)}</div>
        : store.people.length ? <Empty i="search" t="Ninguém por aqui" s={clean ? "Todas as fichas estão arquivadas." : "Tente outro nome ou limpe os filtros."}>{!clean && <Btn c="s" onClick={clear}>Limpar filtros</Btn>}</Empty>
          : <Empty i="sprout" t="A primeira visita começa aqui" s={can.create ? "Nome e telefone já bastam para não perder ninguém de vista." : "Quando alguém for cadastrado, aparece nesta lista."}>{can.create && <Btn i="plus" onClick={onNew}>Cadastrar visitante</Btn>}</Empty>}
      <div ref={end} />{more && <Wait label="Mostrando mais" rows={2} />}</div>
      <aside className={k("vaside")}><div className={k("list")}>{parts.slice(0, 3).map((part) => <Item key={part.id} i={part.i} ic="v" t={part.t} s={part.s} end={part.n ? <Tag c="v">{part.n}</Tag> : undefined} onClick={() => onPart(part.id)} />)}</div>
        {soon.length > 0 && <Block t="Aniversários da semana">{soon.slice(0, 4).map(({ person, far }) => <Item key={person.id} lead={<Av p={{ nome: person.nome }} z={40} />} t={person.nome} s={far === 0 ? "É hoje" : far === 1 ? "Amanhã" : `Em ${far} dias`} onClick={() => onPart("aniversarios")} />)}</Block>}</aside></div>}

    {sheet === "mais" && <Sheet t="Visitantes" onClose={() => setSheet("")}><div className={k("list")}>{parts.map((part) => <Item key={part.id} i={part.i} ic={part.n ? "v" : ""} t={part.t} s={part.s} end={part.n ? <Tag c="v">{part.n}</Tag> : undefined} onClick={() => { setSheet(""); onPart(part.id); }} />)}
      {store.ready && can.archive && list.length > 0 && <Item i="ticks" t="Selecionar várias fichas" s="Arquivar ou excluir juntas" onClick={() => { setSheet(""); setPicked([]); }} />}<Item i="swap" t="Atualizar a lista" end={null} onClick={() => { setSheet(""); void store.reload(); }} /></div></Sheet>}
    {sheet === "filtro" && <FilterSheet store={store} category={category} filters={filters} setFilters={setFilters} order={order} setOrder={setOrder} total={list.length} onClear={clear} onClose={() => setSheet("")} />}
  </Page>;
}

function FilterSheet({ store, category, filters, setFilters, order, setOrder, total, onClear, onClose }: { store: Store; category: string; filters: Filters; setFilters: (next: Filters) => void; order: Order; setOrder: (next: Order) => void; total: number; onClear: () => void; onClose: () => void }) {
  const names = (list: (string | undefined)[]) => [...new Set(list.filter((item): item is string => Boolean(item)))].sort((a, b) => plain(a).localeCompare(plain(b)));
  const field = (label: string, value: string, go: (value: string) => void, items: [string, string][], all = "Todos") => <label className={k("field")}><span>{label}</span><select value={value} onChange={(event) => go(event.target.value)}><option value="">{all}</option>{items.map(([id, t]) => <option key={id} value={id}>{t}</option>)}</select></label>;
  const set = (name: keyof Filters) => (value: string) => setFilters({ ...filters, [name]: value }), pairs = (list: string[]): [string, string][] => list.map((item) => [item, item]);
  return <Sheet full t="Filtrar e ordenar" onClose={onClose} foot={<><Btn c="s" onClick={() => { onClear(); onClose(); }}>Limpar</Btn><Btn onClick={onClose}>Ver {people(total)}</Btn></>}><div className={k("stack")}>
    {field("Categoria", category, (value) => visit({ categoria: value || null }, "none", true), [...pairs(names([...store.categories.map((item) => item.nome), category === "__sem" ? undefined : category])), ["__sem", "Sem categoria"]], "Todas")}
    {field("Quem cuida", filters.responsavel, set("responsavel"), [...pairs(names(store.people.map((person) => caretaker(person, store.categories)))), ["__sem", "Ninguém ainda"]])}
    <div className={k("duo")}>{field("Célula", filters.celula, set("celula"), [...pairs(names([...store.cells.map((item) => item.nome), ...store.people.map((person) => person.celula)])), ["__sem", "Sem célula"]], "Todas")}{field("Ministério", filters.ministerio, set("ministerio"), [...pairs(names(store.people.map((person) => person.ministerio))), ["__sem", "Sem ministério"]])}</div>
    <div className={k("duo")}>{field("Vínculo", filters.tipo, set("tipo"), [["Visitante", "Visitante"], ["Membro", "Membro"]])}{field("Chegada", filters.entrada, set("entrada"), [["7", "Últimos 7 dias"], ["30", "Últimos 30 dias"], ["90", "Últimos 90 dias"]], "Qualquer data")}</div>
    <div className={k("duo")}>{field("Último contato", filters.contato, set("contato"), [["7d", "Até 7 dias"], ["15d", "Mais de 15 dias"], ["nunca", "Nunca"]], "Qualquer data")}{field("Discipulado", filters.discipulado, set("discipulado"), [["Sim", "Sim"], ["Não", "Não"], ["Não informado", "Não informado"]])}</div>
    {field("Precisa de apoio", filters.apoio, set("apoio"), [["Sim", "Sim"], ["Não", "Não"]])}
    <h3 style={{ marginTop: 6 }}>Ordem</h3><div className={k("stack")} role="radiogroup" aria-label="Ordem da lista" style={{ gap: 8 }}>{ORDERS.map(([id, t]) => <Opt key={id} on={order === id} go={() => setOrder(id)}><b className={k("b g")}>{t}</b></Opt>)}</div>
  </div></Sheet>;
}
