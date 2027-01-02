"use client";
import type { MouseEvent } from "react";
import { saveFrom, savedText } from "../../lib/device-files";
import { fileOf } from "../../lib/ministry-file-link";
import { say, sayError } from "../say";
import { LINK_NAMES, type LinkType } from "./model";

export const ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.jpg,.jpeg,.png,.webp,.mp3,.m4a", MAX_FILE = 20 * 1024 * 1024;
/** Envia um arquivo ao ministério e devolve o número dele. */
export async function sendFile(ministryId: number, file: File, quiet = false) {
  if (!file.size || file.size > MAX_FILE) throw new Error(file.size ? `“${file.name}” passa de 20 MB. Envie um arquivo menor.` : `“${file.name}” está vazio.`);
  const response = await fetch(`/api/pilot/ministerios/${ministryId}/documentos`, { method: "PUT", headers: { "Content-Type": "application/octet-stream", "X-Vinkulo-Name": encodeURIComponent(file.name), ...(quiet ? { "X-Vinkulo-Quiet": "1" } : {}) }, body: file });
  const data = await response.json().catch(() => null) as { id?: string; error?: string } | null;
  if (!response.ok || !data?.id) throw new Error(data?.error || "Não foi possível enviar o arquivo.");
  return data.id;
}
export const linkLabel = (link: { tipo: string; url: string }) => fileOf(link.url) || (/^https:\/\/music\.apple\.com\//.test(link.url) ? "Apple Music" : LINK_NAMES[link.tipo as LinkType] || "Link");
/** No aplicativo não há outra aba: o arquivo da equipe é baixado. */
export function openFile(event: MouseEvent, url: string) {
  const name = fileOf(url);
  if (!name || !window.VinkuloAndroid) return;
  event.preventDefault();
  const at = new URL(url);
  void saveFrom(at.pathname, name).then((how) => say({ i: "dl", ...savedText(how) })).catch((error) => { if ((error as Error).name !== "AbortError") sayError(error); });
}
