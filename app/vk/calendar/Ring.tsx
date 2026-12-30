"use client";
import { memo, useRef, useState, type CSSProperties } from "react";
import { k } from "../k";
import { buzz } from "../nav";
import { Ic } from "../ui";
import type { Book } from "./book";
import { hourMin, hx, KINDS, lanes, lasts, type Lane } from "./model";

const point = (radius: number, minute: number, centre: number) => { const angle = (minute / 4 - 180) * Math.PI / 180; return [(centre + radius * Math.sin(angle)).toFixed(2), (centre - radius * Math.cos(angle)).toFixed(2)]; };
const arc = (radius: number, from: number, to: number, centre: number) => `M${point(radius, from, centre).join(" ")}A${radius.toFixed(1)} ${radius.toFixed(1)} 0 ${to - from > 720 ? 1 : 0} 1 ${point(radius, to, centre).join(" ")}`;
function Arc({ lane: { i, l, n }, radius, width, centre, order = 0, book }: { lane: Lane; radius: number; width: number; centre: number; order?: number; book: Book }) {
  const thick = width / n - (n > 1 ? 2 : 0), line = radius + width / 2 - width / n * (l + .5), cap = thick / 2 / line * 720 / Math.PI;
  const from = Math.min(i.s + cap, (i.s + i.e) / 2 - .3), to = Math.max(from + .6, i.e - cap);
  return <path className={k("arc", book.past(i) && "pas", (i.done || i.off) && "fei", book.fresh === i.id && "nova")} pathLength={1} style={{ "--i": order, stroke: KINDS[i.c].ink, strokeWidth: thick.toFixed(1) } as CSSProperties} d={arc(line, from, to, centre)} />;
}
export const Mini = memo(function Mini({ day, book }: { day: string; book: Book }) {
  return <svg className={k("mn")} viewBox="0 0 44 44" aria-hidden="true"><circle className={k("tr")} cx="22" cy="22" r="19.300" />{lanes(book.day(day)).map((lane) => <Arc key={lane.i.id} lane={lane} radius={19.3} width={4} centre={22} book={book} />)}</svg>;
});

const TICKS = Array.from({ length: 24 }, (_, hour) => { const [x, y] = point(113, hour * 60, 170), [a, b] = point(hour % 6 ? 116 : 119, hour * 60, 170); return { big: !(hour % 6), d: `M${x} ${y}L${a} ${b}` }; });
const HOURS = ([[0, "0h"], [6, "6h"], [12, "12h"], [18, "18h"]] as [number, string][]).map(([hour, text]) => { const [x, y] = point(101, hour * 60, 170); return { x, y, text }; });
const NIGHT = arc(136, 1110, 1770, 170);

