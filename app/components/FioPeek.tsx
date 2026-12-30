"use client";
import { useEffect, useRef, useState } from "react";
import AppIcon, { type AppIconName } from "./AppIcon";
import PrayerMoment from "./PrayerMoment";
import { openArea } from "../lib/open-area";
import "./fio.css";

const TURN = 5200;
const TURNS = 6;

/**
 * Um pedaço do Fio do dia no alto do mural: convida a registrar, orar ou pedir
 * uma visita, e se desfaz conforme a pessoa rola para ver as publicações.
 */
export default function FioPeek({ canRegister, canAttend, requestsEnabled }: { canRegister: boolean; canAttend: boolean; requestsEnabled: boolean }) {
  const root = useRef<HTMLElement>(null);
  const turns = useRef(0);
  const [signals, setSignals] = useState({ meus: 0, oracoes: 0 });
  const [today, setToday] = useState("");
  const [current, setCurrent] = useState(0);
  const [still, setStill] = useState(false);
  const [praying, setPraying] = useState(false);
  const [prayed, setPrayed] = useState(false);

  const invitations: { key: string; title: string; action: string; icon: AppIconName; run: () => void }[] = [
    ...(canRegister ? [{
      key: "registrar", title: signals.meus ? `Seu dia já tem ${signals.meus} ${signals.meus > 1 ? "registros" : "registro"}` : "O que marcou o seu dia?",
      action: signals.meus ? "Registrar mais" : "Registrar no Fio", icon: "plus" as const, run: () => openArea("fio", "vinkulo:new-thread-entry"),
    }] : []),
    {
      key: "orar", title: prayed ? "Você já orou hoje" : signals.oracoes ? `${signals.oracoes} pessoas pediram oração` : "Um minuto para orar por alguém?",
      action: prayed ? "Orar de novo" : "Orar agora", icon: "hands" as const, run: () => setPraying(true),
    },
    ...(requestsEnabled ? [{ key: "visita", title: "Quer receber uma visita?", action: "Pedir visita", icon: "walk" as const, run: () => openArea("solicitacoes", "vinkulo:new-visit-request") }] : []),
    ...(canRegister ? [] : [{ key: "ver", title: "Veja o que marcou o dia", action: "Abrir o Fio", icon: "clock" as const, run: () => openArea("fio") }]),
  ];
  const total = invitations.length;
  const active = current % total;

  useEffect(() => {
    const controller = new AbortController();
    const label = window.setTimeout(() => setToday(new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric" })), 0);
    fetch("/api/pilot/fio?sinais=1", { cache: "no-store", signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => { if (data && !controller.signal.aborted) setSignals({ meus: Number(data.meus) || 0, oracoes: Number(data.oracoes) || 0 }); })
      .catch(() => undefined);
    return () => { window.clearTimeout(label); controller.abort(); };
  }, []);

  // Troca sozinho poucas vezes e para: convite que insiste vira ruído. Também
  // espera se a pessoa está lendo, com a aba escondida ou com menos movimento.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      const element = root.current;
      if (!element || document.visibilityState !== "visible" || element.matches(":hover, :focus-within, .gone") || document.querySelector("dialog[open]")) return;
      if (turns.current >= TURNS) { setStill(true); window.clearInterval(timer); return; }
      turns.current += 1;
      setCurrent((value) => value + 1);
    }, TURN);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let frame = 0;
    const fade = () => {
      frame = 0;
      const element = root.current;
      if (!element) return;
      const box = element.getBoundingClientRect();
      const progress = Math.max(0, Math.min(1, (64 - box.top) / (box.height * 0.8)));
      element.style.setProperty("--p", progress.toFixed(3));
      element.classList.toggle("gone", progress >= 1);
    };
    const queue = () => { if (!frame) frame = window.requestAnimationFrame(fade); };
    // `capture` alcança também a rolagem de um contêiner interno.
    document.addEventListener("scroll", queue, { passive: true, capture: true });
    return () => { document.removeEventListener("scroll", queue, { capture: true }); window.cancelAnimationFrame(frame); };
  }, []);

  return <section ref={root} className="fio-peek" aria-label="Fio do dia">
    <div className="fio-aurora" aria-hidden="true"><i /><i /><i /></div>
    <div className="fio-peek-in">
      <button type="button" className="fio-peek-head" onClick={() => openArea("fio")}><b>Fio do dia</b>{today && <span>{today}</span>}<AppIcon name="next" size={16} /></button>
      <div className="fio-peek-stage">
        {invitations.map((item, index) => <div key={item.key} className={`fio-invite${index === active ? " on" : ""}`} inert={index !== active}>
          <h2>{item.title}</h2>
          <button type="button" onClick={item.run}><AppIcon name={item.icon} size={18} />{item.action}</button>
        </div>)}
      </div>
      <svg className="fio-wave" viewBox="0 0 600 44" preserveAspectRatio="none" aria-hidden="true"><path d="M4 22C64 2 104 2 156 22s96 20 148 0 96-20 148 0 92 20 144 0" pathLength="1" /></svg>
      <div className="fio-dots">{invitations.map((item, index) => <button key={item.key} type="button" className={`${index === active ? "on" : ""}${still ? " still" : ""}`} aria-label={`Mostrar: ${item.title}`} aria-pressed={index === active}
        onClick={() => { turns.current = TURNS; setStill(true); setCurrent(index); }}><i /></button>)}</div>
    </div>
    {praying && <PrayerMoment requests={signals.oracoes} canAttend={canAttend} onClose={() => setPraying(false)} onPray={() => setPrayed(true)} />}
  </section>;
}
