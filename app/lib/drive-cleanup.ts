import type { getD1 } from "../../db";
import { readPersonalDrive, type PersonalStorage } from "./personal-visitors-drive";

/**
 * Limpeza do Drive: só entram cópias pessoais criadas pelo Vínkulo nesta conta.
 * O registro do Vínkulo e a marca gravada no arquivo precisam concordar, e tudo
 * é conferido de novo na hora de mover. Nada é apagado de vez: vai para a lixeira
 * do Google. Arquivos da comunidade nunca aparecem aqui.
 */
type D1 = ReturnType<typeof getD1>;
const FILES = "https://www.googleapis.com/drive/v3/files";
const FIELDS = "id,name,size,createdTime,trashed,ownedByMe,shared,mimeType,appProperties";
export const MAX_CLEANUP = 50;
const PAGE = 100, MAX_PAGES = 6, ENOUGH = 40;
type DriveFile = { id?: string; name?: string; size?: string; createdTime?: string; trashed?: boolean; ownedByMe?: boolean; shared?: boolean; mimeType?: string; appProperties?: Record<string, string> };
export type CleanupItem = { id: string; nome: string; tamanho: number; data: string; tipo: "COPIA" | "VERSAO" };
export type Blocked = "COMUNIDADE" | "VISITANTES" | "COMPARTILHADO" | "FORA";
export const REASONS: Record<Blocked, string> = {
  COMUNIDADE: "Está em uso pela comunidade.", VISITANTES: "Pode ser a única cópia de uma lista de Visitantes.",
  COMPARTILHADO: "Outra pessoa também usa este arquivo.", FORA: "Não é uma cópia pessoal criada pelo Vínkulo nesta conta.",
};
export const validDriveId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{10,160}$/.test(value);
export class CleanupError extends Error {}

async function google(token: string, url: string | URL, init: RequestInit = {}) {
  return fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}) }, signal: AbortSignal.timeout(15000) });
}

/** Confere uma vez por comunidade se a versão atual da lista pessoal abre inteira. */
export function currentLists(db: D1, userId: number, token: string) {
  const checked = new Map<number, Promise<{ id: string; created: number } | null>>();
  return (community: number) => {
    if (!checked.has(community)) checked.set(community, (async () => {
      try {
        const row = await db.prepare("SELECT * FROM visitante_pessoal_storage WHERE usuario_id=? AND comunidade_id=? AND provider='GOOGLE_DRIVE'").bind(userId, community).first<PersonalStorage>();
        if (!row?.arquivo_id) return null;
        await readPersonalDrive(row, token);
        const response = await google(token, `${FILES}/${encodeURIComponent(row.arquivo_id)}?fields=createdTime`);
        const created = response.ok ? Date.parse((await response.json() as DriveFile).createdTime || "") : NaN;
        return Number.isFinite(created) ? { id: row.arquivo_id, created } : null;
      } catch { return null; }
    })());
    return checked.get(community)!;
  };
}
type Lists = ReturnType<typeof currentLists>;

/** A regra única: vale para montar a lista e para confirmar cada arquivo antes de mover. */
export async function judge(db: D1, userId: number, account: string, file: DriveFile, lists: Lists): Promise<CleanupItem | Blocked> {
  const marks = file.appProperties || {};
  if (!validDriveId(file.id) || file.trashed || file.ownedByMe !== true || marks.vinkuloManaged !== "true" || file.mimeType === "application/vnd.google-apps.folder") return "FORA";
  const item = { id: file.id, nome: String(file.name || "Arquivo do Vínkulo").slice(0, 160), tamanho: Number(file.size) || 0, data: String(file.createdTime || "").slice(0, 30) };
  if (marks.personalVisitorOwner !== undefined) {
    if (marks.personalVisitorOwner !== String(userId)) return "FORA";
    if (file.shared) return "COMPARTILHADO";
    // Só uma versão mais antiga do que a atual, e com a atual conferida, pode sair.
    const community = Number(marks.personalVisitorCommunity), current = Number.isSafeInteger(community) && community > 0 ? await lists(community) : null;
    return current && current.id !== file.id && Date.parse(item.data) < current.created ? { ...item, tipo: "VERSAO" } : "VISITANTES";
  }
  if (!/^[a-f0-9]{64}$/.test(marks.vinkuloCopyHash || "")) return "COMUNIDADE";
  const record = await db.prepare("SELECT 1 AS ok FROM user_file_copies WHERE usuario_id=? AND google_account=? AND content_hash=? AND drive_id=?").bind(userId, account, marks.vinkuloCopyHash, file.id).first();
  if (!record) return "FORA";
  if (file.shared) return "COMPARTILHADO";
  // Uma lista exportada pode ser a única que restou: a pessoa decide isso no próprio Drive.
  return /visitantes?/i.test(item.nome) ? "VISITANTES" : { ...item, tipo: "COPIA" };
}

