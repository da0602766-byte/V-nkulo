"use client";
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from "react";
import AppIcon, { type AppIconName } from "../components/AppIcon";
import { motionAllowed } from "../lib/internal-motion";
import { k } from "./k";
import { buzz } from "./nav";
import { sayError } from "./say";
import { snd } from "./sound";

export const Ic = ({ n, s = 22, c }: { n: AppIconName; s?: number; c?: string }) => <AppIcon name={n} size={s} className={c ? k(c) : undefined} />;
export const Icn = ({ n, s = 22, c = "", children }: { n: AppIconName; s?: number; c?: string; children?: ReactNode }) => <span className={k("icn", c)}><AppIcon name={n} size={s} />{children}</span>;

type Work = () => Promise<void | false | (() => void)>;
type BtnProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & { c?: string; i?: AppIconName; children: ReactNode; run?: Work };
/**
 * Botão com estado. `run` mostra carregando, depois o visto; devolver uma função
 * faz ela rodar quando o visto termina, e devolver `false` cancela em silêncio.
 */
export function Btn({ c = "", i, children, run, onClick, disabled, type = "button", ...rest }: BtnProps) {
  const [state, setState] = useState<"" | "load" | "done">("");
  const alive = useRef(true);
  const busy = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  async function work() {
    if (!run || busy.current) return;
    busy.current = true;
    setState("load");
    try {
      const next = await run();
      if (next === false) { if (alive.current) setState(""); return; }
      if (alive.current) setState("done");
      buzz([8, 40, 14]);
      await new Promise((resolve) => window.setTimeout(resolve, motionAllowed() ? 430 : 0));
      if (typeof next === "function") next();
      if (alive.current) setState("");
    } catch (error) {
      if (alive.current) setState("");
      sayError(error);
    } finally { busy.current = false; }
  }
  return <button {...rest} type={type} className={k("btn", c, state)} disabled={disabled} aria-busy={state === "load" || undefined}
    onClick={run ? () => void work() : onClick}>
    <span className={k("lbl")}>{i && <AppIcon name={i} size={20} />}{children}</span>
    <span className={k("st sp")}><i /></span><span className={k("st ck")}><AppIcon name="check" size={24} /></span>
  </button>;
}

export function Seg({ items, at, go, label, className }: { items: ReactNode[]; at: number; go: (index: number) => void; label?: string; className?: string }) {
  return <div className={`${k("seg")}${className ? ` ${className}` : ""}`} style={{ "--n": items.length, "--i": at } as CSSProperties} role="tablist" aria-label={label}><i />
    {items.map((item, index) => <button key={index} type="button" role="tab" aria-selected={index === at} className={index === at ? k("on") : undefined} onClick={() => go(index)}>{item}</button>)}
  </div>;
}
export function Tabs<T extends string>({ items, at, go, label }: { items: readonly (readonly [T, ReactNode])[]; at: T; go: (key: T) => void; label?: string }) {
  const root = useKeepVisible(at);
  return <div className={k("tabs")} role="tablist" aria-label={label} ref={root}>{items.map(([key, name]) =>
    <button key={key} type="button" role="tab" aria-selected={key === at} className={key === at ? k("on") : undefined} onClick={() => go(key)}>{name}</button>)}</div>;
}
export type ChipItem<T extends string> = { id: T; t: ReactNode; n?: number | null; h?: number };
export function Chips<T extends string>({ items, at, go, label, c = "" }: { items: ChipItem<T>[]; at: T; go: (key: T) => void; label?: string; c?: string }) {
  const root = useKeepVisible(at);
  return <div className={k("chips", c)} role="group" aria-label={label} ref={root}>{items.map((item) =>
    <button key={item.id} type="button" className={k("chip", item.id === at && "on")} data-h={item.h} aria-pressed={item.id === at} onClick={() => go(item.id)}>{item.t}{item.n != null && <> <b className={k("num")}>{item.n}</b></>}</button>)}</div>;
}
/** Mantém a opção escolhida à vista quando a faixa rola para o lado. */
function useKeepVisible(at: string) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = root.current, on = strip?.querySelector<HTMLElement>(".vk-on");
    if (!strip || !on) return;
    const left = on.offsetLeft - strip.offsetLeft, right = left + on.offsetWidth;
    if (left < strip.scrollLeft + 16) strip.scrollTo({ left: Math.max(0, left - 16), behavior: "smooth" });
    else if (right > strip.scrollLeft + strip.clientWidth - 16) strip.scrollTo({ left: right - strip.clientWidth + 16, behavior: "smooth" });
  }, [at]);
  return root;
}
export function Tog({ t, s, on, go, disabled }: { t: ReactNode; s?: ReactNode; on: boolean; go: (value: boolean) => void; disabled?: boolean }) {
  return <button type="button" className={k("tog")} role="switch" aria-checked={on} disabled={disabled} onClick={() => { snd("toque"); buzz(6); go(!on); }}>
    <span className={k("g")}><b className={k("b")}>{t}</b>{s && <span className={k("mute sm")} style={{ display: "block" }}>{s}</span>}</span><i /></button>;
}
export function Opt({ on, go, children, disabled, label }: { on: boolean; go: () => void; children: ReactNode; disabled?: boolean; label?: string }) {
  return <button type="button" className={k("opt", on && "on")} role="radio" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => { buzz(6); go(); }}>{children}<span className={k("rd")} /></button>;
}
export const Head = ({ t, s, children }: { t: ReactNode; s?: ReactNode; children?: ReactNode }) =>
  <div className={k("pagehead row between")}><div className={k("g")}><h1>{t}</h1>{s && <p>{s}</p>}</div>{children}</div>;
