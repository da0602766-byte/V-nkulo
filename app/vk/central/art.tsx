import type { AppIconName } from "../../components/AppIcon";
import { faithArt } from "./covers";
import { getCommunityPalette, type CommunityPaletteId } from "../../lib/community-theme";

/** Desenho das capas sem foto: três cores da comunidade em cada composição. */
/** Onde está o assunto da foto quando a capa é bem larga: cruz no alto, multidão embaixo. */
const FOCUS: Record<number, [align: string, top: number]> = { 14: ["xMidYMin", 24], 16: ["xMidYMax", 0], 21: ["xMidYMin", 12] };
/** Da 13 em diante são fotos de louvor. `small` serve a versão leve, para listas e escolha. */
export function Art({ c, k: kind = 0, small }: { c: readonly [string, string, string]; k?: number; small?: boolean }) {
  const [a, b, d] = c, [align, top] = FOCUS[kind] || ["xMidYMid", 0];
  return <svg viewBox={`0 ${top} 400 ${220 - top}`} preserveAspectRatio={`${align} slice`} aria-hidden="true"><rect width="400" height="220" fill={a} />
    {kind > 12 ? <image href={`/capas/${kind}${small ? "-p" : ""}.webp`} width="400" height="220" preserveAspectRatio="xMidYMid slice" /> : kind > 2 ? faithArt(kind, c) : kind === 0 ? <><path d="M0 170C70 120 130 190 200 150s130-70 200-30v100H0z" fill={b} /><path d="M0 200c80-30 140 10 220-14s120-40 180-22v56H0z" fill={d} /><circle cx="318" cy="62" r="30" fill={d} /></>
      : kind === 1 ? <><g fill="none" stroke={b} strokeWidth="26"><circle cx="90" cy="200" r="70" /><circle cx="90" cy="200" r="126" /><circle cx="90" cy="200" r="182" /></g><circle cx="90" cy="200" r="40" fill={d} /><circle cx="330" cy="60" r="22" fill={d} /></>
      : <><path d="M0 0h140L60 220H0zM210 0h60L170 220h-60zM330 0h70v40L300 220h-70z" fill={b} /><path d="M270 0h60L230 220h-60z" fill={d} /></>}</svg>;
}
const SEA = ["#123C49", "#1C6476", "#2B8A9C"] as const;
/** As cores da comunidade aparecem só na capa e no perfil dela. */
export function communityColors(id: CommunityPaletteId): readonly [string, string, string] {
  if (id === "NEUTRO") return SEA;
  const { primary, secondary, accent } = getCommunityPalette(id).light;
  return [primary, secondary, accent];
}

type Look = { i: AppIconName; c: string; k: string };
const LOOKS: Record<string, Look> = {
  LOUVOR: { i: "music", c: "#E9E2FA", k: "#35127F" }, CRIANCAS: { i: "kid", c: "#FFE9C7", k: "#613C00" }, RECEPCAO: { i: "door", c: "#D9F2E4", k: "#0A4C34" },
  MIDIA: { i: "cam", c: "#DCEAFB", k: "#0A3E73" }, ESTACIONAMENTO: { i: "car", c: "#E8E7ED", k: "#26232F" }, ACAO_SOCIAL: { i: "home", c: "#FBE0EA", k: "#8D1F4D" },
  INTERCESSAO: { i: "hands", c: "#DDEBFB", k: "#0B4A86" }, DIACONIA: { i: "shield", c: "#D9F2F4", k: "#0B555D" }, OUTRO: { i: "flag", c: "#FBE7DA", k: "#8A3D0C" },
};
/** Ícone e cores de cada ministério, pela categoria. */
export const ministryLook = (category?: string | null) => LOOKS[String(category || "OUTRO").toUpperCase()] || LOOKS.OUTRO;
