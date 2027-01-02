"use client";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { k } from "../k";

export type Point = { label: string; /** Nome por extenso, na dica e na tabela. */ full: string; value: number; note?: ReactNode };
const nice = (most: number) => { if (most <= 4) return 4; const unit = 10 ** Math.floor(Math.log10(most)); return [1, 2, 3, 4, 5, 6, 8, 10].map((step) => step * unit).find((top) => top >= most)!; };
const show = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
function useWidth() {
  const ref = useRef<HTMLDivElement>(null), [width, setWidth] = useState(0);
  useEffect(() => { const node = ref.current; if (!node) return; const watch = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width))); watch.observe(node); return () => watch.disconnect(); }, []);
  return [ref, width] as const;
}
/** Toque, mouse e setas do teclado escolhem o mesmo ponto. */
function usePick(count: number, at: (x: number) => number) {
  const [pick, setPick] = useState<number | null>(null);
  const move = (event: PointerEvent<SVGSVGElement>) => setPick(Math.max(0, Math.min(count - 1, at(event.clientX - event.currentTarget.getBoundingClientRect().left))));
  return { pick, on: { onPointerMove: move, onPointerDown: move, onPointerLeave: (event: PointerEvent) => { if (event.pointerType === "mouse") setPick(null); }, onBlur: () => setPick(null),
    onKeyDown: (event: KeyboardEvent) => { const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0; if (step) { event.preventDefault(); setPick((now) => Math.max(0, Math.min(count - 1, (now ?? (step > 0 ? -1 : count)) + step))); } else if (event.key === "Escape") setPick(null); } } };
}
const HIGH = 196, TOP = 12, FOOT = 26, LEFT = 38;
function Table({ points, name, unit }: { points: Point[]; name: string; unit: string }) {
  return <table className={k("sr")}><caption>{name}</caption><thead><tr><th scope="col">Período</th><th scope="col">{unit}</th></tr></thead><tbody>{points.map((point) => <tr key={point.full}><th scope="row">{point.full}</th><td>{show(point.value)}</td></tr>)}</tbody></table>;
}
function Tip({ point, x, width, unit }: { point: Point; x: number; width: number; unit: string }) {
  return <div className={k("ctip")} style={{ left: Math.max(74, Math.min(width - 74, x)) }} role="status"><span>{point.full}</span><b className={k("num")}>{show(point.value)} <small>{unit}</small></b>{point.note}</div>;
}
/** Linhas de apoio e números do eixo, sempre a partir do zero. */
function Grid({ top, width, y }: { top: number; width: number; y: (value: number) => number }) {
  return <g className={k("cgrid")}>{[0, top / 2, top].map((value) => <g key={value}><line x1={LEFT} x2={width} y1={y(value)} y2={y(value)} /><text x={LEFT - 8} y={y(value) + 4} textAnchor="end">{show(value)}</text></g>)}</g>;
}
const every = (count: number, room: number) => Math.max(1, Math.ceil(count / Math.max(2, Math.floor(room / 46))));

