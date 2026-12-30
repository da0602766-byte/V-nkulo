"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { visitorExportWorksheet, type VisitorCustomField } from "../../lib/visitor-spreadsheet";
import { deleteLater } from "../later";
import { api, category, person, today, type Categoria, type Named, type Pessoa, type Raw } from "./data";
import type { Can, Contact, Store } from "./model";

type Data = { people: Pessoa[]; categories: Categoria[]; cells: Named[]; responsibles: Named[]; ministries: Named[]; fields: VisitorCustomField[] };
type Page = { permissions?: string[]; visitantes: Raw[]; celulas: Named[]; categorias: Raw[]; responsaveis: Named[]; ministerios: Named[]; campos: VisitorCustomField[] };
const NOTHING: Data = { people: [], categories: [], cells: [], responsibles: [], ministries: [], fields: [] };
const statusOf = (error: unknown) => Number((error as { status?: number })?.status) || 0;
export const abilitiesOf = (permissions: string[]): Can => ({
  create: permissions.includes("visitors.create"), edit: permissions.includes("visitors.edit"), archive: permissions.includes("visitors.deactivate"), remove: permissions.includes("visitors.deactivate"),
  contact: permissions.includes("followups.manage"), history: permissions.includes("followups.view"), categories: permissions.includes("visitor.categories.manage"), notes: permissions.includes("dashboard.view"),
});

/** A lista da comunidade. O que cada um pode fazer vem do servidor a cada leitura. */
export function useShared(initial: string[], name: string, on: boolean): Store & { drive: string; setDrive: (state: string) => void } {
  const [data, setData] = useState<Data | null>(null), [error, setError] = useState(""), [permissions, setPermissions] = useState(initial), [drive, setDrive] = useState("");
  const [gone, setGone] = useState<string[]>([]);
  const turn = useRef(0), busy = useRef(0), rows = useRef<Pessoa[]>([]);
  useEffect(() => { rows.current = data?.people || []; }, [data]);
  const reload = useCallback(async () => {
    const id = ++turn.current;
    try {
      const page = await api<Page>("/api/pilot/visitantes/pagina");
      if (id !== turn.current) return;
      if (page.permissions) setPermissions(page.permissions);
      setData({ people: page.visitantes.map(person), categories: page.categorias.map(category), cells: page.celulas, responsibles: page.responsaveis, ministries: page.ministerios, fields: page.campos }); setError("");
    } catch (cause) {
      if (id !== turn.current) return;
      setError((cause as Error).message);
      // Sem acesso, nada do que estava na tela pode continuar visível.
      if ([401, 403].includes(statusOf(cause))) setData(null);
    }
  }, []);
  useEffect(() => {
    if (!on) return;
    const first = window.setTimeout(() => void reload(), 0);
    const timer = window.setInterval(() => { if (document.visibilityState === "visible" && !busy.current) void reload(); }, 60000);
    return () => { window.clearTimeout(first); window.clearInterval(timer); turn.current += 1; };
  }, [on, reload]);
  useEffect(() => {
    if (!on) return;
    const controller = new AbortController();
    fetch("/api/pilot/visitantes/armazenamento", { cache: "no-store", signal: controller.signal }).then((response) => response.ok ? response.json() : null).then((value: { state?: string } | null) => { if (value?.state && !controller.signal.aborted) setDrive(value.state); }).catch(() => undefined);
    return () => controller.abort();
  }, [on]);

  const during = useCallback(async <T,>(work: () => Promise<T>) => { busy.current += 1; try { return await work(); } finally { busy.current -= 1; } }, []);
  const save = useCallback<Store["save"]>((target, { agora, ...body }) => during(async () => {
    // Desfazer age sobre a ficha como está agora; editar, sobre a que foi aberta.
    const revision = (agora ? rows.current.find((item) => item.id === target?.id) || target : target)?.raw._driveRevision;
    const result = await api<{ id?: number }>(`/api/pilot/visitantes${target ? `/${target.id}` : ""}`, target ? "PATCH" : "POST", revision === undefined ? body : { ...body, _visitorRevision: revision });
    await reload();
    return target ? target.id : String(result.id);
  }), [during, reload]);
  const contact = useCallback<Store["contact"]>((target, body) => during(async () => { await api("/api/pilot/acompanhamentos", "POST", { ...body, visitanteId: Number(target.id) }); await reload(); }), [during, reload]);
  const change = useCallback<Store["change"]>(async (list, action) => {
    if (action === "arquivar") {
      const ids = list.map((item) => item.id), back = (id: string) => setGone((current) => current.filter((item) => item !== id));
      setGone((current) => [...current, ...ids]);
      let left = ids.length;
      const cancels = ids.map((id) => deleteLater(`/api/pilot/visitantes/${id}`, {}, { done: () => { left -= 1; if (!left) void reload().then(() => ids.forEach(back)); }, failed: () => { back(id); void reload(); } }));
      return () => { cancels.forEach((cancel) => cancel()); ids.forEach(back); };
    }
    return during(async () => {
      let count = 0;
      try {
        for (const item of list) {
          await api(`/api/pilot/visitantes/${item.id}${action === "excluir" ? "?permanente=1" : ""}`, action === "excluir" ? "DELETE" : "PATCH", action === "reativar" ? { reativar: true } : action === "concluir" ? { proximaAcao: "", dataProximaAcao: "" } : undefined);
          count += 1;
        }
      } catch (cause) {
        if (!count) throw cause;
        throw new Error(`${count} de ${list.length} concluídas. ${(cause as Error).message}`);
      } finally { await reload(); }
      return null;
    });
  }, [during, reload]);
  const history = useCallback<Store["history"]>(async (target, cursor) => { const result = await api<{ acompanhamentos: Contact[]; nextCursor: number | null }>(`/api/pilot/acompanhamentos?visitanteId=${target.id}&limite=50${cursor ? `&cursor=${cursor}` : ""}`); return { list: result.acompanhamentos, next: result.nextCursor }; }, []);
  const exportFile = useCallback<Store["exportFile"]>(async (format, ids) => {
    const result = await api<{ rows: Record<string, string | number>[]; campos: VisitorCustomField[]; headers: string[] }>("/api/pilot/visitantes/exportar");
    const rows = ids ? result.rows.filter((row) => ids.includes(String(row.ID))) : result.rows, XLSX = await import("xlsx"), book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, visitorExportWorksheet(XLSX, rows, result.campos, result.headers, format), "Pessoas");
    XLSX.writeFile(book, `vinkulo-visitantes-${today()}.${format}`, { bookType: format });
    return rows.length;
  }, []);
  const can = useMemo(() => abilitiesOf(permissions), [permissions]);
  const shown = useMemo(() => { const all = data || NOTHING; return gone.length ? { ...all, people: all.people.map((item) => gone.includes(item.id) ? { ...item, arquivado: true } : item) } : all; }, [data, gone]);
  return { kind: "shared", name, can, ready: Boolean(data), error, reload, ...shown, save, contact, change, history, exportFile, drive, setDrive,
    removeNote: drive === "ACTIVE" ? "A ficha e o histórico saem da versão atual. Cópias e versões anteriores no Drive continuam existindo." : "A ficha e todo o histórico de contatos são apagados para sempre." };
}
