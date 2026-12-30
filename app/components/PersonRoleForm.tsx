"use client";

import { type FormEvent, useRef, useState } from "react";
import AppIcon from "./AppIcon";
import Sheet from "./Sheet";
import { PERMISSION_LABELS, type Person } from "../lib/people-look";
import "./people-role-editor.css";

const TITLE_CATEGORIES = [
  { label: "Formação", titles: ["ASPIRANTE"] },
  { label: "Liderança de células", titles: ["LÍDER", "SUPERVISOR DE CÉLULAS", "SUPERVISORA DE CÉLULAS"] },
  { label: "Cuidado e diaconia", titles: ["GESTOR DE CUIDADO", "GESTORA DE CUIDADO", "DIÁCONO", "DIACONISA"] },
  { label: "Ministérios", titles: ["COORDENADOR DE MINISTÉRIO", "COORDENADORA DE MINISTÉRIO", "EVANGELISTA", "MISSIONÁRIO", "MISSIONÁRIA"] },
  { label: "Pastoral", titles: ["PRESBÍTERO", "PRESBÍTERA", "PASTOR", "PASTORA", "BISPO", "BISPA"] },
  { label: "Administração", titles: ["SECRETÁRIO", "SECRETÁRIA"] },
] as const;

const BISHOP_TITLES: readonly string[] = ["BISPO", "BISPA"];

const HIERARCHY_PERMISSION_PRESETS: Record<string, string[]> = {
  "ASPIRANTE": [],
  "LÍDER": ["visitors.view", "visitors.create", "visitors.edit", "followups.view", "followups.manage", "cells.view", "events.view", "ministries.view", "schedules.view", "feed.publish"],
  "DIÁCONO": ["visitors.view", "followups.view", "events.view", "ministries.view", "schedules.view", "parking.view", "parking.report"],
  "DIACONISA": ["visitors.view", "followups.view", "events.view", "ministries.view", "schedules.view", "parking.view", "parking.report"],
  "PRESBÍTERO": ["visitors.view", "visitors.create", "visitors.edit", "followups.view", "followups.manage", "cells.view", "events.view", "events.manage", "ministries.view", "schedules.view", "schedules.manage", "feed.publish", "requests.manage"],
  "PRESBÍTERA": ["visitors.view", "visitors.create", "visitors.edit", "followups.view", "followups.manage", "cells.view", "events.view", "events.manage", "ministries.view", "schedules.view", "schedules.manage", "feed.publish", "requests.manage"],
  "PASTOR": ["visitors.view", "visitors.create", "visitors.edit", "followups.view", "followups.manage", "cells.view", "events.view", "events.manage", "ministries.view", "schedules.view", "schedules.manage", "parking.view", "feed.publish", "requests.manage"],
  "PASTORA": ["visitors.view", "visitors.create", "visitors.edit", "followups.view", "followups.manage", "cells.view", "events.view", "events.manage", "ministries.view", "schedules.view", "schedules.manage", "parking.view", "feed.publish", "requests.manage"],
  "COORDENADOR DE MINISTÉRIO": ["visitors.view", "followups.view", "cells.view", "events.view", "ministries.view", "schedules.view", "schedules.manage", "feed.publish"],
  "COORDENADORA DE MINISTÉRIO": ["visitors.view", "followups.view", "cells.view", "events.view", "ministries.view", "schedules.view", "schedules.manage", "feed.publish"],
  "SUPERVISOR DE CÉLULAS": ["visitors.view", "visitors.create", "visitors.edit", "followups.view", "followups.manage", "cells.view", "events.view", "ministries.view", "schedules.view"],
  "SUPERVISORA DE CÉLULAS": ["visitors.view", "visitors.create", "visitors.edit", "followups.view", "followups.manage", "cells.view", "events.view", "ministries.view", "schedules.view"],
  "GESTOR DE CUIDADO": ["visitors.view", "visitors.create", "visitors.edit", "followups.view", "followups.manage", "requests.manage"],
  "GESTORA DE CUIDADO": ["visitors.view", "visitors.create", "visitors.edit", "followups.view", "followups.manage", "requests.manage"],
};

