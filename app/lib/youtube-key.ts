import { getD1 } from "../../db";
import { getRuntimeEnv } from "../../db/runtime-env";

/**
 * Chave da busca do YouTube, colada pelo proprietário. Fica cifrada no banco e
 * nunca volta para a tela: só o servidor abre, na hora de perguntar ao Google.
 */
const ROW = "youtube_busca", encoder = new TextEncoder(), decoder = new TextDecoder();
type Saved = { iv: string; texto: string; conferida: string };
const pack = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unpack = (value: string) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
export const validYouTubeKey = (value: unknown): value is string => typeof value === "string" && /^AIza[\w-]{35}$/.test(value);

async function vault() {
  const secret = getRuntimeEnv().AUTH_SECRET;
  if (!secret) throw new Error("Proteção do servidor indisponível.");
  return crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", encoder.encode(`vinkulo:youtube:v1:${secret}`)), "AES-GCM", false, ["encrypt", "decrypt"]);
}
const row = async (): Promise<Saved | null> => {
  const found = await getD1().prepare("SELECT valor FROM configuracoes WHERE chave=?").bind(ROW).first<{ valor: string }>();
  try { return found ? JSON.parse(found.valor) as Saved : null; } catch { return null; }
};
export async function readYouTubeKey() {
  const saved = await row();
  if (!saved) return "";
  try { return decoder.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unpack(saved.iv), additionalData: encoder.encode(ROW) }, await vault(), unpack(saved.texto))); }
  catch { return ""; }
}
/** O que a tela pode saber: se existe e quando foi conferida. */
export async function youTubeKeyStatus() { const saved = await row(); return { configured: Boolean(saved), checkedAt: saved?.conferida || null }; }
export async function saveYouTubeKey(key: string, userId: number) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const texto = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: encoder.encode(ROW) }, await vault(), encoder.encode(key)));
  const value: Saved = { iv: pack(iv), texto: pack(texto), conferida: new Date().toISOString() };
  await getD1().prepare("INSERT INTO configuracoes(chave,valor,atualizado_por,atualizado_em) VALUES(?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor,atualizado_por=excluded.atualizado_por,atualizado_em=CURRENT_TIMESTAMP").bind(ROW, JSON.stringify(value), String(userId)).run();
}
export const removeYouTubeKey = async () => { await getD1().prepare("DELETE FROM configuracoes WHERE chave=?").bind(ROW).run(); };
