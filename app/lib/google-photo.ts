/**
 * Foto que veio da Conta Google. O navegador só carrega imagens do próprio
 * Vínkulo, então ela passa por `/api/conta/foto-google`: quem vê a comunidade
 * não precisa se conectar ao Google, e o endereço aceito é um só.
 */
const HOST = /^lh[3-6]\.googleusercontent\.com$/;
const PATH = /^\/a-?\/[A-Za-z0-9_-]{8,220}(=[A-Za-z0-9-]{1,40})?$/;

/** Devolve o endereço original se for mesmo uma foto de perfil do Google. */
export function googlePhoto(value: unknown): URL | null {
  if (typeof value !== "string" || value.length > 400 || !value.startsWith("https://lh")) return null;
  let url: URL;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== "https:" || url.port || url.username || url.password || url.search || url.hash) return null;
  return HOST.test(url.hostname) && PATH.test(url.pathname) ? url : null;
}

/** Endereço que as telas usam no lugar do original. */
export function localPhoto(value: string): string {
  const url = googlePhoto(value);
  return url ? `/api/conta/foto-google?u=${encodeURIComponent(url.href)}` : value;
}
