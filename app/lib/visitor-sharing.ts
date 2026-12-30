import { getRuntimeEnv } from '../../db/runtime-env';
import type { TenantContext } from './tenant';

export type VisitorShareRole = 'READ' | 'EDIT';
/**
 * Quem responde pela lista de visitantes da comunidade. Com a hierarquia, um
 * pastor sem "Acompanhar pessoas" não pode reabrir a lista para si mesmo, nem
 * levá-la para o próprio Google, pelo caminho do compartilhamento.
 */
export function isVisitorManager(context: TenantContext) {
  if (context.temporaryAccess) return false;
  return context.isOwner || context.isCommunityOwner || ['ADMIN_COMUNIDADE', 'SUPERADMIN'].includes(context.papel) ||
    (context.papel === 'PASTOR' && (!context.hierarchy || context.hierarchy.access.includes('aco')));
}
export function canManageVisitorSharing(context: TenantContext) {
  return context.permissions.includes('visitors.view') && isVisitorManager(context);
}

export async function visitorShareRole(communityId: number, userId: number): Promise<VisitorShareRole | null> {
  try {
    const grant = await getRuntimeEnv().DB!.prepare(`SELECT a.papel FROM visitante_acessos a
      JOIN usuario_comunidades uc ON uc.comunidade_id=a.comunidade_id AND uc.usuario_id=a.usuario_id
      WHERE a.comunidade_id=? AND a.usuario_id=? AND uc.status='ATIVO'`)
      .bind(communityId, userId).first<{papel: VisitorShareRole}>();
    if(grant?.papel)return grant.papel;
    // Preserve explicit shares created before the unified sharing screen.
    const legacy=await getRuntimeEnv().DB!.prepare(`SELECT a.papel FROM visitante_drive_acessos a
      JOIN visitante_drive d ON d.comunidade_id=a.comunidade_id AND d.estado='ACTIVE'
      JOIN usuario_comunidades uc ON uc.comunidade_id=a.comunidade_id AND uc.usuario_id=a.usuario_id
      WHERE a.comunidade_id=? AND a.usuario_id=? AND uc.status='ATIVO'`)
      .bind(communityId,userId).first<{papel:VisitorShareRole}>();
    return legacy?.papel || null;
  } catch (error) {
    // Older deployments remain usable until migration 0089 is installed.
    if (/no such table:\s*(?:main\.)?visitante_acessos\b/i.test(String(error))) return null;
    throw error;
  }
}

export function visitorSharePermissions(role: VisitorShareRole | null) {
  if (!role) return [];
  return role === 'EDIT'
    ? ['visitors.view', 'followups.view', 'visitors.create', 'visitors.edit', 'followups.manage']
    : ['visitors.view', 'followups.view'];
}
