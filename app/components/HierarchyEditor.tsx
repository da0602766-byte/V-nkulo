"use client";

import { useId, useRef, useState } from "react";
import {
  HIERARCHY_ACCESS, HIERARCHY_KEYS, HIERARCHY_LEVELS, HIERARCHY_MODELS, OWNER_ONLY, hierarchyModel,
} from "../lib/community-hierarchy.mjs";
import ActionDialog from "./ActionDialog";
import HierarchyIcon from "./HierarchyIcons";
import HierarchyMedal from "./HierarchyMedal";
import "./hierarchy.css";

export type HierarchyLevels = Record<string, number>;
type Access = { label: string; group: string; detail: string; module?: string; sensitive?: boolean; consequence?: string };
type Model = { label: string; detail: string; levels: HierarchyLevels };
export const ACCESS = HIERARCHY_ACCESS as unknown as Record<string, Access>;
const MODELS = HIERARCHY_MODELS as unknown as Record<string, Model>;

export function startsAt(level: number) {
  if (level >= OWNER_ONLY) return "Só com você";
  if (level === 5) return "Só Bispo";
  return level ? `De ${HIERARCHY_LEVELS[level].label} para cima` : "Todos os níveis";
}
export const accessCount = (total: number) => total ? `${total} ${total === 1 ? "acesso" : "acessos"}` : "nenhum acesso";

export function groupAccess(keys: string[]) {
  const groups = new Map<string, string[]>();
  for (const key of keys) groups.set(ACCESS[key].group, [...(groups.get(ACCESS[key].group) || []), key]);
  return [...groups];
}

/**
 * Escada de níveis. Cada acesso tem um nível em que começa e vale dali para
 * cima. Controlado por quem usa: a contratação e as configurações salvam cada
 * uma do seu jeito, e o servidor confere tudo de novo.
 */
