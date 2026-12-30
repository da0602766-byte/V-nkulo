"use client";
import { useSyncExternalStore } from "react";
// Sinais de cuidado: convites para orar ou pedir visita. Um por dia, e a pessoa
// desliga quando quiser. Tudo fica neste aparelho.
const ON = "vinkulo:sinais", SEEN = "vinkulo:sinais-vistos", EVENT = "vinkulo:sinais";
const today = () => new Date().toLocaleDateString("en-CA");
const read = (key: string) => { try { return window.localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string) => { try { window.localStorage.setItem(key, value); } catch { /* Vale nesta visita. */ } window.dispatchEvent(new Event(EVENT)); };
const subscribe = (change: () => void) => { window.addEventListener(EVENT, change); return () => window.removeEventListener(EVENT, change); };
export const setSignals = (on: boolean) => write(ON, on ? "1" : "0");
export const markSignalsSeen = () => { if (read(SEEN) !== today()) write(SEEN, today()); };
export const useSignalsOn = () => useSyncExternalStore(subscribe, () => read(ON) !== "0", () => true);
/** Há convite que a pessoa ainda não viu hoje. */
export const useNewSignal = () => useSyncExternalStore(subscribe, () => read(ON) !== "0" && read(SEEN) !== today(), () => false);
