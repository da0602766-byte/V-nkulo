import type { TenantContext } from "./tenant";
import { HIERARCHY_LEVELS, OWNER_ONLY, hierarchyLevel, parseAccessExceptions } from "./community-hierarchy.mjs";
import { OFFICIAL_TITLES } from "./people-validation";

type Target = Record<string, unknown>;
type Actor = Pick<TenantContext, "userId" | "papel" | "isOwner" | "isCommunityOwner" | "hierarchy">;

/** Funções de serviço. Sozinhas, são o título do membro; com um nível, vão ao lado dele. */
export const SERVICE_TITLES = OFFICIAL_TITLES.filter((title) => hierarchyLevel(title, "") === 0);
const SERVICE_PREFIX = "fn:";
/** Função guardada junto das permissões de quem já tem um título da hierarquia. */
export const serviceOf = (stored: unknown) => {
  const name = String(stored || "").split(",").map((item) => item.trim()).find((item) => item.startsWith(SERVICE_PREFIX))?.slice(SERVICE_PREFIX.length) || "";
  return (SERVICE_TITLES as readonly string[]).includes(name) ? name : "";
};
export const isServiceToken = (item: string) => item.startsWith(SERVICE_PREFIX);
export const serviceToken = (title: string) => SERVICE_PREFIX + title;

const HIERARCHY_TITLES = new Set<string>(HIERARCHY_LEVELS.flatMap((level) => [...level.titles]));
const isAdministrator = (role: unknown) => ["ADMIN_COMUNIDADE", "SUPERADMIN"].includes(String(role));

export function parseHierarchyUpdate(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { error: "Dados da função inválidos." } as const;
  const payload = value as Record<string, unknown>;
  const membershipId = Number(payload.membershipId);
  const nivel = payload.nivel;
  if (!Number.isSafeInteger(membershipId) || membershipId <= 0) return { error: "Pessoa inválida." } as const;
  if (typeof nivel !== "number" || !Number.isInteger(nivel) || nivel < 0 || nivel >= HIERARCHY_LEVELS.length) {
    return { error: "Escolha um nível da hierarquia." } as const;
  }
  const requested = String(payload.titulo || "").trim().toUpperCase().slice(0, 40);
  const titles: readonly string[] = HIERARCHY_LEVELS[nivel].titles;
  const lidera = payload.lidera === true;
  let titulo = requested || titles[0] || "";
  if (nivel > 0 && !titles.includes(titulo)) return { error: "O título não corresponde ao nível escolhido." } as const;
  if (nivel === 0) {
    // Um título da hierarquia nunca entra como "função": ele daria o nível.
    if (titulo && (HIERARCHY_TITLES.has(titulo) || !OFFICIAL_TITLES.includes(titulo as never))) {
      return { error: "Selecione uma função válida." } as const;
    }
    if (!titulo && lidera) titulo = "LÍDER";
  }
  let funcao: string | null = null;
  if (payload.funcao !== undefined) {
    funcao = String(payload.funcao || "").trim().toUpperCase().slice(0, 40);
    if (funcao && (nivel === 0 || !(SERVICE_TITLES as readonly string[]).includes(funcao))) return { error: "Selecione uma função válida." } as const;
  }
  if (payload.administra !== undefined && typeof payload.administra !== "boolean") return { error: "Dados da função inválidos." } as const;
  const administra = payload.administra as boolean | undefined;
  let acessos: string[] | null = null;
  if (payload.acessos !== undefined) {
    if (!Array.isArray(payload.acessos) || payload.acessos.length > 30) return { error: "Liberações individuais inválidas." } as const;
    acessos = parseAccessExceptions(payload.acessos);
    if (acessos.length !== new Set(payload.acessos.map(String)).size) return { error: "Liberações individuais inválidas." } as const;
    if (acessos.length && !titulo) return { error: "Dê um nível ou uma função antes de liberar um acesso individual." } as const;
  }
  return { data: { membershipId, nivel, titulo, lidera, funcao, administra, acessos } } as const;
}

/** Quem está acima de quem. Iguais nunca mexem uns nos outros. */
export function outranks(actor: Actor, target: Target) {
  if (actor.isOwner) return true;
  const self = Number(target.usuario_id) === actor.userId;
  const owner = Number(target.community_owner_id) === Number(target.usuario_id);
  if (actor.isCommunityOwner) return true;
  if (self || owner || isAdministrator(target.papel)) return false;
  if (isAdministrator(actor.papel)) return true;
  return (actor.hierarchy?.level ?? 0) > hierarchyLevel(target.titulo_oficial, target.papel);
}

/**
 * Pode mudar esta pessoa para este nível? O administrador não lê assuntos
 * pastorais, então não pode criar nem rebaixar quem lê: seria um jeito de
 * alcançar, por outra conta, o que a assinante não lhe deu.
 */
export function levelChangeProblem(actor: Actor, target: Target, nextLevel: number, levels: Record<string, number>) {
  if (!outranks(actor, target)) return "Você só pode mudar quem está abaixo do seu nível.";
  if (actor.isOwner || actor.isCommunityOwner) return "";
  const current = hierarchyLevel(target.titulo_oficial, target.papel);
  if (isAdministrator(actor.papel)) {
    const pastoral = Math.min(levels.pas, OWNER_ONLY);
    return Math.max(current, nextLevel) >= pastoral ? "Só a assinante define quem lê assuntos pastorais." : "";
  }
  return nextLevel < (actor.hierarchy?.level ?? 0) ? "" : "Você só pode dar níveis abaixo do seu.";
}

/** Até que nível esta pessoa pode promover alguém. Serve à tela; quem decide é levelChangeProblem. */
export function highestAssignableLevel(actor: Actor, levels: Record<string, number>) {
  const top = HIERARCHY_LEVELS.length - 1;
  if (actor.isOwner || actor.isCommunityOwner) return top;
  if (isAdministrator(actor.papel)) return Math.max(0, Math.min(top, levels.pas - 1));
  return Math.max(0, (actor.hierarchy?.level ?? 0) - 1);
}

export function roleForLevel(level: number, leads: boolean, currentRole: string, administers?: boolean) {
  if (currentRole !== "SUPERADMIN" && administers !== undefined) {
    if (administers) return "ADMIN_COMUNIDADE";
  } else if (isAdministrator(currentRole)) return currentRole;
  return level >= 4 ? "PASTOR" : leads ? "LIDER" : "MEMBRO";
}
