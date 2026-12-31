"use client";
import type { Saved } from "./navigation-sync";

/**
 * Cópia de navegação: o texto da semana de UMA comunidade, para a próxima
 * visita buscar só o que mudou. Mora separada dos arquivos que a pessoa guardou
 * (`vinkulo-private-media`) e da lista pessoal de Visitantes, e nunca aparece na
 * tela antes de o servidor confirmar o acesso.
 */
const DATABASE = "vinkulo-copia-navegacao", STORE = "comunidades", COOKIE = "vk_copia", LIFE_DAYS = 8;
export type NavigationCopy = { chave: string; usuario: number; comunidade: number; escopo: string; em: string; publicacoes: Saved<{ id: number }>; eventos: Saved<{ id: number }>; escalas: Saved<{ id: number }> };
const keyOf = (user: number, community: number) => `${user}:${community}`;
/** Só avisa a página para não mandar o mural de novo; não dá acesso a nada. */
const mark = (value: string) => { document.cookie = `${COOKIE}=${value}; path=/; SameSite=Lax; max-age=${value ? LIFE_DAYS * 86400 : 0}${location.protocol === "https:" ? "; Secure" : ""}`; };

async function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: "chave" }); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const database = await open();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE, mode), request = work(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request ? request.result : undefined);
      transaction.onabort = transaction.onerror = () => reject(transaction.error);
    });
  } finally { database.close(); }
}

export async function readCopy(user: number, community: number): Promise<NavigationCopy | null> {
  try {
    const copy = await run<NavigationCopy>("readonly", (store) => store.get(keyOf(user, community)));
    if (!copy || copy.usuario !== user || copy.comunidade !== community || Date.now() - Date.parse(copy.em) > LIFE_DAYS * 86_400_000) return null;
    return copy;
  } catch { return null; }
}
export async function saveCopy(copy: Omit<NavigationCopy, "chave">) {
  // Sem espaço ou em aba anônima, a visita segue e a próxima baixa a semana inteira.
  try { await run("readwrite", (store) => { store.put({ ...copy, chave: keyOf(copy.usuario, copy.comunidade) }); }); mark(`${copy.usuario}.${copy.comunidade}`); } catch { mark(""); }
}
/** Ao entrar numa comunidade, as cópias das outras e de outras contas saem deste navegador. */
export async function keepOnlyCopy(user: number, community: number) {
  try { await run("readwrite", (store) => { const request = store.getAllKeys(); request.onsuccess = () => { for (const key of request.result) if (key !== keyOf(user, community)) store.delete(key); }; }); } catch { /* Sem banco, não há cópia. */ }
}
/** Saiu da conta, trocou de comunidade ou perdeu o acesso: nenhuma cópia fica. */
export async function dropCopies() {
  mark("");
  try { await run("readwrite", (store) => { store.clear(); }); } catch { /* Sem banco, não há cópia. */ }
}