export async function listCleanup(db: D1, userId: number, account: string, token: string, cursor = "") {
  const lists = currentLists(db, userId, token), arquivos: CleanupItem[] = [];
  const protegidos = { COMUNIDADE: 0, VISITANTES: 0, COMPARTILHADO: 0 };
  let next = cursor;
  for (let page = 0; page < MAX_PAGES && arquivos.length < ENOUGH; page += 1) {
    const url = new URL(FILES);
    url.searchParams.set("q", "appProperties has { key='vinkuloManaged' and value='true' } and trashed = false and 'me' in owners and mimeType != 'application/vnd.google-apps.folder'");
    url.searchParams.set("fields", `nextPageToken,files(${FIELDS})`); url.searchParams.set("orderBy", "createdTime"); url.searchParams.set("pageSize", String(PAGE)); url.searchParams.set("spaces", "drive");
    if (next) url.searchParams.set("pageToken", next);
    const response = await google(token, url);
    if (!response.ok) throw new CleanupError("O Drive não respondeu. Tente de novo em instantes.");
    const body = await response.json() as { files?: DriveFile[]; nextPageToken?: string };
    if (!Array.isArray(body.files)) throw new CleanupError("O Drive devolveu uma lista incompleta. Tente de novo.");
    for (const verdict of await Promise.all(body.files.map((file) => judge(db, userId, account, file, lists)))) {
      if (typeof verdict !== "string") arquivos.push(verdict); else if (verdict !== "FORA") protegidos[verdict] += 1;
    }
    next = body.nextPageToken || "";
    if (!next) break;
  }
  return { arquivos, protegidos, next: next || null };
}

export async function trashCopies(db: D1, userId: number, account: string, token: string, ids: string[]) {
  const lists = currentLists(db, userId, token), movidos: string[] = [], mantidos: { id: string; motivo: string }[] = [];
  const work = [...new Set(ids)].slice(0, MAX_CLEANUP);
  const one = async (id: string) => {
    const keep = (motivo: string) => { mantidos.push({ id, motivo }); };
    try {
      const response = await google(token, `${FILES}/${encodeURIComponent(id)}?fields=${encodeURIComponent(FIELDS)}`);
      if (response.status === 404) return keep("Já não está no seu Drive.");
      if (!response.ok) return keep("O Drive não respondeu.");
      const verdict = await judge(db, userId, account, await response.json() as DriveFile, lists);
      if (typeof verdict === "string") return keep(REASONS[verdict]);
      const moved = await google(token, `${FILES}/${encodeURIComponent(id)}?fields=id,trashed`, { method: "PATCH", body: JSON.stringify({ trashed: true }) });
      if (!moved.ok || (await moved.json() as DriveFile).trashed !== true) return keep("O Drive não confirmou.");
      // Sem o registro, guardar o mesmo arquivo outra vez cria uma cópia nova.
      await db.prepare("DELETE FROM user_file_copies WHERE usuario_id=? AND google_account=? AND drive_id=?").bind(userId, account, id).run();
      movidos.push(id);
    } catch { keep("O Drive não respondeu."); }
  };
  await Promise.all(Array.from({ length: 5 }, async () => { for (let id = work.shift(); id; id = work.shift()) await one(id); }));
  return { movidos, mantidos };
}
