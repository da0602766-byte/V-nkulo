import type { AppUser } from "./access";
import { getCommunityTheme } from "./community-theme-storage";
import { memberCommunity } from "./tenant";

export type LoginPlace = { nome: string; logo: string; foto: string; capa: number };
/** Comunidade que o painel vai abrir, para a entrada mostrar a foto dela. Só é lida depois da senha certa. */
export async function loginPlace(user: Pick<AppUser, "id" | "perfil" | "system_owner">): Promise<LoginPlace | null> {
  try {
    const community = await memberCommunity(user);
    if (!community) return null;
    const theme = await getCommunityTheme(community.comunidadeId);
    return { nome: community.comunidadeNome, logo: theme.logoUrl, foto: theme.bannerUrl, capa: theme.cover };
  } catch { return null; }
}
