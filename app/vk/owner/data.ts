"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { navigateDocument } from "../../lib/document-navigation";
import { ask, isAbort, isDenied } from "../api";
import type { PlanData, Row } from "./model";

const HOME = "/api/proprietario";
/**
 * Busca uma parte da plataforma e recarrega sem piscar o que já está na tela.
 * Com `every`, mantém em dia sozinha: para com a aba escondida ou sem internet, e espera o dobro depois de uma falha.
 */
export function useLoad<T>(read: (signal: AbortSignal) => Promise<T>, turn: string | number = "", every = 0) {
  const [state, setState] = useState<{ turn: string | number; data?: T; error?: string } | null>(null), latest = useRef(read), again = useRef<AbortController | null>(null);
  useEffect(() => { latest.current = read; });
  /** Quantas esperas até a próxima vez; zero quando foi interrompida ou o acesso acabou. */
  const load = useCallback(async () => {
    again.current?.abort();
    const controller = new AbortController(); again.current = controller;
    try {
      const data = await latest.current(controller.signal);
      if (controller.signal.aborted) return 0;
      setState({ turn, data }); return 1;
    } catch (error) {
      if (isAbort(error) || controller.signal.aborted) return 0;
      const denied = isDenied(error);
      setState((before) => ({ turn, data: before?.turn === turn && !denied ? before.data : undefined, error: (error as Error).message }));
      return denied ? 0 : 2;
    }
  }, [turn]);
  useEffect(() => {
    let timer = 0, gone = false;
    const awake = () => !every || (document.visibilityState === "visible" && navigator.onLine);
    const plan = (wait: number) => { window.clearTimeout(timer); timer = window.setTimeout(() => void run(), wait); };
    const run = async () => { if (!awake()) return; const times = await load(); if (every && times && !gone) plan(every * times); };
    const wake = () => { if (awake()) plan(0); else { window.clearTimeout(timer); again.current?.abort(); } };
    plan(0);
    if (every) { document.addEventListener("visibilitychange", wake); window.addEventListener("online", wake); window.addEventListener("offline", wake); }
    return () => { gone = true; window.clearTimeout(timer); again.current?.abort(); if (every) { document.removeEventListener("visibilitychange", wake); window.removeEventListener("online", wake); window.removeEventListener("offline", wake); } };
  }, [load, every]);
  const now = state?.turn === turn ? state : null;
  return { data: now?.data, error: now?.error || "", load };
}
const section = <T,>(name: string) => (signal: AbortSignal) => ask<T>(`${HOME}?section=${name}`, { signal, fallback: "Não foi possível abrir agora." });
export const readCommunities = section<{ communities: Row[] }>("communities");
export const readPeople = section<{ users: Row[]; owner: { id: number } }>("users");
export const readRequests = section<{ requests: Row[] }>("requests");
export const readFeedback = section<{ feedback: Row[] }>("feedback");
export const readAudit = section<{ audit: Row[]; auditRetention: { days: number; visibleLimit: number } }>("audit");
export const readPlans = (signal?: AbortSignal) => ask<PlanData>(`${HOME}/planos`, { signal, fallback: "Os planos não abriram agora." });
export const change = (body: Row) => ask<Row>(HOME, { method: "PATCH", body, fallback: "Não foi possível concluir." });
/** Entra no painel de uma comunidade com acesso de proprietário. */
export async function openCommunity(id: number, postId = 0) {
  await ask("/api/pilot/comunidade-ativa", { method: "POST", body: { comunidadeId: id }, fallback: "Não foi possível abrir a comunidade." });
  navigateDocument(`/painel?view=inicio${postId ? `#publicacao-${postId}` : ""}`);
}