export const Block = ({ t, link, children, id }: { t: ReactNode; link?: ReactNode; children: ReactNode; id?: string }) =>
  <section className={k("block")} id={id}><header><h2>{t}</h2>{link}</header>{children}</section>;
export const Empty = ({ i, t, s, children }: { i: AppIconName; t: ReactNode; s?: ReactNode; children?: ReactNode }) =>
  <div className={k("empty")}><div className={k("icn")}><AppIcon name={i} /></div><h3 style={{ color: "var(--ink)" }}>{t}</h3><p style={{ margin: "6px 0 16px" }}>{s}</p>{children}</div>;
export const Tag = ({ c = "", children, style }: { c?: string; children: ReactNode; style?: CSSProperties }) => <span className={k("tag", c)} style={style}>{children}</span>;
export const Note = ({ i = "info", c = "", children }: { i?: AppIconName; c?: string; children: ReactNode }) => <div className={k("note", c)}><AppIcon name={i} size={20} /><div>{children}</div></div>;

/** Linha de lista com ícone, dois textos e seta. */
export function Item({ i, ic = "", t, s, end, onClick, href, lead, disabled }: { i?: AppIconName; ic?: string; t: ReactNode; s?: ReactNode; end?: ReactNode; onClick?: () => void; href?: string; lead?: ReactNode; disabled?: boolean }) {
  const inner = <>{lead ?? (i && <Icn n={i} c={ic} />)}<span className={k("g")}><b className={k("b")}>{t}</b>{s != null && s !== "" && <span className={k("mute sm")}>{s}</span>}</span>{end === undefined ? <Ic n="next" s={18} c="mute" /> : end}</>;
  return href ? <a className={k("item")} href={href}>{inner}</a> : <button type="button" className={k("item")} onClick={onClick} disabled={disabled}>{inner}</button>;
}