/** O dia como um anel de 24 horas. Girar escolhe um horário; o centro diz o que há nele. */
export default function Ring({ day, book, onOpen, onNew }: { day: string; book: Book; onOpen: (id: string) => void; onNew: (day: string, start?: number) => void }) {
  const [spot, setSpot] = useState<number | null>(null), [turning, setTurning] = useState(false);
  const face = useRef<SVGSVGElement>(null), current = useRef<number | null>(null);
  const isToday = day === book.today, list = book.day(day), shown = lanes(list), minute = spot ?? (isToday ? book.nowMin : null), next = book.next(day), here = spot == null ? undefined : book.at(day, spot);

  function set(value: number, feel: boolean) {
    const at = Math.max(0, Math.min(1425, Math.round(value / 15) * 15));
    if (at === current.current) return;
    if (feel) buzz(book.at(day, current.current ?? -1)?.id !== book.at(day, at)?.id ? 14 : 3);
    current.current = at; setSpot(at);
  }
  const open = (at: number) => { const item = book.at(day, at); if (item) onOpen(item.id); return Boolean(item); };
  const following = spot == null ? undefined : book.after(day, spot);
  return <div className={k("anw")}>
    <svg className={k("anel")} viewBox="0 0 340 340" aria-hidden="true" ref={face}><circle className={k("tr")} cx="170" cy="170" r="136" /><path className={k("noi")} d={NIGHT} />
      {TICKS.map((tick) => <path key={tick.d} className={k("tq", tick.big && "g")} d={tick.d} />)}
      {HOURS.map((hour) => <text key={hour.text} className={k("hr")} x={hour.x} y={hour.y} dy="4">{hour.text}</text>)}
      {shown.map((lane, index) => <Arc key={lane.i.id} lane={lane} radius={136} width={28} centre={170} order={index} book={book} />)}
      {isToday && book.nowMin > 360 && <path className={k("agc2")} d={arc(157, 360, book.nowMin, 170)} />}
      <circle className={k("agr2")} cx="170" cy="170" r="138" onPointerDown={(event) => {
        const node = event.currentTarget, fromX = event.clientX, fromY = event.clientY;
        const read = (x: number, y: number) => { const box = face.current!.getBoundingClientRect(); return ((Math.atan2(x - box.left - box.width / 2, -(y - box.top - box.height / 2)) * 180 / Math.PI + 180) * 4) % 1440; };
        let moved = false;
        node.setPointerCapture(event.pointerId); setTurning(true);
        node.onpointermove = (move) => { if (!moved && Math.hypot(move.clientX - fromX, move.clientY - fromY) < 7) return; moved = true; set(read(move.clientX, move.clientY), true); };
        const end = (up: PointerEvent | null) => { node.onpointermove = node.onpointerup = node.onpointercancel = null; setTurning(false); if (up && !moved) { const at = read(up.clientX, up.clientY); if (!open(at)) set(at, true); } };
        node.onpointerup = end; node.onpointercancel = () => end(null);
      }} />
      <g className={k("mao", minute == null && "off", turning && "gira")} style={{ transform: `rotate(${(minute ?? 720) / 4 - 180}deg)` }}><path d="M170 57V18" /><circle className={k("hal")} cx="170" cy="14" r="13" /><circle cx="170" cy="14" r="8" /></g></svg>
    <div className={k("anc")}>{spot != null ? <><span className={k("aht num")}>{hourMin(spot)}</span>{here ? <button type="button" onClick={() => onOpen(here.id)}><b className={k("d")}>{here.t}</b><span className={k("sm")}>{hx(here.s)} às {hx(here.e)}</span></button>
      : <><span className={k("sm mute")}>{following ? `Livre até ${hx(following.s)}` : "Livre até o fim do dia"}</span><button type="button" className={k("amk")} onClick={() => onNew(day, spot)}><Ic n="plus" s={16} />Marcar aqui</button></>}</>
      : !next ? <><span className={k("sm mute")}>{list.length ? isToday ? "Tudo feito" : day < book.today ? "Já passou" : "Tudo feito" : "Dia livre"}</span><b className={k("d")}>{list.length ? isToday ? "Nada mais por hoje" : day < book.today ? `${list.length} na agenda` : "Nada pendente" : "Nenhum compromisso"}</b><button type="button" className={k("amk")} onClick={() => onNew(day)}><Ic n="plus" s={16} />Marcar</button></>
      : <button type="button" onClick={() => onOpen(next.id)}><span className={k("sm", isToday ? "act" : "mute")}>{isToday ? next.s > book.nowMin ? `A seguir, em ${lasts(next.s - book.nowMin)}` : "Começando agora" : `${list.length} na agenda`}</span><b className={k("d")}>{next.t}</b><span className={k("sm mute")}>{hx(next.s)}{next.l && ` · ${next.l}`}</span></button>}</div>
    <div className={k("anj")} tabIndex={0} role="slider" aria-label="Horário no anel do dia" aria-valuemin={0} aria-valuemax={1425} aria-valuenow={minute ?? 720} aria-valuetext={`${hx(minute ?? 720)}, ${here?.t || "livre"}`} onKeyDown={(event) => {
      const step = ({ ArrowRight: 15, ArrowUp: 15, ArrowLeft: -15, ArrowDown: -15, PageUp: 60, PageDown: -60 } as Record<string, number>)[event.key];
      if (step) { event.preventDefault(); set((current.current ?? (isToday ? book.nowMin : 720)) + step, false); }
      if (event.key === "Enter") { event.preventDefault(); if (!open(current.current ?? -1)) onNew(day, current.current ?? undefined); }
    }} /></div>;
}
