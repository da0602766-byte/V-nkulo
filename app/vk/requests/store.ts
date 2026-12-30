"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ask } from "../api";
import { deleteLater } from "../later";
import { say } from "../say";
import { byUrgency, careRow, generalRow, target, type Assignee, type Audience, type CommunityRequest, type Pastor, type Repository, type RepositoryItem, type Row } from "./model";

type Totals = { open: number; urgent: number; unassigned: number; total: number; overdue: number; completed: number; prayerTotal: number; visitTotal: number; inProgress: number };
const NONE: Totals = { open: 0, urgent: 0, unassigned: 0, total: 0, overdue: 0, completed: 0, prayerTotal: 0, visitTotal: 0, inProgress: 0 };
type Central = {
  canManageRepositories: boolean; canOperate: boolean; readPastoral: boolean; currentActor: { id: number; nome: string };
  whatsappPreference: { canConfigure: boolean; enabled: boolean; hasPhone: boolean };
  pastores: Pastor[]; ministries: Array<{ id: number; nome: string }>; assignees: Assignee[]; repositories: Repository[]; itemsMetrics: Totals;
};
const EMPTY: Central = {
  canManageRepositories: false, canOperate: false, readPastoral: false, currentActor: { id: 0, nome: "" }, whatsappPreference: { canConfigure: false, enabled: false, hasPhone: false },
  pastores: [], ministries: [], assignees: [], repositories: [], itemsMetrics: NONE,
};
const MINE = "/api/pilot/solicitacoes", QUEUE = "/api/pilot/solicitacoes/central";
export type Filters = { category: string; status: string; owner: string; since: string; unassigned: boolean };
export const QUEUE_ALL: Filters = { category: "PENDENTES", status: "", owner: "", since: "", unassigned: false };

const address = (path: string, filters: Record<string, string>, cursor?: string | null) => {
  const url = new URL(path, window.location.origin);
  url.searchParams.set("operacional", "1");
  for (const [key, value] of Object.entries(filters)) url.searchParams.set(key, value);
  if (cursor) url.searchParams.set("cursor", cursor);
  return url.toString();
};
type Mine = { solicitacoes?: CommunityRequest[]; nextCursor?: string | null; canManage?: boolean; audienceOptions?: Audience; metrics?: Totals; error?: string };
type Page = { items?: RepositoryItem[]; nextCursor?: string | null; error?: string };

