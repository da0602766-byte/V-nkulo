import { getD1 } from "../../db";
import { getRuntimeEnv } from "../../db/runtime-env";
import { auditAccess, secureToken } from "./access-security";
import { escapeHtml, isEmailConfigured, sendEmail } from "./email";
import { normalizeEmail, sha256 } from "./local-auth";
import { CONFIRM_PREFIX } from "./email-confirmation-key";

/**
 * Confirmação do e-mail de contas novas.
 *
 * A conta nasce com uma pendência em `configuracoes`; enquanto ela existir,
 * nenhuma sessão é criada. Contas antigas não têm pendência e seguem iguais.
 * A pendência guarda só o resumo do link, nunca o link.
 */
type Pending = { hash?: string; ate?: number; enviado?: number; email?: string; trocar?: boolean; /** Para onde a pessoa ia quando criou a conta. */ volta?: string };
const HOURS = 24, WAIT = 120000;
type D1 = ReturnType<typeof getD1>;

function read(value: string | null | undefined): Pending {
  try { const data = JSON.parse(value || "{}") as Pending; return data && typeof data === "object" ? data : {}; } catch { return {}; }
}
/** Valor inicial da pendência. `trocar` permite corrigir um e-mail digitado errado. */
export const pendingValue = (trocar: boolean, volta = "") => JSON.stringify({ trocar, ...(volta ? { volta: volta.slice(0, 300) } : {}) });

export async function pendingConfirmation(db: D1, userId: number) {
  if (!isEmailConfigured()) return null;
  const row = await db.prepare("SELECT valor FROM configuracoes WHERE chave=?").bind(CONFIRM_PREFIX + userId).first<{ valor: string }>();
  return row ? read(row.valor) : null;
}

export const maskEmail = (email: string) => { const [name, domain] = email.split("@"); return `${name.slice(0, name.length > 3 ? 2 : 1)}•••@${domain}`; };

function message(nome: string, url: string) {
  const first = nome.trim().split(/\s+/)[0] || "", safe = escapeHtml(url);
  return {
    subject: "Confirme seu e-mail no Vínkulo",
    text: [`Olá${first ? `, ${first}` : ""}.`, "", "Falta só um passo para usar a sua conta no Vínkulo: confirmar que este e-mail é seu.", "", url, "", `O link vale por ${HOURS} horas.`, "Se você não criou esta conta, ignore a mensagem. Sem a confirmação, ninguém entra com ela."].join("\n"),
    html: ['<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.6;color:#17141f;max-width:480px">', `<p>Olá${first ? `, ${escapeHtml(first)}` : ""}.</p>`, "<p>Falta só um passo para usar a sua conta no Vínkulo: confirmar que este e-mail é seu.</p>",
      `<p><a href="${safe}" style="display:inline-block;padding:14px 22px;background:#6420e8;color:#ffffff;border-radius:14px;text-decoration:none;font-weight:600">Confirmar meu e-mail</a></p>`, `<p>O link vale por ${HOURS} horas.</p>`,
      "<p>Se você não criou esta conta, ignore a mensagem. Sem a confirmação, ninguém entra com ela.</p>", `<p style="font-size:13px;color:#6b6775">Se o botão não abrir, copie este endereço: ${safe}</p></div>`].join(""),
  };
}

