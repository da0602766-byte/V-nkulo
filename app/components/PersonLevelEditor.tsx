"use client";

import { useId, useRef, useState } from "react";
import {
  HIERARCHY_KEYS, HIERARCHY_LEVELS, accessForLevel, hierarchyLevel, parseAccessExceptions,
} from "../lib/community-hierarchy.mjs";
import { formatOfficialTitle } from "../lib/official-badge";
import { ACCESS, type HierarchyLevels } from "./HierarchyEditor";
import HierarchyIcon from "./HierarchyIcons";
import HierarchyMedal from "./HierarchyMedal";
import "./hierarchy.css";

export type LevelPerson = { membership_id: number; nome: string; papel: string; titulo_oficial: string; permissoes: string; communityOwner?: boolean };
type Result = { error?: string; nivel?: number; titulo?: string };

// Funções que não são um nível: quem as tem continua Membro na hierarquia.
const FUNCTIONS = [
  "LÍDER", "SUPERVISOR DE CÉLULAS", "SUPERVISORA DE CÉLULAS", "GESTOR DE CUIDADO", "GESTORA DE CUIDADO",
  "COORDENADOR DE MINISTÉRIO", "COORDENADORA DE MINISTÉRIO", "EVANGELISTA", "MISSIONÁRIO", "MISSIONÁRIA", "SECRETÁRIO", "SECRETÁRIA",
];

function titleFor(level: number, current: string, position = 0) {
  if (level === 0) return FUNCTIONS.includes(current) ? current : "";
  const options: readonly string[] = HIERARCHY_LEVELS[level].titles;
  return options.includes(current) ? current : options[Math.min(position, options.length - 1)];
}

