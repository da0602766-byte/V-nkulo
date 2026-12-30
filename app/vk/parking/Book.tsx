"use client";
import { useEffect, useMemo, useState } from "react";
import { getEventParkingWindow } from "../../components/parking/format";
import { normalizeBrazilianPhone, validateCpfCnpj } from "../../lib/brazilian-validation";
import { k } from "../k";
import { buzz, useWide } from "../nav";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { Block, Btn, Chips, Empty, Ic, Icn, Item, Note, Opt, Slide, Tag, Tog, Wait } from "../ui";
import { LotView, type Look, type Stage } from "./Map";
import { about, dayHour, eventChip, eventWhen, free, fromField, hour, isOpen, plateOf, readGarage, saveGarage, statusOf, tagOf, toField, VEHICLES, vehicleName, vehicleType, type ParkingEventOption, type Reservation, type Saved, type Space, type Vehicle } from "./model";
import type { Plan } from "./plan";
import type { Booking } from "./store";
import Ticket from "./Ticket";

type Who = { nome: string; email: string; documento: string; telefone: string };
const BLANK: Vehicle = { placa: "", tipo: "CARRO", modelo: "", cor: "" };
const same = (a: Vehicle, b: Vehicle) => a.placa === b.placa && a.modelo === b.modelo && a.cor === b.cor && a.tipo === b.tipo;
const valid = (car: Vehicle) => car.placa.length >= 6 && car.modelo.trim().length > 1 && Boolean(car.cor.trim());
const span = (event: ParkingEventOption) => { const { start, end } = getEventParkingWindow(event); return { start: fromField(start), end: fromField(end) }; };

/** Meus veículos: os guardados neste aparelho e os que já usei em reservas. */
function useVehicles(owner: string, mine: Reservation[]) {
  const [saved, setSaved] = useState<Saved[]>(() => owner ? readGarage(owner) : []);
  const keep = (list: Saved[]) => { setSaved(list); if (owner) saveGarage(owner, list); };
  const all = useMemo(() => {
    const list: (Vehicle & { id?: string })[] = [...saved];
    for (const item of mine) {
      if (list.length > 7) break;
      if (item.placa_veiculo && !list.some((car) => car.placa === item.placa_veiculo)) list.push({ placa: item.placa_veiculo, tipo: item.tipo_veiculo, modelo: item.modelo_veiculo, cor: item.cor_veiculo });
    }
    return list;
  }, [saved, mine]);
  return {
    all, saved,
    /** Guarda ou corrige: a mesma placa nunca aparece duas vezes. */
    save: (car: Vehicle, id?: string) => keep([{ ...car, apelido: car.modelo, id: id || crypto.randomUUID() }, ...saved.filter((item) => item.id !== id && item.placa !== car.placa)].slice(0, 8)),
    remove: (id: string) => { const before = saved; keep(saved.filter((item) => item.id !== id)); say({ i: "trash", t: "Veículo retirado", l: "Desfazer", f: () => keep(before) }); },
  };
}
type Garage = ReturnType<typeof useVehicles>;

type Props = { booking: Booking; plan: Plan; stage: Stage; look: Look; setLook: (change: Partial<Look>) => void };
export default function Book(props: Props) {
  const { booking } = props;
  if (!booking.lot) return booking.error ? <Empty i="alert" t="Não deu para carregar" s={booking.error}><Btn c="s" run={async () => { await booking.refresh(); }}>Tentar de novo</Btn></Empty> : <Wait label="Carregando as vagas" />;
  return <Desk {...props} lot={booking.lot} />;
}

