import { getD1 } from "../../db";
import { getRuntimeEnv } from "../../db/runtime-env";
import { deleteSupabaseStoredImage } from "./supabase-storage-copy";
import { getUploadOwnerSegment, KEPT_PURPOSES } from "./upload-key-policy.mjs";

/**
 * Imagens de identidade: logo, capa, papel de parede e capas de ministério e
 * célula. São públicas ou decorativas, então ficam no servidor do Vínkulo e não
 * dependem do Google Drive de ninguém. Fotos de pessoas continuam fora daqui.
 */
export const isKeptPurpose = (purpose: string) => KEPT_PURPOSES.has(purpose);
const PREFIX = "/api/pilot/uploads/";
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const MAX_BYTES = 8 * 1024 * 1024, KEEP_UNUSED = 86_400_000, MAX_RECENT = 80;
const ledgerKey = (communityId: number) => `community_images:${communityId}`;

/** O formato é o do conteúdo, nunca o do nome ou do cabeçalho. */
export function imageType(bytes: Uint8Array) {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length > 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((value, index) => bytes[index] === value)) return "image/png";
  if (bytes.length > 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "image/webp";
  return "";
}

type Target = { purpose: string; communityId: number; resourceId?: number; userId: number };

/** Guarda a imagem no servidor e devolve o endereço dela. */
export async function keepImage(bytes: Uint8Array, { purpose, communityId, resourceId = 0, userId }: Target) {
  const bucket = getRuntimeEnv().BUCKET, type = imageType(bytes);
  if (!bucket) throw new Error("O armazenamento de imagens está indisponível agora.");
  if (!isKeptPurpose(purpose) || !type || bytes.length > MAX_BYTES) throw new Error("Imagem inválida.");
  const owner = getUploadOwnerSegment(purpose, { userId, communityId, ministryId: resourceId, cellId: resourceId });
  const key = `images/${purpose}/${owner}/${crypto.randomUUID()}.${TYPES[type]}`;
  await bucket.put(key, bytes.slice().buffer, {
    httpMetadata: { contentType: type, cacheControl: "public, max-age=31536000, immutable" },
    customMetadata: { purpose, communityId: String(communityId), uploadedBy: String(userId) },
  });
  try { await remember(communityId, key); } catch (error) { await bucket.delete(key); throw error; }
  return `${PREFIX}${key}`;
}

const remember = (communityId: number, key: string) => getD1().prepare(
  `INSERT INTO configuracoes (chave, valor, atualizado_por, atualizado_em) VALUES (?1, json_array(json(?2)), 'sistema', CURRENT_TIMESTAMP)
   ON CONFLICT(chave) DO UPDATE SET valor = json_insert(CASE WHEN json_valid(valor) THEN valor ELSE '[]' END, '$[#]', json(?2)), atualizado_em = CURRENT_TIMESTAMP`,
).bind(ledgerKey(communityId), JSON.stringify({ k: key, em: Date.now() })).run();

async function inUse(url: string) {
  const row = await getD1().prepare(`SELECT
    EXISTS(SELECT 1 FROM configuracoes WHERE chave NOT LIKE 'community_images:%' AND instr(valor, ?1) > 0) OR
    EXISTS(SELECT 1 FROM ministerios_comunidade WHERE banner_url = ?1) OR
    EXISTS(SELECT 1 FROM celulas WHERE foto_capa = ?1) OR
    EXISTS(SELECT 1 FROM layouts_interface WHERE instr(configuracao, ?1) > 0) AS uso`).bind(url).first<{ uso: number }>();
  return Boolean(Number(row?.uso));
}

/**
 * Apaga o que foi trocado há mais de um dia e ninguém mais usa. O dia de folga
 * existe para o "Desfazer" e para quem ainda não tocou em Salvar.
 */
