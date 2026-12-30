"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ask, isAbort, isDenied } from "../api";
import { sendLater } from "../later";
import { say } from "../say";
import { first } from "../face";
import type { ParkingScene } from "../../lib/parking-scene";
import { free, isOpen, sectorsOf, type Movement, type ParkingData, type ParkingReport, type Reservation, type Space } from "./model";
import { makePlan } from "./plan";

const BASE = "/api/pilot/estacionamento", BOOKINGS = `${BASE}/reservas`, OFFLINE = "Você está sem conexão. As vagas podem estar desatualizadas.";
type State<T> = { key: string; data: T | null; error: string; denied: boolean; stale: boolean; at: number };

/** Leitura que se repete enquanto a tela está visível e desacelera quando falha. */
function useFeed<T>(key: string, load: (signal: AbortSignal) => Promise<T>, active: boolean, every: number, onRead?: (data: T) => void) {
  const [state, setState] = useState<State<T>>({ key: "", data: null, error: "", denied: false, stale: true, at: 0 });
  const latest = useRef({ load, onRead, every }), running = useRef<AbortController | null>(null), turn = useRef(0), paused = useRef(0), fails = useRef(0);
  useEffect(() => { latest.current = { load, onRead, every }; });
  const refresh = useCallback(async () => {
    running.current?.abort();
    const control = running.current = new AbortController(), id = ++turn.current;
    try {
      if (!navigator.onLine) throw new Error(OFFLINE);
      const data = await latest.current.load(control.signal);
      if (id !== turn.current) return;
      fails.current = 0; latest.current.onRead?.(data); setState({ key, data, error: "", denied: false, stale: false, at: Date.now() });
    } catch (error) {
      if (id !== turn.current || isAbort(error)) return;
      fails.current = Math.min(4, fails.current + 1);
      setState((was) => ({ ...was, key, data: isDenied(error) ? null : was.data, error: (error as Error).message, denied: isDenied(error), stale: true }));
    } finally { if (id === turn.current) running.current = null; }
  }, [key]);
  useEffect(() => {
    if (!active) return;
    let timer = 0, off = false;
    const reads = turn;
    const visible = () => document.visibilityState === "visible";
    const next = () => { if (!off) timer = window.setTimeout(() => void (visible() && !running.current && !paused.current ? refresh() : Promise.resolve()).then(next), latest.current.every * 2 ** fails.current); };
    const wake = () => { if (visible() && !paused.current) void refresh(); };
    const start = window.setTimeout(() => void refresh().then(next), 0);
    document.addEventListener("visibilitychange", wake); window.addEventListener("online", wake); window.addEventListener("offline", wake);
    return () => { off = true; window.clearTimeout(start); window.clearTimeout(timer); reads.current++; running.current?.abort(); running.current = null; document.removeEventListener("visibilitychange", wake); window.removeEventListener("online", wake); window.removeEventListener("offline", wake); };
  }, [active, refresh]);
  /** Envia sem que uma leitura antiga passe por cima do resultado. */
  const change = useCallback(async <R,>(send: () => Promise<R>) => {
    paused.current++; running.current?.abort();
    try { return await send(); } finally { paused.current--; void refresh(); }
  }, [refresh]);
  return { ...state, current: state.key === key && Boolean(state.data), refresh, change };
}
type Bookings = { reservas: Reservation[]; canManage: boolean; total: number };

