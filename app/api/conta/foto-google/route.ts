import { getD1 } from "../../../../db";
import { googlePhoto } from "../../../lib/google-photo";
import { getSessionUser } from "../../../lib/local-auth";

const MAX = 1024 * 1024;
const TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const missing = (status = 404) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

/** Lê até o limite, sem confiar no tamanho que o outro lado declara. */
async function bounded(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader(), parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX) { await reader.cancel(); return null; }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) { all.set(part, at); at += part.byteLength; }
  return all;
}

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user?.ativo) return missing(401);
  const url = googlePhoto(new URL(request.url).searchParams.get("u"));
  if (!url) return missing(400);
  // Só fotos que alguém daqui usa: a rota não serve para buscar outras imagens.
  const used = await getD1().prepare("SELECT 1 AS ok FROM usuarios WHERE foto_perfil = ? AND ativo = 1 LIMIT 1").bind(url.href).first();
  if (!used) return missing();
  try {
    const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(8000), headers: { Accept: "image/*" } });
    const type = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!response.ok || !response.body || !TYPES.has(type)) return missing();
    const bytes = await bounded(response.body);
    if (!bytes?.byteLength) return missing();
    return new Response(bytes, { headers: { "Content-Type": type, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return missing(502);
  }
}