/** Pedidos: os meus, sempre completos, e a fila de atendimento, filtrada no servidor. */
export function useRequests() {
  const [items, setItems] = useState<CommunityRequest[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [totals, setTotals] = useState<Totals>(NONE);
  const [audience, setAudience] = useState<Audience>({ usuarios: [], ministerios: [], papeis: [], allowAllMembers: false });
  const [canManage, setCanManage] = useState(false);
  const [central, setCentral] = useState<Central>(EMPTY);
  const [ready, setReady] = useState(false);
  const [centralReady, setCentralReady] = useState(false);
  const [failure, setFailure] = useState("");
  const [hidden, setHidden] = useState<number[]>([]);

  const [mode, setMode] = useState<"mine" | "queue">("mine");
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [filters, setFilters] = useState<Filters>(QUEUE_ALL);
  const [careItems, setCareItems] = useState<RepositoryItem[]>([]);
  const [careCursor, setCareCursor] = useState<string | null>(null);
  const [general, setGeneral] = useState<CommunityRequest[]>([]);
  const [generalCursor, setGeneralCursor] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [queueError, setQueueError] = useState("");
  const running = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const pages = useRef(0);

  // As duas leituras saem juntas; o espaço de quem pede abre sem esperar a fila.
  const load = useCallback(async () => {
    await Promise.all([
      ask<Mine>(MINE, { fallback: "Não foi possível carregar os pedidos. Tente novamente." }).then((data) => {
        setItems(data.solicitacoes || []); setCursor(data.nextCursor || null); setCanManage(Boolean(data.canManage));
        setAudience(data.audienceOptions || { usuarios: [], ministerios: [], papeis: [], allowAllMembers: false });
        setTotals({ ...NONE, ...data.metrics }); setFailure("");
      }).catch((error) => setFailure((error as Error).message)).finally(() => setReady(true)),
      ask<Central>(QUEUE, { fallback: "Não foi possível carregar a fila de atendimento. Tente novamente." }).then((data) => setCentral({ ...EMPTY, ...data, itemsMetrics: { ...NONE, ...data.itemsMetrics } }))
        .catch(() => undefined).finally(() => setCentralReady(true)),
    ]);
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  useEffect(() => { const timer = window.setTimeout(() => setTerm(search.trim()), 300); return () => window.clearTimeout(timer); }, [search]);

  const params = useMemo(() => {
    const next: Record<string, string> = {};
    if (term) next.busca = term;
    if (filters.category !== "TODOS") next.categoria = filters.category;
    if (filters.status) next.status = filters.status;
    if (filters.owner) next.responsavelId = filters.owner;
    if (filters.since) next.desde = filters.since;
    if (filters.unassigned) next.semResponsavel = "1";
    return next;
  }, [filters, term]);
  const key = JSON.stringify(params);
  const fresh = loadedKey === key && search.trim() === term;

  // Troca o primeiro lote sob os filtros atuais; a resposta atrasada de um
  // filtro anterior é cancelada e nunca aparece.
  const refresh = useCallback(async (quiet = false) => {
    if (quiet && (running.current || pages.current > 0)) return;
    running.current?.abort();
    const request = new AbortController();
    running.current = request; generation.current += 1;
    setQueueError("");
    try {
      const [care, rest] = await Promise.all([
        fetch(address(QUEUE, params), { cache: "no-store", signal: request.signal }),
        fetch(address(MINE, params), { cache: "no-store", signal: request.signal }),
      ]);
      const carePage = await care.json() as Page, restPage = await rest.json() as Mine;
      if (request.signal.aborted) return;
      // Quem perdeu o acesso não continua lendo o que estava na tela.
      if ([care.status, rest.status].some((status) => status === 401 || status === 403)) {
        setLoadedKey(null); setCareItems([]); setGeneral([]); setCareCursor(null); setGeneralCursor(null);
      }
      if (!care.ok) throw new Error(carePage.error || "Não foi possível carregar os atendimentos.");
      if (!rest.ok) throw new Error(restPage.error || "Não foi possível carregar os pedidos.");
      setCareItems(carePage.items || []); setCareCursor(carePage.nextCursor || null);
      setGeneral(restPage.solicitacoes || []); setGeneralCursor(restPage.nextCursor || null);
      setLoadedKey(key);
    } catch (error) {
      if (!request.signal.aborted) setQueueError((error as Error).message);
    } finally { if (running.current === request) running.current = null; }
  }, [params, key]);
  useEffect(() => {
    if (mode !== "queue") return;
    const timer = window.setTimeout(() => void refresh(), 0);
    // Outra pessoa pode assumir ou concluir enquanto a fila está aberta.
    const quiet = () => { if (document.visibilityState === "visible") void refresh(true); };
    const interval = window.setInterval(quiet, 5_000);
    window.addEventListener("focus", quiet); document.addEventListener("visibilitychange", quiet);
    return () => {
      window.clearTimeout(timer); window.clearInterval(interval);
      window.removeEventListener("focus", quiet); document.removeEventListener("visibilitychange", quiet);
      running.current?.abort(); running.current = null; generation.current += 1;
    };
  }, [mode, refresh]);

  async function more(which: "mine" | "care" | "general") {
    const at = generation.current;
    pages.current += 1;
    try {
      if (which === "mine") {
        const data = await ask<Mine>(`${MINE}?cursor=${encodeURIComponent(cursor || "")}`, { fallback: "Não foi possível carregar mais pedidos." });
        setItems((current) => [...current, ...(data.solicitacoes || [])]); setCursor(data.nextCursor || null);
      } else if (which === "care") {
        const data = await ask<Page>(address(QUEUE, params, careCursor), { fallback: "Não foi possível carregar mais pedidos." });
        if (at !== generation.current) return;
        setCareItems((current) => [...current, ...(data.items || [])]); setCareCursor(data.nextCursor || null);
      } else {
        const data = await ask<Mine>(address(MINE, params, generalCursor), { fallback: "Não foi possível carregar mais pedidos." });
        if (at !== generation.current) return;
        setGeneral((current) => [...current, ...(data.solicitacoes || [])]); setGeneralCursor(data.nextCursor || null);
      }
    } finally { pages.current -= 1; }
  }
  const sync = useCallback(async () => { await load(); if (mode === "queue") await refresh(); }, [load, mode, refresh]);
  /** Ação de quem cuida, sobre um pedido da fila. */
  async function care(row: Pick<Row, "itemId" | "requestId">, action: string, body: Record<string, unknown> = {}) {
    await ask(QUEUE, { method: "PATCH", body: { action, ...target(row), ...body }, fallback: "Não foi possível concluir a ação." });
    await sync();
  }
  async function setup(body: Record<string, unknown>) {
    await ask(QUEUE, { method: "PATCH", body, fallback: "Não foi possível salvar." });
    await load();
  }
  async function resolve(item: CommunityRequest, testimony: string, share: boolean) {
    await ask(MINE, { method: "PATCH", body: { action: item.tipo === "ORACAO" ? "CONFIRMAR_ORACAO_ATENDIDA" : "CONFIRMAR_RESOLVIDO", id: item.id, testemunho: testimony, testemunhoPermissao: share ? "PERMITIR" : "NAO_PERMITIR" }, fallback: "Não foi possível confirmar agora." });
    await load();
  }
  /** Some na hora e pode voltar enquanto o aviso está na tela. */
  function remove(id: number) {
    setHidden((current) => [...current, id]);
    const back = () => setHidden((current) => current.filter((item) => item !== id));
    const cancel = deleteLater("/api/pilot/solicitacoes/excluir", { id }, { done: () => { void sync(); }, failed: back });
    say({ i: "trash", t: "Pedido excluído", l: "Desfazer", f: () => { cancel(); back(); } });
  }

  const types = useMemo(() => new Map(central.repositories.map((item) => [item.id, item.tipo])), [central.repositories]);
  const actor = central.currentActor.id;
  const rows = useMemo(() => [...careItems.map((item) => careRow(item, types.get(item.repositorio_id) || item.tipo, actor)), ...general.map(generalRow)]
    .filter((row) => !hidden.includes(row.requestId)).sort(byUrgency), [actor, careItems, general, hidden, types]);
  const mine = useMemo(() => items.filter((item) => Boolean(item.is_mine) && !hidden.includes(item.id)), [hidden, items]);
  const care_ = central.itemsMetrics;
  const counts = {
    urgent: care_.urgent + totals.urgent, unassigned: care_.unassigned + totals.unassigned, overdue: care_.overdue + totals.overdue, open: care_.open + totals.open,
    prayers: care_.prayerTotal, visits: care_.visitTotal, completed: care_.completed + totals.completed, progress: care_.inProgress + totals.inProgress,
  };
  return {
    ready, centralReady, failure, load, mine, moreMine: cursor ? () => more("mine") : null, audience, canManage, central, counts,
    mode, setMode, search, setSearch, filters, setFilters, rows, fresh, queueError, refresh,
    moreCare: careCursor ? () => more("care") : null, moreGeneral: generalCursor ? () => more("general") : null,
    care, setup, resolve, remove,
  };
}
export type RequestStore = ReturnType<typeof useRequests>;
