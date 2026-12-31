"use client";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { readMenuPrefs, type MenuPrefs } from "../lib/menu-favorites";

const EVENT = "vinkulo:menu-prefs", memory = new Map<string, string>();
const read = (key: string) => { if (memory.has(key)) return memory.get(key)!; try { return window.localStorage.getItem(key); } catch { return null; } };
const subscribe = (change: () => void) => {
  const other = (event: StorageEvent) => { if (event.key) memory.delete(event.key); change(); };
  window.addEventListener(EVENT, change); window.addEventListener("storage", other);
  return () => { window.removeEventListener(EVENT, change); window.removeEventListener("storage", other); };
};
/** Favoritas e grupos do menu, por conta e comunidade, neste aparelho. */
export function useMenuPrefs(key: string) {
  const raw = useSyncExternalStore(subscribe, () => read(key), () => null);
  const prefs = useMemo(() => readMenuPrefs(raw), [raw]);
  const save = useCallback((next: MenuPrefs) => {
    const value = JSON.stringify({ ...readMenuPrefs(read(key)), ...next });
    memory.set(key, value);
    try { window.localStorage.setItem(key, value); } catch { /* Vale nesta visita. */ }
    window.dispatchEvent(new Event(EVENT));
  }, [key]);
  return [prefs, save] as const;
}
