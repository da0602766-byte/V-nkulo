import { getD1 } from "../../../../db";
import { auditAccess, privateHash, rateLimit, secureToken } from "../../../lib/access-security";
import { normalizeCpf } from "../../../lib/cpf";
import { isEmailConfigured } from "../../../lib/email";
import { emailProblem } from "../../../lib/email-check";
import { FREE_ACCOUNT, pendingValue, sendConfirmationLater } from "../../../lib/email-confirmation";
import { CONFIRM_PREFIX } from "../../../lib/email-confirmation-key";
import { attachSessionCookie, createSession, getSessionUser, hashPassword, normalizeEmail, validatePassword } from "../../../lib/local-auth";
import { safeRelativeReturnPath } from "../../../lib/safe-return-path";

const headers = { "Cache-Control": "no-store" };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers });
// Um aviso só para CPF e e-mail repetidos: a tela não conta qual dos dois já existe.
const TAKEN = "Não foi possível criar a conta com estes dados. Se você já usa o Vínkulo, entre com CPF e senha.";

/**
 * Conta livre, sem plano e sem comunidade. Ela não abre nada por dentro:
 * serve para pedir entrada, e cada comunidade decide quem recebe.
 */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return fail("Abra o cadastro pelo site do Vínkulo.", 403);
  const body = (await request.json().catch(() => null) || {}) as Record<string, unknown>;
  const nome = String(body.nome || "").replace(/\s+/g, " ").trim(), email = normalizeEmail(String(body.email || "")), cpf = normalizeCpf(body.cpf), senha = String(body.senha || "");
  if (!await rateLimit(request, "conta-livre", cpf || "invalid", 6)) return fail("Muitas tentativas. Aguarde 15 minutos.", 429);
  if (await getSessionUser()) return fail("Você já está com uma conta aberta. Saia dela para criar outra.", 409);
  if (nome.length < 5 || nome.length > 120 || !nome.includes(" ") || /[<>\u0000-\u001f]/.test(nome)) return fail("Escreva nome e sobrenome.", 400);
  if (!cpf) return fail("Confira os números do CPF.", 400);
  if (email.length > 180 || senha.length > 256) return fail("Confira o e-mail e a senha.", 400);
  const weak = validatePassword(senha);
  if (weak) return fail(weak, 400);
  if (body.aceite !== true) return fail("Aceite os Termos de Uso e a Política de Privacidade.", 400);
  const problem = await emailProblem(email);
  if (problem) return fail(problem, 400);

  const db = getD1(), cpfHash = await privateHash("cpf", cpf), volta = safeRelativeReturnPath(body.returnTo, "");
  if (await db.prepare("SELECT 1 FROM identidades_cpf WHERE cpf_hash = ?1 UNION ALL SELECT 1 FROM usuarios WHERE lower(trim(email)) = ?2").bind(cpfHash, email).first()) return fail(TAKEN, 409);
  const password = await hashPassword(senha), confirm = isEmailConfigured(), marker = JSON.stringify({ origem: FREE_ACCOUNT, operacao: secureToken(), ...(confirm ? {} : { semConfirmacao: true }) });
  const own = "FROM usuarios WHERE email = ? AND cadastro_dados = ?";
  try {
    await db.batch([
      db.prepare("INSERT INTO usuarios (nome, email, perfil, permissoes, senha_hash, senha_salt, ativo, cadastro_dados) VALUES (?, ?, 'ACOMPANHANTE', '', ?, ?, 1, ?)").bind(nome, email, password.hash, password.salt, marker),
      db.prepare(`INSERT INTO identidades_cpf (usuario_id, cpf_hash, finais) SELECT id, ?, ? ${own}`).bind(cpfHash, cpf.slice(-2), email, marker),
      ...(confirm ? [db.prepare(`INSERT OR REPLACE INTO configuracoes (chave, valor, atualizado_por) SELECT '${CONFIRM_PREFIX}' || id, ?, 'sistema' ${own}`).bind(pendingValue(true, volta), email, marker)] : []),
    ]);
  } catch { return fail(TAKEN, 409); }
  const made = await db.prepare(`SELECT id ${own}`).bind(email, marker).first<{ id: number }>();
  if (!made) return fail("Não foi possível criar a conta agora. Tente de novo.", 503);
  await auditAccess("CONTA_LIVRE_CRIADA", Number(made.id)).catch(() => {});
  if (confirm) { await sendConfirmationLater(Number(made.id)); return Response.json({ ok: true, confirmar: true }, { status: 201, headers }); }
  return attachSessionCookie(Response.json({ ok: true, confirmar: false, redirect: volta || "/sem-comunidade" }, { status: 201, headers }), await createSession(Number(made.id)));
}
