"use client";

import { useEffect, useId, useRef } from "react";
import FileSaveActions from "../FileSaveActions";
import FeedIcon from "./FeedIcon";
import "./feed-image-actions.css";

export default function FeedImageActions({ source, open, triggerId, canEnlarge, onView, onClose }: {
  source: string;
  open: boolean;
  triggerId: string;
  canEnlarge: boolean;
  onView: () => void;
  onClose: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!open) return;
    const panel = dialog.current;
    if (!panel) return;
    const overflow = document.body.style.overflow;
    panel.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      panel.close();
      document.body.style.overflow = overflow;
    };
  }, [open]);

  function close() {
    dialog.current?.close();
    onClose();
    document.getElementById(triggerId)?.focus({ preventScroll: true });
  }

  return open && (
    <dialog ref={dialog} className="feed-image-options-dialog"
      aria-labelledby={`${id}-title`} onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="feed-image-options-content">
        <header>
          <div><h2 id={`${id}-title`}>Opções da imagem</h2><p>Escolha o que deseja fazer</p></div>
          <button type="button" className="feed-image-options-close" onClick={close} aria-label="Fechar opções da imagem"><FeedIcon name="close" /></button>
        </header>
        <FileSaveActions source={source} name="imagem-da-publicacao" imageToolbar inlineFeedback leadingAction={
          <button type="button" autoFocus onClick={() => { close(); onView(); }}>
            <FeedIcon name={canEnlarge ? "expand" : "image"} /><span>{canEnlarge ? "Ampliar" : "Visualizar imagem"}</span>
          </button>
        } />
      </div>
    </dialog>
  );
}
