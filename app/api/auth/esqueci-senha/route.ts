import { normalizeCpf } from '../../../lib/cpf';
import { privateHash, rateLimit } from '../../../lib/access-security';
import { getD1 } from "../../../../db";
import { createResetToken, invalidateResetTokens, normalizeEmail } from "../../../lib/local-auth";
import { notifyUser } from "../../../lib/pilot-notifications";
import { escapeHtml, isEmailConfigured, sendEmail } from "../../../lib/email";
import { getRuntimeEnv } from "../../../../db/runtime-env";

/**
 * Recuperação de senha.
 *
 * O link de redefinição vai para o e-mail do próprio titular. Antes ele era
 * entregue como notificação a todos os PASTOR e ADMIN_COMUNIDADE da comunidade
 * do usuário, para que encaminhassem: qualquer um deles podia simplesmente
 * abrir o link e assumir a conta. Nenhuma liderança recebe token agora.
 */

type Usuario = { id: number; nome: string; email: string };

// A mesma resposta para conta existente e inexistente. Qualquer diferença —
// inclusive no tempo — permitiria descobrir quais CPFs estão cadastrados.
const MENSAGEM_EMAIL =
  "Se os dados corresponderem a uma conta, enviamos um link de redefinição para o e-mail cadastrado. O link vale por 30 minutos. Por privacidade, não confirmamos contas nesta tela.";

// Mensagem usada quando o provedor de e-mail não está configurado. Depende do
// estado do sistema, nunca da existência da conta, então não vaza nada.
const MENSAGEM_SEM_EMAIL =
  "O envio automático de e-mail não está disponível no momento. Se os dados corresponderem a uma conta, a liderança da sua comunidade foi avisada e poderá ajudar.";

/**
 * Monta a URL absoluta do link.
 *
 * Usa VINKULO_PUBLIC_ORIGIN de propósito, e só cai no host da requisição se ela
 * faltar: construir o link a partir do cabeçalho Host deixaria um atacante
 * forjar um link apontando para o domínio dele e fazer o sistema enviá-lo à
 * vítima por e-mail.
 */
export function montarUrl(request: Request, token: string) {
  const configurada = String(getRuntimeEnv().VINKULO_PUBLIC_ORIGIN || "").trim();
  const base = configurada || new URL(request.url).origin;
  return `${base.replace(/\/+$/, "")}/redefinir-senha?token=${encodeURIComponent(token)}`;
}

export function montarMensagem(nome: string, url: string) {
  const primeiroNome = escapeHtml(nome.split(/\s+/)[0] || "você");
  const urlSegura = escapeHtml(url);
  return {
    subject: "Redefinição de senha — Vínkulo",
    text: [
      `Olá, ${nome.split(/\s+/)[0] || ""}`.trim() + ".",
      "",
      "Recebemos um pedido para redefinir a sua senha no Vínkulo.",
      "Abra o endereço abaixo para escolher uma nova senha:",
      "",
      url,
      "",
      "O link vale por 30 minutos e só pode ser usado uma vez.",
      "Se você não pediu isso, ignore esta mensagem: sua senha continua a mesma.",
    ].join("\n"),
    html: [
      '<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.6;color:#1f2937">',
      `<p>Olá, ${primeiroNome}.</p>`,
      "<p>Recebemos um pedido para redefinir a sua senha no Vínkulo.</p>",
      `<p><a href="${urlSegura}" style="display:inline-block;padding:12px 20px;background:#4338ca;color:#ffffff;border-radius:8px;text-decoration:none">Escolher nova senha</a></p>`,
      "<p>O link vale por 30 minutos e só pode ser usado uma vez.</p>",
      "<p>Se você não pediu isso, ignore esta mensagem: sua senha continua a mesma.</p>",
      `<p style="font-size:13px;color:#6b7280">Se o botão não abrir, copie este endereço: ${urlSegura}</p>`,
      "</div>",
    ].join(""),
  };
}

/**
 * Avisa a liderança SEM token, apenas quando o e-mail não pôde ser enviado.
 * Serve para que alguém perceba a falha e ajude por fora; não dá a ninguém
 * acesso à conta.
 */
