"use client";
import type { ReactNode } from "react";
import type { CommunityCover } from "../../lib/community-theme";
import { k } from "../k";
import { Art } from "./art";
import { COVERS } from "./covers";

/** Desenhos de capa já nas cores da comunidade. `at` nulo é quem usa foto própria. */
export default function CoverPicker({ colors, at, onPick, children }: { colors: readonly [string, string, string]; at: CommunityCover | null; onPick: (cover: CommunityCover) => void; /** Vai junto do primeiro grupo: enviar foto. */ children?: ReactNode }) {
  return <>{(["Fé", "Formas"] as const).map((group, index) => <div key={group} className={k("cpv")} role="group" aria-label={`Capas: ${group}`}>{COVERS.filter((cover) => cover.g === group).map((cover) => <button key={cover.id} type="button" className={k(at === cover.id && "on") || undefined} aria-pressed={at === cover.id} onClick={() => onPick(cover.id)}>
    <span><Art c={colors} k={cover.id} /></span>{cover.t}</button>)}{index === 1 && children}</div>)}</>;
}