/** Como um total cresceu: linha com área clara, sem legenda porque é uma série só. */
export function Growth({ points, name, unit }: { points: Point[]; name: string; unit: string }) {
  const [box, width] = useWidth(), id = useId(), top = nice(Math.max(...points.map((point) => point.value), 1)), inner = Math.max(1, width - LEFT - 12);
  const x = (index: number) => LEFT + 4 + inner * index / Math.max(1, points.length - 1), y = (value: number) => TOP + (HIGH - TOP - FOOT) * (1 - value / top);
  const { pick, on } = usePick(points.length, (left) => Math.round((left - LEFT - 4) / inner * (points.length - 1))), line = points.map((point, index) => `${index ? "L" : "M"}${x(index).toFixed(1)} ${y(point.value).toFixed(1)}`).join(""), skip = every(points.length, inner), last = points.length - 1;
  return <div className={k("cbox")} ref={box}>{width > 0 && <><svg width={width} height={HIGH} role="img" tabIndex={0} aria-label={`${name}. De ${show(points[0].value)} para ${show(points[last].value)} ${unit}. Use as setas para ver cada mês.`} {...on}>
    <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--c1)" stopOpacity=".22" /><stop offset="1" stopColor="var(--c1)" stopOpacity="0" /></linearGradient></defs>
    <Grid top={top} width={width} y={y} />
    <path d={`${line}L${x(last)} ${y(0)}L${x(0)} ${y(0)}Z`} fill={`url(#${id})`} className={k("carea")} /><path d={line} className={k("cline")} pathLength={1} />
    {points.map((point, index) => (last - index) % skip === 0 && <text key={point.full} x={x(index)} y={HIGH - 6} textAnchor={index === last ? "end" : index ? "middle" : "start"} className={k("cx")}>{point.label}</text>)}
    {pick != null && <line className={k("chair")} x1={x(pick)} x2={x(pick)} y1={TOP} y2={y(0)} />}<circle className={k("cdot")} cx={x(pick ?? last)} cy={y(points[pick ?? last].value)} r={5} /></svg>
    {pick != null && <Tip point={points[pick]} x={x(pick)} width={width} unit={unit} />}</>}<Table points={points} name={name} unit={unit} /></div>;
}
/** Quantidade por período: colunas finas com a atual em destaque. */
export function Columns({ points, name, unit, tone = "2" }: { points: Point[]; name: string; unit: string; tone?: "1" | "2" }) {
  const [box, width] = useWidth(), top = nice(Math.max(...points.map((point) => point.value), 1)), inner = Math.max(1, width - LEFT), slot = inner / points.length, bar = Math.min(24, Math.max(4, slot - 8));
  const y = (value: number) => TOP + (HIGH - TOP - FOOT) * (1 - value / top), { pick, on } = usePick(points.length, (left) => Math.floor((left - LEFT) / slot)), skip = every(points.length, inner), last = points.length - 1;
  return <div className={k("cbox")} data-c={tone} ref={box}>{width > 0 && <><svg width={width} height={HIGH} role="img" tabIndex={0} aria-label={`${name}. Último período: ${show(points[last].value)} ${unit}. Use as setas para ver cada período.`} {...on}>
    <Grid top={top} width={width} y={y} />
    {points.map((point, index) => { const left = LEFT + slot * index + (slot - bar) / 2, high = y(0) - y(point.value), round = Math.min(4, high); return <g key={point.full}>{high > 0 && <path className={k("cbar", pick != null && pick !== index && "off")} style={{ animationDelay: `${index * 30}ms` }} d={`M${left} ${y(0)}V${y(point.value) + round}q0 ${-round} ${round} ${-round}H${left + bar - round}q${round} 0 ${round} ${round}V${y(0)}Z`} />}
      {(last - index) % skip === 0 && <text x={index === last ? width : left + bar / 2} y={HIGH - 6} textAnchor={index === last ? "end" : "middle"} className={k("cx")}>{point.label}</text>}</g>; })}</svg>
    {pick != null && <Tip point={points[pick]} x={LEFT + slot * (pick + .5)} width={width} unit={unit} />}</>}<Table points={points} name={name} unit={unit} /></div>;
}
/** Comparação entre nomes: barra deitada com o número escrito ao lado. */
export function Ranks({ items, tone = "2" }: { items: { id: string | number; name: string; value: number; show: string; detail?: string; go?: () => void }[]; tone?: "1" | "2" }) {
  const most = Math.max(...items.map((item) => item.value), 1);
  return <div className={k("crank")} data-c={tone}>{items.map((item) => { const inner = <><span className={k("row between")}><b className={k("b cut")}>{item.name}</b><span className={k("num")}>{item.show}</span></span><i><u style={{ width: `${item.value / most * 100}%` }} /></i>{item.detail && <small>{item.detail}</small>}</>; return item.go ? <button key={item.id} type="button" onClick={item.go}>{inner}</button> : <div key={item.id}>{inner}</div>; })}</div>;
}
/** Aceitos e falhas lado a lado na mesma coluna: estado, não categoria, por isso verde e vermelho com legenda. */
export function Deliveries({ points }: { points: { label: string; full: string; ok: number; bad: number }[] }) {
  const [box, width] = useWidth(), top = nice(Math.max(...points.map((point) => point.ok + point.bad), 1)), inner = Math.max(1, width - LEFT), slot = inner / points.length, bar = Math.min(20, Math.max(3, slot - 5)), y = (value: number) => TOP + (HIGH - TOP - FOOT) * (1 - value / top);
  const { pick, on } = usePick(points.length, (left) => Math.floor((left - LEFT) / slot)), skip = every(points.length, inner), last = points.length - 1, sum = (key: "ok" | "bad") => points.reduce((total, point) => total + point[key], 0);
  return <><div className={k("cleg")}><span><i data-s="ok" />Entregues <b className={k("num")}>{show(sum("ok"))}</b></span><span><i data-s="bad" />Falharam <b className={k("num")}>{show(sum("bad"))}</b></span></div><div className={k("cbox")} ref={box}>{width > 0 && <><svg width={width} height={HIGH} role="img" tabIndex={0} aria-label={`Notificações: ${sum("ok")} entregues e ${sum("bad")} falharam. Use as setas para ver cada período.`} {...on}><Grid top={top} width={width} y={y} />
    {points.map((point, index) => { const left = LEFT + slot * index + (slot - bar) / 2; return <g key={point.full} opacity={pick != null && pick !== index ? .4 : 1}>{point.ok > 0 && <rect x={left} width={bar} y={y(point.ok)} height={y(0) - y(point.ok)} rx={2} fill="var(--ok)" />}{point.bad > 0 && <rect x={left} width={bar} y={y(point.ok + point.bad)} height={Math.max(2, y(point.ok) - y(point.ok + point.bad) - (point.ok ? 2 : 0))} rx={2} fill="var(--bad)" />}{(last - index) % skip === 0 && <text x={index === last ? width : left + bar / 2} y={HIGH - 6} textAnchor={index === last ? "end" : "middle"} className={k("cx")}>{point.label}</text>}</g>; })}</svg>
    {pick != null && <Tip point={{ label: "", full: points[pick].full, value: points[pick].ok, note: <small>{show(points[pick].bad)} falharam</small> }} x={LEFT + slot * (pick + .5)} width={width} unit="entregues" />}</>}</div></>;
}
