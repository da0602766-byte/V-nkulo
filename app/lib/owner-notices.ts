import type { getD1 } from "../../db";
import { EXTERNAL_EMAIL } from "./external-account";
import { stepRoute, type NoticeStep } from "./notice-step";
import { scheduleWebPushDelivery } from "./push-delivery-queue";

/** Avisos que o proprietário manda. O histórico fica em `configuracoes`; a entrega é a mesma dos outros avisos. */
type D1 = ReturnType<typeof getD1>;
export const NOTICE_AUDIENCES = ["RESPONSAVEIS", "ADMINISTRADORES", "TODOS"] as const;
export type NoticeAudience = (typeof NOTICE_AUDIENCES)[number];
export type Notice = { id: string; titulo: string; texto: string; publico: NoticeAudience; comunidadeId: number; comunidade: string; importante: boolean; /** Os antigos não têm. */ passo?: NoticeStep; em: string; total: number; abertos?: number };
const PREFIX = "aviso_geral:", KEEP = 40;
const author = (id: string) => `VÍNKULO ${id}`;

/** Quem recebe: sempre contas ativas em comunidade ativa, uma vez cada. */
function audience(publico: NoticeAudience, communityId: number) {
  const where = communityId ? " AND c.id=?" : "", args = communityId ? [communityId] : [];
  const member = `EXISTS(SELECT 1 FROM usuario_comunidades m WHERE m.usuario_id=u.id AND m.comunidade_id=c.id AND m.status='ATIVO'${publico === "ADMINISTRADORES" ? " AND m.papel='ADMIN_COMUNIDADE'" : ""})`;
  const sql = `FROM usuarios u WHERE u.ativo=1 AND u.email<>'${EXTERNAL_EMAIL}' AND EXISTS(SELECT 1 FROM comunidades c WHERE c.status='ATIVA'${where} AND (c.proprietario_usuario_id=u.id${publico === "RESPONSAVEIS" ? "" : ` OR ${member}`}))`;
  return { sql, args };
}
export async function countAudience(db: D1, publico: NoticeAudience, communityId: number) {
  const to = audience(publico, communityId);
  return Number((await db.prepare(`SELECT COUNT(*) AS n ${to.sql}`).bind(...to.args).first<{ n: number }>())?.n || 0);
}
export async function sendNotice(db: D1, userId: number, input: Omit<Notice, "id" | "em" | "total" | "abertos">) {
  const id = crypto.randomUUID(), to = audience(input.publico, input.comunidadeId), em = new Date().toISOString();
  const sent = await db.prepare(`INSERT INTO notificacoes_sistema (tipo,titulo,mensagem,area,usuario_id,comunidade_id,destino_rota,hierarquia,ministerio,criado_por) SELECT ?,?,?,'MENU',u.id,?,?,'','',? ${to.sql}`)
    .bind(input.importante ? "IMPORTANTE" : "INFO", input.titulo, input.texto, input.comunidadeId || null, stepRoute(input.passo || "LER"), author(id), ...to.args).run();
  const notice: Notice = { ...input, id, em, total: Number(sent.meta.changes || 0) };
  await db.batch([
    db.prepare("INSERT INTO configuracoes(chave,valor,atualizado_por,atualizado_em) VALUES(?,?,?,CURRENT_TIMESTAMP)").bind(PREFIX + id, JSON.stringify(notice), String(userId)),
    db.prepare(`DELETE FROM configuracoes WHERE chave LIKE 'aviso\\_geral:%' ESCAPE '\\' AND chave NOT IN (SELECT chave FROM configuracoes WHERE chave LIKE 'aviso\\_geral:%' ESCAPE '\\' ORDER BY json_extract(valor,'$.em') DESC LIMIT ${KEEP})`),
    db.prepare("INSERT INTO auditoria_piloto(comunidade_id,usuario_id,evento,resultado,metadados) VALUES(?,?,'AVISO_GERAL_ENVIADO','SUCESSO',?)").bind(input.comunidadeId || null, userId, JSON.stringify({ avisoId: id, publico: input.publico, total: notice.total })),
  ]);
  if (notice.total) scheduleWebPushDelivery(db);
  return notice;
}
/** Abertos = quem recebeu menos quem ainda não leu: apagar depois de ler continua contando. */
export async function listNotices(db: D1): Promise<Notice[]> {
  const rows = (await db.prepare("SELECT valor FROM configuracoes WHERE chave LIKE 'aviso\\_geral:%' ESCAPE '\\' ORDER BY json_extract(valor,'$.em') DESC").all<{ valor: string }>()).results;
  const list = rows.flatMap((row) => { try { return [JSON.parse(row.valor) as Notice]; } catch { return []; } });
  if (!list.length) return [];
  const waiting = (await db.prepare(`SELECT n.criado_por AS autor, COUNT(*) AS n FROM notificacoes_sistema n WHERE n.criado_por IN (${list.map(() => "?").join(",")}) AND NOT EXISTS(SELECT 1 FROM notificacoes_lidas l WHERE l.notificacao_id=n.id AND l.usuario_id=n.usuario_id) GROUP BY n.criado_por`)
    .bind(...list.map((item) => author(item.id))).all<{ autor: string; n: number }>()).results;
  return list.map((item) => ({ ...item, abertos: Math.max(0, item.total - Number(waiting.find((row) => row.autor === author(item.id))?.n || 0)) }));
}
/** Recolhe o aviso de quem ainda o tem na lista. O que já chegou ao celular não volta. */
export async function removeNotice(db: D1, userId: number, id: string) {
  const result = await db.batch([
    db.prepare("DELETE FROM notificacoes_sistema WHERE criado_por=? AND EXISTS(SELECT 1 FROM configuracoes WHERE chave=?)").bind(author(id), PREFIX + id),
    db.prepare("INSERT INTO auditoria_piloto(usuario_id,evento,resultado,metadados) SELECT ?,'AVISO_GERAL_RECOLHIDO','SUCESSO',? WHERE EXISTS(SELECT 1 FROM configuracoes WHERE chave=?)").bind(userId, JSON.stringify({ avisoId: id }), PREFIX + id),
    db.prepare("DELETE FROM configuracoes WHERE chave=?").bind(PREFIX + id),
  ]);
  return Boolean(result[2].meta.changes);
}
