import type { getD1 } from "../../db";

/** Orientações fixadas no alto do mural: poucas, para continuarem sendo lidas. */
type D1 = ReturnType<typeof getD1>;
export const MAX_PINNED = 3;
const key = (communityId: number) => `mural_fixadas:${communityId}`;
const read = (value?: string | null): number[] => { try { const list: unknown = JSON.parse(value || "[]"); return Array.isArray(list) ? [...new Set(list.filter((id): id is number => Number.isSafeInteger(id) && Number(id) > 0))].slice(0, MAX_PINNED) : []; } catch { return []; } };
export async function readPinned(db: D1, communityId: number) {
  return read((await db.prepare("SELECT valor FROM configuracoes WHERE chave=?").bind(key(communityId)).first<{ valor: string }>())?.valor);
}
/** Fixa ou solta. Devolve `false` quando o alto do mural já está cheio. */
export async function pinPost(db: D1, communityId: number, userId: number, postId: number, on: boolean) {
  const listed = await readPinned(db, communityId);
  // Uma publicação ocultada depois não ocupa lugar.
  const live = listed.length ? new Set((await db.prepare(`SELECT id FROM publicacoes_piloto WHERE comunidade_id=? AND status='PUBLICADA' AND id IN (${listed.map(() => "?").join(",")})`).bind(communityId, ...listed).all<{ id: number }>()).results.map((row) => Number(row.id))) : new Set<number>();
  const rest = listed.filter((id) => id !== postId && live.has(id));
  if (on && rest.length >= MAX_PINNED) return false;
  await db.prepare("INSERT INTO configuracoes(chave,valor,atualizado_por) VALUES(?,?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor,atualizado_por=excluded.atualizado_por,atualizado_em=CURRENT_TIMESTAMP").bind(key(communityId), JSON.stringify(on ? [postId, ...rest] : rest), String(userId)).run();
  return true;
}