const HIERARCHY_MODEL_COPY: Record<string, string> = {
  "LÍDER": "Acompanha pessoas, células, agenda e publicações locais.",
  "DIÁCONO": "Serve nas rotinas de apoio, agenda e estacionamento.",
  "DIACONISA": "Serve nas rotinas de apoio, agenda e estacionamento.",
  "PRESBÍTERO": "Coordena cuidado, agenda, escalas e atendimento de pedidos.",
  "PRESBÍTERA": "Coordena cuidado, agenda, escalas e atendimento de pedidos.",
  "PASTOR": "Tem uma base ampla para cuidado pastoral e operação da comunidade.",
  "PASTORA": "Tem uma base ampla para cuidado pastoral e operação da comunidade.",
  "COORDENADOR DE MINISTÉRIO": "Organiza ministérios, escalas, eventos e comunicação da equipe.",
  "COORDENADORA DE MINISTÉRIO": "Organiza ministérios, escalas, eventos e comunicação da equipe.",
  "SUPERVISOR DE CÉLULAS": "Acompanha líderes, pessoas e o ritmo de cuidado das células.",
  "SUPERVISORA DE CÉLULAS": "Acompanha líderes, pessoas e o ritmo de cuidado das células.",
  "GESTOR DE CUIDADO": "Centraliza visitantes, acompanhamentos e pedidos de cuidado.",
  "GESTORA DE CUIDADO": "Centraliza visitantes, acompanhamentos e pedidos de cuidado.",
};

const ACTIVITY_MODELS = [
  { title: "LÍDER", label: "Liderança local" },
  { title: "SUPERVISOR DE CÉLULAS", label: "Supervisão de células" },
  { title: "GESTOR DE CUIDADO", label: "Cuidado de pessoas" },
  { title: "DIÁCONO", label: "Diaconia e apoio" },
  { title: "COORDENADOR DE MINISTÉRIO", label: "Coordenação de ministério" },
  { title: "PRESBÍTERO", label: "Presbitério" },
  { title: "PASTOR", label: "Cuidado pastoral" },
  { title: "SECRETÁRIO", label: "Apoio administrativo" },
];

const PERMISSION_GROUPS = [
  { title: "Pessoas e cuidado", detail: "A página Visitantes libera a lista pessoal do oficial. O acesso à sua lista exige “Compartilhar lista”.", permissions: ["visitors.view", "visitors.create", "visitors.edit", "visitor.categories.manage", "followups.view", "followups.manage", "cells.view", "requests.manage"] },
  { title: "Agenda e equipes", detail: "Eventos, ministérios e escalas.", permissions: ["events.view", "events.manage", "ministries.view", "schedules.view", "schedules.manage"] },
  { title: "Diaconia e apoio", detail: "Rotinas de serviço e relatórios.", permissions: ["diaconia.view", "diaconia.checklist.update", "diaconia.manage", "diaconia.report", "parking.view", "parking.reserve", "parking.report"] },
  { title: "Comunicação", detail: "Publicações no mural da comunidade.", permissions: ["feed.publish"] },
];

