"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PostGroup } from "../../lib/post-audience";
import { ask, isAbort } from "../api";

export type FeedItem = {
  id: number; titulo: string; resumo: string; conteudo: string; categoria: string;
  visibilidade: "COMUNIDADE" | "PLATAFORMA"; status: "RASCUNHO" | "EM_ANALISE" | "PUBLICADA"; origem: string; criado_em: string;
  criado_por?: number | null; comentarios_habilitados?: number; can_edit?: number; can_hide?: number; can_delete?: number;
  autor_nome?: string | null; autor_foto?: string | null; autor_papel?: string | null; autor_verificado?: number; autor_titulo_oficial?: string | null;
  total_comentarios?: number; reacoes_json?: string; minhas_reacoes_json?: string;
  imagem_url?: string; imagem_thumbnail_url?: string; imagem_alt?: string; imagem_width?: number; imagem_height?: number;
  links_json?: string; audiencia_tipo?: "PUBLICO" | "MINISTERIOS"; ministerios_json?: string; /** Grupos que leem uma publicação reservada. */ destinos?: PostGroup[]; momento_expira_em?: string | null; canal_feed?: number; canal_lateral?: number;
};
type FeedPage = { publicacoes?: FeedItem[]; nextCursor?: string | null; hasMore?: boolean };
export type EventItem = { id: number; titulo: string; descricao?: string; inicia_em: string; termina_em?: string | null; local: string; status: string; criado_por?: number | null; categoria?: string; capacidade?: number | null; confirmacoes?: number | null; minha_confirmacao?: string | null; reservas_abrem_em?: string | null };

export const FEED_LIMIT = 60;
const FEED_RETURN_MS = 3 * 60_000;
export const postLinks = (value?: string): string[] => {
  try { const links: unknown = JSON.parse(value || "[]"); return Array.isArray(links) ? links.filter((link): link is string => typeof link === "string" && /^https?:\/\//i.test(link)).slice(0, 5) : []; } catch { return []; }
};

/** O mural já chega desenhado pelo servidor; aqui ele se atualiza e continua. */
export function useFeed(initial: FeedItem[], space = "") {
  const [posts, setPosts] = useState<FeedItem[]>(initial);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [more, setMore] = useState<{ cursor: string | null; has: boolean; busy: boolean; error: string }>({ cursor: null, has: false, busy: false, error: "" });
  const request = useRef<AbortController | null>(null), turn = useRef(0);
  const place = space ? `&espaco=${encodeURIComponent(space)}` : "";

  const refresh = useCallback(async () => {
    request.current?.abort();
    const mine = ++turn.current, page = await ask<FeedPage>(`/api/pilot/publicacoes?limit=10${place}`, { fallback: "Não foi possível carregar o mural." });
    // Quem trocou de espaço no meio do caminho não recebe a lista do anterior.
    if (mine !== turn.current) return;
    setPosts(page.publicacoes || []);
    setMore({ cursor: page.nextCursor || null, has: Boolean(page.hasMore), busy: false, error: "" });
  }, [place]);
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { await refresh(); } catch (cause) { setError((cause as Error).message); } finally { setLoading(false); }
  }, [refresh]);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => { window.clearTimeout(timer); request.current?.abort(); }; }, [load]);

  const { cursor, has, busy } = more;
  const loadMore = useCallback(async () => {
    if (!cursor || !has || busy || posts.length >= FEED_LIMIT) return;
    const controller = new AbortController();
    request.current?.abort(); request.current = controller;
    setMore((current) => ({ ...current, busy: true, error: "" }));
    try {
      const page = await ask<FeedPage>(`/api/pilot/publicacoes?limit=10&cursor=${encodeURIComponent(cursor)}${place}`, { signal: controller.signal, fallback: "Não foi possível carregar mais." });
      if (request.current !== controller) return;
      setPosts((current) => { const known = new Set(current.map((post) => post.id)); return [...current, ...(page.publicacoes || []).filter((post) => !known.has(post.id))].slice(0, FEED_LIMIT); });
      setMore({ cursor: page.nextCursor || null, has: Boolean(page.hasMore), busy: false, error: "" });
    } catch (cause) {
      if (!isAbort(cause)) setMore((current) => ({ ...current, busy: false, error: (cause as Error).message }));
    }
  }, [busy, cursor, has, place, posts.length]);
  return { posts, setPosts, loading, error, more, load, refresh, loadMore };
}

/** Quem volta logo de outra tela retoma a leitura; um acesso novo começa no alto. */
export function useReturnToReading(slug: string, active: boolean) {
  const key = `vinkulo-community-feed-scroll:${slug}`;
  useEffect(() => {
    if (!active) return;
    let saved = 0;
    try { const [position, at] = (sessionStorage.getItem(key) || "").split(":").map(Number); saved = at && Date.now() - at < FEED_RETURN_MS ? position : 0; } catch { /* Sem memória nesta aba. */ }
    const timer = window.setTimeout(() => { if (saved > 0 && window.scrollY < 4) window.scrollTo({ top: saved, behavior: "instant" }); }, 0);
    const save = () => { try { sessionStorage.setItem(key, `${Math.round(window.scrollY)}:${Date.now()}`); } catch { /* Sem memória nesta aba. */ } };
    window.addEventListener("scroll", save, { passive: true });
    return () => { window.clearTimeout(timer); window.removeEventListener("scroll", save); };
  }, [key, active]);
}
