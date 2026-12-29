import { getRuntimeEnv } from "../../db/runtime-env";

/**
 * Envio de e-mail transacional.
 *
 * Usa HTTP, não SMTP: a porta 25 costuma vir bloqueada em VPS e o código
 * também roda em Cloudflare Workers, onde não há soquete TCP. Só `fetch`
 * funciona nos dois ambientes.
 *
 * Nenhum provedor é obrigatório. Sem configuração, `sendEmail` devolve
 * `{ ok: false, reason: "not-configured" }` e quem chama decide o que fazer —
 * nunca lança, para que uma indisponibilidade de e-mail não derrube uma rota.
 */

export type EmailResult =
  | { ok: true; provider: string; id?: string }
  | { ok: false; reason: "not-configured" | "rejected" | "network"; detail?: string };

export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

type EmailConfig = {
  provider: "resend" | "brevo";
  apiKey: string;
  fromEmail: string;
  fromName: string;
};

const TIMEOUT_MS = 10_000;

/** Escapa texto para interpolação segura em HTML. O nome do usuário entra no
 *  corpo da mensagem; sem isto, um nome com `<` quebraria a marcação. */
export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function readEmailConfig(): EmailConfig | null {
  const env = getRuntimeEnv();
  const apiKey = String(env.EMAIL_API_KEY || "").trim();
  const fromEmail = String(env.EMAIL_FROM || "").trim();
  if (!apiKey || !fromEmail) return null;
  const raw = String(env.EMAIL_PROVIDER || "resend").trim().toLowerCase();
  if (raw !== "resend" && raw !== "brevo") return null;
  return {
    provider: raw,
    apiKey,
    fromEmail,
    fromName: String(env.EMAIL_FROM_NAME || "Vínkulo").trim() || "Vínkulo",
  };
}

export function isEmailConfigured() {
  return readEmailConfig() !== null;
}

/** Cabeçalhos tipados explicitamente: sem isto a união dos dois provedores
 *  produz propriedades opcionais, que `fetch` não aceita como HeadersInit. */
type ProviderRequest = { url: string; headers: Record<string, string>; body: unknown };

function buildRequest(config: EmailConfig, message: EmailMessage): ProviderRequest {
  if (config.provider === "brevo") {
    return {
      url: "https://api.brevo.com/v3/smtp/email",
      headers: { "api-key": config.apiKey, "content-type": "application/json", accept: "application/json" },
      body: {
        sender: { email: config.fromEmail, name: config.fromName },
        to: [{ email: message.to }],
        subject: message.subject,
        htmlContent: message.html,
        textContent: message.text,
      },
    };
  }
  return {
    url: "https://api.resend.com/emails",
    headers: { authorization: `Bearer ${config.apiKey}`, "content-type": "application/json" },
    body: {
      from: `${config.fromName} <${config.fromEmail}>`,
      to: [message.to],
      subject: message.subject,
      html: message.html,
      text: message.text,
    },
  };
}

export async function sendEmail(message: EmailMessage): Promise<EmailResult> {
  const config = readEmailConfig();
  if (!config) return { ok: false, reason: "not-configured" };

  const request = buildRequest(config, message);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(request.url, {
      method: "POST",
      headers: request.headers,
      body: JSON.stringify(request.body),
      signal: controller.signal,
    });
    if (!response.ok) {
      // O corpo do erro pode repetir o endereço de destino; guardamos apenas o
      // código, que basta para diagnosticar sem registrar dado pessoal.
      return { ok: false, reason: "rejected", detail: `HTTP ${response.status}` };
    }
    const payload = (await response.json().catch(() => ({}))) as { id?: string; messageId?: string };
    return { ok: true, provider: config.provider, id: payload.id || payload.messageId };
  } catch (error) {
    const aborted = error instanceof Error && error.name === "AbortError";
    return { ok: false, reason: "network", detail: aborted ? "timeout" : "unreachable" };
  } finally {
    clearTimeout(timer);
  }
}
