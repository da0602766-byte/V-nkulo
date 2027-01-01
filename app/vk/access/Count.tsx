"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { k } from "../k";

/** Relógio do servidor: continua certo mesmo com o celular bloqueado ou com a hora errada. */
export function useServerNow(serverNow: number) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const shift = serverNow - Date.now();
    let timer = 0;
    const beat = () => { const at = Date.now() + shift; setNow(at); timer = window.setTimeout(beat, 1000 - (at % 1000) + 15); };
    const wake = () => { if (document.visibilityState === "visible") { window.clearTimeout(timer); beat(); } };
    beat();
    document.addEventListener("visibilitychange", wake);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", wake); };
  }, [serverNow]);
  return now;
}
/** Chama uma única vez quando o horário chega. */
export function useArrival(now: number, at: number, run: () => void) {
  const done = useRef(0), call = useRef(run);
  useEffect(() => { call.current = run; });
  const late = Number.isFinite(at) && now >= at;
  useEffect(() => { if (late && done.current !== at) { done.current = at; call.current(); } }, [late, at]);
}

const split = (seconds: number) => [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60];
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
export const left = (to: number, now: number) => Math.max(0, Math.ceil((to - now) / 1000));
export function spoken(seconds: number) {
  const [d, h, m] = split(seconds);
  return [d && plural(d, "dia"), h && plural(h, "hora"), (m || (!d && !h)) && plural(m, "minuto")].filter(Boolean).join(" e ");
}

/** Cada algarismo que muda desce no lugar do anterior. */
export function Digits({ value, before, size = 2 }: { value: number; before: number; size?: number }) {
  const next = String(value).padStart(size, "0"), old = String(before).padStart(size, "0").slice(-next.length).padStart(next.length, "0");
  return <span className={k("cdn")}>{[...next].map((digit, index) => <span key={index} className={k("cdg")}>{old[index] !== digit && <s key={`s${digit}`}>{old[index]}</s>}<b key={digit}>{digit}</b></span>)}</span>;
}

/** Mostrador: um traço por segundo e o arco do quanto já passou. */
export function Dial({ to, from, now, label, tone = "" }: { to: number; from: number; now: number; label: string; /** "on" enquanto está aberto, "off" quando acabou. */ tone?: "" | "on" | "off" }) {
  const total = left(to, now), [d, h, m, s] = split(total), [, ph, pm, ps] = split(total + 1), span = Math.max(1, to - from), part = tone === "off" ? 0 : Math.min(1, Math.max(0, tone === "on" ? (to - now) / span : (now - from) / span));
  return <div className={k("cdl", tone)} role="timer" aria-label={total ? `${label} ${spoken(total)}` : label} style={{ "--p": part } as CSSProperties}>
    <svg viewBox="0 0 240 240" aria-hidden="true"><defs><linearGradient id="vk-cdl" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#C13BFF" /><stop offset=".5" stopColor="#7A3BFF" /><stop offset="1" stopColor="#2F8BFF" /></linearGradient></defs>
      <circle cx="120" cy="120" r="96" className={k("cdt")} /><circle cx="120" cy="120" r="96" pathLength="1" className={k("cda")} />
      <g>{Array.from({ length: 60 }, (_, index) => <line key={index} x1="120" y1="6" x2="120" y2={index % 5 ? 12 : 15} transform={`rotate(${index * 6} 120 120)`} data-on={tone !== "off" && total > 0 && index < (s || 60) ? "" : undefined} />)}</g></svg>
    <i className={k("cdp")} aria-hidden="true" />
    <div aria-hidden="true"><small>{label}</small>{d > 0 && <em>{plural(d, "dia")} e</em>}<p><Digits value={h} before={ph} /><u>:</u><Digits value={m} before={pm} /><u>:</u><Digits value={s} before={ps} /></p><span><i>horas</i><i>min</i><i>seg</i></span></div>
  </div>;
}

/** Contagem de uma linha, para quem já está lendo. */
export function CountPill({ to, now, label }: { to: number; now: number; label: string }) {
  const total = left(to, now), [d, h, m, s] = split(total), [, ph, pm, ps] = split(total + 1);
  return <span className={k("cdi", total < 300 && "hot")} role="timer" aria-label={`${label} ${spoken(total)}`}><span aria-hidden="true">{label}</span><b aria-hidden="true">{d > 0 ? <>{plural(d, "dia")} e <Digits value={h} before={ph} />h</> : <>{h > 0 && <><Digits value={h} before={ph} />:</>}<Digits value={m} before={pm} />:<Digits value={s} before={ps} /></>}</b></span>;
}
