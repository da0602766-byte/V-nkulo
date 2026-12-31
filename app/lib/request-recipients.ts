import type { getD1 } from "../../db";
import { accessHolderSql } from "./community-hierarchy.mjs";
import { getCommunityHierarchy } from "./community-hierarchy-storage";

/** Quem cuida de orações e visitas: a gestão e o responsável do ministério escolhido. */
export async function resolveRepositoryRecipients(
  db: ReturnType<typeof getD1>,
  communityId: number,
  repositoryId: number,
  pastoral: boolean,
) {
  const hierarchy = await getCommunityHierarchy(communityId, db);
  const holders = accessHolderSql(hierarchy?.levels, pastoral ? "pas" : "ped", `uc.papel IN ('PASTOR', 'ADMIN_COMUNIDADE')`);
  // Um pedido só para os pastores não segue para o responsável do ministério.
  const ministryAndGrants = hierarchy && pastoral ? "" : `OR m.responsavel_usuario_id = u.id
       OR instr(',' || COALESCE(oc.permissoes, '') || ',', ',requests.manage,') > 0`;
  const recipients = await db.prepare(
    `SELECT DISTINCT u.id
     FROM usuarios u
     JOIN usuario_comunidades uc ON uc.usuario_id = u.id
       AND uc.comunidade_id = ? AND uc.status = 'ATIVO'
     LEFT JOIN oficiais_comunidade oc ON oc.usuario_comunidade_id = uc.id
     JOIN solicitacao_repositorios r ON r.id = ? AND r.comunidade_id = uc.comunidade_id
     LEFT JOIN ministerios_comunidade m ON m.id = r.ministerio_id
       AND m.comunidade_id = r.comunidade_id
     WHERE u.ativo = 1 AND (
       ${holders}
       ${ministryAndGrants}
     )`,
  ).bind(communityId, repositoryId).all<{ id: number }>();
  return recipients.results.map((recipient) => Number(recipient.id));
}