export async function clearUnusedImages(communityId: number, now = Date.now()) {
  const db = getD1(), bucket = getRuntimeEnv().BUCKET;
  if (!bucket) return 0;
  const row = await db.prepare("SELECT valor FROM configuracoes WHERE chave = ?").bind(ledgerKey(communityId)).first<{ valor: string }>();
  let list: { k?: unknown; em?: unknown }[] = [];
  try { const parsed: unknown = JSON.parse(row?.valor || "[]"); if (Array.isArray(parsed)) list = parsed; } catch { return 0; }
  const gone: string[] = [];
  for (const { k: key, em } of list) {
    if (typeof key !== "string" || !(Number(em) < now - KEEP_UNUSED) || await inUse(PREFIX + key)) continue;
    // Se a exclusão falhar, a imagem continua na lista e a próxima limpeza tenta de novo.
    try { await deleteSupabaseStoredImage(key); await bucket.delete(key); gone.push(key); } catch { /* fica para depois */ }
  }
  if (gone.length) await db.prepare(
    `UPDATE configuracoes SET valor = (SELECT json_group_array(json(item.value)) FROM json_each(configuracoes.valor) item
      WHERE json_extract(item.value, '$.k') NOT IN (SELECT value FROM json_each(?2))) WHERE chave = ?1`,
  ).bind(ledgerKey(communityId), JSON.stringify(gone)).run();
  return gone.length;
}

/** Trava simples contra encher o disco trocando de imagem sem parar. */
export async function tooManyRecentImages(communityId: number, now = Date.now()) {
  const row = await getD1().prepare(
    `SELECT (SELECT COUNT(*) FROM json_each(c.valor) item WHERE json_extract(item.value, '$.em') > ?2) AS total
     FROM configuracoes c WHERE c.chave = ?1 AND json_valid(c.valor)`,
  ).bind(ledgerKey(communityId), now - KEEP_UNUSED).first<{ total: number }>();
  return Number(row?.total || 0) >= MAX_RECENT;
}

/** Comunidade ativa que mostra esta imagem como logo ou capa na página pública. */
export async function publicOwnerOf(url: string, communityId: number) {
  const row = await getD1().prepare(
    `SELECT c.id FROM comunidades c JOIN configuracoes t ON t.chave = 'community_theme:' || c.id
     WHERE c.id = ?1 AND c.status = 'ATIVA' AND json_valid(t.valor)
       AND ?2 IN (json_extract(t.valor, '$.logoUrl'), json_extract(t.valor, '$.bannerUrl'))`,
  ).bind(communityId, url).first<{ id: number }>();
  return Boolean(row);
}

type Place = { purpose: string; resourceId: number; replace: (next: string) => Promise<number> };
async function placesOf(url: string, communityId: number): Promise<Place | null> {
  const db = getD1();
  const saved = await db.prepare("SELECT chave, valor FROM configuracoes WHERE chave IN (?1, ?2) AND instr(valor, ?3) > 0 ORDER BY chave DESC LIMIT 1")
    .bind(`community_theme:${communityId}`, `community_highlight:${communityId}`, url).first<{ chave: string; valor: string }>();
  if (saved) {
    let logo = false;
    try { logo = JSON.parse(saved.valor).logoUrl === url; } catch { return null; }
    return { purpose: logo ? "community-logo" : "community-banner", resourceId: 0,
      replace: async (next) => (await db.prepare("UPDATE configuracoes SET valor = replace(valor, ?1, ?2) WHERE chave = ?3 AND instr(valor, ?1) > 0").bind(url, next, saved.chave).run()).meta.changes ?? 0 };
  }
  for (const [table, column, purpose] of [["ministerios_comunidade", "banner_url", "ministry-banner"], ["celulas", "foto_capa", "cell-cover"]] as const) {
    const row = await db.prepare(`SELECT id FROM ${table} WHERE comunidade_id = ? AND ${column} = ? LIMIT 1`).bind(communityId, url).first<{ id: number }>();
    if (row) return { purpose, resourceId: Number(row.id), replace: async (next) => (await db.prepare(`UPDATE ${table} SET ${column} = ? WHERE id = ? AND comunidade_id = ? AND ${column} = ?`).bind(next, row.id, communityId, url).run()).meta.changes ?? 0 };
  }
  return null;
}

const moving = new Set<string>();
/**
 * Traz do Drive para o servidor uma imagem de identidade que já estava em uso.
 * Acontece na primeira vez que alguém a abre; o original continua no Drive.
 */
export async function bringFromDrive(url: string, communityId: number, ownerId: number, bytes: Uint8Array) {
  if (moving.has(url) || !imageType(bytes) || bytes.length > MAX_BYTES) return false;
  moving.add(url);
  try {
    const place = await placesOf(url, communityId);
    if (!place) return false;
    const next = await keepImage(bytes, { purpose: place.purpose, communityId, resourceId: place.resourceId, userId: ownerId });
    // Trocaram a imagem no meio do caminho: vale a escolha da pessoa e a cópia sai na próxima limpeza.
    return await place.replace(next) > 0;
  } finally { moving.delete(url); }
}