/** Função e permissões em comunidades que ainda não definiram a hierarquia. */
export default function PersonRoleForm({ person, catalog, canAssignBishop, onSaved, onClose }: {
  person: Person; catalog: string[]; canAssignBishop: boolean; onSaved: (message: string) => void | Promise<void>; onClose: () => void;
}) {
  const startTitle = person.titulo_oficial || "LÍDER";
  const [permissionDraft, setPermissionDraft] = useState<string[]>(() => person.permissoes.split(",").filter(Boolean));
  const [presetTitle, setPresetTitle] = useState(startTitle);
  const [modelApplied, setModelApplied] = useState(false);
  const [officialTitle, setOfficialTitle] = useState(startTitle);
  const [isOfficial, setIsOfficial] = useState(Boolean(person.oficial));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const working = useRef(false);

  function applyHierarchyModel(title: string) {
    setPresetTitle(title);
    setModelApplied(true);
    setPermissionDraft((HIERARCHY_PERMISSION_PRESETS[title] || ["events.view", "ministries.view", "schedules.view"])
      .filter((permission) => catalog.includes(permission)));
  }

  async function saveOfficial(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (working.current) return;
    working.current = true; setSaving(true); setError("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/pilot/pessoas", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          membershipId: person.membership_id,
          oficial: isOfficial,
          papel: form.get("papel"),
          titulo: form.get("titulo"),
          permissions: form.getAll("permissions"),
        }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Não foi possível salvar a função.");
      await onSaved(`Função de ${person.nome} atualizada.`);
    } catch (cause) { setError((cause as Error).message); }
    finally { working.current = false; setSaving(false); }
  }

  return (
    <Sheet title={`Função de ${person.nome}`} wide busy={saving} onClose={onClose}>
      <form className="people-role-form" onSubmit={saveOfficial}>
        <div className="v-sheet-body rq-body people-role-editor">
          <p className="pp-mute">Permissões extras nunca ultrapassam as de quem está editando.</p>
              <label className="people-official-toggle">
                <input
                  type="checkbox"
                  checked={isOfficial}
                  onChange={(event) => setIsOfficial(event.target.checked)}
                />
                <span>
                  <strong>Esta pessoa é oficial da comunidade</strong>
                  <small>Ao desativar, volta a ser membro sem permissões extras.</small>
                </span>
              </label>
              {isOfficial && (
                <button type="button" className="people-remove-official" onClick={() => { setIsOfficial(false); setPermissionDraft([]); }}>
                  Remover título e permissões extras
                </button>
              )}
              {isOfficial ? <>
              <div className="people-role-grid">
                <label>
                  Papel no sistema
                  <select name="papel" defaultValue={person.papel}>
                    <option value="MEMBRO">Membro</option>
                    <option value="LIDER">Líder</option>
                    <option value="PASTOR">Pastoral</option>
                    <option value="ADMIN_COMUNIDADE">Administrador</option>
                  </select>
                </label>
                <label>
                  Título oficial
                  <select
                    name="titulo"
                    value={officialTitle}
                    onChange={(event) => setOfficialTitle(event.target.value)}
                  >
                    {TITLE_CATEGORIES.map((category) => (
                      <optgroup key={category.label} label={category.label}>
                        {category.titles.filter((title) => !BISHOP_TITLES.includes(title) || canAssignBishop || officialTitle === title).map((title) => <option key={title} value={title}>{title}</option>)}
                      </optgroup>
                    ))}
                  </select>
                </label>
              </div>
              <section className="people-activity-model" aria-labelledby="activity-model-title">
                <header><h3 id="activity-model-title">Modelo de atuação</h3><p>Comece com um conjunto de permissões e ajuste abaixo.</p></header>
                <details>
                  <summary><span><small>Modelo selecionado</small><strong>{ACTIVITY_MODELS.find(model => model.title === presetTitle)?.label || presetTitle}</strong></span><span className="people-model-change">Trocar <span aria-hidden="true">⌄</span></span></summary>
                  <div className="people-model-options" role="group" aria-label="Modelos de atuação">
                    {ACTIVITY_MODELS.map(model => <button type="button" key={model.title} aria-pressed={presetTitle === model.title} onClick={(event) => { setPresetTitle(model.title); setModelApplied(false); const chooser = event.currentTarget.closest("details"); if (chooser) { chooser.open = false; chooser.querySelector("summary")?.focus(); } }}><strong>{model.label}</strong><small>{HIERARCHY_MODEL_COPY[model.title] || "Consulta agenda, ministérios e escalas."}</small></button>)}
                  </div>
                </details>
                <p>{HIERARCHY_MODEL_COPY[presetTitle] || "Consulta agenda, ministérios e escalas."}</p>
                <footer><small>Altera apenas as permissões abaixo. O título e o papel são mantidos.</small><button type="button" onClick={() => applyHierarchyModel(presetTitle)}>Aplicar modelo</button></footer>
                {modelApplied && <p className="people-model-feedback" role="status">Modelo aplicado ao formulário. Revise as permissões e salve para confirmar.</p>}
              </section>
              <fieldset>
                <legend>Permissões concedidas</legend>
                <p className="people-permission-intro">A função no sistema define o teto de acesso. Ajuste abaixo apenas o que esta pessoa realmente precisa para servir.</p>
                <div className="people-permission-groups">
                  {PERMISSION_GROUPS.map((group) => {
                    const permissions = group.permissions.filter((permission) => (catalog).includes(permission));
                    if (!permissions.length) return null;
                    return <section key={group.title} className="people-permission-group"><header><strong>{group.title}</strong><small>{group.detail}</small></header><div className="people-permission-grid">
                      {permissions.map((permission) => <label key={permission}>
                        <input type="checkbox" name="permissions" value={permission} checked={permissionDraft.includes(permission)} onChange={(event) => setPermissionDraft((current) => event.target.checked ? [...new Set([...current, permission])] : current.filter((item) => item !== permission))} />
                        <span>{PERMISSION_LABELS[permission] || permission}</span>
                      </label>)}
                    </div></section>;
                  })}
                </div>
              </fieldset>
              </> : (
                <p className="people-official-removal-note">Ao salvar, o título oficial e todas as permissões extras serão removidos. A pessoa voltará a ser membro.</p>
              )}
              {error && <p className="v-note bad" role="alert"><AppIcon name="alert" size={20} /><span>{error}</span></p>}
        </div>
        <footer className="v-sheet-foot">
          <button type="button" className="v-btn" disabled={saving} onClick={onClose}>Cancelar</button>
          <button type="submit" className="v-btn act" disabled={saving}>{saving ? "Salvando…" : "Salvar função"}</button>
        </footer>
      </form>
    </Sheet>
  );
}
