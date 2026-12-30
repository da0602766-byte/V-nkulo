import { accessHolderSql } from "./community-hierarchy.mjs";
import { permissionsForTenantRole } from "./tenant-policy.mjs";

export type ThreadVisibility = "COMUNIDADE" | "LIDERANCA" | "PASTORAL";
type Levels = Record<string, number> | null | undefined;

const ROLES = ["MEMBRO", "LIDER", "PASTOR", "ADMIN_COMUNIDADE", "SUPERADMIN"];
const rolesWith = (...permissions: string[]) => {
  const roles = ROLES.filter((role) =>
    (permissionsForTenantRole(role) as string[]).some((permission) => permissions.includes(permission)));
  return `uc.papel IN (${roles.map((role) => `'${role}'`).join(",")})`;
};
// Permissões avulsas de oficial não entram: o catálogo delas não tem nenhuma das
// que abrem estes registros (ver OFFICIAL_PERMISSION_CATALOG).
const OWNER = "uc.usuario_id = (SELECT fc.proprietario_usuario_id FROM comunidades fc WHERE fc.id = uc.comunidade_id)";

/**
 * Condição SQL de quem lê um registro do Fio, sobre o vínculo `uc`. É a mesma
 * régua de visibilidadesVisiveis: serve para contar e avisar as pessoas certas
 * antes de compartilhar. Só entram constantes do código, nunca dado de fora.
 * `available` diz o que o plano e os módulos da comunidade deixam existir.
 */
export function threadReadersSql(visibility: ThreadVisibility, levels: Levels, available: { people: boolean; pastoral: boolean }) {
  if (visibility === "COMUNIDADE") return "1 = 1";
  if (visibility === "PASTORAL") {
    return accessHolderSql(levels, "pas",
      available.pastoral
        ? `(${OWNER} OR ${rolesWith("pastoral.panel.view", "community.admin.view")})`
        : `(${OWNER} OR ${rolesWith("community.admin.view")})`);
  }
  const leaders = rolesWith("leadership.panel.view");
  if (!available.people) return `(${OWNER} OR ${leaders})`;
  const people = levels
    ? `${accessHolderSql(levels, "pes", "0")} OR ${accessHolderSql(levels, "hie", "0")}`
    : rolesWith("people.view");
  return `(${OWNER} OR ${leaders} OR ${people})`;
}
