"use client";
import type { ReactNode } from "react";
import type { CommunityTheme } from "../../lib/community-theme";
import { Art, communityColors } from "../central/art";
import { ini } from "../face";
import { k } from "../k";
import Pic from "../Pic";

export type House = { nome: string; paleta: CommunityTheme["paletteId"]; capa: CommunityTheme["cover"]; logo: string };
const zone = { timeZone: "America/Sao_Paulo" } as const;
export const day = (value: string | number) => new Intl.DateTimeFormat("pt-BR", { ...zone, weekday: "short", day: "numeric", month: "short" }).format(new Date(value)).replace(/\./g, "");
export const time = (value: string | number) => new Intl.DateTimeFormat("pt-BR", { ...zone, hour: "2-digit", minute: "2-digit" }).format(new Date(value));
export const sameDay = (a: string | number, b: string | number) => day(a) === day(b);

/** Lado escuro: a comunidade em cima e a contagem como protagonista. */
export function Hall({ house, children }: { house: House; children: ReactNode }) {
  const colors = communityColors(house.paleta);
  return <div className={k("hal")}><div className={k("hab")} aria-hidden="true"><Art c={colors} k={house.capa} /></div>
    <p className={k("hac")}><span style={{ background: colors[0] }}><Pic src={house.logo}>{ini(house.nome)}</Pic></span><b>{house.nome}</b></p>{children}</div>;
}
export function Times({ from, to, a, b }: { from: string; to: string; a: string; b: string }) {
  return <dl className={k("act2")}><div><dt>{a}</dt><dd>{day(from)}, <b>{time(from)}</b></dd></div><div><dt>{b}</dt><dd>{sameDay(from, to) ? "" : `${day(to)}, `}<b>{time(to)}</b></dd></div></dl>;
}
