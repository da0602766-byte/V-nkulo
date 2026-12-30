"use client";

import { useEffect, useState } from "react";
import { HIERARCHY_LEVELS } from "../lib/community-hierarchy.mjs";
import { ACCESS, accessCount } from "./HierarchyEditor";
import HierarchyIcon from "./HierarchyIcons";
import HierarchyMedal from "./HierarchyMedal";
import "./hierarchy.css";

type Own = { active: boolean; level: number | null; access: string[] };

/** Cada pessoa confere o próprio nível e o que ele libera. */
export default function MyHierarchyAccess() {
  const [own, setOwn] = useState<Own | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/pilot/hierarquia", { cache: "no-store", signal: controller.signal })
      .then(async (response) => { if (response.ok && !controller.signal.aborted) setOwn(await response.json() as Own); })
      .catch(() => { /* o cartão é um complemento: sem resposta, ele só não aparece */ });
    return () => controller.abort();
  }, []);
  if (!own?.active || own.level === null || !Array.isArray(own.access)) return null;
  const level = HIERARCHY_LEVELS[own.level] || HIERARCHY_LEVELS[0];
  return (
    <section className="hq-mine" aria-label="Seu nível na comunidade">
      <details>
        <summary data-h={own.level}>
          <HierarchyMedal level={own.level} size={52} shine />
          <span><strong>{level.label}</strong><small>{[level.metal, accessCount(own.access.length)].filter(Boolean).join(" · ")}</small></span>
          <HierarchyIcon name="abrir" size={20} />
        </summary>
        {own.access.length
          ? <ul>{own.access.filter((key) => ACCESS[key]).map((key) => <li key={key}><span className="hq-icon on"><HierarchyIcon name={key} /></span>{ACCESS[key].label}</li>)}</ul>
          : <p>Você vê o mural e a agenda, faz pedidos, confirma escala e fala com a liderança.</p>}
      </details>
    </section>
  );
}
