"use client";
import { useEffect, useState, type CSSProperties } from "react";
import type { AppIconName } from "../../components/AppIcon";
import { openArea } from "../../lib/open-area";
import type { GroupChoice, PostGroup } from "../../lib/post-audience";
import { ask } from "../api";
import { artOf } from "../cells/model";
import { k } from "../k";
import { visit } from "../nav";
import { Btn, Ic } from "../ui";
import { ministryLook } from "./art";

export type Space = "" | "comunidade" | `m${number}` | `c${number}`;
export const asSpace = (value: string | null): Space => /^(comunidade|[mc][1-9]\d{0,9})$/.test(value || "") ? value as Space : "";
export const groupKey = (group: Pick<PostGroup, "k" | "id">) => `${group.k}${group.id}` as Space;

/** Cor e desenho do grupo: os mesmos que ele já tem em Ministérios e em Células. */
export function groupLook(group: PostGroup): { i: AppIconName; deep: string; mid: string; soft: string } {
  if (group.k === "c") { const [deep, mid, soft] = artOf(group).c; return { i: "circle3", deep, mid, soft }; }
  const look = ministryLook(group.tipo);
  return { i: look.i, deep: look.k, mid: `color-mix(in srgb,${look.k} 68%,${look.c})`, soft: look.c };
}
export const groupStyle = (group: PostGroup) => { const { deep, mid, soft } = groupLook(group); return { "--g1": deep, "--g2": mid, "--g3": soft } as CSSProperties; };

/** Ministérios e células desta pessoa. Falhou, o mural segue inteiro, só sem os espaços. */
export function useGroups(active: boolean) {
  const [groups, setGroups] = useState<GroupChoice[]>([]);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    ask<{ grupos: GroupChoice[] }>("/api/pilot/publicacoes/destinos", { signal: controller.signal }).then((data) => setGroups(data.grupos)).catch(() => undefined);
    return () => controller.abort();
  }, [active]);
  return groups;
}

/** Faixa de espaços: tudo, a comunidade e cada grupo com a cor dele. */
export function SpaceStrip({ groups, at, go }: { groups: PostGroup[]; at: Space; go: (space: Space) => void }) {
  if (!groups.length) return null;
  const tile = (id: Space, t: string, i: AppIconName, style?: CSSProperties) => <button key={id || "tudo"} type="button" role="tab" aria-selected={at === id} className={k(at === id && "on") || undefined} style={style} onClick={() => go(id)}>
    <span className={k("spt", style && "cor")}><Ic n={i} s={23} /></span><span className={k("cut")}>{t}</span></button>;
  return <div className={k("spcs")} role="tablist" aria-label="Espaços do mural">
    {tile("", "Tudo", "grid")}{tile("comunidade", "Comunidade", "sala")}
    {groups.map((group) => tile(groupKey(group), group.nome, groupLook(group).i, groupStyle(group)))}</div>;
}

/** Capa do espaço aberto: deixa claro de quem é este pedaço do mural. */
export function SpaceBanner({ group, canOpen, onPublish }: { group: PostGroup; canOpen: boolean; onPublish?: () => void }) {
  const cell = group.k === "c";
  return <section className={k("spb")} style={groupStyle(group)} aria-label={`Mural de ${group.nome}`}>
    <i aria-hidden="true"><Ic n={groupLook(group).i} s={150} /></i>
    <span className={k("spl")}><Ic n="lock" s={14} />{cell ? "Só quem é da célula vê" : "Só quem é do ministério vê"}</span><h2>{group.nome}</h2>
    <div className={k("row")} style={{ gap: 8, flexWrap: "wrap" }}>{onPublish && <Btn c="sml" i="plus" onClick={onPublish}>Publicar aqui</Btn>}
      {canOpen && <Btn c="s sml" onClick={() => cell ? visit({ view: "celulas", celula: group.id, espaco: null }, "push") : openArea("ministerios")}>{cell ? "Abrir a célula" : "Abrir ministérios"}</Btn>}</div>
  </section>;
}

/** Selo da publicação reservada, com o nome de cada grupo que lê. */
export const ReservedTag = ({ groups }: { groups: PostGroup[] }) => <span className={k("alv")}><Ic n={groupLook(groups[0]).i} s={15} /><span className={k("cut")}>{groups.slice(0, 2).map((group) => group.nome).join(" e ")}{groups.length > 2 ? ` e mais ${groups.length - 2}` : ""}</span></span>;
