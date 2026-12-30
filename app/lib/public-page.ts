import { getD1 } from "../../db";

/** O que a página pública mostra. A história tem a chave própria dela. */
export type PublicPage = { eventos: boolean; celulas: boolean; contato: boolean; telefone: string; /** Dias e horários dos encontros, em texto livre. */ horarios: string };
export const publicPageKey = (communityId: number) => `public_page:${communityId}`;
// Sem escolha salva, a página segue como sempre foi: agenda e células que a
// liderança já marcou como públicas. O telefone só aparece se alguém ligar.
const DEFAULTS: PublicPage = { eventos: true, celulas: true, contato: false, telefone: "", horarios: "" };
const CLOSED: PublicPage = { eventos: false, celulas: false, contato: false, telefone: "", horarios: "" };

export function parsePublicPage(value: unknown): PublicPage | { error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { error: "Conteúdo inválido." };
  const source = value as Record<string, unknown>;
  if ([source.eventos, source.celulas, source.contato].some((item) => typeof item !== "boolean")) return { error: "Escolha o que aparece na página." };
  const digits = String(source.telefone ?? "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  if (digits && !/^\d{10,11}$/.test(digits)) return { error: "Digite o telefone com DDD." };
  if (source.contato && !digits) return { error: "Digite o telefone que as pessoas podem usar." };
  const horarios = String(source.horarios ?? "").replace(/\s+/g, " ").trim();
  if (horarios.length > 60) return { error: "Resuma os dias e horários em até 60 letras." };
  return { eventos: source.eventos as boolean, celulas: source.celulas as boolean, contato: source.contato as boolean, telefone: digits, horarios };
}

/** Guardado e ilegível fecha tudo, em vez de mostrar o que alguém escondeu. */
export function readPublicPage(raw: string | null | undefined): PublicPage {
  if (raw === null || raw === undefined) return { ...DEFAULTS };
  try {
    const page = parsePublicPage(JSON.parse(raw));
    return "error" in page ? { ...CLOSED } : page;
  } catch {
    return { ...CLOSED };
  }
}

export async function getPublicPage(communityId: number) {
  const row = await getD1().prepare("SELECT valor FROM configuracoes WHERE chave = ? LIMIT 1").bind(publicPageKey(communityId)).first<{ valor: string }>();
  return readPublicPage(row?.valor);
}
