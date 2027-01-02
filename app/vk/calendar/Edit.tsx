"use client";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { parkingClosedMark, parkingOff } from "../../lib/event-parking";
import { k } from "../k";
import { buzz } from "../nav";
import { say } from "../say";
import PlaceField from "../Place";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { Btn, Ic, Note, Seg, Tog } from "../ui";
import type { Book } from "./book";
import { Leads, type Can } from "./Detail";
import { addDays, at6, CATEGORIES, clashes, dateOf, dayName, DAYS, first, hourMin, hx, isDay, isoAt, KINDS, lasts, localInput, openSlots, span, stamp, type Entry, type EventRow, type Kind, type Raw } from "./model";
import type { Store } from "./store";

export type Target = { mode: "new"; day: string; start?: number; kind?: Kind } | { mode: "edit" | "move"; item: Entry };
type Draft = {
  k: "co" | "ta" | "ev"; t: string; l: string; d: string; s: number; du: number; w: number; pr: 1 | 2 | 3; pub: boolean; cm: boolean; lb: number; ob: string; none: boolean; due: string; all: boolean; far: boolean; done: boolean;
  vg: boolean; parkAt: string; teamAt: string; en: boolean; eq: string; ops: string[]; cg: string; cp: string; site: boolean; draft: boolean;
};
const LENGTHS = [30, 60, 90, 120, 180];
const fit = (start: number, length: number) => Math.max(0, Math.min(start, 1440 - length));
const NAMES = { co: "O que você vai fazer?", ta: "O que precisa ser feito?", ev: "Nome do evento" }, HINTS = { co: "Ex.: Visita à família Souza", ta: "Ex.: Comprar café", ev: "Ex.: Encontro de casais" };

function start(target: Target, book: Book, store: Store): Draft {
  const base: Draft = { k: "co", t: "", l: "", d: book.today, s: 540, du: 60, w: store.me, pr: 2, pub: false, cm: false, lb: 15, ob: "", none: false, due: "", all: false, far: false, done: false, vg: false, parkAt: "", teamAt: "", en: false, eq: "", ops: ["", ""], cg: "CULTO", cp: "", site: false, draft: false };
  const free = (draft: Draft, from: number) => openSlots({ id: "", w: draft.w, a0: 0, a1: 0, c: draft.k, done: false, day: false, raw: {} as Raw }, draft.d, from, draft.du, book.all, book.now, 1)[0] ?? 540;
  if (target.mode === "new") {
    const draft = { ...base, k: (target.kind || "co") as Draft["k"], d: target.day < book.today ? book.today : target.day };
    return { ...draft, s: target.start != null && target.day >= book.today ? fit(target.start, draft.du) : free(draft, draft.d === book.today ? book.nowMin : 540) };
  }
  const item = target.item, event = item.ev, length = item.d ? item.e - item.s : 60;
  const draft: Draft = {
    ...base, k: item.c as Draft["k"], t: item.raw.titulo, l: item.l, d: item.d || book.today, s: item.d && !item.day ? item.s : 540, du: item.day ? 60 : length, w: item.w || store.me, pr: item.pr, pub: item.c === "co" && item.pub, cm: item.c === "ta" && item.pub, lb: item.lb, ob: item.raw.descricao || "",
    none: target.mode === "edit" && !item.d, due: item.due, all: item.day, far: !item.day && item.e > 1440, done: item.done,
    ...(event ? { vg: !parkingOff(event), parkAt: parkingOff(event) ? "" : localInput(event.reservas_abrem_em), teamAt: localInput(event.escalas_abrem_em), en: Boolean(event.enquete), eq: event.enquete?.pergunta || "", ops: event.enquete?.opcoes.map((option) => option.label) || ["", ""], cg: event.categoria, cp: event.capacidade ? String(event.capacidade) : "", site: Boolean(event.publico), draft: event.status !== "PUBLICADO", ob: event.descricao || "" } : {}),
  };
  if (!item.d) draft.s = free(draft, 540);
  return draft;
}