function Desk({ booking, plan, stage, look, setLook, lot }: Props & { lot: NonNullable<Booking["lot"]> }) {
  const wide = useWide(), { sectors, events, event, gate, mine, me } = booking, garage = useVehicles(me?.email || (me ? `u${me.id}` : ""), mine);
  const [sel, setSel] = useState(0), [car, setCar] = useState<Vehicle | null>(null), [who, setWho] = useState<Who>({ nome: me?.nome || "", email: me?.email || "", documento: "", telefone: me?.telefone || "" });
  const [sheet, setSheet] = useState<"" | "book" | "who" | "mine" | "cars" | "how">(""), [shown, setShown] = useState<number | null>(null);
  const spaces = sectors.flatMap((sector) => sector.spaces), space = spaces.find((item) => item.id === sel && free(item)), bay = plan.bays.find((item) => item.id === sel);
  const vehicle = car || garage.all[0] || null, canBook = Boolean(gate?.unlocked && booking.fresh);
  const open = booking.open, ticket = shown === 0 ? undefined : open.find((item) => item.id === shown) || open.find((item) => item.evento_id === booking.eventId);
  const lost = Boolean(sel) && booking.fresh && !space;

  // Alguém reservou primeiro: avisa e solta a escolha.
  useEffect(() => {
    if (!lost) return;
    const timer = window.setTimeout(() => { setSel(0); setSheet(""); say({ i: "info", t: "Essa vaga acabou de ser ocupada", s: "Escolha outra no mapa" }); }, 0);
    return () => window.clearTimeout(timer);
  }, [lost]);

  function pick(item: Space) {
    if (!free(item)) { say({ i: "info", t: item.minha_reserva ? `A vaga ${item.codigo} já é sua` : `Vaga ${item.codigo} ocupada` }); return; }
    const next = sel === item.id ? 0 : item.id;
    setSel(next); buzz(10); snd("toque");
    if (next && !wide && look.view) setSheet("book");
  }
  function best() {
    const list = spaces.filter((item) => free(item) && !tagOf(item) && (look.view ? String(item.setor_id) === (look.sector || sectors[0]?.id) : look.zone === "all" || String(item.setor_id) === look.zone));
    const far = (item: Space) => { const at = plan.bays.find((spot) => spot.id === item.id); return at ? plan.rank(at) : 1e6; };
    const top = list.sort((a, b) => far(a) - far(b))[0];
    if (!top) { say({ i: "info", t: "Sem vagas comuns livres aqui" }); return; }
    setSel(top.id); snd("toque");
    if (!wide && look.view) setSheet("book");
  }
  const period = booking.span || (event ? span(event) : null);
  const reachable = who.nome.trim().length > 4 && Boolean(normalizeBrazilianPhone(who.telefone)) && (Boolean(me?.cpfFinal) || /^\S+@\S+\.\S+$/.test(who.email.trim()) || validateCpfCnpj(who.documento));
  /** Falta algum dado: abre a etapa certa em vez de recusar o pedido. */
  const missing = !vehicle || !reachable || (period && Date.parse(period.end) <= Date.parse(period.start));
  async function reserve() {
    if (!space || !event || !period || !vehicle) return;
    const id = await booking.reserve({
      vagaId: space.id, eventoId: event.id, inicioEm: period.start, fimEm: period.end, nomeCompleto: who.nome.trim(), email: who.email.trim(), documento: who.documento, telefone: who.telefone,
      placaVeiculo: vehicle.placa, tipoVeiculo: vehicle.tipo === "ONIBUS" ? "OUTRO" : vehicle.tipo, modeloVeiculo: vehicle.modelo, corVeiculo: vehicle.cor,
    });
    await booking.refresh();
    setSheet(""); setSel(0); setLook({ full: false }); setShown(id); window.scrollTo({ top: 0, behavior: "instant" });
  }

  const extras = <div className={k("list")} style={{ marginTop: 18 }}>
    {mine.length > 0 && <Item i="ticks" t="Minhas reservas" s={open.length ? `${open.length} em andamento` : `${mine.length} no histórico`} onClick={() => setSheet("mine")} />}
    <Item i="car" t="Meus veículos" s={garage.all.length ? garage.all.slice(0, 2).map((item) => vehicleName(item)).join(", ") : "Guarde e reserve com um toque"} onClick={() => setSheet("cars")} />
    <Item i="info" t="Como funciona" onClick={() => setSheet("how")} /></div>;
  const sheets = <>
    {sheet === "mine" && <MineSheet booking={booking} onClose={() => setSheet("")} onOpen={(item) => { setSheet(""); if (item.evento_id && item.evento_id !== booking.eventId && events.some((one) => one.id === item.evento_id)) booking.setEvent(item.evento_id); setShown(item.id); window.scrollTo({ top: 0, behavior: "instant" }); }} />}
    {sheet === "cars" && <CarsSheet garage={garage} onClose={() => setSheet("")} />}
    {sheet === "how" && <HowSheet onClose={() => setSheet("")} />}
  </>;

  if (ticket) return <><Ticket key={ticket.id} item={ticket} when={eventWhen(events.find((one) => one.id === ticket.evento_id)?.inicia_em || ticket.inicio_em, booking.at)} booking={booking} plan={plan} stage={stage} look={look} setLook={setLook} onGone={() => setShown(null)} />
    <div className={k("row wrap")} style={{ marginTop: 18 }}>{events.length > 0 && <button type="button" className={k("link")} onClick={() => setShown(0)}><Ic n="plus" s={18} />Reservar outra vaga</button>}
      <button type="button" className={k("link")} onClick={() => setSheet("mine")}><Ic n="ticks" s={18} />Minhas reservas</button></div>{sheets}</>;
  return <>
    <div className={k("pagehead kh")}><h1>Reserve sua vaga</h1></div>
    {events.length > 0 && <Chips c="topo" label="Escolher o encontro" items={events.map((item) => ({ id: String(item.id), t: eventChip(item) }))} at={String(booking.eventId)} go={(id) => { booking.setEvent(Number(id)); setSel(0); setShown(null); }} />}
    {(booking.error || gate?.reason === "WAIT_OPENING") && <div style={{ marginTop: 10 }}>{booking.error ? <Note i="alert">{booking.error} <button type="button" className={k("link")} onClick={() => void booking.refresh()}>Atualizar</button></Note> : <Note i="clock">As reservas para este encontro abrem {gate?.reservationsOpenAt ? `em ${dayHour(gate.reservationsOpenAt)}` : "em breve"}.</Note>}</div>}
    {!lot.vagas.length ? <Empty i="car" t="Estacionamento em preparação" s="A gestão ainda não cadastrou as vagas." /> : <div className={k("cols")}><div>
      <LotView mode={0} stage={stage} plan={plan} sectors={sectors} look={look} setLook={setLook} sel={space ? sel : 0} onPick={pick} onClear={() => setSel(0)} onBook={() => setSheet("book")} onAuto={best} />
      {!wide && extras}</div>
      <aside>{wide && <><Side space={space} info={space ? about(space, plan, bay) : ""} vehicle={vehicle} ready={canBook && Boolean(space)} closed={!event ? "Não há encontros com reserva aberta agora." : ""} onCar={() => setSheet("book")} onBook={async () => { if (missing) { setSheet(vehicle ? "who" : "book"); return false; } await reserve(); }} />{extras}</>}</aside></div>}
    {(sheet === "book" || sheet === "who") && event && <BookSheet start={sheet === "who" ? "who" : "car"} space={space} event={event} now={booking.at} garage={garage} vehicle={vehicle} setVehicle={setCar} who={who} setWho={setWho} cpf={me?.cpfFinal || ""} period={period!} setPeriod={booking.setSpan} ready={canBook} reachable={reachable} onReserve={reserve} onClose={() => setSheet("")} />}
    {sheet === "book" && !event && <Sheet t="Reserva" onClose={() => setSheet("")}><Empty i="cal" t="Nenhum encontro aberto" s="As reservas aparecem quando um encontro é publicado no Calendário." /></Sheet>}
    {sheets}
  </>;
}

