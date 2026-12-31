/**
 * Entrega de um arquivo montado na tela (QR Code, planilha) ao app Android já
 * instalado, que só baixa de um endereço do Vínkulo. O arquivo fica na memória
 * do servidor por até dois minutos, só para quem enviou, e nunca vai para disco,
 * banco ou histórico.
 */
export const HANDOFF_MS = 120_000, HANDOFF_BYTES = 20 * 1024 * 1024;
const TOTAL = 80 * 1024 * 1024, EACH = 3;
type Parcel = { user: number; name: string; type: string; bytes: ArrayBuffer; until: number };
const parcels = new Map<string, Parcel>();
const sweep = (now: number) => { for (const [token, item] of parcels) if (item.until <= now) parcels.delete(token); };

/** Só tipos que ninguém consegue abrir como página ou programa saem com o próprio nome. */
const TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf", "text/csv", "application/json", "text/plain",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.openxmlformats-officedocument.presentationml.presentation"]);
export const handoffType = (value: string) => { const type = value.split(";")[0].trim().toLowerCase(); return TYPES.has(type) ? type : "application/octet-stream"; };
/** O Android antigo só entende nome simples, sem acento, no fim do cabeçalho. */
export const plainFileName = (value: string) => (value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._ -]+/g, "-").replace(/\s+/g, "-").replace(/^[.-]+/, "").slice(-120)) || "arquivo";

export function putParcel(user: number, name: string, type: string, bytes: ArrayBuffer, now = Date.now()) {
  sweep(now);
  const mine = [...parcels].filter(([, item]) => item.user === user);
  // O mais antigo da própria pessoa dá lugar ao novo; o de outra pessoa, nunca.
  for (const [token] of mine.slice(0, Math.max(0, mine.length - EACH + 1))) parcels.delete(token);
  if ([...parcels.values()].reduce((sum, item) => sum + item.bytes.byteLength, 0) + bytes.byteLength > TOTAL) return null;
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (value) => value.toString(16).padStart(2, "0")).join("");
  parcels.set(token, { user, name: plainFileName(name), type: handoffType(type), bytes, until: now + HANDOFF_MS });
  const timer = setTimeout(() => parcels.delete(token), HANDOFF_MS) as unknown as { unref?: () => void };
  timer.unref?.();
  return token;
}
export function readParcel(user: number, token: string, now = Date.now()) {
  sweep(now);
  const item = parcels.get(token);
  return item && item.user === user ? item : null;
}