/** Quem vai estacionar: cultos, vagas do horário escolhido e as próprias reservas. */
export function useBooking(active: boolean, onConfirmed: (item: Reservation) => void, wanted = 0) {
  const [chosen, setChosen] = useState(wanted), [span, setSpan] = useState<{ start: string; end: string } | null>(null), [events, setEvents] = useState<NonNullable<ParkingData["eventos"]>>([]);
  const known = useRef<Map<number, string> | null>(null), notify = useRef(onConfirmed), intent = useRef({ payload: "", id: "" });
  useEffect(() => { notify.current = onConfirmed; });
  const eventId = events.some((item) => item.id === chosen) ? chosen : events[0]?.id || 0;
  const [waiting, setWaiting] = useState(false);
  const feed = useFeed(`${eventId}:${span?.start || ""}:${span?.end || ""}`, async (signal) => {
    const params = new URLSearchParams();
    if (eventId) params.set("eventoId", String(eventId));
    if (eventId && span) { params.set("inicioEm", span.start); params.set("fimEm", span.end); }
    const [lot, mine] = await Promise.all([
      ask<ParkingData>(`${BASE}/disponibilidade?${params}`, { signal, fallback: "Não foi possível atualizar as vagas." }).catch((error: Error & { status?: number }) => {
        // O culto escolhido terminou ou saiu do ar: volta para o próximo da lista.
        if (error.status === 409 && eventId) { setEvents((list) => list.filter((item) => item.id !== eventId)); setSpan(null); }
        throw error;
      }),
      ask<Bookings>(`${BOOKINGS}?scope=mine&page=1&pageSize=40`, { signal, fallback: "Não foi possível atualizar suas reservas." }),
    ]);
    if (!Array.isArray(lot.vagas) || !Array.isArray(mine.reservas)) throw new Error("Não foi possível ler as vagas. Tente novamente.");
    return { lot, mine: mine.reservas };
  }, active, waiting ? 5_000 : 12_000, ({ lot, mine }) => {
    setEvents((was) => JSON.stringify(was) === JSON.stringify(lot.eventos) ? was : lot.eventos || []); setWaiting(mine.some((item) => item.status === "PENDENTE"));
    const before = known.current; known.current = new Map(mine.map((item) => [item.id, item.status]));
    for (const item of mine) if (before?.get(item.id) === "PENDENTE" && item.status !== "PENDENTE") {
      if (item.status === "CONFIRMADA") notify.current(item);
      else if (item.status === "RECUSADA") say({ i: "x", t: `Reserva da vaga ${item.vaga_codigo} recusada`, s: "Escolha outra vaga" });
    }
  });
  const { data, change } = feed, lot = data?.lot || null, mine = useMemo(() => data?.mine || [], [data]);
  const sectors = useMemo(() => sectorsOf(lot), [lot]);
  const reserve = useCallback((values: Record<string, unknown>) => change(async () => {
    const payload = JSON.stringify(values);
    // Repetir o mesmo pedido depois de uma falha de rede não cria outra reserva.
    if (intent.current.payload !== payload) intent.current = { payload, id: crypto.randomUUID() };
    const result = await ask<{ id?: number; codigo?: string; status?: string }>(BOOKINGS, { body: { ...values, requestId: intent.current.id }, fallback: "Não foi possível criar a reserva. Tente novamente." });
    if (!result.id || !result.codigo) throw new Error("Não foi possível confirmar a resposta. Confira suas reservas antes de tentar de novo.");
    intent.current = { payload: "", id: "" };
    return result.id;
  }), [change]);
  return {
    ...feed, lot, mine, open: mine.filter(isOpen), past: mine.filter((item) => !isOpen(item)), sectors, events, eventId, event: events.find((item) => item.id === eventId), gate: lot?.reservationGate, me: lot?.operator, span,
    /** As vagas na tela já são as do culto e do horário escolhidos. */
    fresh: feed.current && !feed.stale && (!eventId || lot?.context?.eventoId === eventId),
    setEvent: (id: number) => { setChosen(id); setSpan(null); }, setSpan, reserve,
    cancel: (id: number) => change(() => ask(BOOKINGS, { method: "PATCH", body: { id, acao: "CANCELAR_PROPRIA" }, fallback: "Não foi possível cancelar a reserva." })),
    forget: (id: number) => change(() => ask(BOOKINGS, { method: "DELETE", body: { id }, fallback: "Não foi possível excluir a reserva." })),
  };
}
export type Booking = ReturnType<typeof useBooking>;

