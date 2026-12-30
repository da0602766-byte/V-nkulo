"use client";
import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { motionAllowed } from "../lib/internal-motion";

/**
 * Navegação dentro do painel. O endereço é a fonte da verdade: cada tela aberta
 * tem um parâmetro, então recarregar, voltar e compartilhar o link funcionam.
 */
export type Direction = "push" | "pop" | "fade" | "none";
type Params = Record<string, string | number | null | undefined>;
type Transition = { ready: Promise<void>; finished: Promise<void> };

const listeners = new Set<() => void>();
const positions = new Map<string, number>();
let installed = false;

const depth = () => Number((window.history.state as { vkn?: number } | null)?.vkn || 0);
let current = 0;
let address = "";
const emit = () => listeners.forEach((listener) => listener());
const place = () => window.location.pathname + window.location.search;

/** Troca de tela com a transição da direção pedida; sem suporte, troca direto. */
export function swap(direction: Direction, update: () => void) {
  const root = document.documentElement;
  root.dataset.dir = direction;
  const run = () => { flushSync(update); };
  const start = (document as Document & { startViewTransition?: (update: () => void) => Transition }).startViewTransition;
  if (direction === "none" || !start || !motionAllowed()) { run(); return; }
  try {
    const transition = start.call(document, run);
    transition.ready.catch(() => {});
    transition.finished.catch(() => {});
  } catch { run(); }
}

function install() {
  if (installed) return;
  installed = true;
  current = depth();
  address = place();
  window.addEventListener("popstate", (event) => {
    const next = depth();
    const direction: Direction = next < current ? "pop" : next > current ? "push" : "fade";
    positions.set(address, window.scrollY);
    current = next;
    address = place();
    const position = positions.get(address) || 0;
    // O gesto de voltar do próprio aparelho já anima a troca.
    const native = (event as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition;
    swap(native ? "none" : direction, () => { emit(); window.scrollTo({ top: position, behavior: "instant" }); });
  });
}

export function onNavigate(listener: () => void) {
  install();
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Abre uma tela: escreve os parâmetros no endereço e avisa quem está lendo. */
export function visit(params: Params, direction: Direction = "push", replace = false) {
  install();
  positions.set(address, window.scrollY);
  swap(direction, () => {
    const url = new URL(window.location.href);
    for (const [name, value] of Object.entries(params)) {
      if (value === null || value === undefined || value === "") url.searchParams.delete(name);
      else url.searchParams.set(name, String(value));
    }
    url.hash = "";
    if (!replace) current += 1;
    window.history[replace ? "replaceState" : "pushState"]({ ...window.history.state, vkn: current }, "", url);
    address = place();
    emit();
    if (direction !== "none") window.scrollTo({ top: 0, behavior: "instant" });
  });
}

/** Volta para a tela anterior; quem chegou por um link direto cai na lista. */
export function leave(fallback: Params) {
  install();
  if (depth() > 0) window.history.back();
  else visit(fallback, "pop", true);
}

/** Lê um parâmetro do endereço e acompanha as trocas de tela. */
export function useParam(name: string) {
  return useSyncExternalStore(onNavigate, () => new URL(window.location.href).searchParams.get(name), () => null);
}

const WIDE = "(min-width:960px)";
export function useWide() {
  return useSyncExternalStore((change) => {
    const media = window.matchMedia(WIDE);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, () => window.matchMedia(WIDE).matches, () => false);
}

export function buzz(pattern: number | number[]) {
  try {
    if (motionAllowed() && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(pattern);
  } catch { /* A vibração é só um reforço. */ }
}
