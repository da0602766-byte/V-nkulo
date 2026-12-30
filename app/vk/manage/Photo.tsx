"use client";
import { useRef, useState } from "react";
import SafeImage from "../../components/SafeImage";
import type { ImagePurpose } from "../../lib/client-image";
import { saveImageOutsidePlatform } from "../../lib/media-upload-client";
import { k } from "../k";
import { sayError } from "../say";
import { Ic } from "../ui";

/** Escolhe e envia uma foto. `pick` abre a galeria; `slot` precisa estar na tela. */
export function usePhoto(purpose: ImagePurpose, done: (url: string) => void | Promise<unknown>, resourceId?: number) {
  const input = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false);
  const send = async (file?: File) => {
    if (!file || busy) return;
    setBusy(true);
    try { await done((await saveImageOutsidePlatform(file, purpose, resourceId)).url); } catch (cause) { sayError(cause); } finally { setBusy(false); }
  };
  const slot = <input ref={input} type="file" accept="image/*" hidden aria-hidden="true" tabIndex={-1} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void send(file); }} />;
  return { busy, slot, pick: () => input.current?.click() };
}

/** Linha de lista com a foto atual, trocar e remover. */
export function PhotoRow({ t, s, url, purpose, resourceId, onChange }: { t: string; s: string; url: string; purpose: ImagePurpose; resourceId?: number; onChange: (url: string) => void | Promise<unknown> }) {
  const { busy, slot, pick } = usePhoto(purpose, onChange, resourceId);
  return <div className={k("item")}>{slot}<span className={k("icn foto")}>{url ? <SafeImage src={url} alt="" loading="lazy" /> : <Ic n="img" />}</span>
    <span className={k("g")}><b className={k("b")}>{t}</b><span className={k("mute sm")} role="status">{busy ? "Enviando a imagem" : s}</span></span>
    {url && !busy && <button type="button" className={k("link")} style={{ color: "var(--bad)" }} aria-label={`Remover: ${t}`} onClick={() => void onChange("")}>Remover</button>}
    <button type="button" className={k("link")} disabled={busy} aria-label={`${url ? "Trocar" : "Enviar"}: ${t}`} onClick={pick}>{url ? "Trocar" : "Enviar"}</button></div>;
}