function Side({ space, info, vehicle, ready, closed, onCar, onBook }: { space?: Space; info: string; vehicle: Vehicle | null; ready: boolean; closed: string; onCar: () => void; onBook: () => Promise<void | false> }) {
  return <div className={k("card")}><h2>{space ? `Vaga ${space.codigo}` : "Escolha sua vaga"}</h2><p className={k("mute")} style={{ margin: "5px 0 14px" }}>{space ? info : closed || "Toque em uma vaga livre no mapa."}</p>
    <button type="button" className={k("item")} style={{ minHeight: 58 }} onClick={onCar}><Icn n="car" /><span className={k("g")}><b className={k("b")}>{vehicle ? vehicleName(vehicle) : "Seu veículo"}</b>{vehicle ? <span className={k("plate")} style={{ fontSize: 12, display: "inline-block", marginTop: 3 }}>{vehicle.placa}</span> : <span className={k("mute sm")}>Placa, modelo e cor</span>}</span><span className={k("link")}>{vehicle ? "Trocar" : "Adicionar"}</span></button>
    <div style={{ marginTop: 12 }}><Btn c="w" disabled={!ready} run={onBook}>{space ? `Reservar ${space.codigo}` : "Reservar vaga"}</Btn></div>
    <p className={k("mute sm")} style={{ marginTop: 12 }}>A gestão confirma o pedido. Você recebe um aviso.</p></div>;
}

