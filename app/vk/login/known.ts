/** O que o aparelho lembra, só quando a pessoa pede: primeiro nome e comunidade. Nunca o CPF nem a senha. */
export type Known = { nome: string; igreja: string; logo: string };
const KEY = "vinkulo:entrada", SEEN = "vinkulo:porta-vista", CHANGE = "vinkulo:entrada-mudou";
const text = (value: unknown, size: number) => typeof value === "string" ? value.trim().slice(0, size) : "";

export function parseKnown(raw: string | null): Known | null {
  try {
    const saved = JSON.parse(raw || "null") as Record<string, unknown> | null, nome = text(saved?.nome, 40), logo = text(saved?.logo, 300);
    return nome ? { nome, igreja: text(saved?.igreja, 120), logo: /^\/(?!\/)[^\\]*$/.test(logo) ? logo : "" } : null;
  } catch { return null; }
}
export const knownRaw = () => { try { return window.localStorage.getItem(KEY); } catch { return null; } };
export function saveKnown(value: Known | null) {
  try {
    if (value) window.localStorage.setItem(KEY, JSON.stringify({ nome: text(value.nome, 40), igreja: text(value.igreja, 120), logo: text(value.logo, 300) }));
    else window.localStorage.removeItem(KEY);
  } catch { /* Sem armazenamento, a entrada continua igual. */ }
  window.dispatchEvent(new Event(CHANGE));
}
export function watchKnown(run: () => void) {
  window.addEventListener(CHANGE, run); window.addEventListener("storage", run);
  return () => { window.removeEventListener(CHANGE, run); window.removeEventListener("storage", run); };
}
/** Peso do desenho que este aparelho aguenta: 0 normal, 1 leve, 2 parado. Fica lembrado para não travar de novo. */
const WEIGHT = "vinkulo:fios";
export const threadsWeight = () => { try { return Math.min(2, Math.max(0, Number(window.localStorage.getItem(WEIGHT)) || 0)); } catch { return 0; } };
export const saveThreadsWeight = (value: number) => { try { window.localStorage.setItem(WEIGHT, String(value)); } catch { /* Mede de novo na próxima vez. */ } };
/** A abertura completa aparece uma vez por aparelho; depois a passagem é curta. */
export const doorSeen = () => { try { return window.localStorage.getItem(SEEN) === "1"; } catch { return true; } };
export const markDoorSeen = () => { try { window.localStorage.setItem(SEEN, "1"); } catch { /* A próxima também será curta. */ } };
