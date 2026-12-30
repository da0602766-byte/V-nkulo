"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { motionAllowed } from "../../lib/internal-motion";
import { subscribeThemePreference } from "../../lib/theme-preference";
import { k } from "../k";
import { useWide } from "../nav";
import { say } from "../say";
import { Btn, Chips, Empty, Ic, Seg, Tag } from "../ui";
import type { Engine, Mark } from "./engine";
import { about, bayName, free, tagOf, where, type Movement, type ParkingSector, type Space } from "./model";
import type { Plan } from "./plan";

/** O que a pessoa está vendo; vale para Reservar e Operação. */
export type Look = { view: number; zone: string; sector: string; full: boolean };
export const LOOK: Look = { view: 0, zone: "all", sector: "", full: false };
export type Stage = { engine: Engine | null | undefined; load: () => void };

/** A maquete pesa: só carrega quando aparece e sai da memória ao deixar a tela. */
export function useStage(): Stage {
  const [engine, setEngine] = useState<Engine | null>(), started = useRef(false), made = useRef<Engine | null>(null), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; made.current?.dispose(); made.current = null; started.current = false; }; }, []);
  const load = useCallback(() => {
    if (started.current) return;
    started.current = true;
    import("./engine").then(({ createEngine }) => { const next = createEngine(); if (!alive.current) { next?.dispose(); return; } made.current = next; setEngine(next); }).catch(() => { if (alive.current) setEngine(null); });
  }, []);
  return useMemo(() => ({ engine, load }), [engine, load]);
}
const useNight = () => useSyncExternalStore(subscribeThemePreference, () => document.documentElement.dataset.theme === "dark", () => false);

type Base = { stage: Stage; plan: Plan; sectors: ParkingSector[]; look: Look; setLook: (change: Partial<Look>) => void };
type Props = Base & {
  /** 0 reservar · 1 operação · 2 só o caminho */
  mode: 0 | 1 | 2; sel: number; onPick: (space: Space) => void; onClear?: () => void; onBook?: () => void; onAuto?: () => void; cars?: Movement[];
};
const useBays = (plan: Plan) => useMemo(() => new Map(plan.bays.map((bay) => [bay.id, bay])), [plan]);
const spacesOf = (sectors: ParkingSector[]) => sectors.flatMap((sector) => sector.spaces);
const closed = (space: Space) => !["LIVRE", "OCUPADA"].includes(space.status);
const held = (space: Space) => space.status === "LIVRE" && Boolean(space.reservada);

/** Maquete, planta ou lista: três jeitos de ver as mesmas vagas. */
export function LotView(props: Props) {
  const { sectors, look, setLook, onAuto, stage } = props;
  const sector = sectors.find((item) => item.id === look.sector) || sectors[0], view = stage.engine === null && look.view === 0 ? 1 : look.view;
  return <>
    <div className={k("row between p3h")}><div className={k("g")} style={{ maxWidth: 270 }}><Seg label="Como ver as vagas" items={["3D", "Planta", "Lista"]} at={view} go={(index) => setLook({ view: index, full: false })} /></div>
      {onAuto && <button type="button" className={k("link")} onClick={onAuto}><Ic n="star" s={17} />Melhor vaga</button>}</div>
    {view > 0 && sectors.length > 1 && (sectors.length < 4 && sectors.every((item) => item.name.length < 13)
      ? <div style={{ maxWidth: 110 * sectors.length, marginBottom: 12 }}><Seg label="Setor" items={sectors.map((item) => item.name)} at={Math.max(0, sectors.indexOf(sector))} go={(index) => setLook({ sector: sectors[index].id })} /></div>
      : <Chips label="Setor" items={sectors.map((item) => ({ id: item.id, t: item.name, n: item.spaces.filter(free).length }))} at={sector.id} go={(id) => setLook({ sector: id })} />)}
    {view === 0 ? <Maquette {...props} /> : view === 1 ? <Floor {...props} sector={sector} /> : <Rows {...props} sector={sector} />}
  </>;
}