type Step = "car" | "new" | "who";
function BookSheet({ start, space, event, now, garage, vehicle, setVehicle, who, setWho, cpf, period, setPeriod, ready, reachable, onReserve, onClose }: {
  start: "car" | "who"; space?: Space; event: ParkingEventOption; now: number; garage: Garage; vehicle: Vehicle | null; setVehicle: (car: Vehicle) => void; who: Who; setWho: (who: Who) => void; cpf: string;
  period: { start: string; end: string }; setPeriod: (value: { start: string; end: string }) => void; ready: boolean; reachable: boolean; onReserve: () => Promise<void>; onClose: () => void;
}) {
  const [step, setStep] = useState<Step>(!vehicle ? "new" : start), [form, setForm] = useState<Vehicle>(BLANK), [keep, setKeep] = useState(true), [busy, setBusy] = useState(false);
  const list = vehicle && !garage.all.some((item) => same(item, vehicle)) ? [vehicle, ...garage.all] : garage.all;
  const title = step === "new" ? "Seu veículo" : step === "who" ? "Seus dados e horário" : space ? `Vaga ${space.codigo}` : "Seu veículo";
  const wrong = Date.parse(period.end) <= Date.parse(period.start);
  const foot = step === "new" ? <Btn c="w" i="check" disabled={!valid(form)} onClick={() => { setVehicle(form); if (keep) garage.save(form); setForm(BLANK); setStep(reachable ? "car" : "who"); }}>Usar este veículo</Btn>
    : step === "who" ? <Btn c="w" i="check" disabled={!reachable || wrong} onClick={() => setStep("car")}>Pronto</Btn>
    : space && vehicle ? <Slide disabled={!ready || !reachable || wrong} onDone={async () => { setBusy(true); try { await onReserve(); } catch (error) { sayError(error); return false; } finally { setBusy(false); } }}>Deslize para reservar</Slide> : <Btn c="w" onClick={onClose}>Pronto</Btn>;
  return <Sheet t={title} onClose={onClose} busy={busy} stepKey={step} step={step === "car" ? 1 : 2} onBack={step !== "car" && list.length > 0 ? () => setStep("car") : undefined} foot={foot}>
    {step === "car" && <>
      <p className={k("mute")}>{event.titulo} · {eventWhen(event.inicia_em, now)}</p>
      <div className={k("stack")} style={{ marginTop: 14 }} role="radiogroup" aria-label="Veículo">
        {list.map((item) => <Opt key={item.placa + item.modelo} on={Boolean(vehicle && same(vehicle, item))} go={() => setVehicle({ placa: item.placa, tipo: item.tipo, modelo: item.modelo, cor: item.cor })}><Icn n="car" /><span className={k("g")}><b className={k("b")} style={{ display: "block" }}>{vehicleName(item)}</b><span className={k("plate")} style={{ fontSize: 12 }}>{item.placa}</span></span></Opt>)}
        <button type="button" className={k("link")} onClick={() => setStep("new")}><Ic n="plus" s={18} />Outro veículo</button></div>
      <button type="button" className={k("item")} style={{ minHeight: 58, marginTop: 4 }} onClick={() => setStep("who")}><Icn n="clock" /><span className={k("g")}><b className={k("b")}>Das {hour(period.start)} às {hour(period.end)}</b><span className={k("mute sm")}>{reachable ? `${who.nome} · ${who.telefone.replace(/^\+55/, "")}` : "Falta seu telefone de contato"}</span></span><span className={k("link")}>Ajustar</span></button></>}
    {step === "new" && <CarForm form={form} setForm={setForm} keep={keep} setKeep={setKeep} />}
    {step === "who" && <div className={k("stack")}>
      <label className={k("field")}><span>Nome completo</span><input value={who.nome} maxLength={140} autoComplete="name" onChange={(input) => setWho({ ...who, nome: input.target.value })} /></label>
      <label className={k("field")}><span>Celular</span><input value={who.telefone.replace(/^\+55/, "")} type="tel" inputMode="tel" maxLength={20} autoComplete="tel-national" placeholder="(11) 99999-9999" onChange={(input) => setWho({ ...who, telefone: input.target.value })} /></label>
      <label className={k("field")}><span>E-mail</span><input value={who.email} type="email" inputMode="email" maxLength={180} autoComplete="email" onChange={(input) => setWho({ ...who, email: input.target.value })} /></label>
      {cpf ? <p className={k("mute sm")}>Sua conta já é identificada pelo CPF com final {cpf}.</p> : <label className={k("field")}><span>CPF ou CNPJ, se não usar e-mail</span><input value={who.documento} inputMode="numeric" maxLength={18} onChange={(input) => setWho({ ...who, documento: input.target.value })} /></label>}
      <div className={k("duo hora")}><label className={k("field")}><span>Chegada</span><input type="datetime-local" value={toField(period.start)} onChange={(input) => { const value = fromField(input.target.value); if (value) setPeriod({ ...period, start: value }); }} /></label>
        <label className={k("field")}><span>Saída</span><input type="datetime-local" value={toField(period.end)} onChange={(input) => { const value = fromField(input.target.value); if (value) setPeriod({ ...period, end: value }); }} /></label></div>
      {wrong && <p className={k("sm")} role="alert" style={{ color: "var(--bad)" }}>A saída precisa ser depois da chegada.</p>}</div>}
  </Sheet>;
}