export default function PersonLevelEditor({ person, levels, highest, canGrantExceptions, onSaved, onCancel }: {
  person: LevelPerson;
  levels: HierarchyLevels;
  /** Nível mais alto que quem está usando pode dar. O servidor confere de novo. */
  highest: number;
  canGrantExceptions: boolean;
  onSaved: (message: string) => void | Promise<void>;
  onCancel: () => void;
}) {
  const before = hierarchyLevel(person.titulo_oficial, person.papel);
  const current = String(person.titulo_oficial || "").trim().toUpperCase();
  // Dono e administradores não recebem acesso pelo nível: ele só muda o destaque.
  const administrator = Boolean(person.communityOwner) || ["ADMIN_COMUNIDADE", "SUPERADMIN"].includes(person.papel);
  const grantable = (key: string, value: number) => administrator ? key === "pas" && !person.communityOwner : levels[key] > value;
  const originalExceptions = parseAccessExceptions(person.permissoes);
  const [level, setLevel] = useState<number>(before);
  const [title, setTitle] = useState(() => titleFor(before, current));
  const [leads, setLeads] = useState(person.papel === "LIDER");
  const [exceptions, setExceptions] = useState<string[]>(originalExceptions);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const working = useRef(false);
  const name = useId();
  const titles: readonly string[] = HIERARCHY_LEVELS[level].titles;
  const hasTitle = level > 0 || Boolean(title);
  // Uma liberação individual só pesa quando o nível ainda não dá aquele acesso.
  const active = hasTitle ? exceptions.filter((key) => grantable(key, level)) : [];
  const old = accessForLevel(levels, before, originalExceptions);
  const next = accessForLevel(levels, level, active);
  const gains = next.filter((key) => !old.includes(key));
  const losses = old.filter((key) => !next.includes(key));
  const label = titles.includes(title) ? formatOfficialTitle(title) : HIERARCHY_LEVELS[level].label;

  function chooseLevel(value: number) {
    setLevel(value); setError("");
    // Mantém o feminino ou o masculino que a pessoa já usava.
    setTitle(titleFor(value, current, Math.max(titles.indexOf(title), 0)));
  }

  // Na escada, quem só lidera uma equipe é Membro com a função Líder.
  function toggleLeads() {
    if (level === 0 && !leads && !title) setTitle("LÍDER");
    if (level === 0 && leads && title === "LÍDER") setTitle("");
    setLeads(!leads);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (working.current) return;
    working.current = true; setSaving(true); setError("");
    try {
      const response = await fetch("/api/pilot/pessoas", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          membershipId: person.membership_id, nivel: level, titulo: title, lidera: leads,
          ...(canGrantExceptions && !person.communityOwner ? { acessos: active } : {}),
        }),
      });
      const result = await response.json().catch(() => ({})) as Result;
      if (!response.ok) throw new Error(result.error || "Não foi possível salvar o nível.");
      await onSaved(level === before ? `${person.nome}: acessos atualizados.` : `${person.nome} agora é ${label}.`);
    } catch (cause) { setError((cause as Error).message); }
    finally { working.current = false; setSaving(false); }
  }

  return (
    <form onSubmit={save}>
      <div className="v-sheet-body hq-person">
      <p className="hq-muted">{person.nome}. Os acessos vêm do nível escolhido.</p>
      {administrator && <p className="hq-note"><HierarchyIcon name="mod" size={20} /><span>{person.communityOwner ? "Responsável pela comunidade: tem todos os acessos. O nível muda só o destaque do nome." : "Administra a comunidade: tem todos os acessos, menos os assuntos pastorais. O nível muda só o destaque do nome."}</span></p>}
      <fieldset className="hq-picker">
        <legend>Nível</legend>
        {HIERARCHY_LEVELS.map((item, index) => (
          <label key={item.key}>
            <input type="radio" name={`${name}-nivel`} checked={level === index} disabled={saving || (index > highest && index !== before)} onChange={() => chooseLevel(index)} />
            <HierarchyMedal level={index} size={34} />{item.label}
          </label>
        ))}
      </fieldset>
      {highest < 5 && <p className="hq-muted">Você pode dar até {HIERARCHY_LEVELS[Math.max(0, highest)].label}.</p>}
      {level > 0 && titles.length > 1 && (
        <div className="hq-switch" role="group" aria-label="Como chamar">
          {titles.map((item) => <button key={item} type="button" disabled={saving} aria-pressed={title === item} onClick={() => setTitle(item)}>{formatOfficialTitle(item)}</button>)}
        </div>
      )}
      {level === 0 && (
        <label className="hq-field">Função na comunidade
          <select value={title} disabled={saving} onChange={(event) => setTitle(event.target.value)}>
            <option value="">Sem função</option>
            {FUNCTIONS.map((item) => <option key={item} value={item}>{formatOfficialTitle(item)}</option>)}
          </select>
        </label>
      )}
      {level < 4 && !administrator && (
        <button type="button" className="hq-row" role="switch" aria-checked={leads} disabled={saving} onClick={toggleLeads}>
          <span className="hq-icon"><HierarchyIcon name="esc" /></span>
          <span className="hq-grow"><strong>Lidera uma equipe ou célula</strong><span className="hq-muted">Cuida só do que está sob sua responsabilidade</span></span>
          <span className="hq-toggle" />
        </button>
      )}
      {!administrator && (
        <section aria-live="polite">
          <h3>O que muda</h3>
          {gains.length + losses.length > 0
            ? <ul className="hq-diff">{gains.map((key) => <li key={key} className="hq-more">+ {ACCESS[key].label}</li>)}{losses.map((key) => <li key={key} className="hq-less">− {ACCESS[key].label}</li>)}</ul>
            : <p className="hq-muted">Os acessos continuam os mesmos.</p>}
        </section>
      )}
      {canGrantExceptions && !person.communityOwner && (
        <details className="hq-inherited">
          <summary>Liberar só para esta pessoa{active.length > 0 && <span className="hq-tag">{active.length}</span>}<HierarchyIcon name="abrir" size={17} /></summary>
          <div style={{ padding: "0 14px 10px" }}>
            {!hasTitle && <p className="hq-muted">Dê um nível ou uma função antes de liberar um acesso.</p>}
            {HIERARCHY_KEYS.filter((key) => grantable(key, level)).map((key) => (
              <button key={key} type="button" className="hq-row" role="switch" aria-checked={active.includes(key)} disabled={saving || !hasTitle}
                onClick={() => setExceptions((items) => items.includes(key) ? items.filter((item) => item !== key) : [...items, key])}>
                <span className="hq-icon"><HierarchyIcon name={key} /></span>
                <span className="hq-grow"><strong>{ACCESS[key].label}</strong>{ACCESS[key].consequence && <span className="hq-muted">Esta pessoa {ACCESS[key].consequence}</span>}</span>
                <span className="hq-toggle" />
              </button>
            ))}
          </div>
        </details>
      )}
      {error && <p className="hq-error" role="alert">{error}</p>}
      </div>
      <footer className="v-sheet-foot">
        <button type="button" className="v-btn" disabled={saving} onClick={onCancel}>Cancelar</button>
        <button type="submit" className="v-btn act" disabled={saving}>{saving ? "Salvando…" : "Salvar"}</button>
      </footer>
    </form>
  );
}
