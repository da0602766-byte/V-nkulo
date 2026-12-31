import type { getD1 } from "../../db";
import { getRuntimeEnv } from "../../db/runtime-env";
import { plainFileName } from "./device-handoff";
import { safeFileName } from "./file-copy";

/**
 * Documentos de um ministério. O arquivo fica no armazenamento privado da
 * plataforma e a ficha em `configuracoes`, uma linha por documento. O endereço
 * nunca aponta para o arquivo: cada leitura confere o vínculo de novo.
 */
type D1 = ReturnType<typeof getD1>;
export const DOC_BYTES = 20 * 1024 * 1024, DOCS_PER_MINISTRY = 200, DOCS_PER_COMMUNITY_BYTES = 1024 * 1024 * 1024;
export type MinistryDoc = { nome: string; tipo: string; tamanho: number; autor: number; autorNome: string; criado: string };
export const DOC_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

const OFFICE = "application/vnd.openxmlformats-officedocument.";
/** O tipo sai da extensão e do conteúdo; o que o navegador declara não conta. */
const TYPES: Record<string, { type: string; is: (bytes: Uint8Array) => boolean }> = {
  pdf: { type: "application/pdf", is: (bytes) => starts(bytes, "%PDF-") },
  docx: { type: `${OFFICE}wordprocessingml.document`, is: (bytes) => office(bytes, "word/") }, xlsx: { type: `${OFFICE}spreadsheetml.sheet`, is: (bytes) => office(bytes, "xl/") }, pptx: { type: `${OFFICE}presentationml.presentation`, is: (bytes) => office(bytes, "ppt/") },
  doc: { type: "application/msword", is: legacy }, xls: { type: "application/vnd.ms-excel", is: legacy }, ppt: { type: "application/vnd.ms-powerpoint", is: legacy },
  txt: { type: "text/plain", is: text }, csv: { type: "text/csv", is: text },
  jpg: { type: "image/jpeg", is: (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff }, png: { type: "image/png", is: (bytes) => starts(bytes, "\x89PNG\r\n\x1a\n") }, webp: { type: "image/webp", is: (bytes) => starts(bytes, "RIFF") && starts(bytes.subarray(8), "WEBP") },
  mp3: { type: "audio/mpeg", is: (bytes) => starts(bytes, "ID3") || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0 && (bytes[1] & 0x06) !== 0) }, m4a: { type: "audio/mp4", is: (bytes) => starts(bytes.subarray(4), "ftyp") },
};
export const DOC_ACCEPT = Object.keys(TYPES).map((extension) => `.${extension}`).join(",") + ",.jpeg";
function starts(bytes: Uint8Array, expected: string) { return bytes.length >= expected.length && [...expected].every((letter, index) => bytes[index] === letter.charCodeAt(0)); }
function legacy(bytes: Uint8Array) { return starts(bytes, "\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"); }
function text(bytes: Uint8Array) { return !bytes.subarray(0, 65536).includes(0) && !starts(bytes, "MZ") && !starts(bytes, "%PDF"); }
function office(bytes: Uint8Array, folder: string) {
  if (!starts(bytes, "PK\x03\x04")) return false;
  const names = zipNames(bytes);
  // Macro roda código no computador de quem abre: fica de fora.
  return names.includes("[Content_Types].xml") && names.some((name) => name.startsWith(folder)) && !names.some((name) => /vbaProject|\.exe$|\.dll$/i.test(name));
}
/** Nomes do índice do arquivo compactado, sem abrir nenhum conteúdo. */
function zipNames(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), names: string[] = [];
  let end = bytes.length - 22;
  for (const floor = Math.max(0, bytes.length - 65557); end >= floor && view.getUint32(end, true) !== 0x06054b50; end--);
  if (end < 0 || view.getUint32(end, true) !== 0x06054b50) return names;
  const total = view.getUint16(end + 10, true), decoder = new TextDecoder();
  let at = view.getUint32(end + 16, true);
  for (let index = 0; index < total && at + 46 <= bytes.length && view.getUint32(at, true) === 0x02014b50; index++) {
    const length = view.getUint16(at + 28, true);
    names.push(decoder.decode(bytes.subarray(at + 46, at + 46 + length)));
    at += 46 + length + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return names;
}

/** Nome limpo e tipo conferido, ou o motivo da recusa. */
export function checkDoc(rawName: string, bytes: Uint8Array): { nome: string; tipo: string } | { error: string } {
  const name = [...safeFileName(rawName.trim())].filter((letter) => !/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(letter)).join(""), dot = name.lastIndexOf(".");
  const extension = name.slice(dot + 1).toLowerCase().replace("jpeg", "jpg"), known = Object.hasOwn(TYPES, extension) ? TYPES[extension] : null;
  if (dot < 1 || !known) return { error: "Envie PDF, Word, Excel, PowerPoint, texto, imagem ou áudio." };
  if (!known.is(bytes)) return { error: "O conteúdo não combina com o tipo do arquivo. Abra o original, salve de novo e envie outra vez." };
  return { nome: name, tipo: known.type };
}

