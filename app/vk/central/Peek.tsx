"use client";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { AppIconName } from "../../components/AppIcon";
import { motionAllowed } from "../../lib/internal-motion";
import { openArea } from "../../lib/open-area";
import { tipOfDay } from "../../lib/tips";
import { VERSE_CREDIT, verseOfDay } from "../../lib/verses";
import { ask } from "../api";
import { Line, minutesOf } from "../fio/line";
import { k } from "../k";
import { openSection, type SectionId } from "../manage/sections";
import PraySheet from "../Pray";
import { sheetsOpen } from "../Sheet";
import { markPrayed, markSignalsSeen, prayedToday } from "../signals";
import { cap, moment, relativeDay } from "../time";
import { useToday } from "../today";
import { Ic } from "../ui";
import { MOODS, noticeTone, paint, type Tone } from "./tones";

const TURN = 6800;
type Signals = { meus: number; oracoes: number; horas: string[] };
type Slide = { id: string; tone: Tone; i: AppIconName; label: string; t: ReactNode; name: string; s?: string; verse?: boolean; line?: boolean; b?: string; bi?: AppIconName; run?: () => void; /** Segunda informação do mesmo cartão. */ also?: { i: AppIconName; t: string; s: string; run: () => void } };

/**
 * O cartão do alto do mural. Conta o que importa hoje, um assunto por vez e cada
 * um com a sua cor: plano e avisos primeiro, depois a palavra do dia, o fio, o
 * cuidado e uma curiosidade. Se desfaz conforme a pessoa rola.
 */