export function Maquette({ mode, stage, plan, sectors, look, setLook, sel, onPick, onClear, onBook }: Props) {
  const wide = useWide(), night = useNight(), host = useRef<HTMLDivElement>(null), { engine, load } = stage, bays = useBays(plan);
  const spaces = useMemo(() => spacesOf(sectors), [sectors]), chosen = spaces.find((space) => space.id === sel), open = spaces.filter(free).length;
  const full = look.full, focus = mode === 2 ? "all" : plan.sectors.some((item) => item.id === look.zone) ? look.zone : "all", card = mode === 0 && Boolean(chosen) && (!wide || full);
  const marks = useMemo(() => {
    return new Map<number, Mark>(spaces.map((space) => [space.id, { taken: space.status === "OCUPADA" || (mode !== 1 && Boolean(space.reservada)), held: mode === 1 && held(space), closed: closed(space), special: Boolean(tagOf(space)), bike: Boolean(space.moto) }]));
  }, [spaces, mode]);
  const pick = useRef<(id: number) => void>(() => undefined);
  useLayoutEffect(() => { pick.current = (id) => { const space = spaces.find((item) => item.id === id); if (space) onPick(space); }; });
  useEffect(load, [load]);
  useEffect(() => { if (engine === null) say({ i: "info", t: "Mapa em planta", s: "Este aparelho não abre a maquete 3D" }); }, [engine]);
  useLayoutEffect(() => {
    if (engine && host.current) engine.attach(host.current, { plan, marks, sel, focus, full, card, night, motion: motionAllowed(), quiet: mode === 2, onPick: (id) => pick.current(id) });
  }, [engine, plan, marks, sel, focus, full, card, night, mode]);
  useEffect(() => {
    if (!full) return;
    const leave = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.defaultPrevented) setLook({ full: false }); };
    document.body.classList.add(k("mapa-cheio")); window.addEventListener("keydown", leave);
    return () => { document.body.classList.remove(k("mapa-cheio")); window.removeEventListener("keydown", leave); };
  }, [full, setLook]);
  return <div className={k("p3", full && "cheia")}>
    <div className={k("p3c")} ref={host} role="img" aria-label={`Maquete 3D com ${open} vagas livres de ${spaces.length}. Para usar teclado ou leitor de tela, escolha Planta ou Lista.`}>{engine === undefined && <span className={k("p3w")} role="status" aria-label="Montando a maquete"><i /></span>}</div>
    {mode !== 2 && plan.sectors.length > 1 && <div className={k("p3t")}><div className={k("p3z")} role="group" aria-label="Enquadrar">{[{ id: "all", name: "Tudo" }, ...plan.sectors].map((item) =>
      <button key={item.id} type="button" className={focus === item.id ? k("on") : undefined} aria-pressed={focus === item.id} onClick={() => setLook({ zone: item.id })}>{item.name}</button>)}</div></div>}
    <div className={k("p3b")}>
      <button type="button" aria-label="Alternar vista de cima" onClick={() => engine?.topo()}><Ic n="mapa" s={20} /></button>
      <button type="button" aria-label="Aproximar" onClick={() => engine?.zoom(1.4)}><Ic n="plus" s={20} /></button>
      <button type="button" aria-label="Afastar" onClick={() => engine?.zoom(1 / 1.4)}><Ic n="minus" s={20} /></button>
      <button type="button" aria-label="Centralizar" onClick={() => engine?.reset()}><Ic n="mira" s={20} /></button>
      <button type="button" aria-label={full ? "Sair da tela cheia" : "Abrir em tela cheia"} onClick={() => setLook({ full: !full })}><Ic n={full ? "x" : "cheia"} s={20} /></button>
    </div>
    {card && chosen ? <div className={k("p3s")}><span className={k("g")}><b className={k("d")}>Vaga {chosen.codigo}</b><span className={k("sm mute")}>{about(chosen, plan, bays.get(chosen.id))}</span></span>
      <button type="button" className={k("ib fill")} aria-label="Tirar a escolha" onClick={onClear}><Ic n="x" s={18} /></button><Btn c="sml" onClick={onBook}>Reservar</Btn></div>
      : <div className={k("p3l lg")}><span><i className={k("lv")} />Livre</span>{mode !== 1 && <span><i style={{ background: "var(--act)" }} />Sua</span>}<span><i className={k("oc")} />Ocupada</span>
        {mode === 1 && spaces.some(held) && <span><i style={{ background: "#9A5B00" }} />Reservada</span>}{mode !== 2 && spaces.some(tagOf) && <span><i style={{ background: "#0B6FB8" }} />PCD e 60+</span>}</div>}
  </div>;
}

