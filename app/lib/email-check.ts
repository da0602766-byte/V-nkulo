/**
 * Conferência gratuita de e-mail: formato, erro de digitação, caixas descartáveis
 * e se o domínio recebe mensagens. Quem prova que a caixa é da pessoa é o link
 * de confirmação; isto só evita que ela descubra o engano tarde demais.
 */
const FORMAT = /^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9_+-])?@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
const KNOWN = ["gmail.com", "hotmail.com", "outlook.com", "outlook.com.br", "live.com", "icloud.com", "yahoo.com", "yahoo.com.br", "uol.com.br", "bol.com.br", "terra.com.br", "globo.com", "ig.com.br", "proton.me", "protonmail.com", "me.com", "msn.com"];
const DISPOSABLE = new Set(["10minutemail.com", "20minutemail.com", "33mail.com", "anonbox.net", "burnermail.io", "discard.email", "dispostable.com", "emailondeck.com", "fakeinbox.com", "fakemail.net", "getairmail.com", "getnada.com", "grr.la", "guerrillamail.com", "guerrillamail.net", "guerrillamail.org", "inboxbear.com", "inboxkitten.com", "linshiyouxiang.net", "maildrop.cc", "mailcatch.com", "mailinator.com", "mailnesia.com", "mailsac.com", "mintemail.com", "minuteinbox.com", "moakt.com", "mohmal.com", "mytemp.email", "nada.email", "sharklasers.com", "spam4.me", "spamgourmet.com", "temp-mail.io", "temp-mail.org", "tempail.com", "tempmail.com", "tempmail.net", "tempmail.plus", "tempmailo.com", "tempr.email", "throwawaymail.com", "trashmail.com", "trashmail.de", "yopmail.com", "yopmail.fr", "yopmail.net"]);
const domainOf = (email: string) => email.slice(email.lastIndexOf("@") + 1);

/** Troca, falta, sobra ou inversão de uma letra. */
function near(a: string, b: string) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}
/** "ana@gmial.com" → "ana@gmail.com". Vazio quando não há sugestão. */
export function emailSuggestion(value: string) {
  const email = value.trim().toLowerCase(), domain = domainOf(email);
  if (!FORMAT.test(email) || KNOWN.includes(domain)) return "";
  const right = KNOWN.find((item) => near(domain, item));
  return right ? `${email.slice(0, email.lastIndexOf("@"))}@${right}` : "";
}
export function emailFormatProblem(value: string) {
  const email = value.trim().toLowerCase();
  if (email.length > 180 || !FORMAT.test(email) || email.includes("..")) return "Digite um e-mail válido.";
  return DISPOSABLE.has(domainOf(email)) ? "Use um e-mail seu, que não seja temporário." : "";
}

const seen = new Map<string, { ok: boolean; until: number }>();
/** Só o domínio sai daqui, nunca o endereço. Sem resposta da consulta, a pessoa segue. */
async function receivesMail(domain: string) {
  if (KNOWN.includes(domain)) return true;
  const kept = seen.get(domain);
  if (kept && kept.until > Date.now()) return kept.ok;
  const ask = async (type: "MX" | "A") => {
    const response = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=${type}`, { headers: { Accept: "application/dns-json" }, redirect: "error", signal: AbortSignal.timeout(3000) });
    if (!response.ok) throw new Error("dns");
    return await response.json() as { Status?: number; Answer?: { type: number; data: string }[] };
  };
  try {
    const mx = await ask("MX");
    let ok = mx.Status === 0;
    if (ok) {
      const found = (mx.Answer || []).filter((item) => item.type === 15);
      // "0 ." é a forma oficial de um domínio dizer que não recebe e-mail.
      ok = found.length ? found.some((item) => !/^\d+\s+\.$/.test(item.data.trim())) : ((await ask("A")).Answer || []).some((item) => item.type === 1);
    } else if (mx.Status !== 3) return true;
    if (seen.size > 500) seen.clear();
    seen.set(domain, { ok, until: Date.now() + 3600000 });
    return ok;
  } catch { return true; }
}
/** Motivo para recusar o e-mail, ou vazio quando ele serve. */
export async function emailProblem(value: string) {
  const problem = emailFormatProblem(value);
  if (problem) return problem;
  return await receivesMail(domainOf(value.trim().toLowerCase())) ? "" : "Este endereço não recebe e-mails. Confira o que vem depois do @.";
}