async function avisarLideranca(db: ReturnType<typeof getD1>, user: Usuario) {
  const gestores = await db.prepare(
    `SELECT DISTINCT gestor.id
       FROM usuario_comunidades membro
       JOIN usuario_comunidades gestao ON gestao.comunidade_id = membro.comunidade_id
       JOIN usuarios gestor ON gestor.id = gestao.usuario_id
      WHERE membro.usuario_id = ?
        AND membro.status = 'ATIVO'
        AND gestao.status = 'ATIVO'
        AND gestor.ativo = 1
        AND gestao.papel IN ('PASTOR', 'ADMIN_COMUNIDADE')`,
  ).bind(user.id).all<{ id: number }>();
  await Promise.all(gestores.results.map((gestor) => notifyUser(db, {
    userId: Number(gestor.id),
    title: "Redefinição de acesso solicitada",
    message: `${user.nome} pediu para redefinir a senha, mas o envio automático de e-mail falhou. Entre em contato para ajudar.`,
    entityId: user.id,
    createdBy: "sistema",
  })));
}

export async function POST(request: Request) {
  const { email, cpf } = await request.json().catch(() => ({})) as { email?: string; cpf?: string };
  const document = normalizeCpf(cpf);
  if (!await rateLimit(request, 'recovery', document || normalizeEmail(email), 5)) {
    return Response.json({ error: 'Aguarde 15 minutos para tentar novamente.' }, { status: 429 });
  }

  const emailDisponivel = isEmailConfigured();
  const db = getD1();
  const user = await db.prepare(
    "SELECT u.id,u.nome,u.email FROM usuarios u LEFT JOIN identidades_cpf i ON i.usuario_id=u.id WHERE u.ativo=1 AND ((? != '' AND i.cpf_hash=?) OR (? = '' AND u.email=?)) LIMIT 1",
  ).bind(document, document ? await privateHash('cpf', document) : '', String(cpf || ''), normalizeEmail(email)).first<Usuario>();

  if (user) {
    // Sem isto, qualquer pessoa poderia repetir a chamada sem parar e inundar
    // a caixa de entrada de um e-mail cadastrado. O link já enviado vale 30
    // minutos, então esperar essa janela é imperceptível para quem esqueceu a
    // senha de verdade.
    const recente = await db.prepare(
      `SELECT id FROM redefinicoes_senha
        WHERE usuario_id = ? AND (token_hash IS NULL OR token_hash NOT LIKE 'first:%')
          AND datetime(solicitado_em) > datetime('now', '-2 minutes')
        LIMIT 1`,
    ).bind(user.id).first<{ id: number }>();

    if (!recente) {
      if (emailDisponivel && user.email) {
        const token = await createResetToken(user.id);
        const mensagem = montarMensagem(user.nome, montarUrl(request, token));
        // O envio sai do caminho da resposta. Aguardá-lo faria a chamada a uma
        // conta existente demorar centenas de milissegundos a mais que a de uma
        // conta inexistente, e esse intervalo revelaria quais CPFs estão
        // cadastrados — exatamente o que a mensagem uniforme evita.
        const entregar = (async () => {
          const envio = await sendEmail({ to: user.email, ...mensagem });
          if (envio.ok) return;
          // Recusa definitiva do provedor: a mensagem não saiu, então o token
          // não deve seguir válido por 30 minutos sem destinatário. Em falha de
          // rede ou tempo esgotado a entrega é ambígua, e invalidar quebraria
          // um link que pode ter chegado.
          if (envio.reason === "rejected") await invalidateResetTokens(user.id);
          await avisarLideranca(db, user);
        })();
        const contexto = getRuntimeEnv().executionContext;
        if (contexto) contexto.waitUntil(entregar);
        else await entregar;
      } else {
        await avisarLideranca(db, user);
      }
    }
  }

  return Response.json({ ok: true, message: emailDisponivel ? MENSAGEM_EMAIL : MENSAGEM_SEM_EMAIL });
}
