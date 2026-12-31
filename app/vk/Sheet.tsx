"use client";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import AppIcon from "../components/AppIcon";
import { motionAllowed } from "../lib/internal-motion";
import { k } from "./k";
import { vkLayer } from "./layer";
import { buzz } from "./nav";

type Closer = { close: () => void };
const open: Closer[] = [];
let overflow = "";
export const sheetsOpen = () => open.length;
export const closeSheets = () => [...open].reverse().forEach((sheet) => sheet.close());

/** O que toda camada aberta faz: prende o foco, fecha com Esc e devolve a página como estava. */
export function useOverlay(root: RefObject<HTMLDivElement | null>, panel: RefObject<HTMLDivElement | null>, options: { onClose: () => void; busy?: boolean; /** Sai sem animar. */ quiet?: () => boolean; /** Para onde o foco volta. */ back?: () => HTMLElement | null }) {
  const latest = useRef(options);
  useEffect(() => { latest.current = options; });
  // Abre: trava a página, leva o foco e devolve tudo ao fechar. A saída anima
  // uma cópia, então quem usa a folha só precisa parar de desenhá-la.
  useLayoutEffect(() => {
    const node = root.current, sheet = panel.current;
    if (!node || !sheet) return;
    const previous = document.activeElement as HTMLElement | null;
    const me: Closer = { close: () => { if (!latest.current.busy) latest.current.onClose(); } };
    if (!open.length) { overflow = document.body.style.overflow; document.body.style.overflow = "hidden"; }
    open.push(me);
    sheet.focus({ preventScroll: true });
    buzz(6);
    const onKey = (event: KeyboardEvent) => {
      if (open[open.length - 1] !== me) return;
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); me.close(); return; }
      if (event.key !== "Tab") return;
      const items = [...sheet.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),textarea,select,a[href],[tabindex="0"]')].filter((item) => item.getClientRects().length);
      if (!items.length) return;
      const [head, tail] = [items[0], items[items.length - 1]];
      if (event.shiftKey && (document.activeElement === head || document.activeElement === sheet)) { event.preventDefault(); tail.focus(); }
      else if (!event.shiftKey && document.activeElement === tail) { event.preventDefault(); head.focus(); }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      open.splice(open.indexOf(me), 1);
      if (!open.length) document.body.style.overflow = overflow;
      if (motionAllowed() && !latest.current.quiet?.()) {
        const ghost = node.cloneNode(true) as HTMLElement;
        ghost.setAttribute("aria-hidden", "true"); ghost.inert = true;
        ghost.querySelectorAll("video,iframe").forEach((media) => media.remove());
        ghost.querySelectorAll(".vk-scrim,.vk-sheet,.vk-vw,.vk-ola").forEach((part) => part.classList.add("vk-bye"));
        vkLayer()?.append(ghost);
        window.setTimeout(() => ghost.remove(), 250);
      }
      const back = latest.current.back?.();
      if (back) { back.focus({ preventScroll: true }); back.scrollIntoView({ block: "nearest" }); }
      else if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [root, panel]);
}

/**
 * Folha que sobe da base ao alcance do polegar e vira painel lateral no
 * computador. `foot` fica fixo; `step` anima a troca de etapa na direção certa.
 */
export default function Sheet({ t, children, foot, onClose, onBack, step, steps, stepKey, x, full = false, pop = false, mid = false, busy = false, label }: {
  t: ReactNode; children: ReactNode; foot?: ReactNode; onClose: () => void; onBack?: () => void;
  step?: number; steps?: number; stepKey?: string | number; x?: ReactNode; full?: boolean; pop?: boolean; /** Pergunta curta: no computador abre no meio da tela. */ mid?: boolean; busy?: boolean; label?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const latest = useRef({ onClose, onBack, busy });
  useEffect(() => { latest.current = { onClose, onBack, busy }; });

  const order = step ?? 0;
  const [seen, setSeen] = useState({ order, key: stepKey ?? step, direction: "" });
  if (seen.key !== (stepKey ?? step)) setSeen({ order, key: stepKey ?? step, direction: order < seen.order ? "sb" : "sf" });
  useEffect(() => { body.current?.scrollTo({ top: 0 }); }, [stepKey, step]);

  useOverlay(root, panel, { onClose, busy });

  // Puxar a alça para baixo fecha a folha.
  function drag(event: ReactPointerEvent<HTMLDivElement>) {
    const sheet = panel.current, grab = event.currentTarget, from = event.clientY;
    if (!sheet || window.matchMedia("(min-width:960px)").matches || latest.current.busy) return;
    let moved = 0;
    sheet.classList.remove("vk-back");
    grab.setPointerCapture(event.pointerId);
    grab.onpointermove = (move) => { moved = Math.max(0, move.clientY - from); sheet.style.animation = "none"; sheet.style.setProperty("--y", `${moved}px`); };
    grab.onpointerup = grab.onpointercancel = () => {
      grab.onpointermove = grab.onpointerup = grab.onpointercancel = null;
      if (moved > 110) { sheet.style.animation = ""; latest.current.onClose(); }
      else { sheet.classList.add("vk-back"); sheet.style.setProperty("--y", "0px"); }
    };
  }

  const layer = vkLayer();
  if (!layer) return null;
  return createPortal(<div ref={root}>
    <div className={k("scrim", pop && "pop")} onClick={() => { if (!busy) onClose(); }} />
    <div ref={panel} className={k("sheet", full && "full", pop && "pop", mid && "mid")} role="dialog" aria-modal="true" aria-busy={busy || undefined} aria-label={label || (typeof t === "string" ? t : undefined)} tabIndex={-1}>
      <div className={k("grab")} aria-hidden="true" onPointerDown={drag} />
      <header>
        {onBack && <button type="button" className={k("ib")} style={{ marginLeft: -12 }} disabled={busy} onClick={onBack} aria-label="Etapa anterior"><AppIcon name="back" /></button>}
        <h2>{t}</h2>{x}
        <button type="button" className={k("ib fill")} disabled={busy} onClick={onClose} aria-label="Fechar"><AppIcon name="x" size={20} /></button>
      </header>
      {steps ? <div className={k("steps")} role="progressbar" aria-label={`Etapa ${step} de ${steps}`} aria-valuemin={1} aria-valuemax={steps} aria-valuenow={step}>
        {Array.from({ length: steps }, (_, index) => <i key={index} className={index < (step || 1) ? k("on") : undefined} />)}
      </div> : null}
      <div className={k("body")} ref={body}><div key={String(stepKey ?? step ?? "")} className={seen.direction ? k(seen.direction) : undefined}>{children}</div></div>
      {foot && <div className={k("foot")}>{foot}</div>}
    </div>
  </div>, layer);
}
