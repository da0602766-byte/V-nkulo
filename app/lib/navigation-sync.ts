/**
 * Regras da sincronização leve, iguais no servidor e no navegador. O navegador
 * conta o que já tem (número e versão); o servidor devolve a lista atual e só o
 * conteúdo que mudou. O que não está na lista deixou de existir para a pessoa.
 */
export const WEEK_DAYS = 7, WEEK_POSTS = 40, LATEST_ALWAYS = 3, KNOWN_LIMIT = 200;
export type Known = [id: number, version: string][];
export type Changes<T> = { ordem: number[]; itens: { v: string; item: T }[]; removidos: number[] };
export type Saved<T> = Record<string, { v: string; item: T }>;

/** Impressão curta do conteúdo que a pessoa vê: qualquer mudança, até de contagem, troca a versão. */
export function versionOf(value: unknown) {
  const text = JSON.stringify(value);
  let left = 0xdeadbeef, right = 0x41c6ce57;
  for (let index = 0; index < text.length; index++) { const code = text.charCodeAt(index); left = Math.imul(left ^ code, 2654435761); right = Math.imul(right ^ code, 1597334677); }
  left = Math.imul(left ^ (left >>> 16), 2246822507) ^ Math.imul(right ^ (right >>> 13), 3266489909);
  right = Math.imul(right ^ (right >>> 16), 2246822507) ^ Math.imul(left ^ (left >>> 13), 3266489909);
  return (4294967296 * (2097151 & right) + (left >>> 0)).toString(36);
}
export function parseKnown(value: unknown): Known {
  if (!Array.isArray(value)) return [];
  return value.slice(0, KNOWN_LIMIT).filter((item): item is [number, string] => Array.isArray(item) && Number.isSafeInteger(item[0]) && item[0] > 0 && typeof item[1] === "string" && item[1].length <= 16);
}
export function changesSince<T extends { id: number }>(items: T[], known: Known): Changes<T> {
  const before = new Map(known), now = new Set(items.map((item) => item.id));
  return { ordem: items.map((item) => item.id), itens: items.map((item) => ({ v: versionOf(item), item })).filter(({ v, item }) => before.get(item.id) !== v), removidos: known.map(([id]) => id).filter((id) => !now.has(id)) };
}
/** Junta o que chegou com o que já existia. `null` pede uma carga completa. */
export function applyChanges<T extends { id: number }>(changes: Changes<T>, saved: Saved<T>): Saved<T> | null {
  const fresh = new Map(changes.itens.map((entry) => [entry.item.id, entry])), next: Saved<T> = {};
  for (const id of changes.ordem) { const entry = fresh.get(id) || saved[id]; if (!entry) return null; next[id] = entry; }
  return next;
}
export const knownOf = (saved: Saved<{ id: number }>): Known => Object.entries(saved).map(([id, entry]) => [Number(id), entry.v]);
export const inOrder = <T extends { id: number }>(ordem: number[], saved: Saved<T>) => ordem.flatMap((id) => (saved[id] ? [saved[id].item] : []));

/** Os últimos sete dias, com pelo menos as três mais recentes para o mural não abrir vazio. */
export function weekOf<T extends { criado_em: string }>(rows: T[], now = Date.now()) {
  const from = new Date(now - WEEK_DAYS * 86_400_000).toISOString().slice(0, 19).replace("T", " ");
  const items = rows.filter((row, index) => index < LATEST_ALWAYS || row.criado_em.replace("T", " ") >= from).slice(0, WEEK_POSTS);
  return { items, hasMore: rows.length > items.length };
}