export default function HierarchyEditor({ levels, onChange, modules, counts, disabled = false }: {
  levels: HierarchyLevels;
  onChange: (levels: HierarchyLevels) => void;
  modules: readonly string[];
  counts?: number[];
  disabled?: boolean;
}) {
  const [level, setLevel] = useState(2);
  const [compare, setCompare] = useState(false);
  const [confirming, setConfirming] = useState<{ key: string; level: number } | null>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const name = useId();
  const keys = HIERARCHY_KEYS.filter((key) => !ACCESS[key].module || modules.includes(ACCESS[key].module as string));
  const total = (value: number) => keys.filter((key) => levels[key] <= value).length;
  const inherited = keys.filter((key) => levels[key] < level);
  const own = keys.filter((key) => levels[key] >= level);
  const model = hierarchyModel(levels);
  const current = HIERARCHY_LEVELS[level];

  function apply(key: string, next: number) { onChange({ ...levels, [key]: next }); }
  // Liberar algo sensível para os primeiros níveis merece uma pausa.
  function choose(key: string, next: number) {
    if (disabled || next === levels[key]) return;
    if (ACCESS[key].sensitive && next < 1) return;
    if (ACCESS[key].sensitive && next < 3 && next < levels[key]) setConfirming({ key, level: next });
    else apply(key, next);
  }
  function show(next: number) { if (next >= 0 && next < HIERARCHY_LEVELS.length) { setLevel(next); setCompare(false); } }
  function describe(key: string) {
    const start = levels[key];
    if (ACCESS[key].sensitive && level === 0) return "Não vale para quem acabou de entrar";
    return start > level && start < OWNER_ONLY ? `Começa em ${HIERARCHY_LEVELS[start].label}` : startsAt(start);
  }

  return (
    <div className="hq-editor">
      <div className="hq-stairs" role="group" aria-label="Níveis da hierarquia">
        {HIERARCHY_LEVELS.map((item, index) => (
          <button key={item.key} type="button" aria-pressed={level === index && !compare} onClick={() => show(index)}
            aria-label={`${item.label}${item.metal ? `, ${item.metal.toLowerCase()}` : ""}, ${accessCount(total(index))}`}>
            <HierarchyMedal level={index} size={36} />
            <span className="hq-bar" data-h={index} style={{ "--hq-bar": `${30 + index * 8 + total(index) * 2.1}px`, animationDelay: `${index * 45}ms` } as React.CSSProperties}>{total(index)}</span>
            <small>{item.label}</small>
          </button>
        ))}
      </div>

      <div className="hq-chips" role="group" aria-label="Modelos prontos">
        {Object.entries(MODELS).map(([key, item]) => (
          <button key={key} type="button" disabled={disabled} aria-pressed={model === key} onClick={() => onChange({ ...item.levels })}>{item.label}</button>
        ))}
      </div>
      <p className="hq-muted hq-model-note" role="status">{model ? MODELS[model].detail : "Ajustado por você"}</p>

      <div className="hq-switch" role="group" aria-label="Como mostrar">
        <button type="button" aria-pressed={!compare} onClick={() => setCompare(false)}>Por hierarquia</button>
        <button type="button" aria-pressed={compare} onClick={() => setCompare(true)}>Comparar</button>
      </div>

      {compare ? (
        <div className="hq-body">
          <p className="hq-muted">Toque no nível em que cada acesso começa.</p>
          {groupAccess(keys).map(([group, items]) => (
            <section key={group} aria-label={group}>
              <h4 className="hq-group">{group}</h4>
              {items.map((key) => (
                <fieldset key={key} className="hq-compare" disabled={disabled}>
                  <legend>{ACCESS[key].label}<span className="hq-muted">{startsAt(levels[key])}</span></legend>
                  <div className="hq-dots">
                    {[0, 1, 2, 3, 4, 5, OWNER_ONLY].map((value) => (
                      <label key={value} className={`${value >= levels[key] && (value < OWNER_ONLY || levels[key] === OWNER_ONLY) ? "on" : ""}${value === levels[key] ? " first" : ""}`}>
                        <input type="radio" name={`${name}-${key}`} checked={levels[key] === value} disabled={Boolean(ACCESS[key].sensitive) && value === 0}
                          onChange={() => choose(key, value)} aria-label={startsAt(value)} />
                        {value === OWNER_ONLY ? <span className="hq-lock"><HierarchyIcon name="cadeado" size={16} /></span> : <HierarchyMedal level={value} size={26} />}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
            </section>
          ))}
        </div>
      ) : (
        <div className="hq-body"
          onPointerDown={(event) => { touch.current = event.pointerType === "mouse" ? null : { x: event.clientX, y: event.clientY }; }}
          onPointerCancel={() => { touch.current = null; }}
          onPointerUp={(event) => {
            const start = touch.current; touch.current = null;
            if (!start) return;
            const distance = event.clientX - start.x;
            if (Math.abs(distance) > 64 && Math.abs(event.clientY - start.y) < 44) show(level + (distance < 0 ? 1 : -1));
          }}>
          <div className="hq-level-head">
            <button type="button" className="hq-arrow" disabled={level === 0} onClick={() => show(level - 1)} aria-label="Nível anterior"><HierarchyIcon name="voltar" size={22} /></button>
            <HierarchyMedal key={level} level={level} size={42} shine />
            <span aria-live="polite"><strong>{current.label}</strong><span className="hq-muted">{[current.metal, accessCount(total(level)), counts ? `${counts[level]} ${counts[level] === 1 ? "pessoa" : "pessoas"}` : ""].filter(Boolean).join(" · ")}</span></span>
            <button type="button" className="hq-arrow" disabled={level === HIERARCHY_LEVELS.length - 1} onClick={() => show(level + 1)} aria-label="Próximo nível"><HierarchyIcon name="avancar" size={22} /></button>
          </div>
          {level === 0 && <p className="hq-note"><HierarchyIcon name="certo" size={20} /><span>Todo membro já vê o mural e a agenda, faz pedidos, confirma escala e fala com a liderança.</span></p>}
          {inherited.length > 0 && (
            <details className="hq-inherited">
              <summary>
                <span className="hq-stack">{[...new Set(inherited.map((key) => levels[key]))].sort().map((value) => <HierarchyMedal key={value} level={value} size={24} />)}</span>
                {inherited.length === 1 ? "1 acesso já vem de baixo" : `${inherited.length} acessos já vêm de baixo`}
                <HierarchyIcon name="abrir" size={17} />
              </summary>
              <ul>{inherited.map((key) => (
                <li key={key}><button type="button" onClick={() => show(levels[key])}><HierarchyMedal level={levels[key]} size={22} /><span className="hq-grow">{ACCESS[key].label}</span><span className="hq-muted">{HIERARCHY_LEVELS[levels[key]].label}</span></button></li>
              ))}</ul>
            </details>
          )}
          {groupAccess(own).map(([group, items]) => (
            <section key={group} aria-label={group}>
              <h4 className="hq-group">{group}</h4>
              {items.map((key) => {
                const blocked = Boolean(ACCESS[key].sensitive) && level === 0;
                return (
                  <button key={key} type="button" className="hq-row" role="switch" aria-checked={levels[key] <= level} disabled={disabled || blocked}
                    onClick={() => choose(key, levels[key] <= level ? level + 1 : level)}>
                    <span className="hq-icon"><HierarchyIcon name={key} /></span>
                    <span className="hq-grow"><strong>{ACCESS[key].label}</strong><span className="hq-muted">{[ACCESS[key].detail, describe(key)].filter(Boolean).join(". ")}</span></span>
                    {blocked ? <HierarchyIcon name="cadeado" size={18} /> : <span className="hq-toggle" />}
                  </button>
                );
              })}
            </section>
          ))}
        </div>
      )}

      <div className="hq-always"><span className="hq-icon"><HierarchyIcon name="cadeado" /></span><span className="hq-grow"><strong>Sempre com você</strong><span className="hq-muted">Plano, permissões e encerramento da comunidade</span></span></div>

      {confirming && (
        <ActionDialog title={`Liberar para ${HIERARCHY_LEVELS[confirming.level].label.toLowerCase()}?`} onClose={() => setConfirming(null)}>
          <div className="hq-dialog center">
            <HierarchyMedal level={confirming.level} size={72} shine />
            <p>Todo {HIERARCHY_LEVELS[confirming.level].label.toLowerCase()} {ACCESS[confirming.key].consequence}.</p>
            <p className="hq-muted">Para uma pessoa só, abra Pessoas e libere apenas esse acesso para ela.</p>
          </div>
          <footer>
            <button type="button" onClick={() => setConfirming(null)}>Agora não</button>
            <button type="button" className="hq-primary" onClick={() => { apply(confirming.key, confirming.level); setConfirming(null); }}>Liberar</button>
          </footer>
        </ActionDialog>
      )}
    </div>
  );
}
