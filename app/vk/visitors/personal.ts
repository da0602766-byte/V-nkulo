"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { authorizeGoogle } from "../../lib/google-authorization-client";
import { addPersonalContact, changePersonalPeople, personalEvent, savePersonalPerson, validatePersonalVisitors, PERSONAL_MAX_BYTES, type PersonalVisitors } from "../../lib/personal-visitors";
import { api, category, person, today } from "./data";
import type { Can, Store } from "./model";
import { initializePersonalLocal, readPersonalLocal, savePersonalLocal } from "./personal-local";

export type Place = "LOCAL" | "GOOGLE_DRIVE";
export type Storage = { provider: Place | null; revision: number; userId: number; communityId: number; googleAvailable: boolean; googleConnected: boolean; googleEmail: string | null; folderUrl: string | null; document?: PersonalVisitors };
const ALL: Can = { create: true, edit: true, archive: true, remove: true, contact: true, history: true, categories: false, notes: false };
const statusOf = (error: unknown) => Number((error as { status?: number })?.status) || 0;

/** A lista de cada um: fica no aparelho ou no Drive da própria pessoa. */
export function usePersonal(userId: number, communityId: number, author: string, on: boolean, editing: boolean) {
  const endpoint = `/api/pilot/visitantes/pessoal?usuario=${userId}&comunidade=${communityId}`;
  const [storage, setStorage] = useState<Storage | null>(null), [doc, setDoc] = useState<PersonalVisitors | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState(""), [moved, setMoved] = useState(false);
  const pending = useRef(false), turn = useRef(0), latest = useRef({ doc, storage, editing });
  useEffect(() => { latest.current = { doc, storage, editing }; });
  const lock = useCallback(() => { setDoc(null); setStorage(null); }, []);
  const open = useCallback(async (state: Storage) => state.provider === "GOOGLE_DRIVE" ? (await api<Storage>(`${endpoint}&dados=1`)).document || null : state.provider === "LOCAL" ? readPersonalLocal(userId, communityId) : null, [endpoint, userId, communityId]);
  const reload = useCallback(async () => {
    const id = ++turn.current;
    setLoading(true);
    try {
      const state = await api<Storage>(endpoint), value = await open(state);
      if (id !== turn.current) return;
      setStorage(state); setDoc(value); setError(""); setMoved(false);
    } catch (cause) { if (id === turn.current) { setError((cause as Error).message); if ([401, 403, 409].includes(statusOf(cause))) lock(); } }
    finally { if (id === turn.current) setLoading(false); }
  }, [endpoint, open, lock]);
  useEffect(() => { if (!on) return; const timer = window.setTimeout(() => void reload(), 0); return () => { window.clearTimeout(timer); turn.current += 1; }; }, [on, reload]);
  // Confere o acesso e a versão do Drive sem baixar de novo o que não mudou.
  useEffect(() => {
    if (!on || loading) return;
    let active = true, checking = false;
    const check = async () => {
      if (document.visibilityState !== "visible" || pending.current || checking) return;
      checking = true;
      const id = turn.current, valid = () => active && id === turn.current && !pending.current, now = latest.current;
      try {
        const state = await api<Storage>(endpoint);
        if (!valid()) return;
        if (state.provider === now.storage?.provider && !(state.provider === "GOOGLE_DRIVE" && (!now.doc || state.revision !== now.doc.revision))) { setStorage(state); return; }
        if (latest.current.editing) { setMoved(true); return; }
        const value = await open(state);
        if (valid()) { setStorage(state); setDoc(value); setError(""); }
      } catch (cause) { if (valid()) { setError((cause as Error).message); if ([401, 403, 409].includes(statusOf(cause))) lock(); } } finally { checking = false; }
    };
    const timer = window.setInterval(() => void check(), 60000), focus = () => void check();
    window.addEventListener("focus", focus);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("focus", focus); };
  }, [on, loading, endpoint, open, lock]);

  const alone = useCallback(async <T,>(work: () => Promise<T>): Promise<T> => {
    if (pending.current) throw new Error("Aguarde terminar o que está sendo salvo.");
    pending.current = true; turn.current += 1; setLoading(false);
    try { return await work(); } catch (cause) { if ([401, 403].includes(statusOf(cause))) lock(); throw cause; } finally { pending.current = false; }
  }, [lock]);
  const write = useCallback((edit: (next: PersonalVisitors) => void) => alone(async () => {
    const { doc: now, storage: place } = latest.current;
    if (!now || !place?.provider) throw new Error("Escolha onde guardar seus cadastros.");
    const current = await api<Storage>(endpoint);
    if (current.provider !== place.provider) throw new Error("O lugar onde a lista fica mudou em outra aba. Atualize antes de salvar.");
    const next = structuredClone(now); edit(next); validatePersonalVisitors(next, userId, communityId);
    const saved = place.provider === "LOCAL" ? await savePersonalLocal(next, now.revision) : (await api<{ document: PersonalVisitors }>(endpoint, "PATCH", { revision: now.revision, document: next })).document;
    latest.current = { ...latest.current, doc: saved }; setDoc(saved);
  }), [alone, endpoint, userId, communityId]);

  const connect = useCallback(() => alone(() => authorizeGoogle(endpoint, { action: "authorize" })), [alone, endpoint]);
  /** Escolhe onde a lista fica. Passar para o Drive leva só a lista desta conta. */
  const choose = useCallback((place: Place) => alone(async () => {
    const state = await api<Storage>(endpoint); setStorage(state);
    if (place === "GOOGLE_DRIVE" && !state.googleConnected) { await authorizeGoogle(endpoint, { action: "authorize" }); return false; }
    if (place === "LOCAL") {
      await api(endpoint, "POST", { action: "local" });
      setDoc(await initializePersonalLocal(userId, communityId)); setStorage({ ...state, provider: "LOCAL" });
    } else {
      const now = latest.current.doc, result = await api<{ document: PersonalVisitors }>(endpoint, "POST", { action: "drive", ...(now ? { document: now } : {}) });
      setDoc(result.document); setStorage({ ...state, provider: "GOOGLE_DRIVE", revision: result.document.revision });
    }
    return true;
  }), [alone, endpoint, userId, communityId]);
  const readBackup = useCallback(async (file: File) => { if (file.size > PERSONAL_MAX_BYTES) throw new Error("O backup passa de 4 MB."); let value: unknown; try { value = JSON.parse(await file.text()); } catch { throw new Error("Este arquivo não é um backup da sua lista."); } validatePersonalVisitors(value, userId, communityId); return value; }, [userId, communityId]);
  const restore = useCallback((backup: PersonalVisitors) => alone(async () => {
    const state = await api<Storage>(endpoint);
    if (state.provider !== "LOCAL") throw new Error("O lugar onde a lista fica mudou. Atualize a página.");
    const next = structuredClone(backup); personalEvent(next, "Backup restaurado.");
    setDoc(await savePersonalLocal(next, latest.current.doc?.revision ?? null));
  }), [alone, endpoint]);
  const backup = useCallback(() => {
    if (!doc) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" })), link = document.createElement("a");
    link.href = url; link.download = `meus-visitantes-${today()}.json`; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [doc]);

  const people = useMemo(() => doc?.people.map(person) || [], [doc]);
  const categories = useMemo(() => [...new Set(people.map((item) => item.categoria).filter(Boolean))].map((nome, index) => category({ id: index + 1, nome: nome! })), [people]);
  const cells = useMemo(() => [...new Set(people.map((item) => item.celula).filter(Boolean))].map((nome, index) => ({ id: index + 1, nome: nome! })), [people]);
  const save = useCallback<Store["save"]>(async (target, body) => { let id = 0; await write((next) => { id = savePersonalPerson(next, body, target ? Number(target.id) : undefined); }); return String(id); }, [write]);
  const contact = useCallback<Store["contact"]>((target, body) => write((next) => addPersonalContact(next, { ...body, visitanteId: Number(target.id) }, author)), [write, author]);
  const change = useCallback<Store["change"]>(async (list, action) => {
    const ids = list.map((item) => Number(item.id));
    await write((next) => changePersonalPeople(next, ids, action));
    return action === "arquivar" ? () => { void write((next) => { for (const row of next.people) if (ids.includes(Number(row.id))) row.ativo = 1; personalEvent(next, `${ids.length} ficha(s) de volta à lista.`); }).catch((cause: Error) => setError(cause.message)); } : null;
  }, [write]);
  const history = useCallback<Store["history"]>(async (target, cursor) => {
    const list = (doc?.contacts || []).filter((item) => String(item.visitante_id) === target.id && (!cursor || item.id < cursor)).sort((a, b) => b.id - a.id);
    return { list: list.slice(0, 50), next: list.length > 50 ? list[49].id : null };
  }, [doc]);
  const exportFile = useCallback<Store["exportFile"]>(async (format, ids) => {
    const XLSX = await import("xlsx"), rows = people.filter((item) => !ids || ids.includes(item.id)).map((item) => ({ Nome: item.nome, Telefone: item.telefone || "", Email: item.email || "", "Responsável": item.responsavel || "", "Próxima ação": item.proximaAcao || "", Prazo: item.prazo || "", "Próximo contato": item.retorno || "" }));
    const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows), "Pendências"); XLSX.writeFile(book, `minhas-pendencias-${today()}.${format}`, { bookType: format });
    return rows.length;
  }, [people]);
  const store: Store = { kind: "personal", name: "Minha lista pessoal", can: ALL, ready: Boolean(doc), error, reload, people, categories, cells, responsibles: [], ministries: [], fields: [], save, contact, change, history, exportFile,
    removeNote: "A ficha e os contatos saem desta lista. Backups já baixados e versões antigas no Drive continuam existindo." };
  return { store, storage, doc, loading, moved, choose, connect, backup, readBackup, restore };
}
export type Personal = ReturnType<typeof usePersonal>;
