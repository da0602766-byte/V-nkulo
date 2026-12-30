"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { playChatSound } from "../../lib/chat-sounds";
import { ask } from "../api";
import { sayError } from "../say";
import { asTalk, type Conversation, type Line, type Message, type Person } from "./model";

const LIST_MS = 8000, THREAD_MS = 3000, TYPING_MS = 4000;
type Data = { people: Person[]; limited: boolean; talks: Conversation[]; me: number; purgeAt: string | null; canPause: boolean; accepts: boolean };
type Reply = { people?: Person[]; peopleLimited?: boolean; conversations?: Conversation[]; currentUserId?: number; nextPurgeAt?: string; canPauseMembers?: boolean; acceptsMembers?: boolean };
const showing = () => document.visibilityState === "visible";

/** Conversas e pessoas. A lista se atualiza sozinha enquanto a tela está à vista. */
export function useInbox() {
  const [data, setData] = useState<Data>({ people: [], limited: false, talks: [], me: 0, purgeAt: null, canPause: false, accepts: true });
  const [ready, setReady] = useState(false), [error, setError] = useState(""), [now, setNow] = useState(0);
  const turn = useRef(0), loaded = useRef(false), alive = useRef(true);
  const refresh = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const result = await ask<Reply>("/api/pilot/chat", { fallback: "Não foi possível carregar as mensagens." });
      if (!alive.current || mine !== turn.current) return;
      loaded.current = true;
      setData({ people: result.people || [], limited: Boolean(result.peopleLimited), talks: result.conversations || [], me: Number(result.currentUserId || 0), purgeAt: result.nextPurgeAt || null, canPause: Boolean(result.canPauseMembers), accepts: result.acceptsMembers !== false });
      setError(""); setReady(true);
      // Uma falha passageira na sondagem não interrompe quem já está lendo.
    } catch (cause) { if (alive.current && mine === turn.current && !loaded.current) setError((cause as Error).message); }
  }, []);
  useEffect(() => {
    alive.current = true;
    const tick = () => { if (!showing()) return; setNow(Date.now()); void refresh(); };
    const start = window.setTimeout(tick, 0), timer = window.setInterval(tick, LIST_MS);
    document.addEventListener("visibilitychange", tick);
    return () => { alive.current = false; window.clearTimeout(start); window.clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [refresh]);

  /** Conversa com alguém: reaproveita a da semana ou abre uma nova no servidor. */
  const talkWith = useCallback(async (person: number | Person) => {
    const userId = typeof person === "number" ? person : person.id;
    const current = data.talks.find((talk) => Number(talk.participante_id) === userId);
    if (current) return Number(current.id);
    const result = await ask<{ conversationId?: number }>("/api/pilot/chat", { body: { targetUserId: userId }, fallback: "Não foi possível abrir a conversa." });
    const id = Number(result.conversationId || 0), known = typeof person === "number" ? data.people.find((item) => item.id === userId) : person;
    if (known) { turn.current++; setData((value) => value.talks.some((talk) => talk.id === id) ? value : { ...value, talks: [asTalk(id, known), ...value.talks] }); }
    if (known) void refresh(); else await refresh();
    return id;
  }, [data.people, data.talks, refresh]);
  const setAccepts = useCallback(async (value: boolean) => {
    turn.current++;
    setData((current) => ({ ...current, accepts: value }));
    try { await ask("/api/pilot/chat", { method: "PATCH", body: { acceptMembers: value }, fallback: "Não foi possível salvar." }); return true; }
    catch (cause) { setData((current) => ({ ...current, accepts: !value })); sayError(cause); return false; }
  }, []);
  /** Ler a conversa zera o número dela na hora, sem esperar a próxima busca. */
  const clear = useCallback((id: number) => { turn.current++; setData((current) => ({ ...current, talks: current.talks.map((talk) => talk.id === id && Number(talk.nao_lidas) ? { ...talk, nao_lidas: 0 } : talk) })); }, []);
  return { ...data, ready, error, now, refresh, talkWith, setAccepts, clear };
}
export type Inbox = ReturnType<typeof useInbox>;

const byId = (current: Line[], incoming: Message[]): Line[] => {
  const keys = new Map(current.map((line) => [line.id, line.key]));
  return incoming.map((message) => ({ ...message, key: keys.get(message.id) || `m${message.id}` }));
};

/**
 * Uma conversa aberta. O componente vive com a chave da conversa, então uma
 * resposta atrasada de outra pessoa nunca chega nesta tela.
 */
export function useThread({ id, userId, me, onRead, onChange }: { id: number; userId: number; me: number; onRead: () => void; onChange: () => void }) {
  const [lines, setLines] = useState<Line[]>([]), [waiting, setWaiting] = useState<Line[]>([]);
  const [ready, setReady] = useState(false), [error, setError] = useState(""), [gone, setGone] = useState(false), [typing, setTyping] = useState(false);
  const alive = useRef(true), busy = useRef(false), turn = useRef(0), temp = useRef(0), told = useRef(0), seen = useRef<Set<number> | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const calls = useRef({ onRead, onChange });
  useEffect(() => { calls.current = { onRead, onChange }; });

  const read = useCallback(async () => {
    try { await ask("/api/pilot/chat", { method: "PATCH", body: { conversationId: id } }); if (alive.current) calls.current.onRead(); } catch { /* A próxima busca tenta de novo. */ }
  }, [id]);
  const load = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    const mine = turn.current;
    try {
      const response = await fetch(`/api/pilot/chat?conversation=${id}&messagesOnly=1`, { cache: "no-store" });
      const result = await response.json().catch(() => null) as { messages?: Message[]; typing?: boolean; error?: string } | null;
      if (!alive.current) return;
      if (response.status === 404) { setGone(true); setReady(true); return; }
      if (!response.ok || !result) throw new Error(result?.error || "Não foi possível carregar as mensagens.");
      // Uma busca que começou antes do envio não apaga a mensagem confirmada.
      if (mine !== turn.current) return;
      const messages = result.messages || [], known = seen.current;
      seen.current = new Set(messages.map((message) => Number(message.id)));
      setLines((current) => byId(current, messages)); setTyping(Boolean(result.typing)); setError(""); setReady(true);
      const arrived = known && messages.filter((message) => Number(message.remetente_id) !== me && !known.has(Number(message.id))).at(-1);
      if (arrived) { playChatSound("received", Number(arrived.id)); calls.current.onChange(); }
      if (showing() && messages.some((message) => Number(message.remetente_id) !== me && !message.lida_em)) void read();
    } catch (cause) { if (alive.current && !seen.current) { setError((cause as Error).message); setReady(true); } }
    finally { busy.current = false; }
  }, [id, me, read]);
  useEffect(() => {
    alive.current = true;
    const tick = () => { if (showing()) void load(); };
    const start = window.setTimeout(tick, 0), timer = window.setInterval(tick, THREAD_MS);
    document.addEventListener("visibilitychange", tick);
    return () => { alive.current = false; window.clearTimeout(start); window.clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [load]);

  const deliver = useCallback((key: string, text: string) => {
    // Uma de cada vez: a ordem na tela é a ordem em que a pessoa escreveu.
    queue.current = queue.current.then(async () => {
      try {
        const result = await ask<{ message?: Message }>("/api/pilot/chat", { body: { targetUserId: userId, message: text }, fallback: "Não foi possível enviar a mensagem." });
        if (!result.message) throw new Error("Não foi possível enviar a mensagem.");
        playChatSound("sent", Number(result.message.id));
        if (!alive.current) return;
        turn.current++;
        seen.current?.add(Number(result.message.id));
        const line: Line = { ...result.message, key };
        setLines((current) => [...current.filter((item) => item.id !== line.id), line]);
        setWaiting((current) => current.filter((item) => item.key !== key));
        calls.current.onChange();
      } catch (cause) {
        if (!alive.current) return;
        setWaiting((current) => current.map((item) => item.key === key ? { ...item, state: "failed" } : item));
        sayError(cause);
      }
    });
    return queue.current;
  }, [userId]);
  const send = useCallback((value: string) => {
    const text = value.trim();
    if (!text) return Promise.resolve();
    const key = `p${id}:${++temp.current}`;
    told.current = 0;
    setWaiting((current) => [...current, { id: -temp.current, key, state: "sending", remetente_id: me, remetente_nome: "", mensagem: text, criado_em: new Date().toISOString(), entregue_em: null, lida_em: null }]);
    return deliver(key, text);
  }, [deliver, id, me]);
  const retry = useCallback((line: Line) => {
    setWaiting((current) => current.map((item) => item.key === line.key ? { ...item, state: "sending" } : item));
    return deliver(line.key, line.mensagem);
  }, [deliver]);
  /** Avisa que está escrevendo, no máximo uma vez a cada poucos segundos. */
  const tell = useCallback(() => {
    if (Date.now() - told.current < TYPING_MS) return;
    told.current = Date.now();
    ask("/api/pilot/chat", { method: "PATCH", body: { conversationId: id, typing: true } }).catch(() => undefined);
  }, [id]);
  return { lines, waiting, ready, error, gone, typing, send, retry, tell, reload: load };
}
