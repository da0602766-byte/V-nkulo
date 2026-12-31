"use client";
import { useEffect, useState } from "react";
import { shareToWhatsAppApp } from "../../lib/androidNativeBridge";
import { saveMade, savedText } from "../../lib/device-files";
import { openArea } from "../../lib/open-area";
import { k } from "../k";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { Btn, Ic, Note } from "../ui";

/** QR Code desenhado no aparelho: o endereço não passa por serviço de fora. */
export function Qr({ value, size = 170, label }: { value: string; size?: number; label: string }) {
  const [image, setImage] = useState("");
  useEffect(() => {
    let active = true;
    void import("qrcode").then((qr) => qr.toDataURL(value, { width: size * 2, margin: 0, errorCorrectionLevel: "M", color: { dark: "#0E0B16", light: "#FFFFFF" } }))
      .then((url) => { if (active) setImage(url); }).catch(() => undefined);
    return () => { active = false; };
  }, [value, size]);
  return <div style={{ background: "#fff", borderRadius: 22, padding: 18, border: "1px solid var(--line)" }}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {image ? <img src={image} width={size} height={size} alt={label} style={{ display: "block" }} /> : <div style={{ width: size, height: size }} role="status" aria-label="Preparando QR Code" />}
  </div>;
}

/** O mesmo QR Code em tamanho de impressão. */
export async function qrImage(value: string): Promise<Blob> {
  const canvas = document.createElement("canvas");
  await (await import("qrcode")).toCanvas(canvas, value, { width: 1200, margin: 2, errorCorrectionLevel: "M" });
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Este aparelho não conseguiu montar a imagem.")), "image/png"));
}

export async function copyText(text: string, t = "Link copiado", s = "") {
  try { await navigator.clipboard.writeText(text); say({ i: "check", t, s }); return true; }
  catch { sayError("Não foi possível copiar. Selecione o endereço e copie manualmente."); return false; }
}

/** `note` explica quem consegue abrir. O texto enviado nunca leva conteúdo reservado. */
export default function ShareSheet({ t = "Compartilhar", url, message, note, onClose, canChat }: { t?: string; url: string; message: string; note: string; onClose: () => void; canChat: boolean }) {
  const [qr, setQr] = useState(false);
  const text = `${message}\n${url}`;
  async function more() {
    if (!navigator.share) { await copyText(url); onClose(); return; }
    try { await navigator.share({ title: t, text: message, url }); onClose(); }
    catch (error) { if ((error as Error).name !== "AbortError") sayError("O aparelho não abriu o compartilhamento. Use Copiar link."); }
  }
  function whatsApp() {
    if (!shareToWhatsAppApp(text)) window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
    onClose();
  }
  const options = [
    canChat && { i: "chat" as const, t: "Conversa", run: () => { void copyText(url, "Link copiado", "Cole na conversa que você escolher").then(() => { onClose(); openArea("mensagens"); }); } },
    { i: "phone" as const, t: "WhatsApp", run: whatsApp },
    { i: "share" as const, t: "Copiar link", run: () => { void copyText(url, "Pronto para compartilhar", "Link copiado").then(() => onClose()); } },
    { i: "qr" as const, t: "QR Code", run: () => setQr(true) },
  ].filter(Boolean) as { i: "chat" | "phone" | "share" | "qr"; t: string; run: () => void }[];
  if (qr) return <Sheet t="QR Code" onClose={onClose} onBack={() => setQr(false)} stepKey="qr">
    <div style={{ display: "grid", justifyItems: "center", gap: 16, textAlign: "center" }}><Qr value={url} label={`QR Code: ${t}`} /><p className={k("mute")} style={{ maxWidth: "32ch" }}>Aponte a câmera para abrir.</p><Btn c="s sml" i="dl" run={async () => { try { say({ i: "dl", ...savedText(await saveMade([await qrImage(url)], "qr-code-vinkulo.png", "image/png")) }); } catch (error) { if ((error as Error).name === "AbortError") return false; throw error; } }}>Salvar imagem</Btn></div></Sheet>;
  return <Sheet t={t} onClose={onClose}>
    <div className={k("grid4")}>{options.map((option) => <button key={option.t} type="button" className={k("gb")} onClick={option.run}><span className={k("icn")}><Ic n={option.i} s={25} /></span>{option.t}</button>)}</div>
    <div style={{ marginTop: 22 }}><Note i="lock">{note}</Note></div>
    <div style={{ marginTop: 14 }}><Btn c="s w" i="grid" onClick={() => void more()}>Outros aplicativos</Btn></div>
  </Sheet>;
}