function CarForm({ form, setForm, keep, setKeep }: { form: Vehicle; setForm: (car: Vehicle) => void; keep?: boolean; setKeep?: (keep: boolean) => void }) {
  return <div className={k("stack")}><PlateField value={form.placa} set={(placa) => setForm({ ...form, placa })} />
    <Chips c="solto" label="Tipo de veículo" items={VEHICLES.filter(([id]) => id !== "ONIBUS").map(([id, name]) => ({ id: id as string, t: name }))} at={form.tipo} go={(tipo) => setForm({ ...form, tipo })} />
    <div className={k("duo")}><label className={k("field")}><span>Modelo</span><input value={form.modelo} maxLength={80} placeholder="Onix" onChange={(input) => setForm({ ...form, modelo: input.target.value })} /></label>
      <label className={k("field")}><span>Cor</span><input value={form.cor} maxLength={40} placeholder="Prata" onChange={(input) => setForm({ ...form, cor: input.target.value })} /></label></div>
    {setKeep && <Tog t="Guardar para a próxima vez" s="Fica só neste aparelho" on={Boolean(keep)} go={setKeep} />}</div>;
}
/** Placa grande, para conferir de longe. */
export const PlateField = ({ value, set }: { value: string; set: (value: string) => void }) => <label className={k("field")}><span>Placa</span><input value={value} maxLength={10} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="ABC1D23" onChange={(input) => set(plateOf(input.target.value))}
  style={{ fontSize: 26, fontWeight: 650, letterSpacing: ".08em", textAlign: "center", minHeight: 68, textTransform: "uppercase" }} /></label>;

