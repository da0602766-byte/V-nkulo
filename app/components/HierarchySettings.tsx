"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { HIERARCHY_KEYS } from "../lib/community-hierarchy.mjs";
import ActionDialog from "./ActionDialog";
import HierarchyEditor, { ACCESS, startsAt, type HierarchyLevels } from "./HierarchyEditor";
import HierarchyIcon from "./HierarchyIcons";
import InternalSkeleton from "./InternalSkeleton";
import { useWorkspaceDraft } from "./WorkspaceDrafts";
import "./hierarchy.css";

type Settings = {
  active: boolean; version: number; levels: HierarchyLevels; modules: string[];
  counts: number[]; administrators: number; history: { changed: number; at: string; by: string }[]; error?: string;
};
type Impact = { affected: number; gains: Record<string, number>; losses: Record<string, number>; overrides: number };
type LegacyChoice = "SEGUIR" | "MANTER";

const people = (total: number) => `${total} ${total === 1 ? "pessoa" : "pessoas"}`;
async function send<T>(body: unknown): Promise<T> {
  const response = await fetch("/api/pilot/hierarquia", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(result.error || "Não foi possível salvar. Tente novamente.");
  return result;
}

export default function HierarchySettings() {
  const [data, setData] = useState<Settings | null>(null);
  const [draft, setDraft] = useState<HierarchyLevels | null>(null);
  const [impact, setImpact] = useState<Impact | null>(null);
  const [legacy, setLegacy] = useState<LegacyChoice>("SEGUIR");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const [revision, setRevision] = useState(0);
  const working = useRef(false);
  const changed = data && draft ? HIERARCHY_KEYS.filter((key) => data.levels[key] !== draft[key]) : [];
  const canSave = Boolean(data && (!data.active || changed.length));
  useWorkspaceDraft(Boolean(changed.length), "Hierarquia e permissões");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/pilot/hierarquia", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result = await response.json() as Settings;
        if (!response.ok || !result.levels) throw new Error(result.error || "Não foi possível carregar a hierarquia.");
        if (!controller.signal.aborted) { setData(result); setDraft(result.levels); setLoadError(""); }
      })
      .catch((cause: Error) => { if (!controller.signal.aborted) setLoadError(cause.message); });
    return () => controller.abort();
  }, [revision]);

  const run = useCallback(async (task: () => Promise<void>) => {
    if (working.current) return;
    working.current = true; setBusy(true); setError("");
    try { await task(); } catch (cause) { setError((cause as Error).message); }
    finally { working.current = false; setBusy(false); }
  }, []);

  const review = () => run(async () => { setMessage(""); setImpact(await send<Impact>({ levels: draft, preview: true })); });
  const save = () => run(async () => {
    const result = await send<{ affected: number }>({ levels: draft, version: data?.version, excecoes: impact?.overrides ? legacy : "MANTER" });
    setImpact(null);
    setMessage(result.affected ? `Permissões salvas. A mudança já vale para ${people(result.affected)}.` : "Permissões salvas.");
    setRevision((value) => value + 1);
  });

  if (loadError && !data) return <div className="community-settings-error"><p role="alert">{loadError}</p><button type="button" onClick={() => setRevision((value) => value + 1)}>Tentar novamente</button></div>;
  if (!data || !draft) return <InternalSkeleton label="Carregando a hierarquia…" variant="list" />;

  return (
    <section className="hq-settings" aria-labelledby="hq-settings-title">
      <header>
        <h2 id="hq-settings-title">Hierarquia e permissões</h2>
        <p className="hq-muted">Escolha em que nível cada acesso começa. Ele vale dali para cima.</p>
      </header>
      {!data.active && <p className="hq-note"><HierarchyIcon name="hie" size={20} /><span>Esta comunidade ainda usa as regras antigas. Nada muda até você tocar em <strong>Ativar hierarquia</strong>.</span></p>}
      <HierarchyEditor levels={draft} onChange={(next) => { setDraft(next); setMessage(""); setError(""); }} modules={data.modules} counts={data.counts} disabled={busy} />
      {data.administrators > 0 && <p className="hq-note" style={{ marginTop: 10 }}><HierarchyIcon name="mod" size={20} /><span>{data.administrators === 1 ? "1 pessoa administra" : `${data.administrators} pessoas administram`} a comunidade com você: têm todos os acessos, menos os assuntos pastorais.</span></p>}
      {message && <p className="hq-note" role="status" style={{ marginTop: 10 }}><HierarchyIcon name="certo" size={20} /><span>{message}</span></p>}
      {error && !impact && <p className="hq-error" role="alert">{error}</p>}
      {canSave && (
        <div className="hq-savebar">
          {changed.length > 0 && <button type="button" disabled={busy} onClick={() => { setDraft(data.levels); setError(""); }}>Descartar</button>}
          <button type="button" className="primary" disabled={busy} onClick={() => void review()}>{busy ? "Conferindo…" : data.active ? "Revisar e salvar" : "Ativar hierarquia"}</button>
        </div>
      )}
      {data.history.length > 0 && (
        <details className="hq-history"><summary>Últimas mudanças</summary><ul>{data.history.map((entry, index) => (
          <li key={`${entry.at}-${index}`}><span>{entry.by} mudou {entry.changed === 1 ? "1 permissão" : `${entry.changed} permissões`}</span><time className="hq-muted" dateTime={entry.at}>{when(entry.at)}</time></li>
        ))}</ul></details>
      )}

      {impact && (
        <ActionDialog title={data.active ? "O que vai mudar" : "Ativar a hierarquia"} busy={busy} failed={Boolean(error)} onClose={() => { setImpact(null); setError(""); }}>
          <div className="hq-dialog">
            <p>{impact.affected ? `${people(impact.affected)} ${impact.affected === 1 ? "terá" : "terão"} acessos diferentes.` : "Ninguém ganha nem perde acesso agora."}</p>
            <ul className="hq-changes">
              {HIERARCHY_KEYS.filter((key) => changed.includes(key) || impact.gains[key] || impact.losses[key]).map((key) => (
                <li key={key}>
                  <span className="hq-icon"><HierarchyIcon name={key} /></span>
                  <span className="hq-grow"><strong>{ACCESS[key].label}</strong><span className="hq-muted">{startsAt(draft[key])}</span></span>
                  {impact.gains[key] > 0 && <span className="hq-more">+{impact.gains[key]}</span>}
                  {impact.losses[key] > 0 && <span className="hq-less">−{impact.losses[key]}</span>}
                </li>
              ))}
            </ul>
            {impact.overrides > 0 && (
              <div role="radiogroup" aria-label="Permissões individuais antigas" style={{ display: "grid", gap: 8 }}>
                <p>{people(impact.overrides)} {impact.overrides === 1 ? "tem" : "têm"} permissões dadas uma a uma, antes da hierarquia.</p>
                <label className="hq-choice"><input type="radio" name="hq-legacy" checked={legacy === "SEGUIR"} onChange={() => setLegacy("SEGUIR")} /><span><strong>Seguir só a hierarquia</strong><small className="hq-muted">Recomendado. Retira as permissões antigas e guarda o registro do que havia.</small></span></label>
                <label className="hq-choice"><input type="radio" name="hq-legacy" checked={legacy === "MANTER"} onChange={() => setLegacy("MANTER")} /><span><strong>Manter as antigas também</strong><small className="hq-muted">Essas pessoas podem continuar com mais acesso do que o nível delas.</small></span></label>
              </div>
            )}
            {error && <p role="alert">{error}</p>}
          </div>
          <footer>
            <button type="button" disabled={busy} onClick={() => { setImpact(null); setError(""); }}>Voltar</button>
            <button type="button" className="hq-primary" disabled={busy} onClick={() => void save()}>{busy ? "Salvando…" : data.active ? "Salvar permissões" : "Ativar"}</button>
          </footer>
        </ActionDialog>
      )}
    </section>
  );
}

function when(value: string) {
  // O banco guarda UTC sem o "Z".
  const date = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value.replace(" ", "T")}Z`);
  return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(date);
}