const prefix = (community: number, ministry: number) => `ministerio_doc:${community}:${ministry}:`;
const objectKey = (community: number, ministry: number, id: string) => `documents/ministerio/${community}/${ministry}/${id}`;
const range = (start: string) => [start, `${start.slice(0, -1)};`] as const;
const bucket = () => { const found = getRuntimeEnv().BUCKET; if (!found) throw new Error("O armazenamento de documentos está indisponível."); return found; };
function parse(value: string): MinistryDoc | null { try { const doc = JSON.parse(value) as MinistryDoc; return doc && typeof doc.nome === "string" && typeof doc.tipo === "string" ? doc : null; } catch { return null; } }

export async function listDocs(db: D1, community: number, ministry: number) {
  const start = prefix(community, ministry), rows = await db.prepare("SELECT chave,valor FROM configuracoes WHERE chave>=? AND chave<? ORDER BY json_extract(valor,'$.criado') DESC LIMIT ?").bind(...range(start), DOCS_PER_MINISTRY).all<{ chave: string; valor: string }>();
  return rows.results.flatMap((row) => { const doc = parse(row.valor); return doc ? [{ id: row.chave.slice(start.length), ...doc }] : []; });
}
export async function findDoc(db: D1, community: number, ministry: number, id: string) {
  if (!DOC_ID.test(id)) return null;
  const row = await db.prepare("SELECT valor FROM configuracoes WHERE chave=?").bind(prefix(community, ministry) + id).first<{ valor: string }>();
  return row ? parse(row.valor) : null;
}
export async function docSpace(db: D1, community: number, ministry: number, size: number) {
  const all = await db.prepare("SELECT COALESCE(SUM(json_extract(valor,'$.tamanho')),0) AS total FROM configuracoes WHERE chave>=? AND chave<?").bind(...range(`ministerio_doc:${community}:`)).first<{ total: number }>();
  if (Number(all?.total || 0) + size > DOCS_PER_COMMUNITY_BYTES) return "O espaço de documentos da comunidade está cheio. Exclua os que não usa mais.";
  const here = await db.prepare("SELECT COUNT(*) AS total FROM configuracoes WHERE chave>=? AND chave<?").bind(...range(prefix(community, ministry))).first<{ total: number }>();
  return Number(here?.total || 0) >= DOCS_PER_MINISTRY ? `Este ministério já tem ${DOCS_PER_MINISTRY} documentos. Exclua os que não usa mais.` : "";
}
export async function saveDoc(db: D1, community: number, ministry: number, doc: MinistryDoc, bytes: ArrayBuffer) {
  const id = crypto.randomUUID(), key = objectKey(community, ministry, id), store = bucket();
  await store.put(key, bytes, { httpMetadata: { contentType: doc.tipo, cacheControl: "private, no-store" }, customMetadata: { purpose: "ministry-doc", communityId: String(community), uploadedBy: String(doc.autor) } });
  try { await db.prepare("INSERT INTO configuracoes(chave,valor,atualizado_por) VALUES(?,?,?)").bind(prefix(community, ministry) + id, JSON.stringify(doc), String(doc.autor)).run(); }
  catch (error) { await store.delete(key).catch(() => undefined); throw error; }
  return id;
}
export const readDoc = (community: number, ministry: number, id: string) => bucket().get(objectKey(community, ministry, id));
export async function removeDoc(db: D1, community: number, ministry: number, id: string) {
  // A ficha sai primeiro: sem ela, ninguém mais abre o arquivo.
  await db.prepare("DELETE FROM configuracoes WHERE chave=?").bind(prefix(community, ministry) + id).run();
  await bucket().delete(objectKey(community, ministry, id));
}
export async function removeMinistryDocs(db: D1, community: number, ministry: number) {
  for (const doc of await listDocs(db, community, ministry)) await removeDoc(db, community, ministry, doc.id).catch(() => undefined);
}

/** Cabeçalhos da entrega. Só PDF e imagem abrem na tela; o resto sempre baixa. */
export function docHeaders(doc: MinistryDoc, open: boolean) {
  const inline = open && (doc.tipo === "application/pdf" || doc.tipo.startsWith("image/"));
  return { "Content-Type": doc.tipo.startsWith("text/") ? `${doc.tipo}; charset=utf-8` : doc.tipo, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${plainFileName(doc.nome)}"; filename*=UTF-8''${encodeURIComponent(doc.nome).replace(/['()*]/g, (letter) => `%${letter.charCodeAt(0).toString(16).toUpperCase()}`)}` };
}