function CarsSheet({ garage, onClose }: { garage: Garage; onClose: () => void }) {
  const [edit, setEdit] = useState<{ id?: string } | null>(garage.all.length ? null : {}), [form, setForm] = useState<Vehicle>(BLANK);
  return <Sheet t={edit ? edit.id ? "Editar veículo" : "Novo veículo" : "Meus veículos"} onClose={onClose} stepKey={edit ? "form" : "list"} step={edit ? 2 : 1} onBack={edit && garage.all.length ? () => setEdit(null) : undefined}
    foot={edit ? <Btn c="w" i="check" disabled={!valid(form)} onClick={() => { garage.save(form, edit.id); say({ i: "car", t: "Veículo guardado", s: "Só neste aparelho" }); setEdit(null); setForm(BLANK); }}>Guardar</Btn> : <Btn c="w" i="plus" onClick={() => { setForm(BLANK); setEdit({}); }}>Adicionar veículo</Btn>}>
    {edit ? <CarForm form={form} setForm={setForm} /> : <><div className={k("list")}>{garage.all.map((item) => <div key={item.placa} className={k("item")}><Icn n="car" /><span className={k("g")}><b className={k("b")}>{vehicleName(item)}</b><span className={k("mute sm")}><span className={k("plate")} style={{ fontSize: 12 }}>{item.placa}</span> {vehicleType(item.tipo)}</span></span>
      <button type="button" className={k("ib")} aria-label={`${item.id ? "Editar" : "Guardar"} ${vehicleName(item)}`} onClick={() => { setForm({ placa: item.placa, tipo: item.tipo, modelo: item.modelo, cor: item.cor }); setEdit({ id: item.id }); }}><Ic n={item.id ? "edit" : "plus"} s={19} /></button>
      {item.id && <button type="button" className={k("ib")} aria-label={`Retirar ${vehicleName(item)}`} onClick={() => garage.remove(item.id!)}><Ic n="trash" s={19} /></button>}</div>)}</div>
      <p className={k("mute sm")} style={{ marginTop: 14 }}>Os veículos guardados ficam só neste aparelho. Os outros vêm das suas reservas.</p></>}
  </Sheet>;
}

function MineSheet({ booking, onClose, onOpen }: { booking: Booking; onClose: () => void; onOpen: (item: Reservation) => void }) {
  const row = (item: Reservation) => { const state = statusOf(item); return <>
    <span className={k("icn")} style={{ fontWeight: 700, fontSize: item.vaga_codigo.length > 4 ? 10 : undefined }}>{item.vaga_codigo}</span><span className={k("g")}><b className={k("b cut")}>{item.evento_titulo || "Reserva"}</b><span className={k("mute sm")}>{dayHour(item.inicio_em)} · {item.placa_veiculo}</span></span><Tag c={state.c}>{state.t}</Tag></>; };
  return <Sheet t="Minhas reservas" onClose={onClose}>
    {booking.open.length > 0 && <div className={k("list")}>{booking.open.map((item) => <button key={item.id} type="button" className={k("item")} onClick={() => onOpen(item)}>{row(item)}</button>)}</div>}
    {booking.past.length > 0 && <Block t="Anteriores"><div className={k("list")}>{booking.past.map((item) => <div key={item.id} className={k("item")}>{row(item)}
      <Btn c="s sml" run={async () => { await booking.forget(item.id); }} aria-label={`Excluir a reserva da vaga ${item.vaga_codigo} do histórico`}><Ic n="trash" s={18} /></Btn></div>)}</div></Block>}
    {!booking.mine.length && <Empty i="car" t="Nenhuma reserva ainda" s="Escolha uma vaga no mapa para fazer a primeira." />}
    {booking.mine.some((item) => !isOpen(item)) && <p className={k("mute sm")} style={{ marginTop: 14 }}>Excluir tira a reserva só do seu histórico.</p>}
  </Sheet>;
}
const STEPS = [["car", "Escolha a vaga", "Toque em uma vaga livre no mapa ou use Melhor vaga."], ["shield", "A gestão confirma", "Você recebe um aviso assim que o pedido for aprovado."], ["qr", "Mostre o código na entrada", "A equipe lê o QR Code e libera o acesso. Vale a partir de 2 horas antes."], ["out", "Na saída, avise a equipe", "Quem está na portaria registra e a vaga fica livre para outra pessoa."]] as const;
const HowSheet = ({ onClose }: { onClose: () => void }) => <Sheet t="Como funciona" onClose={onClose} foot={<Btn c="w" onClick={onClose}>Entendi</Btn>}>
  <div className={k("list")}>{STEPS.map(([icon, title, text]) => <div key={title} className={k("item")}><Icn n={icon} /><span className={k("g")}><b className={k("b")}>{title}</b><span className={k("mute sm")}>{text}</span></span></div>)}</div></Sheet>;