/** Criar, editar e remarcar usam a mesma linha do dia. */
export default function EditSheet({ target, book, store, can, onClose, onSaved, onPlace }: {
  target: Target; book: Book; store: Store; can: Can; onClose: () => void; onSaved: (day: string, id: string, kind: Kind) => void; onPlace: (item: Entry, day: string, minute: number, length: number) => void;
}) {
  const [s, setDraft] = useState(() => start(target, book, store)), [taken, setTaken] = useState(false), strip = useRef<HTMLDivElement>(null);
  const old = target.mode === "new" ? null : target.item, moving = target.mode === "move", creating = target.mode === "new", timed = !s.none && !s.all;
  const set = (change: Partial<Draft>) => { setTaken(false); setDraft((was) => ({ ...was, ...change })); };
  const tap = (change: Partial<Draft>) => { snd("toque"); buzz(6); set(change); };
  const slot = { id: old?.id || "novo", w: s.w, a0: stamp(s.d, s.s), a1: stamp(s.d, s.s + s.du), c: s.k as Kind, done: s.done, day: s.all, raw: {} as Raw };
  const clash = timed ? book.all.filter((item) => item.a0 && clashes(slot, item)) : [], blocked = clash.length > 0 || taken;
  const free = blocked ? openSlots(slot, s.d, s.s, s.du, book.all, book.now) : [];
  const days = Array.from({ length: 7 }, (_, index) => addDays(book.today, index));
  if (!days.includes(s.d)) days.push(s.d);
  const around = book.whole(s.d).filter((item) => item.id !== old?.id && !item.day && (item.w === s.w || item.c === "ev"));
  useEffect(() => { strip.current?.querySelector(".vk-on")?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [s.d]);

  const title = s.t.trim(), options = s.ops.map((option) => option.trim()).filter(Boolean), pollReady = !s.en || (s.eq.trim().length > 0 && options.length > 1);
  const ready = moving || (title.length > 1 && (s.k !== "ev" || pollReady));
  const times = () => s.none ? { iniciaEm: null, terminaEm: null } : s.all ? { iniciaEm: isoAt(s.d, 0), terminaEm: isoAt(s.d, 1440) } : { iniciaEm: isoAt(s.d, s.s), terminaEm: isoAt(s.d, s.s + s.du) };
  const line = () => s.none ? "Sem data" : `${dayName(s.d)}${s.all ? ", dia inteiro" : `, ${hx(s.s)}`}`;
  const shared = !can.manage && s.k === "co" && s.pub;

  async function save(): Promise<false | (() => void)> {
    if (moving && old) return () => { onClose(); onPlace(old, s.d, s.s, s.du); };
    if (!ready) return false;
    if (s.k === "ev") return saveEvent();
    const task = s.k === "ta", { iniciaEm, terminaEm } = times();
    const fields: Partial<Raw> = { titulo: title, descricao: s.ob.trim(), iniciaEm, terminaEm, status: task ? old ? s.done ? "CONCLUIDO" : old.raw.status === "CONCLUIDO" ? "PLANEJADO" : old.raw.status : "PLANEJADO" : s.done ? "CONCLUIDO" : "ABERTO",
      ...(task ? { prazoEm: s.due ? old?.due === s.due ? old.raw.prazoEm : isoAt(s.due, 1439) : null, prioridade: `P${s.pr}` as "P1", responsavelId: s.w, visibilidade: s.cm || s.w !== (old && old.raw.meu === false ? old.w : store.me) ? "COMUNIDADE" : "PRIVADO", motivoBloqueio: old?.why || "" }
        : { local: s.l.trim(), diaInteiro: s.all, visibilidade: s.pub ? "PUBLICO" : "PRIVADO" }) };
    let id = old?.id || "", undo: () => void, pending = false;
    try {
      if (old) {
        const before: Partial<Raw> = Object.fromEntries(Object.keys(fields).map((name) => [name, old.raw[name as keyof Raw]]));
        const reply = await store.save(old.id, { ...fields, ...(task && store.people.length ? { responsavel: store.people.find((person) => person.id === s.w)?.nome || old.who } : {}) }, blocked);
        pending = reply.aprovacaoStatus === "PENDENTE"; undo = () => { store.save(old.id, before).catch(() => undefined); };
      } else { const reply = await store.create(s.k as "co" | "ta", { ...fields, aceitarConflito: blocked }); id = reply.id; pending = reply.pending; undo = () => { void store.drop(reply.id).catch(() => undefined); }; }
    } catch (cause) {
      // O servidor conhece compromissos que esta pessoa não vê: diz só que bateu.
      if ((cause as { data?: { conflito?: boolean } }).data?.conflito) { snd("erro"); setTaken(true); return false; }
      throw cause;
    }
    const lead = s.none || (s.all ? stamp(s.d, 0) : slot.a0) - s.lb * 60000 <= book.now ? 0 : s.lb;
    if (lead !== (old?.lb || 0)) await store.remind(id, lead).catch(() => undefined);
    if (!old) await store.refresh();
    return () => { onSaved(s.none ? "" : s.d, id, s.k); say({ snd: "ok", i: "cal", t: old ? "Alterações salvas" : task ? "Tarefa criada" : "Compromisso marcado", s: pending ? "A liderança aprova antes de aparecer para todos" : line(), l: "Desfazer", f: undo }); };
  }
  async function saveEvent(): Promise<() => void> {
    const { iniciaEm, terminaEm } = times(), iso = (value: string) => value ? new Date(value).toISOString() : null, status = s.draft ? "RASCUNHO" : "PUBLICADO";
    const body = { titulo: title, descricao: s.ob.trim(), categoria: s.cg, iniciaEm, terminaEm, local: s.l.trim(), capacidade: s.cp ? Number(s.cp) : null, escalasAbremEm: iso(s.teamAt), reservasAbremEm: !can.park && old?.ev ? keepParking(old.ev, iniciaEm!) : s.vg ? iso(s.parkAt) : parkingClosedMark(iniciaEm!), publico: s.site, status, enquete: s.en ? { pergunta: s.eq.trim(), opcoes: options } : null };
    if ([body.escalasAbremEm, s.vg ? body.reservasAbremEm : null].some((value) => value && Date.parse(value) >= Date.parse(iniciaEm!))) throw new Error("A abertura das escalas e das reservas precisa ser antes do evento.");
    if (s.cp && (!Number.isInteger(body.capacidade) || body.capacidade! < 1 || body.capacidade! > 100000)) throw new Error("O limite de pessoas vai de 1 a 100.000.");
    if (old) {
      const poll = old.ev?.enquete, same = poll && s.en && poll.pergunta === s.eq.trim() && JSON.stringify(poll.opcoes.map((option) => option.label)) === JSON.stringify(options);
      const event: Partial<EventRow> = { titulo: title, descricao: body.descricao, categoria: s.cg, inicia_em: iniciaEm!, termina_em: terminaEm, local: body.local, capacidade: body.capacidade, publico: s.site, status, escalas_abrem_em: body.escalasAbremEm, reservas_abrem_em: body.reservasAbremEm, ...(same ? {} : { enquete: s.en ? { pergunta: s.eq.trim(), opcoes: options.map((label, index) => ({ id: index, label, votos: poll?.opcoes[index]?.votos || 0 })), minha_opcao: poll?.minha_opcao ?? null, total_votos: poll?.total_votos || 0 } : null }) };
      const undo = store.change(old, body, { titulo: title, descricao: body.descricao, iniciaEm, terminaEm, local: body.local, status }, event);
      return () => { onSaved(s.d, old.id, "ev"); say({ snd: "ok", i: "cal", t: old.ev?.status !== "PUBLICADO" && !s.draft ? "Evento publicado" : "Alterações salvas", s: old.ev?.inscritos.length && !s.draft ? "Quem confirmou é avisado se mudou hora ou lugar" : line(), l: "Desfazer", f: undo }); };
    }
    const made = await store.createEvent(body), lead = slot.a0 - s.lb * 60000 <= book.now || s.draft ? 0 : s.lb;
    if (lead) await store.remind(made.id, lead).catch(() => undefined);
    await store.refresh();
    return () => { onSaved(s.d, made.id, "ev"); say({ snd: s.draft ? "ok" : "pub", i: "cal", t: s.draft ? "Rascunho guardado" : "Evento publicado", s: s.draft ? "Só a gestão vê até você publicar" : "A comunidade vai receber o aviso", l: "Desfazer", f: () => { void made.undo().catch(() => undefined); } }); };
  }

  const kinds: [Draft["k"], string][] = [["co", "Compromisso"], ["ta", "Tarefa"], ...(can.manage ? [["ev", "Evento"] as [Draft["k"], string]] : [])];
  const farEnd = localInput(isoAt(s.d, s.s + s.du)), chips = LENGTHS.includes(s.du) || s.far ? LENGTHS : [...LENGTHS, s.du].sort((a, b) => a - b);
  const action = moving ? blocked ? "Manter os dois" : "Confirmar" : taken ? "Manter os dois" : old ? s.k === "ev" && old.ev?.status !== "PUBLICADO" && !s.draft ? "Publicar evento" : "Salvar" : s.k === "ev" ? s.draft ? "Guardar rascunho" : "Publicar evento" : "Salvar no calendário";
  return <Sheet full={!moving} t={moving ? old?.d ? "Remarcar" : "Agendar" : old ? "Editar" : "Novo no calendário"} onClose={onClose} foot={<Btn i={moving ? "check" : "cal"} disabled={!ready} run={save}>{action}</Btn>}>
    {moving ? <p className={k("b")} style={{ marginBottom: 14 }}>{old?.t}</p> : <>
      {creating && <div className={k("cp3", kinds.length < 3 && "dois")} style={{ marginBottom: 16 }}>{kinds.map(([id, name]) => <button key={id} type="button" className={k(s.k === id && "on")} style={{ minHeight: 62 }} aria-pressed={s.k === id} onClick={() => tap({ k: id, none: false, all: false, w: store.me })}><i className={k("pt")} style={{ background: KINDS[id].ink, width: 12, height: 12 }} /><b className={k("b")}>{name}</b></button>)}</div>}
      <label className={k("field")} style={{ marginBottom: 16 }}><span>{NAMES[s.k]}</span><input maxLength={140} value={s.t} placeholder={HINTS[s.k]} onChange={(event) => setDraft((was) => ({ ...was, t: event.target.value }))} /></label></>}
    {!s.none && <><div className={k("dch")} ref={strip}>{days.map((day) => <button key={day} type="button" className={k(s.d === day && "on")} aria-pressed={s.d === day} aria-label={dayName(day)} onClick={() => tap({ d: day, s: s.far ? s.s : fit(s.s, s.du) })}><span>{day === book.today ? "hoje" : DAYS[dateOf(day).getDay()]}</span><b className={k("num")}>{Number(day.slice(8))}</b></button>)}
      <label className={k("dot")} aria-label="Escolher outra data"><Ic n="cal" s={20} /><input type="date" min={old?.d && old.d < book.today ? undefined : book.today} max={addDays(book.today, 730)} value={s.d} onChange={(event) => { const day = event.target.value; if (isDay(day) && (day >= book.today || (old?.d && old.d < book.today))) tap({ d: day }); }} /></label></div>
      {!s.all && <div className={k("hth")}><div className={k("hho")}><b className={k("d num")}>{span(s.d, s.s, s.s + s.du)}</b><label className={k("hin")}><span className={k("sr")}>Hora de início</span><input type="time" step={900} value={hourMin(s.s).padStart(5, "0")} onChange={(event) => { const [hour, minute] = event.target.value.split(":").map(Number); if (Number.isFinite(hour) && Number.isFinite(minute)) set({ s: s.far ? hour * 60 + minute : fit(hour * 60 + minute, s.du) }); }} /></label></div>
        <Track s={s.s} length={s.du} ink={KINDS[s.k].ink} clash={blocked} around={around} onChange={(value) => set({ s: value })} />
        <div className={k("chips")} style={{ margin: "12px -20px 0", padding: "2px 20px" }}>{chips.map((length) => <button key={length} type="button" className={k("chip", s.du === length && !s.far && "on")} aria-pressed={s.du === length && !s.far} onClick={() => tap({ du: length, s: fit(s.s, length), far: false })}>{lasts(length)}</button>)}
          {!moving && <button type="button" className={k("chip", s.far && "on")} aria-pressed={s.far} onClick={() => tap({ far: !s.far, ...(s.far ? { du: 60, s: fit(s.s, 60) } : {}) })}>Outro fim</button>}</div>
        {s.far && !moving && <label className={k("field rise")} style={{ marginTop: 12 }}><span>Termina em</span><input type="datetime-local" step={900} min={localInput(isoAt(s.d, s.s + 5))} value={farEnd} onChange={(event) => { const end = Date.parse(event.target.value), length = Math.round((end - slot.a0) / 60000); if (Number.isFinite(end) && length >= 5 && length <= 60 * 1440) set({ du: length }); }} /></label>}</div>}</>}
    {blocked && <div className={k("note warn")} style={{ marginTop: 12, flexWrap: "wrap" }}><Ic n="alert" s={20} /><span className={k("g")}>{clash[0] ? `Nesse horário já tem ${clash[0].t.toLowerCase()}.` : `${s.w === store.me ? "Você" : first(store.people.find((person) => person.id === s.w)?.nome || "Esta pessoa")} já tem outro compromisso nesse horário.`}</span>{clash.length > 0 && free.length > 0 && <span className={k("row")} style={{ gap: 8, width: "100%", flexWrap: "wrap" }}>{free.map((minute) => <button key={minute} type="button" className={k("chip")} style={{ background: "var(--bg)" }} onClick={() => tap({ s: minute })}>{hx(minute)}</button>)}</span>}</div>}
    {!moving && <div className={k("stack")} style={{ marginTop: 18, gap: 16 }}>
      {s.k === "ta" ? <>{can.manage && store.people.length > 1 && <label className={k("field")}><span>Quem faz</span><select value={s.w} onChange={(event) => set({ w: Number(event.target.value) })}>{!store.people.some((person) => person.id === s.w) && <option value={s.w}>{old?.who || "Você"}</option>}{store.people.map((person) => <option key={person.id} value={person.id}>{person.nome}</option>)}</select></label>}
        <div><div className={k("lab")} style={{ marginBottom: 8 }}>Prioridade</div><Seg label="Prioridade" items={["Alta", "Média", "Baixa"]} at={s.pr - 1} go={(index) => tap({ pr: index + 1 as 1 })} /></div></>
        : <PlaceField label={<>Onde <span className={k("mute")}>(opcional)</span></>} max={180} value={s.l} placeholder="Endereço ou sala" recent={book.all.filter((item) => item.c === "ev" || item.c === "es").map((item) => item.l)} onChange={(l) => setDraft((was) => ({ ...was, l }))} />}
      {!s.none && !s.draft && <div><Leads value={s.lb} left={((s.all ? stamp(s.d, 0) : slot.a0) - book.now) / 60000} go={(lb) => tap({ lb })} /></div>}
      {s.k === "co" && <><div className={k("card")} style={{ padding: "4px 16px" }}><Tog t="Mostrar para a comunidade" s={s.pub ? "Título, horário e local ficam visíveis" : "Só você vê este compromisso"} on={s.pub} go={(pub) => set({ pub })} /><Tog t="Dia inteiro" s="Sem hora para começar" on={s.all} go={(all) => set({ all, far: false })} />{old && <Tog t="Já foi feito" s="Fica riscado no calendário" on={s.done} go={(done) => set({ done })} />}</div>
        {s.pub && <div className={k("note v rise")}><Ic n="eye" s={20} /><span>{shared ? "A liderança confere antes de aparecer para todos. As observações continuam só suas." : "Todos os membros vão ver. As observações continuam só suas."}</span></div>}</>}
      {s.k === "ta" && <><div className={k("card")} style={{ padding: "4px 16px" }}>{(store.leads || s.cm) && <Tog t="Mostrar para a liderança" s={s.cm || s.w !== store.me ? "A equipe acompanha a situação" : "Só você vê esta tarefa"} on={s.cm || (creating && s.w !== store.me)} disabled={creating && s.w !== store.me} go={(cm) => set({ cm })} />}<Tog t="Sem data por enquanto" s="Fica nas pendências até você agendar" on={s.none} go={(none) => set({ none })} /></div>
        <label className={k("field")}><span>Prazo <span className={k("mute")}>(opcional)</span></span><input type="date" value={s.due} max={addDays(book.today, 1460)} onChange={(event) => set({ due: isDay(event.target.value) ? event.target.value : "" })} /></label></>}
      {s.k === "ev" && <EventFields s={s} can={can} tap={tap} set={set} />}
      <label className={k("field")}><span>{s.k === "ev" ? "Sobre o evento" : "Observação"} <span className={k("mute")}>(opcional)</span></span><textarea maxLength={s.k === "co" ? 1000 : 2000} style={{ minHeight: 80 }} value={s.ob} onChange={(event) => setDraft((was) => ({ ...was, ob: event.target.value }))} /></label></div>}
  </Sheet>;
}
/** Quem não cuida do estacionamento não muda a reserva: ela acompanha o novo horário. */
function keepParking(event: EventRow, start: string) {
  if (parkingOff(event)) return parkingClosedMark(start);
  return event.reservas_abrem_em && Date.parse(event.reservas_abrem_em) < Date.parse(start) ? event.reservas_abrem_em : null;
}

function EventFields({ s, can, tap, set }: { s: Draft; can: Can; tap: (change: Partial<Draft>) => void; set: (change: Partial<Draft>) => void }) {
  const option = (index: number, value: string) => set({ ops: s.ops.map((item, place) => place === index ? value : item) });
  return <><div className={k("card")} style={{ padding: "4px 16px" }}>{can.park && <Tog t="Abrir reserva de vagas" s="Estacionamento para este evento" on={s.vg} go={(vg) => set({ vg })} />}<Tog t="Fazer uma enquete" s="Pergunte algo a quem vai" on={s.en} go={(en) => set({ en })} /></div>
    {s.en && <div className={k("stack rise")}><label className={k("field")}><span>Pergunta</span><input maxLength={180} value={s.eq} placeholder="Ex.: Qual turno você prefere?" onChange={(event) => set({ eq: event.target.value })} /></label>
      <div className={k("duo")}>{s.ops.map((value, index) => <label key={index} className={k("field")}><span>Opção {index + 1}</span><input maxLength={80} value={value} onChange={(event) => option(index, event.target.value)} /></label>)}</div>
      <div className={k("row")} style={{ gap: 14 }}>{s.ops.length < 6 && <button type="button" className={k("link")} onClick={() => tap({ ops: [...s.ops, ""] })}><Ic n="plus" s={17} />Mais uma opção</button>}{s.ops.length > 2 && <button type="button" className={k("link")} onClick={() => tap({ ops: s.ops.slice(0, -1) })}>Tirar a última</button>}</div></div>}
    <div className={k("duo")}><label className={k("field")}><span>Categoria</span><select value={s.cg} onChange={(event) => set({ cg: event.target.value })}>{Object.entries(CATEGORIES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label><label className={k("field")}><span>Limite de pessoas</span><input type="number" inputMode="numeric" min={1} max={100000} value={s.cp} placeholder="Sem limite" onChange={(event) => set({ cp: event.target.value.replace(/\D/g, "").slice(0, 6) })} /></label></div>
    <div className={k("card")} style={{ padding: "4px 16px" }}><Tog t="Mostrar na página pública" s="Quem não é da comunidade também vê" on={s.site} go={(site) => set({ site })} /><Tog t="Guardar como rascunho" s="Só a gestão vê até você publicar" on={s.draft} go={(draft) => set({ draft })} /></div>
    {s.vg && can.park && <label className={k("field")}><span>Reservas abrem em <span className={k("mute")}>(opcional)</span></span><input type="datetime-local" value={s.parkAt} onChange={(event) => set({ parkAt: event.target.value })} /></label>}
    <label className={k("field")}><span>Escalas disponíveis em <span className={k("mute")}>(opcional)</span></span><input type="datetime-local" value={s.teamAt} onChange={(event) => set({ teamAt: event.target.value })} /></label>
    {s.site && s.draft && <Note i="info">O evento só aparece na página pública depois de publicado.</Note>}</>;
}

/** A linha do dia, das 6h à meia-noite: arrastar muda o horário de 15 em 15 minutos. */
function Track({ s, length, ink, clash, around, onChange }: { s: number; length: number; ink: string; clash: boolean; around: Entry[]; onChange: (start: number) => void }) {
  const [held, setHeld] = useState(false), handle = useRef<HTMLDivElement>(null), last = useRef(s);
  useEffect(() => { last.current = s; }, [s]);
  const visible = Math.min(length, 1080), place = (minute: number) => { const next = Math.max(360, Math.min(1440 - visible, Math.round(minute / 15) * 15)); if (next === last.current) return; last.current = next; buzz(3); onChange(next); };
  function down(event: ReactPointerEvent<HTMLDivElement>) {
    const node = event.currentTarget, box = node.getBoundingClientRect(), on = event.target === handle.current, offset = on ? event.clientX - handle.current!.getBoundingClientRect().left : visible / 1080 * box.width / 2;
    const follow = (x: number) => place(360 + (x - offset - box.left) / box.width * 1080);
    node.setPointerCapture(event.pointerId); setHeld(true);
    if (!on) follow(event.clientX);
    node.onpointermove = (move) => follow(move.clientX);
    node.onpointerup = node.onpointercancel = () => { node.onpointermove = node.onpointerup = node.onpointercancel = null; setHeld(false); };
  }
  function key(event: KeyboardEvent) { const step = ({ ArrowRight: 15, ArrowUp: 15, ArrowLeft: -15, ArrowDown: -15 } as Record<string, number>)[event.key]; if (step) { event.preventDefault(); place(s + step); } }
  return <div className={k("htr")} onPointerDown={down}>{[6, 9, 12, 15, 18, 21].map((hour) => <i key={hour} className={k("hg")} style={{ left: `${at6(hour * 60)}%` }}><span>{hour}h</span></i>)}
    {around.map((item) => <i key={item.id} className={k("ho")} style={{ left: `${at6(item.s)}%`, width: `${at6(item.e) - at6(item.s)}%`, "--c": KINDS[item.c].ink } as CSSProperties} />)}
    <div ref={handle} className={k("hn", clash && "cf", held && "peg")} role="slider" tabIndex={0} aria-label="Horário de início" aria-valuemin={360} aria-valuemax={1425} aria-valuenow={s} aria-valuetext={hx(s)} style={{ "--c": ink, left: `${at6(s)}%`, width: `${at6(s + length) - at6(s)}%` } as CSSProperties} onKeyDown={key} /></div>;
}
