"use client";
import { useEffect, useState } from "react";
import type { AppIconName } from "../components/AppIcon";
import { HIERARCHY_ACCESS } from "../lib/community-hierarchy.mjs";
import { first, HqM, LEVELS, METALS, type Face } from "./face";
import { formatOfficialTitle } from "../lib/official-badge";
import { k } from "./k";
import Sheet from "./Sheet";
import { Btn, Icn, Tag } from "./ui";

type Access = { label: string; permissions: string[] };
const ACCESS = HIERARCHY_ACCESS as unknown as Record<string, Access>;
export const ACCESS_ICON: Record<string, AppIconName> = {
  mur: "mega", fio: "clock", mod: "shield", eve: "cal", esc: "flag", min: "star", por: "car", vis: "sprout", cel: "circle3",
  pes: "people", ent: "door", con: "link", aco: "walk", ped: "hands", pas: "lock", rel: "chart", apa: "cor", hie: "medalha",
};
/** Acessos que a pessoa tem de fato: só conta quando todas as permissões estão com ela. */
export const accessFrom = (permissions: string[]) => Object.keys(ACCESS).filter((key) => ACCESS[key].permissions.length > 0 && ACCESS[key].permissions.every((permission) => permissions.includes(permission)));
export const isPrivate = (key: string) => key === "pas";
export const fromLevel = (level: number) => level > 5 ? "Só com a assinante" : level === 5 ? "Só Bispo" : level ? `De ${LEVELS[level]} para cima` : "Todos os níveis";
export const accessLabel = (key: string) => ACCESS[key]?.label || key;
export const countAccess = (total: number) => total ? `${total} ${total === 1 ? "acesso" : "acessos"}` : "nenhum acesso";

/** O que a pessoa pode fazer, escrito por inteiro. */
export function AccessSheet({ p, keys, mine = false, note, only = [], onClose, onBack }: { p: Face; keys: string[]; mine?: boolean; note?: string; only?: string[]; onClose: () => void; onBack?: () => void }) {
  const level = p.h || 0;
  return <Sheet t={mine ? "Seus acessos" : `Acessos de ${first(p.nome)}`} onClose={onClose} onBack={onBack}>
    <div className={k("hqtp")} data-h={level}><HqM h={level} z={56} c="br" /><span className={k("g")}><b className={k("d")}>{level ? formatOfficialTitle(p.titulo) || LEVELS[level] : "Membro"}</b><span className={k("sm")}>{[METALS[level], note].filter(Boolean).join(" · ") || "Participa da comunidade"}</span></span></div>
    <div className={k("list")} style={{ marginTop: 10 }}>{keys.length ? keys.map((key) => <div key={key} className={k("item ln2")}><Icn n={ACCESS_ICON[key] || "check"} s={19} c="v" /><b className={k("b g")}>{accessLabel(key)}</b>{only.includes(key) && <Tag>Só para esta pessoa</Tag>}</div>)
      : <p className={k("mute")}>{mine ? "Você vê" : "Vê"} o mural e a agenda, faz pedidos, confirma escala e fala com a liderança.</p>}</div>
  </Sheet>;
}

/** Legenda dos níveis. Os totais por nível só chegam para quem define a hierarquia. */
export function HierarchySheet({ onClose, onAdjust }: { onClose: () => void; onAdjust?: () => void }) {
  const [data, setData] = useState<{ level?: number | null; levels?: Record<string, number>; counts?: number[] }>({});
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/pilot/hierarquia", { cache: "no-store", signal: controller.signal }).then((response) => response.ok ? response.json() : null)
      .then((result) => { if (result && !controller.signal.aborted) setData(result); }).catch(() => undefined);
    return () => controller.abort();
  }, []);
  return <Sheet t="Hierarquia da comunidade" onClose={onClose} foot={onAdjust && <Btn c="s" i="degraus" onClick={onAdjust}>Ajustar permissões</Btn>}>
    <div className={k("list")}>{[5, 4, 3, 2, 1, 0].map((level) => {
      const total = data.levels ? Object.values(data.levels).filter((from) => from <= level).length : null;
      return <div key={level} className={k("item")}><HqM h={level} z={42} /><span className={k("g")}><b className={k("b")}>{LEVELS[level]}</b><span className={k("mute sm")}>{[METALS[level] || "Sem metal", total === null ? "" : countAccess(total)].filter(Boolean).join(" · ")}</span></span>
        {data.counts ? <span className={k("mute sm num")}>{data.counts[level] || 0}</span> : data.level === level ? <Tag c="v">Você</Tag> : null}</div>;
    })}</div>
  </Sheet>;
}