/** Envia um link novo; o anterior deixa de valer. Espera dois minutos entre envios. */
export async function sendConfirmation(userId: number): Promise<"sent" | "recent" | "failed" | "none"> {
  if (!isEmailConfigured()) return "none";
  // O endereço vem da configuração, nunca do cabeçalho do pedido.
  const origin = String(getRuntimeEnv().VINKULO_PUBLIC_ORIGIN || "").trim().replace(/\/+$/, "");
  const db = getD1(), key = CONFIRM_PREFIX + userId;
  const row = await db.prepare("SELECT c.valor,u.nome,u.email FROM configuracoes c JOIN usuarios u ON u.id=? AND u.ativo=1 WHERE c.chave=?").bind(userId, key).first<{ valor: string; nome: string; email: string }>();
  if (!row) return "none";
  const before = read(row.valor);
  if (before.enviado && Date.now() - before.enviado < WAIT) return "recent";
  if (!origin) return "failed";
  const token = secureToken(), next: Pending = { trocar: before.trocar === true, ...(before.volta ? { volta: before.volta } : {}), hash: await sha256(token), ate: Date.now() + HOURS * 3600000, enviado: Date.now(), email: await sha256(normalizeEmail(row.email)) };
  // Só um envio vence quando dois pedidos chegam juntos.
  const saved = await db.prepare("UPDATE configuracoes SET valor=?,atualizado_em=CURRENT_TIMESTAMP WHERE chave=? AND valor=?").bind(JSON.stringify(next), key, row.valor).run();
  if (!saved.meta.changes) return "recent";
  const sent = await sendEmail({ to: row.email, ...message(row.nome, `${origin}/confirmar-email?token=${userId}-${token}`) });
  if (sent.ok) return "sent";
  if (sent.reason !== "network") await db.prepare("UPDATE configuracoes SET valor=? WHERE chave=? AND valor=?").bind(pendingValue(next.trocar === true, next.volta), key, JSON.stringify(next)).run();
  await auditAccess("EMAIL_CONFIRMACAO_ENVIO", userId, { motivo: sent.reason, detalhe: sent.detail || "" }, null, "ERRO").catch(() => {});
  return "failed";
}
/** Fora do caminho da resposta, para o cadastro não esperar o provedor. */
export async function sendConfirmationLater(userId: number) {
  const work = sendConfirmation(userId).catch(() => "failed" as const), context = getRuntimeEnv().executionContext;
  if (context) context.waitUntil(work); else await work;
}

export async function confirmEmail(value: unknown) {
  const match = /^([1-9]\d{0,11})-([a-f0-9]{64})$/.exec(String(value || ""));
  if (!match) return null;
  const db = getD1(), userId = Number(match[1]), key = CONFIRM_PREFIX + userId;
  const row = await db.prepare("SELECT c.valor,u.email FROM configuracoes c JOIN usuarios u ON u.id=? AND u.ativo=1 WHERE c.chave=?").bind(userId, key).first<{ valor: string; email: string }>();
  if (!row) return null;
  const pending = read(row.valor);
  if (!pending.hash || pending.hash !== await sha256(match[2]) || !pending.ate || pending.ate < Date.now() || pending.email !== await sha256(normalizeEmail(row.email))) return null;
  const done = await db.prepare("DELETE FROM configuracoes WHERE chave=? AND valor=?").bind(key, row.valor).run();
  if (!done.meta.changes) return null;
  await auditAccess("EMAIL_CONFIRMADO", userId, { por: "link" }).catch(() => {});
  return { volta: pending.volta || "" };
}
/** O Google já provou que a caixa é da pessoa, desde que seja o mesmo endereço. */
export async function confirmByGoogle(userId: number, email: string) {
  const db = getD1();
  const done = await db.prepare("DELETE FROM configuracoes WHERE chave=? AND EXISTS(SELECT 1 FROM usuarios WHERE id=? AND lower(trim(email))=?)").bind(CONFIRM_PREFIX + userId, userId, normalizeEmail(email)).run();
  if (done.meta.changes) await auditAccess("EMAIL_CONFIRMADO", userId, { por: "google" }).catch(() => {});
}

export const FREE_ACCOUNT = "CONTA_LIVRE";
/** Conta aberta sem convite cujo e-mail ninguém provou ser dele. */
export async function emailUnproven(userId: number) {
  return Boolean(await getD1().prepare(
    `SELECT 1 FROM usuarios u WHERE u.id = ? AND json_valid(u.cadastro_dados) AND json_extract(u.cadastro_dados, '$.origem') = '${FREE_ACCOUNT}'
      AND (json_extract(u.cadastro_dados, '$.semConfirmacao') = 1 OR EXISTS (SELECT 1 FROM configuracoes WHERE chave = '${CONFIRM_PREFIX}' || u.id))`,
  ).bind(userId).first());
}
