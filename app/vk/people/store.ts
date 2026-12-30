"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ask, isAbort } from "../api";
import { deleteLater } from "../later";
import type { People, Person } from "./model";

export type Filter = "todos" | "h0" | "h1" | "h2" | "h3" | "h4" | "h5" | "membros" | "oficiais" | "com-escala" | "sem-ministerio" | "sem-titulo";
export type Among = "todos" | "membros" | "oficiais";
const NONE: People = { me: null, people: [], canViewPeople: false, canManage: false };

function address(filter: Filter, among: Among, term: string, cursor?: string | null) {
  const query = new URLSearchParams({ aba: filter === "membros" || filter === "oficiais" ? filter : among, limite: "50" });
  if (/^h\d$/.test(filter)) query.set("nivel", filter.slice(1));
  if (["com-escala", "sem-ministerio", "sem-titulo"].includes(filter)) query.set("vinculo", filter);
  if (term.trim()) query.set("busca", term.trim());
  if (cursor) query.set("cursor", cursor);
  return `/api/pilot/pessoas?${query}`;
}

export function usePeople() {
  const [data, setData] = useState<People>(NONE);
  const [filter, pick] = useState<Filter>("todos");
  const [among, setAmong] = useState<Among>("todos");
  const [term, setTerm] = useState("");
  const [shown, setShown] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ key: string; text: string; more: boolean } | null>(null);
  const [gone, setGone] = useState<number[]>([]);
  const [turn, setTurn] = useState(0);
  const key = JSON.stringify([filter, among, term.trim()]);
  const loading = useRef<AbortController | null>(null);
  const setFilter = useCallback((next: Filter) => { pick(next); setAmong("todos"); }, []);

  // A busca roda no servidor: espera a digitação parar antes de recomeçar.
  useEffect(() => {
    const controller = new AbortController();
    loading.current?.abort(); loading.current = controller;
    const timer = window.setTimeout(async () => {
      try {
        const result = await ask<People>(address(filter, among, term), { signal: controller.signal, fallback: "Não foi possível carregar as pessoas." });
        if (controller.signal.aborted) return;
        if (!Array.isArray(result.people)) throw new Error("Não foi possível ler a lista de pessoas.");
        setData(result); setShown(key); setFailure(null);
      } catch (error) { if (!isAbort(error) && !controller.signal.aborted) setFailure({ key, text: (error as Error).message, more: false }); }
      finally { if (loading.current === controller) loading.current = null; }
    }, term ? 300 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); if (loading.current === controller) loading.current = null; };
  }, [filter, among, term, key, turn]);

  const latest = useRef({ data, shown, key });
  useEffect(() => { latest.current = { data, shown, key }; });
  /** Próximo lote. Devolve a lista já com ele, para quem precisa continuar daí. */
  const more = useCallback(async (): Promise<People | null> => {
    const { data: now, shown: ready, key: current } = latest.current;
    if (!now.nextCursor || loading.current || ready !== current) return null;
    const controller = new AbortController();
    loading.current = controller;
    try {
      const result = await ask<People>(address(filter, among, term, now.nextCursor), { signal: controller.signal, fallback: "Não foi possível carregar mais pessoas." });
      if (controller.signal.aborted) return null;
      const next = { ...result, people: [...new Map([...now.people, ...result.people].map((person) => [person.membership_id, person])).values()] };
      latest.current = { ...latest.current, data: next };
      setData(next); setFailure(null);
      return next;
    } catch (error) { if (!isAbort(error) && !controller.signal.aborted) setFailure({ key: current, text: (error as Error).message, more: true }); return null; }
    finally { if (loading.current === controller) loading.current = null; }
  }, [filter, among, term]);

  const one = useCallback(async (id: number) => {
    const result = await ask<People>(`/api/pilot/pessoas?aba=todos&pessoa=${id}`, { fallback: "Não foi possível abrir esta ficha." });
    const person = result.people[0] || null;
    setData((current) => ({ ...current, counts: result.counts, hierarchy: result.hierarchy, people: person ? current.people.map((item) => item.membership_id === id ? person : item) : current.people }));
    return person;
  }, []);
  /** Some da lista na hora; só vai ao servidor quando o tempo de desfazer acaba. */
  const removeLater = useCallback((person: Person) => {
    const id = person.membership_id, back = () => setGone((items) => items.filter((item) => item !== id));
    setGone((items) => [...items, id]);
    const cancel = deleteLater("/api/pilot/pessoas", { membershipId: id, action: "REMOVE_COMMUNITY" }, { done: () => setTurn((value) => value + 1), failed: back });
    return () => { cancel(); back(); };
  }, []);
  const people = useMemo(() => data.people.filter((person) => !gone.includes(person.membership_id)), [data.people, gone]);
  const fresh = shown === key, problem = failure?.key === key ? failure : null;
  return {
    data, people: fresh ? people : [], fresh, error: problem && !problem.more ? problem.text : "", moreError: problem?.more ? problem.text : "",
    filter, setFilter, among, setAmong, term, setTerm, more, hasMore: fresh && Boolean(data.nextCursor), one, removeLater,
    reload: useCallback(() => setTurn((value) => value + 1), []),
    changeMe: useCallback((change: Partial<NonNullable<People["me"]>>) => setData((current) => ({ ...current, me: current.me ? { ...current.me, ...change } : null })), []),
  };
}
export type PeopleStore = ReturnType<typeof usePeople>;
