"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ALL_MINISTRY_DATA, ministryRefreshTargets, type MinistryDataset } from "../../lib/ministry-refresh";
import { ask, isAbort } from "../api";
import type { Check, LibraryItem, Ministry, Schedule, Team, User } from "./model";

type Data = { ministries: Ministry[]; users: User[]; canCreate: boolean; canScheduleAll: boolean; schedules: Schedule[]; checks: Check[] | null; library: LibraryItem[] };
const NONE: Data = { ministries: [], users: [], canCreate: false, canScheduleAll: false, schedules: [], checks: null, library: [] };

/** Dados de ministérios e escalas, com a recarga só do que cada ação mexeu. */
export function useMinistries(selected: number) {
  const [data, setData] = useState<Data>(NONE);
  const [ready, setReady] = useState(false), [error, setError] = useState("");
  const [teams, setTeams] = useState<{ id: number; list: Team[] }>({ id: 0, list: [] });
  const request = useRef<AbortController | null>(null);

  const load = useCallback(async (targets: MinistryDataset[] = ALL_MINISTRY_DATA) => {
    request.current?.abort();
    const controller = new AbortController(), signal = controller.signal;
    request.current = controller;
    try {
      const [ministries, schedules, resources] = await Promise.all([
        targets.includes("ministries") ? ask<{ ministerios?: Ministry[]; availableUsers?: User[]; canCreate?: boolean; canScheduleAll?: boolean }>("/api/pilot/ministerios", { signal, fallback: "Os ministérios não abriram agora." }) : null,
        targets.includes("schedules") ? ask<{ escalas?: Schedule[] }>("/api/pilot/escalas", { signal, fallback: "As escalas não abriram agora." }) : null,
        targets.includes("resources") ? ask<{ checklist?: Check[]; bibliotecaItens?: LibraryItem[] }>("/api/pilot/ministerios/recursos", { signal, fallback: "Os checklists não abriram agora." }) : null,
      ]);
      if (signal.aborted) return;
      setData((current) => ({ ...current,
        ...(ministries ? { ministries: ministries.ministerios || [], users: ministries.availableUsers || [], canCreate: Boolean(ministries.canCreate), canScheduleAll: Boolean(ministries.canScheduleAll) } : {}),
        ...(schedules ? { schedules: schedules.escalas || [] } : {}), ...(resources ? { checks: resources.checklist || [], library: resources.bibliotecaItens || [] } : {}) }));
      setReady(true); setError("");
    } catch (cause) { if (!isAbort(cause)) setError((cause as Error).message); }
  }, []);
  const loadTeams = useCallback(async (id: number, signal?: AbortSignal) => {
    const result = await ask<{ equipes?: Team[] }>(`/api/pilot/ministerios/equipes?ministerioId=${id}`, { signal, fallback: "As equipes não abriram agora." });
    setTeams({ id, list: result.equipes || [] });
    return result.equipes || [];
  }, []);

  useEffect(() => { const timer = window.setTimeout(() => void load(["ministries", "schedules"]), 0); return () => { window.clearTimeout(timer); request.current?.abort(); }; }, [load]);
  const missing = ready && selected > 0 && !data.checks;
  useEffect(() => { if (!missing) return; const timer = window.setTimeout(() => void load(["resources"]), 0); return () => window.clearTimeout(timer); }, [load, missing]);
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => void loadTeams(selected, controller.signal).catch(() => undefined), 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [loadTeams, selected]);

  /** Grava e recarrega só o que mudou. O erro sobe para o botão que chamou. */
  const act = useCallback(async <T = { ok?: boolean }>(address: string, body: Record<string, unknown> | null, method = "PATCH", fallback = "Não foi possível concluir. Tente novamente.") => {
    const result = await ask<T>(address, { method, body: body ?? undefined, fallback });
    await load(ministryRefreshTargets(address, body?.acao));
    return result;
  }, [load]);
  const patchSchedule = useCallback((id: number, change: (schedule: Schedule) => Schedule) => setData((current) => ({ ...current, schedules: current.schedules.map((item) => item.id === id ? change(item) : item) })), []);
  const patchCheck = useCallback((id: number, status: Check["status"]) => setData((current) => ({ ...current, checks: (current.checks || []).map((item) => item.id === id ? { ...item, status } : item) })), []);
  return { ...data, ready, error, teams: teams.id === selected ? teams.list : [], load, loadTeams, act, patchSchedule, patchCheck };
}
export type Store = ReturnType<typeof useMinistries>;
