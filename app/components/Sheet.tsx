"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import AppIcon from "./AppIcon";
import "./sheet.css";

/**
 * Folha que sobe da base no celular, ao alcance do polegar, e vira janela no
 * computador. O conteúdo traz `.v-sheet-body` (rola) e `.v-sheet-foot` (fixo).
 */
export default function Sheet({ title, children, onClose, onBack, busy = false, step, steps, wide = false }: {
  title: string; children: ReactNode; onClose: () => void; onBack?: () => void;
  busy?: boolean; step?: number; steps?: number; wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = document.activeElement as HTMLElement | null;
    const root = document.documentElement;
    const overflow = root.style.overflow;
    dialog.showModal();
    root.style.overflow = "hidden";
    return () => {
      dialog.close();
      root.style.overflow = overflow;
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  if (typeof document === "undefined") return null;
  return createPortal(
    <dialog ref={ref} className={`v-sheet${wide ? " wide" : ""}`} aria-labelledby={titleId} aria-busy={busy}
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
      onPointerDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <div className="v-sheet-panel">
        <header className="v-sheet-head">
          {onBack && <button type="button" className="v-sheet-icon" disabled={busy} onClick={onBack} aria-label="Voltar"><AppIcon name="back" /></button>}
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="v-sheet-icon" disabled={busy} onClick={onClose} aria-label="Fechar"><AppIcon name="x" /></button>
          {steps && <span className="v-sheet-steps" role="img" aria-label={`Passo ${step} de ${steps}`}>
            {Array.from({ length: steps }, (_, index) => <i key={index} className={index < (step || 1) ? "on" : ""} />)}
          </span>}
        </header>
        {children}
      </div>
    </dialog>, document.body);
}
