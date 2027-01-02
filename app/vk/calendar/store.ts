"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ask, isAbort, isDenied } from "../api";
import { sendLater } from "../later";
import { addDays, monthGrid, stamp, toEntry, type Entry, type EventRow, type Person, type Raw } from "./model";

const AGENDA = "/api/pilot/agenda", TASKS = "/api/pilot/agenda/tarefas", EVENTS = "/api/pilot/eventos", REMINDERS = "/api/pilot/agenda/lembretes", OUTSIDE = "/api/pilot/agenda/fora";
export type Outside = { id: string; nome: string; tipo: "GOOGLE" | "OUTLOOK" | "APPLE" | "ARQUIVO"; em: string; erro: string; total: number; velho: boolean };
type OutsideReply = { calendarios: Outside[]; itens: Raw[] };
export type Reminder = { id: string; minutos: number; titulo: string; inicio: string };
export type Option = "man" | "conf" | "mud";
type Reminders = { itens: Record<string, number>; lista: Reminder[] } & Record<Option, boolean>;
export type Search = { q: string; side: "" | "antes" | "depois" };
type Pack = { items: Raw[]; events: EventRow[] };
type Team = { people: Person[]; me: number; leads: boolean };
type TaskReply = { itens: Raw[]; responsaveis: Person[]; usuarioId: number; lidera: boolean; limitado: boolean };
type State = { key: string; from: string; to: string; pack: Pack; team: Team; reminders: Reminders; limited: boolean; outside: Outside[] };
const NO_REMINDERS: Reminders = { itens: {}, lista: [], man: true, conf: true, mud: true };
const EMPTY: State = { key: "", from: "", to: "", pack: { items: [], events: [] }, team: { people: [], me: 0, leads: false }, reminders: NO_REMINDERS, limited: false, outside: [] };

/** O mês aberto e as três semanas seguintes, dentro do limite de 62 dias do servidor. */
function windowOf(day: string) {
  const grid = monthGrid(day), from = grid[0], wanted = addDays(grid[grid.length - 1], 20), limit = addDays(from, 60);
  return { key: from, from, to: wanted < limit ? wanted : limit };
}
const merge = (packs: (Pack | null)[]): Pack => {
  const items = new Map<string, Raw>(), events = new Map<number, EventRow>();
  for (const pack of packs) { pack?.items.forEach((item) => items.set(item.id, item)); pack?.events.forEach((event) => events.set(event.id, event)); }
  return { items: [...items.values()], events: [...events.values()] };
};

async function readOne(id: string, signal?: AbortSignal): Promise<Pack> {
  const event = id.startsWith("evento-") ? Number(id.slice(7)) : 0;
  const [reply, rows] = await Promise.all([ask<{ itens: Raw[] }>(`${id.startsWith("tarefa-") ? TASKS : AGENDA}?item=${encodeURIComponent(id)}`, { signal, fallback: "Não foi possível abrir este item." }), event ? ask<{ eventos: EventRow[] }>(`${EVENTS}?id=${event}`, { signal }) : null]);
  return { items: reply.itens.filter((item) => item.id === id), events: rows?.eventos || [] };
}