type Late = ReturnType<typeof sendLater>;
export type Entry = { placa: string; responsavel: string; tipoVeiculo: string; vinculo: string; vagaId: number };
/** Portaria: ocupação de agora, pedidos de reserva e quem está no local. */
export function useGate(active: boolean, reports: boolean) {
  const [version, setVersion] = useState(0), [leaving, setLeaving] = useState<number[]>([]), [decided, setDecided] = useState<number[]>([]), exits = useRef(new Map<number, Late>());
  const feed = useFeed("agora", async (signal) => {
    const [lot, asking] = await Promise.all([
      ask<ParkingData>(BASE, { signal, fallback: "Não foi possível atualizar o estacionamento." }),
      ask<Bookings>(`${BOOKINGS}?status=PENDENTE&page=1&pageSize=40`, { signal, fallback: "Não foi possível atualizar as reservas." }),
    ]);
    if (!Array.isArray(lot.vagas) || !Array.isArray(lot.permissions)) throw new Error("Não foi possível ler o estacionamento. Tente novamente.");
    const shift = lot.operator.escala, report = shift && reports ? (await ask<{ relatorios: ParkingReport[] }>(`${BASE}/relatorios`, { signal }).catch(() => null))?.relatorios.find((item) => item.escala_id === shift.escala_id) || null : null;
    return { lot, asking: asking.canManage ? asking.reservas : [], total: asking.canManage ? asking.total : 0, report };
  }, active, 12_000);
  const { data, refresh, change } = feed;
  const lot = useMemo(() => {
    if (!data) return null;
    const freed = new Set(data.lot.movimentacoes.filter((item) => leaving.includes(item.id)).map((item) => item.vaga_id));
    return { ...data.lot, movimentacoes: data.lot.movimentacoes.filter((item) => !leaving.includes(item.id)), vagas: freed.size ? data.lot.vagas.map((space) => freed.has(space.id) ? { ...space, status: "LIVRE" } : space) : data.lot.vagas };
  }, [data, leaving]);
  const sectors = useMemo(() => sectorsOf(lot), [lot]), can = (name: string) => Boolean(lot?.permissions.includes(`parking.${name}`));
  /** Quem saiu agora há pouco precisa liberar a vaga antes de outra entrada. */
  const settle = () => Promise.all([...exits.current.values()].map((late) => late.now()));
  const decide = (item: Reservation, yes: boolean) => {
    setDecided((list) => [...list, item.id]);
    const back = () => setDecided((list) => list.filter((id) => id !== item.id));
    const undo = sendLater(BOOKINGS, "PATCH", { id: item.id, acao: yes ? "CONFIRMAR" : "RECUSAR" }, { done: () => { setVersion((value) => value + 1); void refresh().then(back); }, failed: () => { back(); void refresh(); } });
    say(yes ? { i: "check", t: `Vaga ${item.vaga_codigo} aprovada`, s: `${first(item.nome_completo)} recebe o código em seguida`, l: "Desfazer", f: () => { undo(); back(); } }
      : { i: "x", t: "Reserva recusada", s: item.nome_completo, l: "Desfazer", f: () => { undo(); back(); } });
  };
  const exit = (item: Movement) => {
    setLeaving((list) => [...list, item.id]);
    const back = () => { exits.current.delete(item.id); setLeaving((list) => list.filter((id) => id !== item.id)); };
    const late = sendLater(`${BASE}/${item.id}`, "PATCH", {}, { done: () => { void refresh().then(back); }, failed: () => { back(); void refresh(); } });
    exits.current.set(item.id, late);
    say({ i: "out", t: "Saída registrada", s: [item.placa, item.vaga_codigo && `vaga ${item.vaga_codigo} livre`].filter(Boolean).join(" · "), l: "Desfazer", f: () => { late(); back(); } });
  };
  return {
    ...feed, lot, sectors, can, me: lot?.operator, report: data?.report || null,
    asking: (data?.asking || []).filter((item) => !decided.includes(item.id)), askingMore: Math.max(0, (data?.total || 0) - (data?.asking.length || 0)),
    inside: (lot?.movimentacoes || []).filter((item) => item.status === "NO_LOCAL"), left: (lot?.movimentacoes || []).filter((item) => item.status !== "NO_LOCAL" && item.saida_em),
    decide, exit, decided, version,
    enter: (entry: Entry) => change(async () => { await settle(); return ask(BASE, { body: entry, fallback: "Não foi possível registrar a entrada." }); }),
    /** `id` para quem chegou sem o código; `codigo` quando a câmera leu. */
    checkin: (by: { id: number } | { codigo: string }) => change(async () => { await settle(); return (await ask<{ reserva: { nomeCompleto: string; vaga: string; tipoVeiculo: string; modeloVeiculo: string; corVeiculo: string; placaVeiculo: string; fimEm: string } }>(BOOKINGS, { method: "PATCH", body: { ...by, acao: "CHECKIN" }, fallback: "Não foi possível liberar esta reserva." })).reserva; }),
    occurrence: (body: { tipo: string; gravidade: string; descricao: string }) => change(() => ask(`${BASE}/ocorrencias`, { body, fallback: "Não foi possível registrar a ocorrência." })),
    solve: (id: number, solved: boolean) => change(() => ask(`${BASE}/ocorrencias`, { method: "PATCH", body: { id, status: solved ? "RESOLVIDA" : "ABERTA" } })),
    block: (space: Space, closed: boolean) => change(() => ask(`${BASE}/mapa`, { method: "PATCH", body: { action: "ALTERAR_STATUS_VAGA", vagaId: space.id, status: closed ? "BLOQUEADA" : "LIVRE" } })),
    remove: (id: number) => change(() => ask(BOOKINGS, { method: "DELETE", body: { id } })),
    clear: (what: "reservas" | "movimentacoes") => change(() => ask<{ removidos: number }>(what === "reservas" ? BOOKINGS : BASE, { method: "DELETE" })),
    invite: (usuarioId: number, escalaId: number) => change(() => ask(`${BASE}/auxiliares`, { body: { usuarioId, escalaId }, fallback: "Não foi possível enviar o convite." })),
    configure: (values: { responsavelUsuarioId: number | null; instrucoes: string }) => change(() => ask(`${BASE}/configuracao`, { method: "PATCH", body: { ativo: true, nomeModulo: lot?.config.nome_modulo || "Estacionamento", corDestaque: lot?.config.cor_destaque || "#d99a32", ...values }, fallback: "Não foi possível salvar a configuração." })),
  };
}
export type Gate = ReturnType<typeof useGate>;

/** Mapa publicado no editor; sem ele, a maquete padrão. */
export function usePlan(sectors: ReturnType<typeof sectorsOf>, active: boolean) {
  const { data, refresh } = useFeed("cena", async (signal) => ({ scene: (await ask<{ published: ParkingScene | null }>(`${BASE}/cenario`, { signal })).published }), active, 60_000);
  const scene = data?.scene || null, shape = JSON.stringify(scene), layout = sectors.map((sector) => `${sector.id}${sector.name}${sector.spaces.map((space) => `${space.id}${space.codigo}`).join()}`).join("|");
  // A maquete só é refeita quando o desenho muda, não a cada leitura das vagas.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const plan = useMemo(() => makePlan(sectors, scene), [shape, layout]);
  return { plan, reload: refresh };
}
export const freeCount = (spaces: Space[]) => spaces.filter(free).length;
