import { getD1 } from "../../db";
import { readStoredHierarchy } from "./community-hierarchy.mjs";

export const hierarchyKey = (communityId: number) => `community_hierarchy:${communityId}`;

// Lida a cada requisição, como as demais permissões: uma mudança da assinante
// vale na próxima ação de todo mundo, sem esperar sessão ou cache.
export async function getCommunityHierarchy(communityId: number, db = getD1()) {
  const row = await db.prepare("SELECT valor FROM configuracoes WHERE chave = ? LIMIT 1")
    .bind(hierarchyKey(communityId)).first<{ valor: string }>();
  return readStoredHierarchy(row?.valor);
}
