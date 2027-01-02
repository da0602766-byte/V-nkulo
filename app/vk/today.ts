"use client";
import { useEffect, useState } from "react";
import type { TopTone } from "../lib/community-highlight";
import type { CommunityDay } from "../lib/community-day";
import type { Dues } from "../lib/dues";
import { ask } from "./api";

export type Today = {
  aviso: { texto: string; cor: TopTone } | null; mostrar: { versiculo: boolean; evento: boolean };
  evento: { id: number; titulo: string; local: string; inicio: string } | null;
  escala: { id: number; titulo: string; funcao: string; inicio: string; pendente: boolean } | null; plano: Dues | null;
} & CommunityDay;
export const QUIET_DAY: Today = { aviso: null, mostrar: { versiculo: true, evento: true }, evento: null, escala: null, plano: null, dia: { itens: [], total: 0, fora: true }, cultos: [], horarios: "", reserva: null, equipes: null };
// A recepção e o cartão do mural abrem juntos: uma busca serve aos dois.
let kept: { of: string; at: number; data: Promise<Today> } | null = null;
export const forgetToday = () => { kept = null; };
function load(of: string) {
  if (!kept || kept.of !== of || Date.now() - kept.at > 60_000) {
    const data = ask<Today>("/api/pilot/hoje"), mine = { of, at: Date.now(), data };
    kept = mine;
    data.catch(() => { if (kept === mine) kept = null; });
  }
  return kept.data;
}
/** Nulo enquanto carrega; sem resposta, o dia segue sem novidades. */
export function useToday(communityId: number, userId: number) {
  const [today, setToday] = useState<Today | null>(null);
  useEffect(() => {
    if (!communityId) return;
    let alive = true;
    const slow = window.setTimeout(() => setToday((current) => current || QUIET_DAY), 2500);
    load(`${userId}:${communityId}`).then((data) => { if (alive) setToday(data); }).catch(() => { if (alive) setToday(QUIET_DAY); });
    return () => { alive = false; window.clearTimeout(slow); };
  }, [communityId, userId]);
  return today;
}