export default function Peek({ communityId, userId, colors, permissions, areas, sections, payer }: { communityId: number; userId: number; colors: readonly [string, string, string]; permissions: string[]; areas: string[]; sections: SectionId[]; /** Assina ou responde pela comunidade. */ payer: boolean }) {
  const root = useRef<HTMLElement>(null), touch = useRef<{ x: number; y: number } | null>(null);
  const can = (permission: string) => permissions.includes(permission), has = (area: string) => areas.includes(area), withFio = has("fio");
  const [signals, setSignals] = useState<Signals>({ meus: 0, oracoes: 0, horas: [] });
  const [now, setNow] = useState<Date | null>(null);
  const [turn, setTurn] = useState({ at: 0, count: 0 });
  const [praying, setPraying] = useState(false), [prayed, setPrayed] = useState(false);
  const today = useToday(communityId, userId), ready = Boolean(today && now);

  const slides: Slide[] = [];
  if (today && now) {
    const { aviso, evento, plano, mostrar } = today, verse = mostrar.versiculo ? verseOfDay(now) : null, event = mostrar.evento ? evento : null;
    const agenda = event && { i: "cal" as const, t: event.titulo, s: relativeDay(event.inicio, now), run: () => openArea("eventos") };
    if (plano) slides.push({ id: "plano", tone: plano.late ? MOODS.atraso : MOODS.plano, i: "card", label: "Só você vê", t: plano.t, name: plano.t, s: plano.s, ...(sections.includes("assinatura") ? { b: "Ver o plano", bi: "right", run: () => openSection("assinatura") } : {}) });
    if (aviso) slides.push({ id: "aviso", tone: noticeTone(aviso.cor, colors), i: "mega", label: "Aviso da comunidade", t: aviso.texto, name: aviso.texto, ...(can("community.theme.manage") ? { b: "Editar aviso", bi: "edit", run: () => openSection("destaque") } : {}) });
    if (verse) slides.push({ id: "palavra", tone: MOODS.palavra, i: "book", label: "Palavra do dia", verse: true, t: <>{verse.t}<cite>{verse.r} · {VERSE_CREDIT}</cite></>, name: verse.r, ...(agenda ? { also: agenda } : {}) });
    else if (agenda) slides.push({ id: "evento", tone: MOODS.evento, i: "cal", label: agenda.s, t: agenda.t, name: agenda.t, s: event?.local, b: "Ver na agenda", bi: "cal", run: agenda.run });
    if (withFio) slides.push(can("fio.register")
      ? { id: "fio", tone: MOODS.fio, i: "clock", label: "Fio do dia", line: true, t: signals.meus ? `Seu dia já tem ${signals.meus} ${signals.meus > 1 ? "registros" : "registro"}` : "O que marcou o seu dia?", name: "Fio do dia", b: signals.meus ? "Registrar mais" : "Registrar no fio", bi: "plus", run: () => openArea("fio", "vinkulo:new-thread-entry") }
      : { id: "fio", tone: MOODS.fio, i: "clock", label: "Fio do dia", line: true, t: "Veja o que marcou o dia", name: "Fio do dia", b: "Ver o fio", bi: "clock", run: () => openArea("fio") });
    slides.push({ id: "orar", tone: MOODS.cuidado, i: "hands", label: "Cuidado", t: prayed ? "Você já orou hoje" : signals.oracoes ? `${signals.oracoes} pessoas pediram oração` : "Um minuto para orar por alguém?", name: "Orar", b: prayed ? "Orar de novo" : "Orar agora", bi: "hands", run: () => setPraying(true),
      ...(has("solicitacoes") ? { also: { i: "walk" as const, t: "Quer uma visita?", s: "Peça por aqui", run: () => openArea("solicitacoes", "vinkulo:new-visit-request") } } : {}) });
    const tip = tipOfDay(now, { permissions, areas, sections, owner: payer });
    if (tip) slides.push({ id: "dica", tone: MOODS.dica, i: "sinal", label: "Você sabia?", t: tip.t, name: "Você sabia?", ...(tip.b ? { b: tip.b, bi: tip.i, run: () => tip.area && sections.includes(tip.area as SectionId) ? openSection(tip.area as SectionId) : tip.area ? openArea(tip.area, tip.event) : void window.dispatchEvent(new CustomEvent(tip.event!)) } : {}) });
  }
  const total = slides.length, at = total ? turn.at % total : 0, still = turn.count >= total;
  const show = (index: number) => setTurn({ at: (index + total) % total, count: Infinity });

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => { setNow(new Date()); setPrayed(prayedToday()); markSignalsSeen(); }, 0);
    if (withFio) ask<Signals>("/api/pilot/fio?sinais=1", { signal: controller.signal })
      .then((data) => setSignals({ meus: Number(data.meus) || 0, oracoes: Number(data.oracoes) || 0, horas: Array.isArray(data.horas) ? data.horas : [] })).catch(() => undefined);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [withFio]);

  // Dá uma volta completa e para: cartão que não sossega vira ruído. Também
  // espera se a pessoa está lendo, com a aba escondida ou com uma folha aberta.
  useEffect(() => {
    if (!ready || still || !motionAllowed()) return;
    const timer = window.setInterval(() => {
      const node = root.current;
      if (!node || document.visibilityState !== "visible" || sheetsOpen() || node.matches(":hover,:focus-within,.vk-sumiu")) return;
      setTurn((current) => ({ at: current.at + 1, count: current.count + 1 }));
    }, TURN);
    return () => window.clearInterval(timer);
  }, [ready, still]);

  useEffect(() => {
    let frame = 0;
    const fade = () => {
      frame = 0;
      const node = root.current;
      if (!node) return;
      const progress = Math.max(0, Math.min(1, window.scrollY / (node.offsetHeight * .72)));
      node.style.setProperty("--p", progress.toFixed(3));
      node.classList.toggle("vk-sumiu", progress >= 1);
    };
    const queue = () => { if (!frame) frame = window.requestAnimationFrame(fade); };
    queue();
    window.addEventListener("scroll", queue, { passive: true });
    return () => { window.removeEventListener("scroll", queue); window.cancelAnimationFrame(frame); };
  }, []);

  const lift = (event: ReactPointerEvent) => {
    const from = touch.current; touch.current = null;
    if (!from || total < 2) return;
    const dx = event.clientX - from.x;
    if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(event.clientY - from.y) * 1.4) show(at + (dx < 0 ? 1 : -1));
  };
  const slide = slides[at];
  return <><section ref={root} className={k("fpk")} aria-label="O seu dia na comunidade" style={paint(slide?.tone || MOODS.fio)}
    onPointerDown={(event) => { if (event.pointerType === "touch") touch.current = { x: event.clientX, y: event.clientY }; }} onPointerUp={lift} onPointerCancel={() => { touch.current = null; }}>
    <div className={k("fpb")} aria-hidden="true"><i /><i /><i /></div>
    <div className={k("fpc")}>
      <div className={k("fph")}>{slide && <b key={slide.id}><Ic n={slide.i} s={17} />{slide.label}</b>}{now && <span>{cap(now.toLocaleDateString("pt-BR", { weekday: "long" }).split("-")[0])}, {now.getDate()}</span>}</div>
      <div className={k("fps")}>{slides.map((item, index) => <div key={item.id} className={k("fpi", index === at && "on", item.verse && "ver", item.name.length > 52 && !item.verse && "lon")} inert={index !== at}>
        {item.verse ? <blockquote>{item.t}</blockquote> : <div><h2>{item.t}</h2>{item.s && <p>{item.s}</p>}</div>}
        {(item.b || item.also) && <div className={k("fpa")}>{item.b && <button type="button" className={k("fpn")} onClick={item.run}><Ic n={item.bi || item.i} s={18} />{item.b}</button>}
          {item.also && <button type="button" className={k("fpx")} onClick={item.also.run}><Ic n={item.also.i} s={18} /><span><b className={k("cut")}>{item.also.t}</b><small className={k("cut")}>{item.also.s}</small></span></button>}</div>}
        {item.line && <button type="button" className={k("fpl")} onClick={() => openArea("fio")} aria-label="Abrir o Fio do dia"><Line small ready={Boolean(now)} now={now ? minutesOf(now) : null} knots={signals.horas.map((hour, knot) => ({ id: `${hour}:${knot}`, at: minutesOf(moment(hour)) }))} /></button>}
      </div>)}</div>
      {total > 1 && <div className={k("fpg")} style={{ "--n": total } as React.CSSProperties}>{slides.map((item, index) => <button key={item.id} type="button" className={k(index === at && "on", still && "para")} aria-label={`Mostrar: ${item.name}`} aria-pressed={index === at} onClick={() => show(index)}><i /></button>)}</div>}
    </div>
  </section>
    {praying && <PraySheet requests={signals.oracoes} onAttend={can("requests.manage") && has("solicitacoes") ? () => { setPraying(false); openArea("solicitacoes"); } : undefined} onClose={() => setPraying(false)} onPray={() => { setPrayed(true); markPrayed(); }} />}</>;
}
