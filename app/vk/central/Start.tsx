"use client";
import { useEffect, useState } from "react";
import type { AppIconName } from "../../components/AppIcon";
import { k } from "../k";
import { Btn, Ic, Icn } from "../ui";
import type { EventItem, FeedItem, WeekStart } from "./feed";
import { eventWhen } from "./Profile";

/** Primeira visita neste aparelho: o que vale agora, antes de qualquer histórico. */
export default function Start({ seenKey, name, start, pinned, onEvent, onPost, onDuties }: { seenKey: string; name: string; start: WeekStart; pinned: FeedItem[]; onEvent: (event: EventItem) => void; onPost: (id: number) => void; onDuties: () => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { const timer = window.setTimeout(() => { try { setOpen(!localStorage.getItem(seenKey)); } catch { setOpen(true); } }, 0); return () => window.clearTimeout(timer); }, [seenKey]);
  const lines: { id: string; i: AppIconName; t: string; s: string; run?: () => void }[] = [
    ...(start.aviso ? [{ id: "aviso", i: "mega" as const, t: start.aviso, s: "Aviso da comunidade" }] : []),
    ...pinned.map((post) => ({ id: `p${post.id}`, i: "fixo" as const, t: post.titulo, s: "Orientação fixada", run: () => onPost(post.id) })),
    ...start.escalas.slice(0, 2).map((item) => ({ id: `s${item.id}`, i: "flag" as const, t: item.titulo, s: `Sua escala · ${eventWhen(item)}`, run: onDuties })),
    ...start.eventos.slice(0, 3).map((event) => ({ id: `e${event.id}`, i: "cal" as const, t: event.titulo, s: `${eventWhen(event)}${event.local ? ` · ${event.local}` : ""}`, run: () => onEvent(event) })),
  ];
  if (!open || !lines.length) return null;
  const close = () => { try { localStorage.setItem(seenKey, "1"); } catch { /* Vale nesta visita. */ } setOpen(false); };
  return <section className={k("card rise")} style={{ marginTop: 18, padding: 18 }} aria-label="Para começar">
    <h2 style={{ fontSize: 21 }}>Para começar em {name}</h2><p className={k("mute sm")} style={{ margin: "2px 0 6px" }}>O que vale agora. O histórico fica logo abaixo, quando você quiser.</p>
    <div className={k("list")}>{lines.map((line) => line.run ? <button key={line.id} type="button" className={k("item")} onClick={line.run}><Icn n={line.i} c="v" /><span className={k("g")}><b className={k("b cut")} style={{ display: "block" }}>{line.t}</b><span className={k("mute sm")}>{line.s}</span></span><Ic n="next" s={18} c="mute" /></button>
      : <div key={line.id} className={k("item")}><Icn n={line.i} c="v" /><span className={k("g")}><b className={k("b")}>{line.t}</b><span className={k("mute sm")}>{line.s}</span></span></div>)}</div>
    <div style={{ marginTop: 12 }}><Btn c="s w" onClick={close}>Entendi</Btn></div></section>;
}
