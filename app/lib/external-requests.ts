import type { getD1 } from "../../db";
import { secureToken } from "./access-security";
import { getSubscription } from "./commerce";
import { EXTERNAL_EMAIL } from "./external-account";

/**
 * Pedidos de quem não tem conta.
 *
 * O pedido entra na mesma fila dos demais. Como ele exige um autor, todos os de
 * fora apontam para uma conta técnica sem senha e sem acesso; nome e telefone
 * ficam em `configuracoes`, presos ao pedido e apagados junto com ele.
 */
type D1 = ReturnType<typeof getD1>;
export const EXTERNAL_PREFIX = "pedido_externo:";
export const LINK_PREFIX = "pedido_link:";
export { EXTERNAL_EMAIL };
export type OutsideLink = { token: string; ativo: boolean; publica: boolean; criado: string; recebidos: number };

/** Trechos de SQL usados onde a fila lê quem pediu. `s` é o pedido e `u` o autor. */
export const EXTERNAL_JOIN = `LEFT JOIN configuracoes fora ON fora.chave='${EXTERNAL_PREFIX}'||s.id`;
export const REQUESTER_NAME = "COALESCE(json_extract(fora.valor,'$.nome'),u.nome)";
export const REQUESTER_PHONE = "COALESCE(json_extract(fora.valor,'$.telefone'),u.telefone,'')";
export const REQUESTER_OUTSIDE = "CASE WHEN fora.chave IS NULL THEN 0 ELSE 1 END AS externo";

const TOKEN = /^([1-9]\d{0,9})-([a-f0-9]{32})$/;
function read(value: string | null | undefined): OutsideLink | null {
  try {
    const data = JSON.parse(value || "null") as Partial<OutsideLink> | null;
    return data && typeof data.token === "string" && TOKEN.test(data.token) ? { token: data.token, ativo: data.ativo === true, publica: data.publica !== false, criado: String(data.criado || ""), recebidos: Number(data.recebidos) || 0 } : null;
  } catch { return null; }
}
export async function readOutsideLink(db: D1, communityId: number) {
  const row = await db.prepare("SELECT valor FROM configuracoes WHERE chave=?").bind(LINK_PREFIX + communityId).first<{ valor: string }>();
  return read(row?.valor);
}
export async function saveOutsideLink(db: D1, communityId: number, userId: number, change: { novo?: boolean; ativo?: boolean; publica?: boolean }) {
  const before = await readOutsideLink(db, communityId);
  const next: OutsideLink = { token: before && !change.novo ? before.token : `${communityId}-${secureToken().slice(0, 32)}`, ativo: change.ativo ?? (change.novo ? true : before?.ativo ?? true), publica: change.publica ?? before?.publica ?? true, criado: before && !change.novo ? before.criado : new Date().toISOString(), recebidos: before?.recebidos || 0 };
  await db.prepare("INSERT INTO configuracoes(chave,valor,atualizado_por) VALUES(?,?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor,atualizado_por=excluded.atualizado_por,atualizado_em=CURRENT_TIMESTAMP").bind(LINK_PREFIX + communityId, JSON.stringify(next), String(userId)).run();
  return next;
}

/** A comunidade por trás de um link que ainda vale. Nada sai daqui além do que já é público. */
export async function openOutsideLink(db: D1, value: unknown) {
  const token = String(value || ""), match = TOKEN.exec(token);
  if (!match) return null;
  const id = Number(match[1]), link = await readOutsideLink(db, id);
  if (!link?.ativo || link.token !== token) return null;
  const community = await db.prepare("SELECT id,nome,cidade_publica AS cidade FROM comunidades WHERE id=? AND status='ATIVA'").bind(id).first<{ id: number; nome: string; cidade: string | null }>();
  if (!community) return null;
  const subscription = await getSubscription(id);
  if (subscription && (!subscription.active || !subscription.plan.recursos.includes("requests"))) return null;
  return { community, link };
}

/** Conta técnica: inativa, sem senha e fora de qualquer comunidade. */
export async function externalAccount(db: D1) {
  const find = () => db.prepare("SELECT id FROM usuarios WHERE email=?").bind(EXTERNAL_EMAIL).first<{ id: number }>();
  const found = await find();
  if (found) return found.id;
  await db.prepare("INSERT OR IGNORE INTO usuarios(nome,email,perfil,permissoes,ativo) VALUES('Pessoa de fora',?,'LEITURA','',0)").bind(EXTERNAL_EMAIL).run();
  return Number((await find())?.id || 0);
}

/** Apaga o contato de pedidos que já não existem, seja qual for o caminho que os removeu. */
export async function cleanupExternalContacts(db: D1) {
  await db.prepare(`DELETE FROM configuracoes WHERE chave>='${EXTERNAL_PREFIX}' AND chave<'pedido_externo;'
    AND NOT EXISTS(SELECT 1 FROM solicitacoes_comunidade s WHERE s.id=CAST(substr(configuracoes.chave,${EXTERNAL_PREFIX.length + 1}) AS INTEGER))`).run();
}
