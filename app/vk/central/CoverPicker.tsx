"use client";
import type { ReactNode } from "react";
import type { CommunityCover } from "../../lib/community-theme";
import { k } from "../k";
import { Art } from "./art";
import { COVERS, type CoverGroup } from "./covers";

const GROUPS: [CoverGroup, string][] = [["Worship", "Worship: fotos"], ["Fé", "Símbolos da fé"], ["Formas", "Formas"]];

/** Desenhos de capa já nas cores da comunidade. `at` nulo é quem usa foto própria. */
export default function CoverPicker({ colors, at, onPick, children }: { colors: readonly [string, string, string]; at: CommunityCover | null; onPick: (cover: CommunityCover) => void; /** Vai junto do primeiro grupo: enviar foto. */ children?: ReactNode }) {
  return <>{GROUPS.map(([group, title], index) => <div key={group} role="group" aria-label={`Capas: ${title}`} style={index ? { marginTop: 20 } : undefined}><p className={k("mute sm")} style={{ marginBottom: 8, fontWeight: 600 }}>{index === 2 && children ? "Formas e sua foto" : title}</p><div className={k("cpv")}>{COVERS.filter((cover) => cover.g === group).map((cover) => <button key={cover.id} type="button" className={k(at === cover.id && "on") || undefined} aria-pressed={at === cover.id} onClick={() => onPick(cover.id)}>
    <span><Art c={colors} k={cover.id} small /></span>{cover.t}</button>)}{index === 2 && children}</div></div>)}</>;
}
