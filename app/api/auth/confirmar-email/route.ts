import { getD1 } from "../../../../db";
import { auditAccess, privateHash, rateLimit } from "../../../lib/access-security";
import { normalizeCpf } from "../../../lib/cpf";
import { emailProblem } from "../../../lib/email-check";
import { confirmEmail, maskEmail, pendingConfirmation, pendingValue, sendConfirmation } from "../../../lib/email-confirmation";
import { CONFIRM_PREFIX } from "../../../lib/email-confirmation-key";
import { normalizeEmail, verifyPassword } from "../../../lib/local-auth";
import { safeRelativeReturnPath } from "../../../lib/safe-return-path";

const headers = { "Cache-Control": "no-store" };
/** Abrir o link não confirma nada sozinho: leitores automáticos de e-mail também abrem links. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as { token?: unknown } | null, token = String(body?.token || "");
  if (!await rateLimit(request, "confirmar-email", token.slice(0, 80) || "invalid", 10)) return Response.json({ error: "Muitas tentativas. Aguarde 15 minutos." }, { status: 429, headers });
  const confirmed = await confirmEmail(token);
  if (!confirmed) return Response.json({ error: "Este link já foi usado ou passou do prazo. Entre com CPF e senha: se ainda faltar confirmar, enviamos outro." }, { status: 410, headers });
  const volta = safeRelativeReturnPath(confirmed.volta, "");
  return Response.json({ ok: true, redirect: `/login${volta ? `?returnTo=${encodeURIComponent(volta)}` : ""}` }, { headers });
}

/** Corrige o e-mail digitado errado, com a mesma prova da entrada: CPF e senha. */
export async function PATCH(request: Request) {
  const body = await request.json().catch(() => null) as { cpf?: unknown; senha?: unknown; email?: unknown } | null;
  const cpf = normalizeCpf(body?.cpf), senha = String(body?.senha || ""), email = normalizeEmail(String(body?.email || ""));
  if (!await rateLimit(request, "login", cpf || "invalid", 8)) return Response.json({ error: "Muitas tentativas. Aguarde 15 minutos." }, { status: 429, headers });
  const db = getD1();
  const user = cpf && senha && senha.length <= 256 ? await db.prepare("SELECT u.id,u.ativo,u.email,u.senha_hash,u.senha_salt FROM identidades_cpf i JOIN usuarios u ON u.id=i.usuario_id WHERE i.cpf_hash=?").bind(await privateHash("cpf", cpf)).first<{ id: number; ativo: number; email: string; senha_hash: string | null; senha_salt: string | null }>() : null;
  const valid = await verifyPassword(senha.slice(0, 256), user?.senha_salt || "0".repeat(32), user?.senha_hash || "0".repeat(64));
  if (!user?.ativo || !valid) return Response.json({ error: "CPF ou senha inválidos." }, { status: 401, headers });
  const pending = await pendingConfirmation(db, user.id);
  if (!pending?.trocar) return Response.json({ error: "Este e-mail não pode ser trocado por aqui. Fale com a sua comunidade." }, { status: 409, headers });
  const problem = await emailProblem(email);
  if (problem) return Response.json({ error: problem }, { status: 400, headers });
  if (email !== normalizeEmail(user.email)) {
    const guard = "EXISTS(SELECT 1 FROM configuracoes WHERE chave=?) AND NOT EXISTS(SELECT 1 FROM usuarios WHERE lower(trim(email))=? AND id<>?)", key = CONFIRM_PREFIX + user.id;
    try {
      const result = await db.batch([
        db.prepare(`UPDATE usuarios SET email=?,atualizado_em=CURRENT_TIMESTAMP WHERE id=? AND ${guard}`).bind(email, user.id, key, email, user.id),
        db.prepare("UPDATE cadastros_membros_temporarios SET email=? WHERE email=? AND EXISTS(SELECT 1 FROM usuarios WHERE id=? AND email=?)").bind(email, user.email, user.id, email),
        db.prepare("UPDATE configuracoes SET valor=? WHERE chave=? AND EXISTS(SELECT 1 FROM usuarios WHERE id=? AND email=?)").bind(pendingValue(true, pending.volta), key, user.id, email),
      ]);
      if (!result[0].meta.changes) throw new Error("conflito");
    } catch { return Response.json({ error: "Não foi possível usar este e-mail. Tente outro." }, { status: 409, headers }); }
    await auditAccess("EMAIL_CORRIGIDO", user.id).catch(() => {});
  }
  const state = await sendConfirmation(user.id);
  if (state === "failed") return Response.json({ error: "O e-mail foi salvo, mas o envio falhou agora. Tente de novo em alguns minutos." }, { status: 503, headers });
  return Response.json({ ok: true, email: maskEmail(email) }, { headers });
}
