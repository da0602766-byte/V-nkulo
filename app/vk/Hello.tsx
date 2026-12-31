"use client";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { AppIconName } from "../components/AppIcon";
import { VERSE_CREDIT, verseOfDay } from "../lib/verses";
import { openArea } from "../lib/open-area";
import { MOODS, noticeTone, paint } from "./central/tones";
import { first } from "./face";
import { k } from "./k";
import { vkLayer } from "./layer";
import { openSection } from "./manage/sections";
import { useOverlay } from "./Sheet";
import { prayedToday } from "./signals";
import { cap, relativeDay } from "./time";
import { useToday } from "./today";
import { Btn, Ic } from "./ui";

export type HelloWay = { id: string; i: AppIconName; t: string; s: string; n?: number; run: () => void };
const DAWN = ["#5A2340", "#C2562B", "#7A2B6B", "#D9822B"] as const, NOON = MOODS.cuidado, NIGHT = ["#170B3D", "#5B21C9", "#12337F", "#7A2BB8"] as const;
const hello = (hour: number) => hour < 5 ? "Boa noite" : hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
const recent = () => { try { const saved: unknown = JSON.parse(window.localStorage.getItem("vinkulo:recent-views") || "[]"); return Array.isArray(saved) ? saved.map(String) : []; } catch { return []; } };

/** Recepção do dia: cumprimenta, diz o que espera a pessoa e leva direto para lá. */
export default function Hello({ name, community, logo, communityId, userId, colors, ways, manages, onClose, onQuiet }: {
  name: string; community: string; logo: ReactNode; communityId: number; userId: number; colors: readonly [string, string, string]; ways: HelloWay[]; /** Abre a parte do plano. */ manages: boolean; onClose: () => void; /** "Não mostrar mais". */ onQuiet: () => void;
}) {
  const root = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null);
  const [now] = useState(() => new Date()), today = useToday(communityId, userId), hour = now.getHours(), verse = verseOfDay(now);
  useOverlay(root, panel, { onClose });
  const leave = (run?: () => void) => { onClose(); if (run) window.setTimeout(run, 0); };
  // Primeiro o que tem aviso, depois o que a pessoa costuma abrir.
  const list = useMemo(() => { const used = recent(), rank = (way: HelloWay) => (way.n ? 0 : way.id === "orar" && !prayedToday() ? 40 : 100) + (used.includes(way.id) ? used.indexOf(way.id) : 50); return [...ways].sort((left, right) => rank(left) - rank(right)).slice(0, 6); }, [ways]);
  const waits: { id: string; i: AppIconName; t: string; s: string; run?: () => void; c?: string }[] = today ? [
    ...(today.plano ? [{ id: "plano", i: "card" as const, t: today.plano.t, s: today.plano.s, c: today.plano.late ? "bad" : "warn", ...(manages ? { run: () => openSection("assinatura") } : {}) }] : []),
    ...(today.escala ? [{ id: "escala", i: "flag" as const, t: today.escala.pendente ? "Você tem uma escala para responder" : `Você serve em ${today.escala.titulo}`, s: `${today.escala.pendente ? `${today.escala.titulo} · ` : ""}${relativeDay(today.escala.inicio, now)}`, run: () => openArea("ministerios") }] : []),
    ...(today.evento ? [{ id: "evento", i: "cal" as const, t: today.evento.titulo, s: relativeDay(today.evento.inicio, now), run: () => openArea("eventos") }] : []),
  ].slice(0, 2) : [];
  const layer = vkLayer();
  if (!layer) return null;
  return createPortal(<div ref={root}><div ref={panel} className={k("ola")} role="dialog" aria-modal="true" aria-label={`${hello(hour)}, ${first(name)}`} tabIndex={-1} style={paint(hour >= 5 && hour < 12 ? DAWN : hour >= 12 && hour < 18 ? NOON : NIGHT)}>
    <div className={k("olat")}><div className={k("fpb")} aria-hidden="true"><i /><i /><i /></div>
      <div className={k("olac")}>{logo}<b className={k("cut")}>{community}</b></div>
      <div className={k("olag")}><span>{cap(now.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }))}</span><h1>{hello(hour)}, {first(name)}</h1>
        {(!today || today.mostrar.versiculo) && <blockquote>{verse.t}<cite>{verse.r} · {VERSE_CREDIT}</cite></blockquote>}</div></div>
    <div className={k("olab")}>
      {today?.aviso && <p className={k("olav")} style={paint(noticeTone(today.aviso.cor, colors))}><Ic n="mega" s={19} /><b>{today.aviso.texto}</b></p>}
      {waits.map((item) => { const inner = <><span className={k("icn", item.c || "v")}><Ic n={item.i} s={21} /></span><span className={k("g")}><b className={k("b")}>{item.t}</b><small>{item.s}</small></span></>; return item.run ? <button key={item.id} type="button" className={k("olaw")} onClick={() => leave(item.run)}>{inner}<Ic n="next" s={18} c="mute" /></button> : <div key={item.id} className={k("olaw")}>{inner}</div>; })}
      <h2>Para onde vamos?</h2>
      <div className={k("olaq")}>{list.map((way) => <button key={way.id} type="button" onClick={() => leave(way.run)}><Ic n={way.i} s={24} /><span><b>{way.t}</b><small>{way.s}</small></span>{way.n ? <span className={k("badge")}>{Math.min(way.n, 99)}</span> : null}</button>)}</div>
      <div className={k("olaf")}><Btn c="w" i="home" onClick={() => leave()}>Ir para a Central</Btn><button type="button" className={k("link sm")} onClick={onQuiet}>Não mostrar mais ao entrar</button></div>
    </div>
  </div></div>, layer);
}