/** Dados do calendário: o período aberto, o que a pessoa buscou e o que ela acabou de mudar. */
export function useCalendar(day: string, search: Search | null, fast: boolean) {
  const [state, setState] = useState<State>(EMPTY), [error, setError] = useState(""), [now, setNow] = useState(() => Date.now());
  const [extra, setExtra] = useState<Pack | null>(null), [found, setFound] = useState<{ key: string; pack: Pack; limited: boolean } | null>(null);
  /** Mudanças que já aparecem na tela e ainda estão a caminho do servidor. `null` esconde o item. */
  const [over, setOver] = useState<Record<string, Partial<Raw> | null>>({}), [overEvents, setOverEvents] = useState<Record<number, Partial<EventRow>>>({});
  const range = useMemo(() => windowOf(day), [day]), { key, from, to } = range;
  const cache = useRef(new Map<string, State>()), running = useRef<AbortController | null>(null), paused = useRef(0), turn = useRef(0);
  const versions = useRef(new Map<string, number>()), queue = useRef(new Map<string, Promise<unknown>>()), raws = useRef(new Map<string, Raw>());
  const searchKey = search ? `${search.side}:${search.q}` : "";
  /** Item aberto por um aviso ou pela busca, que pode estar fora do período. */
  const wanted = useRef("");

  const wipe = useCallback(() => { cache.current.clear(); setState(EMPTY); setExtra(null); setFound(null); setOver({}); setOverEvents({}); }, []);
  const load = useCallback(async () => {
    running.current?.abort();
    const controller = new AbortController(), mine = ++turn.current;
    running.current = controller;
    const signal = controller.signal, query = `de=${encodeURIComponent(new Date(stamp(from, 0)).toISOString())}&ate=${encodeURIComponent(new Date(stamp(addDays(to, 1), 0) - 1).toISOString())}`;
    const text = search ? `tudo=1&lado=${search.side}&busca=${encodeURIComponent(search.q)}` : "", fallback = "Não foi possível atualizar o calendário.";
    try {
      const [agenda, tasks, events, reminders, outside, wideAgenda, wideTasks, wideOutside, one] = await Promise.all([
        ask<{ itens: Raw[] }>(`${AGENDA}?${query}`, { signal, fallback }), ask<TaskReply>(`${TASKS}?${query}`, { signal, fallback }),
        ask<{ eventos: EventRow[] }>(`${EVENTS}?${query}`, { signal, fallback }), ask<Reminders>(REMINDERS, { signal, fallback }),
        // O calendário de fora é um extra: se ele falhar, o resto abre igual.
        ask<OutsideReply>(`${OUTSIDE}?${query}`, { signal }).catch((cause) => { if (isAbort(cause)) throw cause; return null; }),
        text ? ask<{ itens: Raw[]; limitado: boolean }>(`${AGENDA}?${text}`, { signal, fallback }) : null, text ? ask<TaskReply>(`${TASKS}?${text}`, { signal, fallback }) : null,
        search?.q ? ask<OutsideReply>(`${OUTSIDE}?${text}`, { signal }).catch((cause) => { if (isAbort(cause)) throw cause; return null; }) : null,
        wanted.current ? readOne(wanted.current, signal) : null,
      ]);
      if (signal.aborted || mine !== turn.current) return false;
      for (const item of [...agenda.itens, ...tasks.itens, ...(wideAgenda?.itens || []), ...(wideTasks?.itens || [])]) versions.current.set(item.id, Math.max(item.versao || 1, versions.current.get(item.id) || 0));
      const next: State = { key, from, to, pack: { items: [...agenda.itens, ...tasks.itens, ...(outside?.itens || [])], events: events.eventos || [] }, team: { people: tasks.responsaveis, me: tasks.usuarioId, leads: tasks.lidera }, reminders, limited: tasks.limitado, outside: outside?.calendarios || cache.current.get(key)?.outside || [] };
      cache.current.set(key, next);
      if (cache.current.size > 6) cache.current.delete(cache.current.keys().next().value!);
      setState((was) => JSON.stringify(was) === JSON.stringify(next) ? was : next);
      setFound(wideAgenda && wideTasks ? { key: searchKey, pack: { items: [...wideAgenda.itens, ...wideTasks.itens, ...(wideOutside?.itens || [])], events: [] }, limited: wideAgenda.limitado || wideTasks.limitado } : null);
      setExtra(one); setError(""); setNow(Date.now());
      return true;
    } catch (cause) {
      if (signal.aborted || isAbort(cause) || mine !== turn.current) return false;
      if (isDenied(cause)) wipe();
      setError((cause as Error).message);
      return false;
    } finally { if (running.current === controller) running.current = null; }
  }, [from, key, search, searchKey, to, wipe]);
  const loading = useRef(load);
  useEffect(() => { loading.current = load; });
  const refresh = useCallback(() => loading.current(), []);

  // Ao trocar de mês, o que já foi lido aparece na hora e se atualiza em seguida.
  useEffect(() => {
    const timer = window.setTimeout(() => { const known = cache.current.get(key); if (known) setState(known); void load(); }, 0);
    return () => { window.clearTimeout(timer); running.current?.abort(); };
  }, [key, load]);
  useEffect(() => {
    const quiet = () => { if (document.visibilityState === "visible" && !paused.current && !running.current) void refresh(); };
    const timer = window.setInterval(quiet, fast ? 3000 : 30000), clock = window.setInterval(() => setNow(Date.now()), 20000);
    const wake = () => { setNow(Date.now()); quiet(); };
    document.addEventListener("visibilitychange", wake); window.addEventListener("online", wake);
    return () => { window.clearInterval(timer); window.clearInterval(clock); document.removeEventListener("visibilitychange", wake); window.removeEventListener("online", wake); };
  }, [fast, refresh]);

  // Calendário por link é lido de novo de tempos em tempos, sem a pessoa pedir.
  const old = state.outside.filter((item) => item.velho).map((item) => item.id).join(","), pulled = useRef("");
  useEffect(() => {
    if (!old || pulled.current === old) return;
    pulled.current = old;
    void Promise.allSettled(old.split(",").map((id) => ask(OUTSIDE, { method: "PATCH", body: { id } }))).then(() => { pulled.current = ""; return refresh(); });
  }, [old, refresh]);

  const paint = useCallback((pack: Pack) => {
    const events = new Map(pack.events.map((event) => [event.id, overEvents[event.id] ? { ...event, ...overEvents[event.id] } : event]));
    const list: Entry[] = [];
    for (const raw of pack.items) {
      const patch = over[raw.id];
      if (patch === null) continue;
      const event = raw.camada === "EVENTO" ? events.get(raw.origemId) : undefined;
      list.push(toEntry(patch ? { ...raw, ...patch } : raw, event, state.reminders.itens[raw.id] || 0));
    }
    return list;
  }, [over, overEvents, state.reminders.itens]);
  const everything = useMemo(() => merge([extra, found?.pack || null, state.pack]), [extra, found, state.pack]);
  const items = useMemo(() => paint(state.pack), [paint, state.pack]);
  const all = useMemo(() => paint(everything), [everything, paint]);
  const results = useMemo(() => found && found.key === searchKey ? paint(merge([found.pack])).filter((item) => all.some((other) => other.id === item.id)) : null, [all, found, paint, searchKey]);
  useEffect(() => { raws.current = new Map(everything.items.map((item) => [item.id, item])); }, [everything]);

  const patch = useCallback((id: string, change: Partial<Raw> | null | undefined) => setOver((was) => { const next = { ...was }; if (change === undefined) delete next[id]; else next[id] = change === null ? null : { ...(was[id] || {}), ...change }; return next; }), []);
  const patchEvent = useCallback((id: number, change: Partial<EventRow> | undefined) => setOverEvents((was) => { const next = { ...was }; if (change === undefined) delete next[id]; else next[id] = { ...(was[id] || {}), ...change }; return next; }), []);
  /** Enquanto algo está sendo gravado, uma leitura antiga não passa por cima. */
  const hold = useCallback(async <R,>(send: () => Promise<R>) => { paused.current++; running.current?.abort(); try { return await send(); } finally { paused.current--; } }, []);

  /** Grava um compromisso ou tarefa. Mudanças seguidas no mesmo item entram em fila, cada uma com a versão certa. */
  const save = useCallback((id: string, change: Partial<Raw>, accept = true) => {
    patch(id, change);
    const job = (queue.current.get(id) || Promise.resolve()).catch(() => undefined).then(() => hold(async () => {
      const base = raws.current.get(id);
      if (!base) throw new Error("Este item não está mais no calendário.");
      const item = { ...base, ...change }, version = versions.current.get(id) || item.versao || 1;
      const shared = { id: item.origemId, versao: version, titulo: item.titulo, descricao: item.descricao, iniciaEm: item.iniciaEm, terminaEm: item.terminaEm, status: item.status, visibilidade: item.visibilidade, aceitarConflito: accept };
      const reply = await ask<{ versao: number; aprovacaoStatus?: string }>(item.camada === "TAREFA" ? TASKS : AGENDA, { method: "PATCH", fallback: "Não foi possível salvar.", body: item.camada === "TAREFA"
        ? { ...shared, prazoEm: item.prazoEm || null, prioridade: item.prioridade, responsavelId: item.responsavelId, motivoBloqueio: item.motivoBloqueio } : { ...shared, acao: "EDITAR", local: item.local, diaInteiro: item.diaInteiro } });
      versions.current.set(id, reply.versao);
      raws.current.set(id, { ...item, versao: reply.versao, aprovacaoStatus: reply.aprovacaoStatus || item.aprovacaoStatus });
      return reply;
    }));
    queue.current.set(id, job);
    const settle = async () => { if (queue.current.get(id) === job) { queue.current.delete(id); await refresh(); if (!queue.current.has(id)) patch(id, undefined); } };
    return job.then((reply) => { void settle(); return reply; }, (cause) => { void settle(); throw cause; });
  }, [hold, patch, refresh]);

  /** Muda na tela na hora; o servidor recebe quando o tempo de desfazer acaba. */
  const later = useCallback((address: string, method: "PATCH" | "DELETE", body: unknown, show: () => void, hide: () => void) => {
    show();
    const cancel = sendLater(address, method, body, { done: () => { void refresh().then(hide); }, failed: () => { hide(); void refresh(); } });
    return () => { cancel(); hide(); };
  }, [refresh]);
  const remove = useCallback((item: Entry) => later(`${item.c === "ta" ? TASKS : AGENDA}?id=${item.n}`, "DELETE", {}, () => patch(item.id, null), () => patch(item.id, undefined)), [later, patch]);
  const refuse = useCallback((item: Entry) => later(AGENDA, "PATCH", { acao: "RECUSAR", id: item.n }, () => patch(item.id, null), () => patch(item.id, undefined)), [later, patch]);
  const approve = useCallback(async (item: Entry) => { await hold(() => ask(AGENDA, { method: "PATCH", body: { acao: "APROVAR", id: item.n }, fallback: "Não foi possível aprovar." })); await refresh(); }, [hold, refresh]);

  const remind = useCallback(async (id: string, minutes: number) => {
    const set = (value: number) => setState((was) => ({ ...was, reminders: { ...was.reminders, itens: { ...was.reminders.itens, [id]: value }, lista: value ? was.reminders.lista : was.reminders.lista.filter((item) => item.id !== id) } }));
    const before = cache.current.get(key)?.reminders.itens[id] || 0;
    set(minutes);
    try { await hold(() => ask(REMINDERS, { method: "PUT", body: { id, minutos: minutes }, fallback: "Não foi possível guardar o lembrete." })); void refresh(); }
    catch (cause) { set(before); throw cause; }
  }, [hold, key, refresh]);
  const prefer = useCallback(async (option: Option, on: boolean) => {
    const set = (value: boolean) => setState((was) => ({ ...was, reminders: { ...was.reminders, [option]: value } }));
    set(on);
    try { await hold(() => ask(REMINDERS, { method: "PUT", body: { opcao: option, ligado: on }, fallback: "Não foi possível guardar a preferência." })); }
    catch (cause) { set(!on); throw cause; }
  }, [hold]);

  const create = useCallback(async (kind: "co" | "ta", body: Record<string, unknown>) => {
    const reply = await hold(() => ask<{ id: number; aprovacaoStatus?: string }>(kind === "ta" ? TASKS : AGENDA, { body, fallback: "Não foi possível salvar no calendário." }));
    return { id: `${kind === "ta" ? "tarefa" : "pessoal"}-${reply.id}`, pending: reply.aprovacaoStatus === "PENDENTE" };
  }, [hold]);
  const drop = useCallback(async (id: string) => {
    const [kind, number] = id.split("-");
    patch(id, null);
    try { await hold(() => kind === "evento" ? ask(`${EVENTS}/${number}`, { method: "DELETE" }) : ask(`${kind === "tarefa" ? TASKS : AGENDA}?id=${number}`, { method: "DELETE" })); await refresh(); } finally { patch(id, undefined); }
  }, [hold, patch, refresh]);

  const createEvent = useCallback(async (body: Record<string, unknown>) => {
    const { id } = await hold(() => ask<{ id: number }>(EVENTS, { body, fallback: "Não foi possível criar o evento." }));
    // A comunidade só recebe o aviso depois do tempo de desfazer.
    const cancel = body.status === "PUBLICADO" ? sendLater(`${EVENTS}/${id}`, "PATCH", { acao: "AVISAR" }) : () => undefined;
    return { id: `evento-${id}`, undo: async () => { cancel(); await drop(`evento-${id}`); } };
  }, [drop, hold]);
  const change = useCallback((item: Entry, body: Record<string, unknown>, raw: Partial<Raw>, event: Partial<EventRow>, method: "PATCH" | "DELETE" = "PATCH") => later(`${EVENTS}/${item.n}`, method, body,
    () => { patch(item.id, method === "DELETE" ? null : raw); patchEvent(item.n, event); }, () => { patch(item.id, undefined); patchEvent(item.n, undefined); }), [later, patch, patchEvent]);
  const answer = useCallback(async (item: Entry, yes: boolean) => {
    const event = item.ev;
    if (!event) return;
    const had = event.minha_confirmacao === "CONFIRMADO";
    patchEvent(item.n, { minha_confirmacao: yes ? "CONFIRMADO" : "CANCELADO", confirmacoes: Math.max(0, Number(event.confirmacoes) + Number(yes) - Number(had)) });
    try { await hold(() => ask(`${EVENTS}/${item.n}/confirmacao`, { body: { status: yes ? "CONFIRMADO" : "CANCELADO" }, fallback: "Não foi possível guardar sua resposta." })); await refresh(); } finally { patchEvent(item.n, undefined); }
  }, [hold, patchEvent, refresh]);
  const vote = useCallback(async (item: Entry, option: number) => {
    const poll = item.ev?.enquete;
    if (!poll || poll.minha_opcao === option) return;
    patchEvent(item.n, { enquete: { ...poll, minha_opcao: option, total_votos: poll.total_votos + (poll.minha_opcao == null ? 1 : 0), opcoes: poll.opcoes.map((choice) => ({ ...choice, votos: Math.max(0, choice.votos + Number(choice.id === option) - Number(choice.id === poll.minha_opcao)) })) } });
    try { await hold(() => ask(`${EVENTS}/${item.n}/votacao`, { body: { opcao: option }, fallback: "Não foi possível registrar o voto." })); await refresh(); } finally { patchEvent(item.n, undefined); }
  }, [hold, patchEvent, refresh]);

  /** Abre um item fora do período, pelo aviso ou por um link. */
  const fetchOne = useCallback(async (id: string) => {
    wanted.current = id;
    const pack = await readOne(id);
    for (const item of pack.items) versions.current.set(id, item.versao || 1);
    setExtra(pack);
    return pack.items[0] || null;
  }, []);

  return {
    items, all, results, now, error, ready: Boolean(state.key), covers: (value: string) => Boolean(state.key) && value >= state.from && value <= state.to, limited: search ? Boolean(found?.limited) : state.limited,
    people: state.team.people, me: state.team.me, leads: state.team.leads, reminders: state.reminders, outside: state.outside,
    refresh, save, remove, refuse, approve, remind, prefer, create, drop, createEvent, change, answer, vote, fetchOne,
  };
}
export type Store = ReturnType<typeof useCalendar>;
