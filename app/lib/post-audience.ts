import type { getD1 } from "../../db";
import type { TenantContext } from "./tenant";

/**
 * Para quem é uma publicação. Os destinos ficam em `ministerios_json`: o número
 * é um ministério e "c12" é a célula 12. `audiencia_tipo` continua "MINISTERIOS"
 * para os dois, então uma consulta antiga que só conhece ministérios esconde a
 * publicação de célula em vez de mostrá-la para todos.
 */
type Database = ReturnType<typeof getD1>;
export type GroupKind = "m" | "c";
export type PostGroup = { k: GroupKind; id: number; nome: string; tipo: string };
export type GroupChoice = PostGroup & { /** A pessoa participa ou lidera. */ meu: boolean; /** Pode publicar para este grupo. */ publica: boolean };

const whole = (value: number) => { if (!Number.isSafeInteger(value) || value <= 0) throw new Error("Identificador inválido."); return value; };
const people = "CASE WHEN json_valid(cel.membros) THEN cel.membros ELSE '[]' END";
const inMinistry = (user: number) => `(mi.responsavel_usuario_id = ${user} OR EXISTS (SELECT 1 FROM ministerio_voluntarios mv WHERE mv.ministerio_id = mi.id AND mv.usuario_id = ${user} AND mv.ativo = 1))`;
const inCell = (user: number) => `(cel.lider_usuario_id = ${user} OR cel.vice_lider_usuario_id = ${user} OR EXISTS (SELECT 1 FROM json_each(${people}) gente WHERE json_extract(gente.value, '$.userId') = ${user}))`;
const liveCell = "cel.ativo = 1 AND cel.escopo_confirmado = 1";

/** Condição SQL: a pessoa pode ler a publicação `post`. Quem modera passa `all`. */
export function postReaderSql(post: string, userId: number, all = false) {
  if (all) return "1 = 1";
  const user = whole(userId);
  return `(${post}.audiencia_tipo <> 'MINISTERIOS' OR ${post}.criado_por = ${user}
    OR EXISTS (SELECT 1 FROM json_each(${post}.ministerios_json) alvo
      JOIN ministerios_comunidade mi ON typeof(alvo.value) = 'integer' AND mi.id = alvo.value AND mi.comunidade_id = ${post}.comunidade_id
      WHERE ${inMinistry(user)})
    OR EXISTS (SELECT 1 FROM json_each(${post}.ministerios_json) alvo
      JOIN celulas cel ON alvo.value = 'c' || cel.id AND cel.comunidade_id = ${post}.comunidade_id AND ${liveCell}
      WHERE ${inCell(user)}))`;
}

/** "comunidade", "m3" ou "c7"; vazio quando o pedido não diz nada que exista. */
export function parseSpace(value: unknown): { all: true } | { k: GroupKind; id: number } | null {
  const text = String(value || "");
  if (text === "comunidade") return { all: true };
  const found = /^([mc])([1-9]\d{0,9})$/.exec(text);
  return found ? { k: found[1] as GroupKind, id: Number(found[2]) } : null;
}
/** Condição SQL do espaço aberto no mural. Vem sempre junto da regra de leitura. */
export function spaceSql(post: string, space: ReturnType<typeof parseSpace>) {
  if (!space) return "1 = 1";
  if ("all" in space) return `${post}.audiencia_tipo <> 'MINISTERIOS'`;
  return `(${post}.audiencia_tipo = 'MINISTERIOS' AND EXISTS (SELECT 1 FROM json_each(${post}.ministerios_json) alvo WHERE alvo.value = ${space.k === "c" ? `'c${whole(space.id)}'` : whole(space.id)}))`;
}

/** Grupos que aparecem para a pessoa: os dela e, para quem publica, os que pode escolher. */
export async function postGroups(db: Database, context: TenantContext): Promise<GroupChoice[]> {
  const user = whole(context.userId), publishes = context.permissions.includes("feed.publish"), every = publishes && context.permissions.includes("feed.moderate");
  if (context.communityAccess === "FEED_ONLY") return [];
  const [ministries, cells] = await Promise.all([
    context.modules.includes("ministries") ? db.prepare(`SELECT mi.id, mi.nome, mi.categoria AS tipo, ${inMinistry(user)} AS meu FROM ministerios_comunidade mi
      WHERE mi.comunidade_id = ? AND mi.status = 'ATIVO' AND (${every ? "1 = 1" : inMinistry(user)}) ORDER BY mi.nome LIMIT 200`).bind(context.comunidadeId).all<{ id: number; nome: string; tipo: string; meu: number }>() : null,
    context.modules.includes("cells") ? db.prepare(`SELECT cel.id, cel.nome, COALESCE(cel.rede, '') AS tipo, ${inCell(user)} AS meu FROM celulas cel
      WHERE cel.comunidade_id = ? AND ${liveCell} AND (${every ? "1 = 1" : inCell(user)}) ORDER BY cel.nome LIMIT 300`).bind(context.comunidadeId).all<{ id: number; nome: string; tipo: string; meu: number }>() : null,
  ]);
  const choice = (k: GroupKind) => (row: { id: number; nome: string; tipo: string; meu: number }): GroupChoice => ({ k, id: Number(row.id), nome: row.nome, tipo: row.tipo, meu: Boolean(row.meu), publica: publishes });
  return [...(ministries?.results || []).map(choice("m")), ...(cells?.results || []).map(choice("c"))];
}

const targets = (json: unknown): string[] => {
  try { const list: unknown = JSON.parse(String(json || "[]")); return Array.isArray(list) ? list.map((item) => typeof item === "number" ? `m${item}` : String(item)).filter((item) => /^[mc]\d+$/.test(item)) : []; } catch { return []; }
};
/** Escreve o nome dos grupos de cada publicação já autorizada para a pessoa. */
export async function withGroups<T extends Record<string, unknown>>(db: Database, communityId: number, posts: T[]) {
  const wanted = posts.map((post) => post.audiencia_tipo === "MINISTERIOS" ? targets(post.ministerios_json) : []);
  const ids = (k: GroupKind) => JSON.stringify([...new Set(wanted.flat().filter((item) => item[0] === k).map((item) => Number(item.slice(1))))]);
  if (!wanted.some((list) => list.length)) return posts.map((post) => ({ ...post, destinos: [] as PostGroup[] }));
  const rows = (await db.prepare(`SELECT 'm' AS k, id, nome, categoria AS tipo FROM ministerios_comunidade WHERE comunidade_id = ?1 AND id IN (SELECT value FROM json_each(?2))
    UNION ALL SELECT 'c', id, nome, COALESCE(rede, '') FROM celulas WHERE comunidade_id = ?1 AND id IN (SELECT value FROM json_each(?3))`)
    .bind(communityId, ids("m"), ids("c")).all<PostGroup>()).results;
  const known = new Map(rows.map((row) => [`${row.k}${row.id}`, { ...row, id: Number(row.id) }]));
  return posts.map((post, index) => ({ ...post, destinos: wanted[index].map((item) => known.get(item)).filter((item): item is PostGroup => Boolean(item)) }));
}
