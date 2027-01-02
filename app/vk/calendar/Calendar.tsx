"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ShareSheet from "../central/Share";
import { k } from "../k";
import { buzz, swap, useParam, useWide, visit } from "../nav";
import { say, sayError } from "../say";
import { sheetsOpen } from "../Sheet";
import { snd } from "../sound";
import { Btn, Empty, Ic, Note, Seg, Wait } from "../ui";
import { countFilters, makeBook, NO_FILTERS, passes, type Filters } from "./book";
import Detail, { EventMenu, Guests, type Can } from "./Detail";
import { flick, wasDragging } from "./drag";
import EditSheet, { type Target } from "./Edit";
import { addDays, clashes, dateOf, dayName, first, hourMin, hx, isDay, isoAt, keyOf, KIND_IDS, KINDS, lasts, MONTHS, stamp, type Entry, type Kind, type TaskState } from "./model";
import OutsideSheet from "./Outside";
import Ring from "./Ring";
import { useCalendar, type Search } from "./store";
import { ClashSheet, FilterSheet, Reminders } from "./Tools";
import { AllList, ClashCard, DayList, Month, Pending, Strip, titleOf, Week, type Acts } from "./Views";

type Open = { t: "item" | "menu" | "guests" | "share"; id: string } | { t: "edit"; target: Target } | { t: "clash"; item: Entry; moved: boolean } | { t: "filter" | "reminders" | "outside" } | null;
/** Ao voltar de outra tela, o calendário continua onde estava. */
const memory = { day: "", view: 0, filters: NO_FILTERS, greeted: false };
const LINK = /^(evento|escala|pessoal|tarefa)-[1-9]\d{0,11}$/;
const SKIP = ".vk-agr2,.vk-blk,.vk-sw,.vk-chips,.vk-pdc";

