import type { getD1 } from "../../db";
import { accessForLevel, HIERARCHY_LEVELS, hierarchyLevel, parseAccessExceptions } from "./community-hierarchy.mjs";
import { getCommunityHierarchy } from "./community-hierarchy-storage";
import { highestAssignableLevel } from "./hierarchy-people";
import { findSystemOwnerAccount } from "./local-auth";
import type { TenantContext } from "./tenant";

type Database = ReturnType<typeof getD1>;
export const INVITE_LEVEL_PREFIX = "invite_level:";
export const inviteLevelName = (level: number) => HIERARCHY_LEVELS[level]?.label || HIERARCHY_LEVELS[0].label;
export const inviteTitle = (level: number) => HIERARCHY_LEVELS[level]?.titles[0] || "";
export const readInviteLevel = (raw: unknown) => {
  const level = Number(raw);
  return Number.isInteger(level) && level > 0 && level < HIERARCHY_LEVELS.length ? level : 0;
};

/** Convidar já com um nível segue a mesma régua de mudar alguém de nível. */
export async function canInviteAtLevel(db: Database, context: TenantContext, level: number) {
  if (level === 0 || context.isOwner || context.isCommunityOwner) return true;
  const hierarchy = await getCommunityHierarchy(context.comunidadeId, db);
  if (!hierarchy || !context.permissions.includes("officials.manage")) return false;
  return level <= highestAssignableLevel(context, hierarchy.levels);
}

/**
 * O nível guardado no convite só vale se quem convidou ainda pudesse dá-lo no
 * dia do aceite. Se perdeu esse poder, a pessoa entra como Membro.
 */
export async function acceptedInviteLevel(db: Database, communityId: number, creatorId: number, level: number) {
  if (!level) return 0;
  const creator = await db.prepare(
    `SELECT c.proprietario_usuario_id AS dono, uc.papel, oc.titulo, oc.permissoes
     FROM comunidades c JOIN usuarios u ON u.id = ?1 AND u.ativo = 1
     LEFT JOIN usuario_comunidades uc ON uc.comunidade_id = c.id AND uc.usuario_id = u.id AND uc.status = 'ATIVO'
     LEFT JOIN oficiais_comunidade oc ON oc.usuario_comunidade_id = uc.id
     WHERE c.id = ?2 LIMIT 1`,
  ).bind(creatorId, communityId).first<{ dono: number | null; papel: string | null; titulo: string | null; permissoes: string | null }>();
  if (!creator) return 0;
  if (Number(creator.dono) === creatorId || Number((await findSystemOwnerAccount(db))?.id) === creatorId) return level;
  const hierarchy = await getCommunityHierarchy(communityId, db);
  if (!hierarchy || !creator.papel) return 0;
  const own = hierarchyLevel(creator.titulo, creator.papel);
  const access = accessForLevel(hierarchy.levels, own, parseAccessExceptions(creator.permissoes));
  if (creator.papel !== "ADMIN_COMUNIDADE" && !(access.includes("hie") && access.includes("con"))) return 0;
  const top = highestAssignableLevel({ userId: creatorId, papel: creator.papel, isOwner: false, isCommunityOwner: false, hierarchy: { level: own, access } } as Parameters<typeof highestAssignableLevel>[0], hierarchy.levels);
  return level <= top ? level : 0;
}
