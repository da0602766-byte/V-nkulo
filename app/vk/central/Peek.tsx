"use client";
import { useEffect, useRef, useState } from "react";
import type { AppIconName } from "../../components/AppIcon";
import { motionAllowed } from "../../lib/internal-motion";
import { openArea } from "../../lib/open-area";
import { ask } from "../api";
import { Line, minutesOf } from "../fio/line";
import { k } from "../k";
import PraySheet from "../Pray";
import { sheetsOpen } from "../Sheet";
import { markSignalsSeen } from "../signals";
import { cap, moment } from "../time";
import { Ic } from "../ui";

const TURN = 5200, TURNS = 6;
type Signals = { meus: number; oracoes: number; horas: string[] };

/**
 * Um pedaço do Fio do dia no alto do mural: convida a registrar, orar ou pedir
 * uma visita, e se desfaz conforme a pessoa rola para ver as publicações.
 */
export default function Peek({ canRegister, canAttend, requestsEnabled }: { canRegister: boolean; canAttend: boolean; requestsEnabled: boolean }) {
  const root = useRef<HTMLElement>(null);
  const [signals, setSignals] = useState<Signals>({ meus: 0, oracoes: 0, horas: [] });
  const [now, setNow] = useState<Date | null>(null);
  const [turn, setTurn] = useState({ at: 0, count: 0 });
  const [praying, setPraying] = useState(false);
  const [prayed, setPrayed] = useState(false);

  const invites: { t: string; b: string; i: AppIconName; run: () => void }[] = [
    ...(canRegister ? [{ t: signals.meus ? `Seu dia já tem ${signals.meus} ${signals.meus > 1 ? "registros" : "registro"}` : "O que marcou o seu dia?", b: signals.meus ? "Registrar mais" : "Registrar no fio", i: "plus" as const, run: () => openArea("fio", "vinkulo:new-thread-entry") }] : []),
    { t: prayed ? "Você já orou hoje" : signals.oracoes ? `${signals.oracoes} pessoas pediram oração` : "Um minuto para orar por alguém?", b: prayed ? "Orar de novo" : "Orar agora", i: "hands", run: () => setPraying(true) },
    ...(requestsEnabled ? [{ t: "Quer receber uma visita?", b: "Pedir visita", i: "walk" as const, run: () => openArea("solicitacoes", "vinkulo:new-visit-request") }] : []),
    ...(canRegister ? [] : [{ t: "Veja o que marcou o dia", b: "Ver o fio", i: "clock" as const, run: () => openArea("fio") }]),
  ];
  const at = turn.at % invites.length, still = turn.count >= TURNS;

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => { setNow(new Date()); markSignalsSeen(); }, 0);
    ask<Signals>("/api/pilot/fio?sinais=1", { signal: controller.signal })
      .then((data) => setSignals({ meus: Number(data.meus) || 0, oracoes: Number(data.oracoes) || 0, horas: Array.isArray(data.horas) ? data.horas : [] })).catch(() => undefined);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, []);

  // Troca sozinho poucas vezes e para: convite que insiste vira ruído. Também
  // espera se a pessoa está lendo, com a aba escondida ou com uma folha aberta.
  useEffect(() => {
    if (still || !motionAllowed()) return;
    const timer = window.setInterval(() => {
      const node = root.current;
      if (!node || document.visibilityState !== "visible" || sheetsOpen() || node.matches(":hover,:focus-within,.vk-sumiu")) return;
      setTurn((current) => ({ at: current.at + 1, count: current.count + 1 }));
    }, TURN);
    return () => window.clearInterval(timer);
  }, [still]);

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

  return <><section ref={root} className={k("fpk")} aria-label="Fio do dia">
    <div className={k("fpb")} aria-hidden="true"><i /><i /><i /></div>
    <div className={k("fpc")}>
      <button type="button" className={k("fph")} onClick={() => openArea("fio")}><b>Fio do dia</b>{now && <span>{cap(now.toLocaleDateString("pt-BR", { weekday: "long" }).split("-")[0])}, {now.getDate()}</span>}<Ic n="next" s={16} /></button>
      <div className={k("fps")}>{invites.map((invite, index) => <div key={invite.b} className={k("fpi", index === at && "on")} inert={index !== at}>
        <h2>{invite.t}</h2><button type="button" className={k("fpn")} onClick={invite.run}><Ic n={invite.i} s={18} />{invite.b}</button></div>)}</div>
      <Line small ready={Boolean(now)} now={now ? minutesOf(now) : null} knots={signals.horas.map((hour, index) => ({ id: `${hour}:${index}`, at: minutesOf(moment(hour)) }))} />
      <div className={k("fpg")}>{invites.map((invite, index) => <button key={invite.b} type="button" className={k(index === at && "on", still && "para")} aria-label={`Mostrar: ${invite.t}`} aria-pressed={index === at} onClick={() => setTurn({ at: index, count: TURNS })}><i /></button>)}</div>
    </div>
  </section>
    {praying && <PraySheet requests={signals.oracoes} onAttend={canAttend ? () => { setPraying(false); openArea("solicitacoes"); } : undefined} onClose={() => setPraying(false)} onPray={() => setPrayed(true)} />}</>;
}
