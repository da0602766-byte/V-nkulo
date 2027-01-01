import type { getD1 } from "../../db";
import { accessHolderSql, HIERARCHY_LEVELS } from "./community-hierarchy.mjs";
import { getCommunityHierarchy } from "./community-hierarchy-storage";
import { normalizeCommunityModules } from "./community-modules";
import { getPublicPage } from "./public-page";
import { createSystemNotification } from "./system-notifications";

type Database = ReturnType<typeof getD1>;

/** O que a comunidade pergunta a quem pede para entrar e o recado de boas-vindas. */
export type EntryRules = { nivel: boolean; ministerios: boolean; celula: boolean; boas: string };
/** O que a pessoa escolheu ao pedir. Nada disto vale antes da análise. */
export type EntryWish = { nivel: number; ministerios: number[]; celula: number };
export const MAX_WISHES = 4, WELCOME_LIMIT = 280;
export const entryRulesKey = (communityId: number) => `community_entry:${communityId}`;
export const wishKey = (communityId: number, userId: number) => `entry_wish:${communityId}:${userId}`;
const askPrefix = (communityId: number) => `ministry_ask:${communityId}:`;
export const ministryAskKey = (communityId: number, ministryId: number, userId: number) => `${askPrefix(communityId)}${ministryId}:${userId}`;
/** Faixa de chaves que começam por `prefix`, sem os curingas do LIKE. */
const range = (prefix: string) => [prefix, `${prefix.slice(0, -1)};`] as const;
const object = (raw: unknown): Record<string, unknown> => { try { const value: unknown = JSON.parse(String(raw || "{}")); return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}; } catch { return {}; } };
const whole = (value: unknown) => { const number = Number(value); return Number.isSafeInteger(number) && number > 0 ? number : 0; };
const setting = (db: Database, key: string) => db.prepare("SELECT valor FROM configuracoes WHERE chave = ?").bind(key).first<{ valor: string }>();

export async function getEntryRules(db: Database, communityId: number): Promise<EntryRules> {
  const value = object((await setting(db, entryRulesKey(communityId)))?.valor);
  return { nivel: value.nivel !== false, ministerios: value.ministerios !== false, celula: value.celula !== false, boas: String(value.boas || "").slice(0, WELCOME_LIMIT) };
}
export function parseEntryRules(value: unknown): EntryRules | null {
  const item = value as Partial<EntryRules> | null;
  if (!item || [item.nivel, item.ministerios, item.celula].some((flag) => typeof flag !== "boolean") || typeof item.boas !== "string") return null;
  const boas = item.boas.replace(/\r\n?/g, "\n").trim();
  return boas.length > WELCOME_LIMIT ? null : { nivel: item.nivel!, ministerios: item.ministerios!, celula: item.celula!, boas };
}

export type EntryOptions = { nivel: boolean; ministerios: { id: number; nome: string; categoria: string }[]; celulas: { id: number; nome: string; dias: string[] }[] };
const list = (raw: unknown) => { try { const value: unknown = JSON.parse(String(raw || "[]")); return Array.isArray(value) ? value.map(String) : []; } catch { return []; } };
/** Só o que a comunidade deixou perguntar, das áreas ligadas. Da célula, só as que ela já mostra na página pública. */
export async function getEntryOptions(db: Database, communityId: number): Promise<EntryOptions> {
  const [rules, ministries, cells, modules, page] = await Promise.all([
    getEntryRules(db, communityId),
    db.prepare("SELECT id, nome, categoria FROM ministerios_comunidade WHERE comunidade_id = ? AND status = 'ATIVO' ORDER BY nome LIMIT 60").bind(communityId).all<{ id: number; nome: string; categoria: string }>(),
    db.prepare("SELECT id, nome, dias_reuniao FROM celulas WHERE comunidade_id = ? AND ativo = 1 AND escopo_confirmado = 1 AND trim(descricao_publica) <> '' ORDER BY nome LIMIT 40").bind(communityId).all<{ id: number; nome: string; dias_reuniao: string }>(),
    setting(db, `community_modules:${communityId}`), getPublicPage(communityId),
  ]);
  const areas = normalizeCommunityModules(modules ? list(modules.valor) : undefined);
  return {
    nivel: rules.nivel,
    ministerios: rules.ministerios && areas.includes("ministries") ? ministries.results.map((item) => ({ id: Number(item.id), nome: item.nome, categoria: item.categoria })) : [],
    celulas: rules.celula && page.celulas && areas.includes("cells") ? cells.results.map((item) => ({ id: Number(item.id), nome: item.nome, dias: list(item.dias_reuniao) })) : [],
  };
}

