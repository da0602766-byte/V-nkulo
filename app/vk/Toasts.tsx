"use client";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import AppIcon from "../components/AppIcon";
import { Av } from "./face";
import { k } from "./k";
import { vkLayer } from "./layer";
import { buzz } from "./nav";
import { hush, saySnapshot, sayServerSnapshot, saySubscribe, type SayEntry } from "./say";
import { snd } from "./sound";

function Toast({ entry, onMore }: { entry: SayEntry; onMore?: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const time = entry.d || (entry.l ? 5200 : 3200);
  const waiting = entry.count - 1;
  const leave = useRef(() => {});
  useEffect(() => {
    let gone = false, timer = 0;
    leave.current = () => {
      if (gone) return;
      gone = true;
      root.current?.classList.add("vk-bye");
      window.setTimeout(() => hush(entry.id), 240);
    };
    if (entry.snd !== null) snd(entry.snd || (entry.low ? (entry.i === "x" || entry.i === "trash" ? "desf" : entry.i === "info" ? "toque" : "ok") : entry.p ? "msg" : "aviso"));
    buzz(10);
    timer = window.setTimeout(() => leave.current(), time);
    return () => window.clearTimeout(timer);
  }, [entry, time]);
  const start = useRef<number | null>(null);
  return <div ref={root} className={k("toast", waiting > 0 && "pilha")} role={entry.snd === "erro" ? "alert" : "status"} style={{ "--d": `${time}ms` } as React.CSSProperties}
    onPointerDown={(event) => { start.current = event.clientY; }} onPointerUp={() => { start.current = null; }}
    onPointerMove={(event) => { const from = start.current; if (from !== null && (entry.low ? event.clientY - from > 18 : event.clientY - from < -18)) leave.current(); }}>
    {entry.p ? <Av p={entry.p} z={32} /> : <span className={k("icn")}><AppIcon name={entry.i || "check"} size={17} /></span>}
    <span className={k("tx")}><b>{entry.t}</b>{entry.s && <span>{entry.s}</span>}</span>
    {waiting > 0 && onMore && <button type="button" className={k("mais")} onClick={() => { leave.current(); onMore(); }} aria-label={`Ver mais ${waiting} avisos`}>+{waiting}</button>}
    {entry.l && <button type="button" className={k("ta")} onClick={() => { leave.current(); if (entry.l === "Desfazer") snd("desf"); entry.f?.(); }}>{entry.l}</button>}
    <i className={k("tm")} />
  </div>;
}

/** Confirmações embaixo, notificações em cima. Uma por vez em cada lugar. */
export default function Toasts({ onMore }: { onMore?: () => void }) {
  const entries = useSyncExternalStore(saySubscribe, saySnapshot, sayServerSnapshot);
  const layer = entries.length ? vkLayer() : null;
  if (!layer) return null;
  return createPortal(<>
    <div className={k("toasts")} aria-live="polite">{entries.filter((entry) => !entry.low).map((entry) => <Toast key={entry.id} entry={entry} onMore={onMore} />)}</div>
    <div className={k("snack")} aria-live="polite">{entries.filter((entry) => entry.low).map((entry) => <Toast key={entry.id} entry={entry} />)}</div>
  </>, layer);
}
