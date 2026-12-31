"use client";
import { useEffect, useRef, type MouseEvent, type PointerEvent } from "react";
import { buzz } from "./nav";

const TIME = 520;
/** Clicar e segurar (ou botão direito). O toque curto continua sendo o clique normal. */
export function useHold(run: () => void) {
  const state = useRef({ timer: 0, held: false, x: 0, y: 0, node: null as HTMLElement | null });
  const latest = useRef(run);
  useEffect(() => { latest.current = run; });
  useEffect(() => { const now = state.current; return () => window.clearTimeout(now.timer); }, []);
  const stop = () => { window.clearTimeout(state.current.timer); state.current.node?.classList.remove("vk-segura"); };
  const fire = () => { if (state.current.held) return; stop(); state.current.held = true; buzz(16); latest.current(); };
  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      stop(); state.current = { ...state.current, held: false, x: event.clientX, y: event.clientY, node: event.currentTarget };
      if (event.button) return;
      event.currentTarget.classList.add("vk-segura");
      state.current.timer = window.setTimeout(fire, TIME);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => { if (Math.hypot(event.clientX - state.current.x, event.clientY - state.current.y) > 9) stop(); },
    onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop,
    // No Android o próprio toque longo pede o menu do sistema; aqui ele vira o mesmo gesto.
    onContextMenu: (event: MouseEvent<HTMLElement>) => { event.preventDefault(); fire(); },
    onClickCapture: (event: MouseEvent<HTMLElement>) => { if (state.current.held && event.detail) { event.preventDefault(); event.stopPropagation(); } state.current.held = false; },
  };
}