/** Deslizar para confirmar: nada é enviado por um toque sem querer. */
export function Slide({ children, onDone, disabled, busy }: { children: string; onDone: () => void | Promise<void | boolean>; disabled?: boolean; busy?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const [sending, setSending] = useState(false), going = useRef(false);
  const locked = disabled || busy || sending;
  const reset = () => { const node = root.current; if (!node) return; node.classList.add("vk-back"); node.style.setProperty("--x", "0px"); node.style.setProperty("--p", "0"); };
  async function finish() {
    const node = root.current;
    if (!node || locked || going.current) return;
    going.current = true;
    node.style.setProperty("--x", `${node.clientWidth - 60}px`); node.style.setProperty("--p", "1");
    buzz(24); setSending(true);
    try {
      await new Promise((resolve) => window.setTimeout(resolve, 260));
      if (await onDone() === false) reset();
    } catch (error) { reset(); sayError(error); }
    finally { going.current = false; setSending(false); }
  }
  return <div ref={root} className={k("slide")} role="button" tabIndex={0} aria-disabled={locked || undefined} aria-busy={sending || undefined} aria-label={`${children}. Deslize ou pressione Enter`} style={locked && !sending ? { opacity: .4 } : undefined}
    onKeyDown={(event) => { if (event.key === "Enter" && event.target === event.currentTarget) { event.preventDefault(); void finish(); } }}>
    <div className={k("fillb")} />
    <div className={k("knob")} onPointerDown={(event) => {
      const node = root.current, knob = event.currentTarget;
      if (!node || locked) return;
      const max = node.clientWidth - 60, from = event.clientX;
      let moved = 0;
      node.classList.remove("vk-back"); knob.setPointerCapture(event.pointerId);
      knob.onpointermove = (move) => { moved = Math.max(0, Math.min(max, move.clientX - from)); node.style.setProperty("--x", `${moved}px`); node.style.setProperty("--p", String(moved / max)); };
      knob.onpointerup = knob.onpointercancel = () => { knob.onpointermove = knob.onpointerup = knob.onpointercancel = null; if (moved > max * .86) void finish(); else reset(); };
    }}><AppIcon name="right" size={24} /></div>
    <span className={k("txt")}>{children}</span>
  </div>;
}

/** Segurar para confirmar, para o que não tem volta. */
export function Hold({ children, onDone, c = "bad", i, disabled }: { children: ReactNode; onDone: () => void; c?: string; i?: AppIconName; disabled?: boolean }) {
  const frame = useRef(0);
  const stop = (node: HTMLElement) => { cancelAnimationFrame(frame.current); node.style.setProperty("--p", "0"); };
  return <button type="button" className={k("btn hold", c)} disabled={disabled} onContextMenu={(event) => event.preventDefault()}
    onKeyDown={(event) => { if (event.key === "Enter" && !event.repeat) { event.preventDefault(); onDone(); } }}
    onPointerUp={(event) => stop(event.currentTarget)} onPointerLeave={(event) => stop(event.currentTarget)} onPointerCancel={(event) => stop(event.currentTarget)}
    onPointerDown={(event) => {
      const node = event.currentTarget, start = performance.now();
      const run = (now: number) => {
        const progress = Math.min(1, (now - start) / 900);
        node.style.setProperty("--p", String(progress));
        if (progress >= 1) { stop(node); buzz(24); onDone(); } else frame.current = requestAnimationFrame(run);
      };
      frame.current = requestAnimationFrame(run);
    }}><span className={k("lbl")}>{i && <AppIcon name={i} size={20} />}{children}</span></button>;
}

type Side = { t: string; i: AppIconName; go: () => void; bad?: boolean; bg?: string; ink?: string };
const sideStyle = (side: Side | undefined, bad: string): CSSProperties | undefined => side?.bg ? { background: side.bg, color: side.ink } : side?.bad ? { background: bad } : undefined;
/** Linha que desliza: direita e esquerda são atalhos, nunca o único caminho. */
export function Swipe({ r, l, c = "", children }: { r?: Side; l?: Side; c?: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const swiped = useRef(0);
  return <div ref={root} className={k("sw", c)} onClickCapture={(event) => { if (performance.now() - swiped.current < 60) { event.preventDefault(); event.stopPropagation(); } }}>
    <div className={k("under")} aria-hidden="true">
      <span style={sideStyle(r, "var(--bad)")}>{r && <><AppIcon name={r.i} size={18} />{r.t}</>}</span>
      <span style={sideStyle(l, "#C2263F")}>{l && <>{l.t}<AppIcon name={l.i} size={18} /></>}</span></div>
    <div className={k("face")} onPointerDown={(event) => {
      const node = root.current;
      if (!node || (event.pointerType === "mouse" && event.button !== 0)) return;
      const fromX = event.clientX, fromY = event.clientY;
      let moved = 0, active = false;
      node.classList.remove("vk-back");
      const move = (next: PointerEvent) => {
        const dx = next.clientX - fromX, dy = next.clientY - fromY;
        if (!active) {
          if (Math.abs(dy) > 10) { end(); return; }
          if (Math.abs(dx) < 12) return;
          active = true; node.classList.add("vk-mv");
        }
        moved = Math.max(l ? -130 : 0, Math.min(r ? 130 : 0, dx * .85));
        node.style.setProperty("--x", `${moved}px`);
      };
      const end = () => {
        window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", end); window.removeEventListener("pointercancel", end);
        node.classList.add("vk-back"); node.style.setProperty("--x", "0px");
        if (!active) return;
        window.setTimeout(() => node.classList.remove("vk-mv"), 320);
        swiped.current = performance.now();
        if (Math.abs(moved) > 84) { buzz(14); const side = moved > 0 ? r : l; window.setTimeout(() => side?.go(), 140); }
      };
      window.addEventListener("pointermove", move); window.addEventListener("pointerup", end); window.addEventListener("pointercancel", end);
    }}>{children}</div>
  </div>;
}

/** Contador grande, para o polegar. */
export function Count({ value, set, min = 0, max = 999, label, unit }: { value: number; set: (value: number) => void; min?: number; max?: number; label: string; unit?: ReactNode }) {
  return <div className={k("cnt")} role="group" aria-label={label}>
    <button type="button" aria-label={`Diminuir ${label}`} disabled={value <= min} onClick={() => { buzz(6); set(Math.max(min, value - 1)); }}><AppIcon name="minus" size={24} /></button>
    <span><b key={value} className={k("bump")} aria-live="polite">{value}</b>{unit && <span className={k("mute sm")}>{unit}</span>}</span>
    <button type="button" aria-label={`Aumentar ${label}`} disabled={value >= max} onClick={() => { buzz(6); set(Math.min(max, value + 1)); }}><AppIcon name="plus" size={24} /></button>
  </div>;
}
/** Espera de carregamento com a forma da lista que vem. */
export const Wait = ({ label = "Carregando…", rows = 4 }: { label?: string; rows?: number }) => <div className={k("espera")} role="status" aria-label={label}>{Array.from({ length: rows }, (_, index) => <i key={index}><b /><span /></i>)}</div>;
