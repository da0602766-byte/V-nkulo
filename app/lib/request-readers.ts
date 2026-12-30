import type { getD1 } from "../../db";
import { accessHolderSql } from "./community-hierarchy.mjs";
import { getCommunityHierarchy } from "./community-hierarchy-storage";
import { LEGACY_REQUEST_MANAGERS } from "./request-access";
import { permissionsForTenantRole } from "./tenant-policy.mjs";

const ROLES = ["MEMBRO", "LIDER", "PASTOR", "ADMIN_COMUNIDADE", "SUPERADMIN"];
const LIMIT = 80;

/**
 * Quem lê um pedido antes de ele ser enviado, pela mesma régua que a fila usa
 * depois. Só entram nome, foto e título: nada de telefone ou e-mail. As
 * condições são constantes do código; dado de fora vai sempre por parâmetro.
 */
export async function loadRequestReaders(db: ReturnType<typeof getD1>, input: {
  communityId: number; requesterId: number; type: string; pastoral: boolean;
}) {
  const levels = (await getCommunityHierarchy(input.communityId, db))?.levels;
  const care = input.type === "ORACAO" || input.type === "VISITA";
  const managers = ROLES.filter((role) => (permissionsForTenantRole(role) as string[]).some((permission) => LEGACY_REQUEST_MANAGERS.includes(permission)));
  const legacy = `(uc.usuario_id = (SELECT rq_c.proprietario_usuario_id FROM comunidades rq_c WHERE rq_c.id = uc.comunidade_id)
    OR uc.papel IN (${managers.map((role) => `'${role}'`).join(",")}))`;
  // Sem hierarquia salva, "só os pastores" ainda passa por quem atende a fila,
  // e a lista precisa dizer isso.
  const condition = care
    ? input.pastoral && levels
      ? accessHolderSql(levels, "pas", "0")
      : `${accessHolderSql(levels, "ped", legacy)} OR EXISTS (
          SELECT 1 FROM solicitacao_repositorios rq_r JOIN ministerios_comunidade rq_m
            ON rq_m.id = rq_r.ministerio_id AND rq_m.comunidade_id = rq_r.comunidade_id
          WHERE rq_r.comunidade_id = uc.comunidade_id AND rq_r.tipo = ? AND rq_m.responsavel_usuario_id = u.id)
        OR instr(',' || COALESCE(oc.permissoes, '') || ',', ',requests.manage,') > 0`
    : accessHolderSql(levels, input.pastoral ? "pas" : "ped",
      input.pastoral ? "uc.papel IN ('PASTOR', 'ADMIN_COMUNIDADE')" : "uc.papel IN ('LIDER', 'PASTOR', 'ADMIN_COMUNIDADE')");
  const usesType = condition.includes("rq_r.tipo = ?");
  const rows = await db.prepare(
    `SELECT DISTINCT u.id, u.nome, COALESCE(u.foto_perfil, '') AS foto, COALESCE(oc.titulo, uc.papel) AS titulo
     FROM usuario_comunidades uc JOIN usuarios u ON u.id = uc.usuario_id AND u.ativo = 1
     LEFT JOIN oficiais_comunidade oc ON oc.usuario_comunidade_id = uc.id
     WHERE uc.comunidade_id = ? AND uc.status = 'ATIVO' AND u.id <> ? AND (${condition})
     ORDER BY u.nome ASC LIMIT ${LIMIT + 1}`,
  ).bind(input.communityId, input.requesterId, ...(usesType ? [input.type] : [])).all<{ id: number; nome: string; foto: string; titulo: string }>();
  return { leitores: rows.results.slice(0, LIMIT), mais: rows.results.length > LIMIT };
}