/** Confere cada escolha contra o que a comunidade oferece de fato. */
export function parseWish(value: unknown, options: EntryOptions): EntryWish | null {
  const item = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const nivel = item.nivel === undefined ? 0 : Number(item.nivel), celula = item.celula ? whole(item.celula) || -1 : 0;
  const chosen = item.ministerios === undefined ? [] : item.ministerios;
  if (!Number.isInteger(nivel) || nivel < 0 || nivel >= HIERARCHY_LEVELS.length || (nivel > 0 && !options.nivel)) return null;
  if (!Array.isArray(chosen) || chosen.length > MAX_WISHES) return null;
  const ministerios = [...new Set(chosen.map(Number))];
  if (ministerios.some((id) => !options.ministerios.some((ministry) => ministry.id === id))) return null;
  if (celula && !options.celulas.some((cell) => cell.id === celula)) return null;
  return { nivel, ministerios, celula };
}
export function readWish(raw: unknown): EntryWish {
  const value = object(raw), nivel = Number(value.nivel);
  return { nivel: Number.isInteger(nivel) && nivel > 0 && nivel < HIERARCHY_LEVELS.length ? nivel : 0, ministerios: Array.isArray(value.ministerios) ? value.ministerios.map(whole).filter(Boolean).slice(0, MAX_WISHES) : [], celula: whole(value.celula) };
}
export const saveSetting = (db: Database, key: string, value: unknown, userId: number) => db.prepare(
  `INSERT INTO configuracoes (chave, valor, atualizado_por, atualizado_em) VALUES (?, ?, ?, CURRENT_TIMESTAMP)
   ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_por = excluded.atualizado_por, atualizado_em = CURRENT_TIMESTAMP`,
).bind(key, JSON.stringify(value), String(userId));
/** Pedidos desta pessoa para servir: somem quando ela volta a entrar, para valer só o que escolheu agora. */
export const dropMinistryAsks = (db: Database, communityId: number, userId: number) => { const [from, to] = range(askPrefix(communityId)); return db.prepare("DELETE FROM configuracoes WHERE chave >= ? AND chave < ? AND chave LIKE '%:' || ?").bind(from, to, userId); };
export const dropSetting = (db: Database, key: string) => db.prepare("DELETE FROM configuracoes WHERE chave = ?").bind(key);

export type WishNames = { nivel: number; ministerios: { id: number; nome: string }[]; celula: { id: number; nome: string } | null };
/** Troca os números pelos nomes de hoje; o que deixou de existir some da lista. */
export async function nameWish(db: Database, communityId: number, wish: EntryWish): Promise<WishNames> {
  const [ministries, cell] = await Promise.all([
    wish.ministerios.length ? db.prepare(`SELECT id, nome FROM ministerios_comunidade WHERE comunidade_id = ? AND status = 'ATIVO' AND id IN (${wish.ministerios.map(() => "?").join(",")}) ORDER BY nome`).bind(communityId, ...wish.ministerios).all<{ id: number; nome: string }>().then((result) => result.results) : [],
    wish.celula ? db.prepare("SELECT id, nome FROM celulas WHERE id = ? AND comunidade_id = ? AND ativo = 1 AND escopo_confirmado = 1").bind(wish.celula, communityId).first<{ id: number; nome: string }>() : null,
  ]);
  return { nivel: wish.nivel, ministerios: ministries.map((item) => ({ id: Number(item.id), nome: item.nome })), celula: cell ? { id: Number(cell.id), nome: cell.nome } : null };
}

/* ---------- pedidos para servir em um ministério ---------- */
export type MinistryAsk = { ministerioId: number; ministerio: string; categoria: string; usuarioId: number; nome: string; foto: string; em: string };
type AskRow = { ministerio_id: number; ministerio: string; categoria: string; usuario_id: number; nome: string; foto_perfil: string | null; situacao: string; em: string };
/** Pedidos da comunidade, só de quem ainda participa dela e ainda não está na equipe. */
export async function listMinistryAsks(db: Database, communityId: number, userId?: number) {
  const [from, to] = range(askPrefix(communityId));
  const rows = await db.prepare(
    `SELECT m.id AS ministerio_id, m.nome AS ministerio, m.categoria, u.id AS usuario_id, u.nome, u.foto_perfil,
       json_extract(q.valor, '$.s') AS situacao, json_extract(q.valor, '$.em') AS em
     FROM configuracoes q
     JOIN ministerios_comunidade m ON m.id = json_extract(q.valor, '$.m') AND m.comunidade_id = ? AND m.status = 'ATIVO'
     JOIN usuarios u ON u.id = json_extract(q.valor, '$.u') AND u.ativo = 1
     JOIN usuario_comunidades uc ON uc.usuario_id = u.id AND uc.comunidade_id = m.comunidade_id AND uc.status = 'ATIVO'
     WHERE q.chave >= ? AND q.chave < ? AND json_valid(q.valor) ${userId ? "AND u.id = ?" : ""}
       AND NOT EXISTS (SELECT 1 FROM ministerio_voluntarios v WHERE v.ministerio_id = m.id AND v.usuario_id = u.id AND v.ativo = 1)
     ORDER BY em LIMIT 200`,
  ).bind(communityId, from, to, ...(userId ? [userId] : [])).all<AskRow>();
  return rows.results.map((row) => ({ ministerioId: Number(row.ministerio_id), ministerio: row.ministerio, categoria: row.categoria, usuarioId: Number(row.usuario_id), nome: row.nome, foto: row.foto_perfil || "", em: row.em, recusado: row.situacao === "R" }));
}
export const ministryAskValue = (ministryId: number, userId: number, refused = false) => ({ m: ministryId, u: userId, s: refused ? "R" : "P", em: new Date().toISOString() });

