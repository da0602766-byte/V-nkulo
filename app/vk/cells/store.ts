"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ask, isAbort } from "../api";
import { sendLater } from "../later";
import type { Cell, Highlight, JoinRequest, Member, User } from "./model";

type Data = { cells: Cell[]; users: User[]; canManage: boolean };
const VERSE: Highlight = { titulo: "Mateus 18:20", mensagem: "Porque onde dois ou três estiverem reunidos em meu nome, ali estou eu no meio deles.", podeEditar: false };

export function useCells() {
  const [data, setData] = useState<Data>({ cells: [], users: [], canManage: false });
  const [highlight, setHighlight] = useState<Highlight>(VERSE);
  const [ready, setReady] = useState(false), [error, setError] = useState(""), [now, setNow] = useState(0), [turn, setTurn] = useState(0);
  const [gone, setGone] = useState<string[]>([]);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const result = await ask<{ celulas: Cell[]; availableUsers?: User[]; canManage: boolean }>("/api/pilot/celulas", { signal, fallback: "As células não abriram agora." });
      if (signal?.aborted) return;
      setData({ cells: result.celulas || [], users: result.availableUsers || [], canManage: Boolean(result.canManage) }); setError(""); setReady(true);
    } catch (reason) { if (!isAbort(reason) && !signal?.aborted) setError((reason as Error).message); }
  }, []);
  useEffect(() => { const controller = new AbortController(); const timer = window.setTimeout(() => void load(controller.signal), 0); return () => { window.clearTimeout(timer); controller.abort(); }; }, [load, turn]);
  useEffect(() => {
    const controller = new AbortController();
    // O versículo é um detalhe: se não vier, fica o de sempre.
    ask<Highlight>("/api/pilot/celulas/mensagem", { signal: controller.signal }).then((result) => { if (!controller.signal.aborted) setHighlight(result); }).catch(() => undefined);
    const tick = () => setNow(Date.now()), first = window.setTimeout(tick, 0), timer = window.setInterval(tick, 600000);
    return () => { controller.abort(); window.clearTimeout(first); window.clearInterval(timer); };
  }, []);

  const act = useCallback(async (id: number, body: Record<string, unknown>) => { const result = await ask<{ id?: number }>(`/api/pilot/celulas/${id}`, { method: "PATCH", body }); await load(); return result; }, [load]);
  const create = useCallback(async (body: Record<string, unknown>) => { const result = await ask<{ id: number }>("/api/pilot/celulas", { body }); await load(); return result.id; }, [load]);
  const archive = useCallback(async (id: number) => { await ask(`/api/pilot/celulas/${id}`, { method: "DELETE" }); await load(); }, [load]);
  const saveHighlight = useCallback(async (titulo: string, mensagem: string) => { const result = await ask<{ titulo: string; mensagem: string }>("/api/pilot/celulas/mensagem", { method: "PUT", body: { titulo, mensagem } }); setHighlight((current) => ({ ...current, ...result })); }, []);

  /** Muda na tela na hora; o servidor recebe quando o tempo de desfazer acaba. */
  const later = useCallback((key: string, id: number, body: Record<string, unknown>) => {
    const back = () => setGone((items) => items.filter((item) => item !== key));
    setGone((items) => [...items, key]);
    const cancel = sendLater(`/api/pilot/celulas/${id}`, "PATCH", body, { done: () => { void load().then(back); }, failed: () => { back(); setTurn((value) => value + 1); } });
    return () => { cancel(); back(); };
  }, [load]);
  const decide = useCallback((cell: Cell, item: JoinRequest, yes: boolean) => later(`r${item.id}`, cell.id, { acao: "SOLICITACAO_DECIDIR", solicitacaoId: item.id, status: yes ? "APROVADA" : "RECUSADA" }), [later]);
  const remove = useCallback((cell: Cell, member: Member) => later(`m${cell.id}:${member.id}`, cell.id, { acao: "MEMBRO_REMOVER", membroId: member.id }), [later]);

  const cells = useMemo(() => gone.length ? data.cells.map((cell) => ({ ...cell, solicitacoes: cell.solicitacoes.filter((item) => !gone.includes(`r${item.id}`)), membros: cell.membros.filter((member) => !gone.includes(`m${cell.id}:${member.id}`)) })) : data.cells, [data.cells, gone]);
  return { cells, users: data.users, canManage: data.canManage, highlight, ready, error, now, retry: () => setTurn((value) => value + 1), act, create, archive, saveHighlight, decide, remove };
}
export type Store = ReturnType<typeof useCells>;