export default function Calendar({ can, slug, canChat }: { can: Can; slug: string; canChat: boolean }) {
  const wide = useWide();
  const [day, setDay] = useState(() => memory.day || keyOf(Date.now())), [view, setView] = useState(memory.view), [filters, setFilters] = useState<Filters>(memory.filters), [slide, setSlide] = useState("");
  const [open, setOpen] = useState<Open>(null), [fresh, setFresh] = useState("");
  const shown = wide && view === 0 ? 2 : view, searching = Boolean(filters.q || filters.side);
  const search = useMemo<Search | null>(() => filters.q || filters.side ? { q: filters.q, side: filters.side } : null, [filters.q, filters.side]);
  const [polling, setPolling] = useState(false);
  const store = useCalendar(day, shown === 3 ? search : null, polling), { all, items, results, now, ready, me } = store;
  const book = useMemo(() => makeBook(all, items.filter(passes({ ...filters, q: shown === 3 ? "" : filters.q })), now, me, fresh), [all, filters, fresh, items, me, now, shown]);
  const today = book.today, nf = countFilters(filters), current = open && "id" in open ? all.find((item) => item.id === open.id) || null : null;
  const pending = useMemo(() => all.filter((item) => !item.d && passes(filters)(item) && (filters.state === "CONCLUIDO" || !item.done)).sort((a, b) => a.pr - b.pr || (a.due || "9").localeCompare(b.due || "9")), [all, filters]);
  useEffect(() => { Object.assign(memory, { day, view, filters }); }, [day, view, filters]);
  const live = Boolean(open?.t === "item" && current?.ev?.enquete);
  if (polling !== live) setPolling(live);

  const go = useCallback((next: string, direction = "") => { setSlide(direction); setDay(next); }, []);
  const show = (id: string) => { const item = all.find((entry) => entry.id === id); if (!item) return; if (item.c === "es" && item.lead && can.schedules) { schedule(item); return; } if (item.c === "ev" && !item.ev) void store.fetchOne(id).catch(sayError); setOpen({ t: "item", id }); };
  const schedule = (item: Entry) => { setOpen(null); visit({ view: "ministerios", ministry: item.mi, schedule: item.n }); };
  const close = () => setOpen(null);
  const highlight = (id: string, wait = 2400) => { setFresh(id); window.setTimeout(() => setFresh((was) => was === id ? "" : was), wait); };

  /** Muda o horário. Se bater com outro compromisso, mostra as saídas antes. */
  function place(item: Entry, to: string, minute: number, length = item.d ? item.e - item.s : 60, sure = false) {
    const moved: Entry = { ...item, d: to, s: minute, e: minute + length, a0: stamp(to, minute), a1: stamp(to, minute + length), day: false };
    if (!sure && all.some((other) => other.a0 && clashes(moved, other))) { snd("erro"); setOpen({ t: "clash", item: moved, moved: true }); return; }
    const before = { iniciaEm: item.raw.iniciaEm, terminaEm: item.raw.terminaEm, diaInteiro: item.raw.diaInteiro };
    setOpen(null); go(to); highlight(item.id, 1500);
    store.save(item.id, { iniciaEm: isoAt(to, minute), terminaEm: isoAt(to, minute + length), diaInteiro: false }).catch(sayError);
    say({ i: "cal", t: before.iniciaEm ? "Remarcado" : "Agendado", s: `${dayName(to)}, ${hx(minute)}`, l: "Desfazer", f: () => { store.save(item.id, before).catch(sayError); } });
  }
  function done(item: Entry) {
    const closing = !item.done, before = { status: item.raw.status, motivoBloqueio: item.why };
    setOpen(null);
    store.save(item.id, { status: closing ? "CONCLUIDO" : "PLANEJADO" satisfies TaskState, motivoBloqueio: "" }).catch(sayError);
    say({ snd: closing ? "ok" : "desf", t: closing ? "Tarefa concluída" : "Tarefa reaberta", s: item.t, l: "Desfazer", f: () => { store.save(item.id, before).catch(sayError); } });
  }
  function remove(item: Entry) { setOpen(null); say({ i: "trash", t: "Excluído", s: item.t, l: "Desfazer", f: store.remove(item) }); }
  const original = (item: Entry) => all.find((entry) => entry.id === item.id) || item;
  const acts: Acts = {
    open: show, place: (item, to, minute) => place(original(item), to, minute), done, move: (item) => setOpen({ t: "edit", target: { mode: "move", item: original(item) } }),
    fresh: (at, start) => setOpen({ t: "edit", target: { mode: "new", day: at, start } }), solve: (item) => { snd("erro"); setOpen({ t: "clash", item: original(item), moved: false }); }, clear: () => setFilters(NO_FILTERS),
    go: (next, node) => {
      if (!wide && (view === 2 || view === 3)) {
        // O anel pequeno do mês cresce e vira o anel do dia.
        const ring = node?.querySelector<SVGElement>(".vk-mn");
        ring?.style.setProperty("view-transition-name", "anel");
        swap("fade", () => { setSlide(""); setDay(next); setView(0); });
        window.scrollTo({ top: 0, behavior: "instant" });
        return;
      }
      buzz(6); go(next, wide ? "" : next > day ? "sf" : next < day ? "sb" : "");
    },
  };
  function step(count: 1 | -1) {
    const date = dateOf(day);
    let next = addDays(day, count * (shown === 0 ? 1 : 7));
    if (shown === 2) { const month = keyOf(new Date(date.getFullYear(), date.getMonth() + count, 1)); next = month.slice(0, 7) === today.slice(0, 7) ? today : month; }
    go(next, count > 0 ? "sf" : "sb");
  }

  // Avisos e links abrem direto o item, mesmo fora do mês aberto.
  const linked = useParam("item"), linkedEvent = Number(useParam("evento")) || 0, target = linked && LINK.test(linked) ? linked : linkedEvent ? `evento-${linkedEvent}` : "";
  const { fetchOne } = store, asked = useRef("");
  useEffect(() => {
    if (!target || !ready || asked.current === target) return;
    asked.current = target;
    fetchOne(target).then((raw) => {
      visit({ item: null, evento: null }, "none", true); asked.current = "";
      if (!raw) { say({ i: "cal", t: "Este item não está mais no calendário", s: "Ele foi excluído ou você não tem mais acesso" }); return; }
      if (raw.iniciaEm) setDay(keyOf(Date.parse(raw.iniciaEm)));
      setOpen({ t: "item", id: target });
    }).catch((cause) => { asked.current = ""; visit({ item: null, evento: null }, "none", true); sayError(cause); });
  }, [fetchOne, ready, target]);
  useEffect(() => {
    if (!ready) return;
    const create = (event: Event) => { event.preventDefault(); setOpen({ t: "edit", target: { mode: "new", day: memory.day || keyOf(Date.now()) } }); };
    const bring = (event: Event) => { event.preventDefault(); setOpen({ t: "outside" }); };
    window.addEventListener("vinkulo:new-event", create); window.addEventListener("vinkulo:outside-calendar", bring);
    return () => { window.removeEventListener("vinkulo:new-event", create); window.removeEventListener("vinkulo:outside-calendar", bring); };
  }, [ready]);
  // Uma vez por visita: o que vem a seguir, com o lembrete a um toque.
  const latest = useRef({ book, store });
  useEffect(() => { latest.current = { book, store }; });
  useEffect(() => {
    if (!ready || memory.greeted) return;
    const timer = window.setTimeout(() => {
      const { book: page, store: data } = latest.current;
      if (sheetsOpen() || memory.day !== page.today) return;
      memory.greeted = true;
      const next = page.whole(page.today).find((item) => item.s > page.nowMin && !item.day && !item.done && !item.off && (item.w === page.me || item.goes === "s" || item.c === "ev"));
      if (!next) return;
      const left = next.s - page.nowMin, place = `${hx(next.s)}${next.l ? ` · ${next.l}` : ""}`;
      if (next.lb || left <= 17 || (next.c === "es" && !next.mine)) say({ i: "cal", t: `${next.t} em ${lasts(left)}`, s: place, up: true });
      else say({ i: "cal", t: `${next.t} em ${lasts(left)}`, s: place, l: "Lembrar", f: () => { data.remind(next.id, 15).then(() => say({ i: "bell", t: `Lembrete às ${hourMin(next.s - 15)}`, s: "15 minutos antes" })).catch(sayError); } });
    }, 3200);
    return () => window.clearTimeout(timer);
  }, [ready]);

  const saved = (to: string, id: string, kind: Kind) => { setOpen(null); if (to && isDay(to)) go(to); setFilters((was) => was.off.includes(kind) ? { ...was, off: was.off.filter((item) => item !== kind) } : was); highlight(id); };
  const apply = (next: Filters) => { setFilters(next); setOpen(null); if (next.q || next.side) { setSlide(""); setView(3); } };
  const loaded = store.covers(day);
  if (!ready) return store.error ? <Empty i="alert" t="O calendário não abriu" s={store.error}><Btn c="s" run={async () => { await store.refresh(); }}>Tentar de novo</Btn></Empty> : <Wait label="Abrindo o calendário" rows={6} />;

  const list = (at: string) => loaded ? <DayList day={at} book={book} acts={acts} /> : <Wait label="Carregando o dia" rows={3} />;
  const dayPane = <>{!wide && <div className={k("tira")} onPointerDown={(event) => { event.stopPropagation(); flick(event, ".vk-nada", (way) => go(addDays(day, way * 7), way > 0 ? "sf" : "sb")); }}><Strip day={day} book={book} acts={acts} /></div>}
    <Ring key={day} day={day} book={book} onOpen={show} onNew={acts.fresh} /><ClashCard day={day} book={book} acts={acts} />{list(day)}</>;
  const found = searching ? results?.filter(passes({ ...filters, q: "" })) || null : null;
  const main = shown === 0 ? dayPane : shown === 1 ? <Week day={day} book={book} acts={acts} /> : shown === 2 ? <Month day={day} book={book} acts={acts} wide={wide} /> : (searching && !found) || !loaded ? <Wait label="Buscando" rows={5} /> : <AllList day={day} book={book} acts={acts} items={found} back={filters.side === "antes"} />;
  const head = <div className={k("agh")}><h1 className={k("g")}>{titleOf(shown, day, today, searching)}</h1>{day !== today && <button type="button" className={k("hjb")} onClick={() => go(today, day > today ? "sb" : "sf")}>Hoje</button>}
    <button type="button" className={k("ib")} aria-label="Voltar no calendário" onClick={() => step(-1)}><Ic n="back" s={21} /></button><button type="button" className={k("ib")} aria-label="Avançar no calendário" onClick={() => step(1)}><Ic n="next" s={21} /></button>
    {wide && <Btn i="plus" c="sml" onClick={() => acts.fresh(day)}>Novo</Btn>}</div>;
  const kinds = <div className={k("ags")}>{wide ? <Seg label="Visão do calendário" items={["Semana", "Mês", "Lista"]} at={shown - 1} go={(index) => { setSlide(""); setView(index + 1); }} /> : <Seg label="Visão do calendário" items={["Dia", "Semana", "Mês", "Lista"]} at={shown} go={(index) => { setSlide(""); setView(index); }} />}</div>;
  const chips = <div className={k("chips agf")} role="group" aria-label="Filtrar o calendário"><button type="button" className={k("chip", nf > 0 && "on")} aria-label={nf ? `Buscar e filtrar, ${nf} ativos` : "Buscar e filtrar"} onClick={() => setOpen({ t: "filter" })}><Ic n={nf ? "filter" : "search"} s={18} />{nf > 0 && <b className={k("num")}>{nf}</b>}</button>
    {KIND_IDS.filter((id) => id !== "fo" || store.outside.length > 0).map((id) => <button key={id} type="button" className={k("chip", filters.off.includes(id) && "fora")} aria-pressed={!filters.off.includes(id)} onClick={() => setFilters((was) => ({ ...was, off: was.off.includes(id) ? was.off.filter((item) => item !== id) : [...was.off, id] }))}><i className={k("pt")} style={{ background: KINDS[id].ink }} />{KINDS[id].ts}</button>)}
    <button type="button" className={k("chip")} onClick={() => setOpen({ t: "reminders" })}><Ic n="bell" s={17} />Lembretes</button>
    <button type="button" className={k("chip")} onClick={() => setOpen({ t: "outside" })}><Ic n="link" s={17} />{store.outside.length ? "Meus calendários" : "Trazer meu calendário"}</button></div>;
  const trouble = store.error ? <div style={{ marginTop: 10 }}><Note i="alert" c="warn">{store.error} O que você vê é a última leitura. <button type="button" className={k("link")} onClick={() => void store.refresh()}>Atualizar</button></Note></div> : store.limited && shown === 3 ? <p className={k("mute sm")} style={{ marginTop: 10 }}>São muitos resultados. Refine a busca para ver todos.</p> : null;
  const stage = <div key={`${shown}:${shown === 3 ? "" : day}`} className={slide ? k(slide) : undefined} style={{ touchAction: wide || shown === 3 ? undefined : "pan-y" }} onPointerDown={wide || shown === 3 ? undefined : (event) => flick(event, SKIP, step)}>{main}</div>;
  const backlog = shown === 3 ? null : <Pending items={pending} book={book} acts={acts} />;

  return <div onClickCapture={(event) => { if (wasDragging()) { event.preventDefault(); event.stopPropagation(); } }}>
    {wide ? <div className={k("agw")}><section className={k("agl")} aria-label="Dia escolhido"><div className={k("agh")}><h2 className={k("g")}>{titleOf(0, day, today, false)} de {MONTHS[Number(day.slice(5, 7)) - 1].toLowerCase()}</h2></div>{dayPane}</section><section className={k("agr")}>{head}{kinds}{chips}{trouble}{stage}{backlog}</section></div>
      : <>{head}{kinds}{chips}{trouble}{stage}{shown === 1 && list(day)}{backlog}</>}
    {open?.t === "item" && current && <Detail key={current.id} item={current} book={book} store={store} can={can} acts={{
      close, edit: (item) => setOpen({ t: "edit", target: { mode: "edit", item } }), move: acts.move, done, remove, solve: acts.solve, share: (item) => setOpen({ t: "share", id: item.id }), menu: (item) => setOpen({ t: "menu", id: item.id }), schedule,
      park: (item) => { setOpen(null); visit({ view: "estacionamento", aba: "reservar", evento: item.n }); },
      approve: async (item) => { await store.approve(item); return () => { setOpen(null); say({ snd: "pub", i: "cal", t: "Publicado na agenda", s: "A comunidade já pode ver" }); }; },
      refuse: (item) => { setOpen(null); say({ i: "x", t: "Publicação recusada", s: `${first(item.who)} recebe um aviso`, l: "Desfazer", f: store.refuse(item) }); },
      publish: (item) => setOpen({ t: "edit", target: { mode: "edit", item: { ...item, ev: item.ev && { ...item.ev, status: "PUBLICADO" } } } }),
    }} />}
    {open?.t === "menu" && current && <EventMenu item={current} can={can} onClose={close} onEdit={() => setOpen({ t: "edit", target: { mode: "edit", item: current } })} onGuests={() => setOpen({ t: "guests", id: current.id })}
      onCancel={() => { setOpen(null); say({ snd: "desf", i: "x", t: "Evento cancelado", s: current.t, l: "Desfazer", f: store.change(current, { acao: "CANCELAR" }, { status: "CANCELADO" }, { status: "CANCELADO" }) }); }}
      onDelete={() => { setOpen(null); say({ i: "trash", t: "Evento excluído", s: current.t, l: "Desfazer", f: store.change(current, {}, {}, {}, "DELETE") }); }} />}
    {open?.t === "guests" && current && <Guests item={current} onClose={close} onBack={() => setOpen({ t: "menu", id: current.id })} />}
    {open?.t === "share" && current && <ShareSheet url={`${window.location.origin}${current.ev?.publico ? `/comunidades/${slug}#evento-${current.n}` : `/painel?view=eventos&evento=${current.n}`}`} message={`${current.t}, ${dayName(current.d).toLowerCase()}, ${hx(current.s)}`} note={current.ev?.publico ? "O evento está na página pública: qualquer pessoa com o link consegue ver." : "Só quem é da comunidade e entrar na conta consegue abrir."} canChat={canChat} onClose={close} />}
    {open?.t === "edit" && <EditSheet key={open.target.mode === "new" ? "novo" : open.target.item.id + open.target.mode} target={open.target} book={book} store={store} can={can} onClose={close} onSaved={saved} onPlace={(item, to, minute, length) => place(item, to, minute, length, true)} />}
    {open?.t === "clash" && <ClashSheet item={open.item} book={book} onClose={close} onPick={(minute) => place(original(open.item), open.item.d, minute, open.item.e - open.item.s, true)}
      onKeep={() => { if (open.moved) place(original(open.item), open.item.d, open.item.s, open.item.e - open.item.s, true); else close(); }} onOther={() => acts.move(open.item)} />}
    {open?.t === "filter" && <FilterSheet value={filters} people={store.people} leads={store.leads} manage={can.manage} onClose={close} onApply={apply} />}
    {open?.t === "outside" && <OutsideSheet store={store} now={now} onClose={close} />}
    {open?.t === "reminders" && <Reminders store={store} book={book} onClose={close} />}
  </div>;
}
