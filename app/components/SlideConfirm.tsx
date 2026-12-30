"use client";
import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import AppIcon from "./AppIcon";

/**
 * Deslizar para confirmar: evita o toque sem querer em ações que chegam a muita
 * gente. Teclado e leitor de tela confirmam com Enter ou Espaço, sem o gesto.
 */
export default function SlideConfirm({ label, busyLabel, busy = false, onConfirm }: {
  label: string; busyLabel: string; busy?: boolean; onConfirm: () => void;
}) {
  const track = useRef<HTMLButtonElement>(null);
  const start = useRef<number | null>(null);
  const moved = useRef(false);
  const [progress, setProgress] = useState(0);
  const [hint, setHint] = useState(false);
  const [dragging, setDragging] = useState(false);
  const travel = () => Math.max(1, (track.current?.clientWidth || 300) - 60);
  function move(event: PointerEvent) {
    if (start.current === null) return;
    const next = Math.max(0, Math.min(1, (event.clientX - start.current) / travel()));
    if (next > 0.03) moved.current = true;
    setProgress(next);
  }
  function release() {
    if (start.current === null) return;
    start.current = null;
    setDragging(false);
    if (progress > 0.86) { setProgress(1); onConfirm(); return; }
    setProgress(0);
    if (!moved.current) { setHint(true); window.setTimeout(() => setHint(false), 700); }
  }
  const shown = busy ? 1 : progress;
  return <button ref={track} type="button" className={`v-slide${dragging ? "" : " back"}${hint ? " hint" : ""}`} disabled={busy} aria-busy={busy}
    style={{ "--p": shown } as CSSProperties}
    onPointerDown={(event) => { if (busy || event.button !== 0) return; start.current = event.clientX; moved.current = false; setDragging(true); event.currentTarget.setPointerCapture(event.pointerId); }}
    onPointerMove={move} onPointerUp={release} onPointerCancel={() => { start.current = null; setDragging(false); setProgress(0); }}
    onClick={(event) => { if (event.detail === 0 && !busy) onConfirm(); }}>
    <span className="v-slide-fill" aria-hidden="true" />
    <span className="v-slide-knob" aria-hidden="true"><AppIcon name={shown === 1 ? "check" : "right"} size={24} /></span>
    <span className="v-slide-text">{busy ? busyLabel : label}</span>
  </button>;
}