type Area = Props & { sector: ParkingSector };
const stateOf = (space: Space) => space.status === "OCUPADA" ? "ocupada" : closed(space) ? "bloqueada" : space.reservada ? "reservada" : "livre";
function Floor({ mode, plan, sector, sel, onPick }: Area) {
  const wide = useWide(), op = mode === 1, per = wide ? Math.max(6, plan.cols) : 6, half = Math.max(1, Math.min(per, Math.ceil(sector.spaces.length / 2)));
  const lanes = Array.from({ length: Math.ceil(sector.spaces.length / half) }, (_, index) => sector.spaces.slice(index * half, (index + 1) * half));
  return <>
    <div className={k("lot")}><div className={k("row between sm b mute")} style={{ padding: "0 6px 10px" }}><span>{plan.scene ? sector.name : "Entrada do templo"}</span><span>{sector.spaces.filter(free).length} livres</span></div>
      {lanes.map((lane, index) => <div key={lane[0].id}><div className={k("lane")}>{lane.map((space) => {
        const on = sel === space.id, state = stateOf(space), gone = state === "ocupada" || state === "bloqueada" || (!op && state === "reservada"), tag = tagOf(space);
        return <button key={space.id} type="button" className={k("sp", on && "on", space.codigo.length > 5 && "longo")} disabled={gone && !op} aria-pressed={on} aria-label={`Vaga ${space.codigo}${tag ? `, ${tag}` : ""}, ${op ? state : gone ? "ocupada" : "livre"}`} onClick={() => onPick(space)}>
          {gone ? <><Ic n={state === "bloqueada" ? "lock" : "car"} s={22} />{op && <small style={{ fontSize: 10 }}>{space.codigo}</small>}</> : space.codigo}{op && state === "reservada" ? <small style={{ fontSize: 10 }}>Reserva</small> : tag && <small style={{ fontSize: 10 }}>{tag}</small>}</button>; })}</div>
        {index % 2 === 0 && index < lanes.length - 1 ? <div className={k("road")}>Circulação</div> : index < lanes.length - 1 && <div style={{ height: 14 }} />}</div>)}
    </div>
    <div className={k("lg")} style={{ marginTop: 14 }}><span><i style={{ boxShadow: "inset 0 0 0 1.5px var(--mute)" }} />Livre</span>{!op && <span><i style={{ background: "var(--act)" }} />Sua escolha</span>}<span><i style={{ background: "var(--bg3)" }} />Ocupada</span></div>
  </>;
}
function Rows({ mode, plan, sector, sel, onPick, cars = [] }: Area) {
  const op = mode === 1, bays = useBays(plan), at = new Map(cars.map((car) => [car.vaga_id, car]));
  const far = (space: Space) => { const bay = bays.get(space.id); return bay ? plan.rank(bay) : 1e6; };
  const list = op ? sector.spaces : sector.spaces.filter(free).sort((a, b) => far(a) - far(b));
  if (!list.length) return <Empty i="car" t="Nenhuma vaga livre neste setor" s="Escolha outro setor ou tente de novo em alguns minutos." />;
  return <div className={k("list half")}>{list.map((space) => {
    const car = at.get(space.id), on = sel === space.id, state = stateOf(space);
    return <button key={space.id} type="button" className={k("item ln2")} aria-pressed={on} onClick={() => onPick(space)}><Code on={on}>{space.codigo}</Code>
      <span className={k("g")}><b className={k("b")}>{op ? car?.placa || (state === "livre" ? "Livre" : state === "bloqueada" ? "Bloqueada" : "Reservada") : bayName(space)}</b><span className={k("mute sm")}>{op && car ? car.responsavel || "Visitante" : where(space, plan, bays.get(space.id))}</span></span>
      {op ? <Tag c={state === "livre" ? "ok" : state === "reservada" ? "warn" : ""}>{state === "ocupada" ? "Ocupada" : state === "livre" ? "Livre" : state === "bloqueada" ? "Bloqueada" : "Reservada"}</Tag> : <Ic n="next" s={17} c="mute" />}</button>; })}</div>;
}
/** Código da vaga no lugar do ícone; encolhe quando é comprido. */
export const Code = ({ children, on = false }: { children: string; on?: boolean }) => <span className={k("icn", on && "v")} style={{ fontWeight: 700, ...(children.length > 4 ? { fontSize: children.length > 6 ? 9 : 11, letterSpacing: "-.02em", padding: "0 2px", textAlign: "center", overflowWrap: "anywhere", lineHeight: 1.1 } : {}) }}>{children}</span>;