/** Avisa quem lidera o ministério; sem líder, quem administra todos eles. */
export async function notifyMinistryAsk(db: Database, input: { communityId: number; ministryId: number; ministry: string; person: string; personId: number; createdBy: string }) {
  const leaders = await db.prepare(
    `SELECT DISTINCT u.id FROM ministerios_comunidade m JOIN usuarios u ON u.ativo = 1 AND u.id <> ?3
       AND (u.id = m.responsavel_usuario_id OR EXISTS (SELECT 1 FROM ministerio_voluntarios v WHERE v.ministerio_id = m.id AND v.usuario_id = u.id AND v.papel = 'LIDER' AND v.ativo = 1))
     JOIN usuario_comunidades uc ON uc.usuario_id = u.id AND uc.comunidade_id = m.comunidade_id AND uc.status = 'ATIVO'
     WHERE m.id = ?1 AND m.comunidade_id = ?2`,
  ).bind(input.ministryId, input.communityId, input.personId).all<{ id: number }>();
  const hierarchy = leaders.results.length ? null : await getCommunityHierarchy(input.communityId, db);
  const people = leaders.results.length ? leaders.results : (await db.prepare(
    `SELECT DISTINCT u.id FROM usuarios u JOIN usuario_comunidades uc ON uc.usuario_id = u.id AND uc.status = 'ATIVO'
     WHERE u.ativo = 1 AND u.id <> ? AND uc.comunidade_id = ? AND (u.id = (SELECT proprietario_usuario_id FROM comunidades WHERE id = uc.comunidade_id)
       OR ${accessHolderSql(hierarchy?.levels, "min", "uc.papel IN ('PASTOR', 'ADMIN_COMUNIDADE', 'SUPERADMIN')")})`,
  ).bind(input.personId, input.communityId).all<{ id: number }>()).results;
  await Promise.all(people.map((person) => createSystemNotification(db, {
    tipo: "IMPORTANTE", titulo: "Alguém quer servir com vocês", mensagem: `${input.person} pediu para entrar em ${input.ministry}.`, area: "SOLICITACOES", entidadeId: input.ministryId,
    usuarioId: Number(person.id), comunidadeId: input.communityId, destinoRota: "/painel?view=ministerios", criadoPor: input.createdBy,
  })));
}

/** Avisa a liderança da célula e quem cuida da comunidade sobre um pedido novo. */
export async function notifyCellAsk(db: Database, input: { communityId: number; cellId: number; requestId: number; createdBy: string }) {
  const people = await db.prepare(
    `SELECT DISTINCT u.id, c.nome FROM celulas c JOIN usuarios u ON u.ativo = 1 JOIN usuario_comunidades uc ON uc.usuario_id = u.id AND uc.comunidade_id = c.comunidade_id AND uc.status = 'ATIVO'
     WHERE c.id = ? AND c.comunidade_id = ? AND (u.id IN (c.lider_usuario_id, c.vice_lider_usuario_id) OR lower(trim(u.email)) = lower(trim(c.criado_por)) OR uc.papel IN ('PASTOR', 'ADMIN_COMUNIDADE'))`,
  ).bind(input.cellId, input.communityId).all<{ id: number; nome: string }>();
  await Promise.all(people.results.map((person) => createSystemNotification(db, {
    titulo: "Nova solicitação na célula", mensagem: `Uma pessoa quer participar de ${person.nome}.`, area: "SOLICITACOES", entidadeId: input.requestId,
    usuarioId: Number(person.id), comunidadeId: input.communityId, destinoRota: `/painel?view=celulas&celula=${input.cellId}&aba=solicitacoes`, criadoPor: input.createdBy,
  })));
}
