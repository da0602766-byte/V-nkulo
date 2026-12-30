import { getD1 } from "../../../../db";
import { hierarchyLevel } from "../../../lib/community-hierarchy.mjs";
import { serviceOf } from "../../../lib/hierarchy-people";
import { loadRequestReaders } from "../../../lib/request-readers";
import { requireTenantPermission } from "../../../lib/tenant";

export async function GET() {
  const access = await requireTenantPermission("leadership.panel.view");
  if ("error" in access) return access.error;
  const db = getD1();
  const [leaders, history, team, pastoral] = await Promise.all([
    db
      .prepare(
        `SELECT uc.id AS membership_id, u.id AS usuario_id, u.nome, u.email,
          u.foto_perfil, uc.papel, COALESCE(oc.titulo, '') AS titulo
         FROM usuario_comunidades uc
         JOIN usuarios u ON u.id = uc.usuario_id AND u.ativo = 1
         LEFT JOIN oficiais_comunidade oc
           ON oc.usuario_comunidade_id = uc.id
         WHERE uc.comunidade_id = ? AND uc.status = 'ATIVO'
           AND uc.papel IN ('LIDER', 'PASTOR', 'ADMIN_COMUNIDADE', 'SUPERADMIN')
           AND (? <> 'LIDER' OR uc.usuario_id = ?)
         ORDER BY CASE uc.papel
           WHEN 'PASTOR' THEN 0 WHEN 'ADMIN_COMUNIDADE' THEN 1 ELSE 2 END,
           u.nome`,
      )
      .bind(
        access.context.comunidadeId,
        access.context.papel,
        access.context.userId,
      )
      .all<Record<string, unknown>>(),
    db
      .prepare(
        `SELECT a.id, a.evento, a.resultado, a.metadados, a.criado_em,
          u.nome AS autor_nome
         FROM auditoria_piloto a
         LEFT JOIN usuarios u ON u.id = a.usuario_id
         WHERE a.comunidade_id = ?
           AND (? <> 'LIDER' OR a.usuario_id = ?)
           AND a.evento IN (
             'OFICIAL_COMUNIDADE_ATUALIZADO',
             'PERFIL_DA_COMUNIDADE_ATUALIZADO',
             'TEMA_DA_COMUNIDADE_ATUALIZADO',
             'PROPRIETARIO_REMOVEU_MEMBRO_DA_COMUNIDADE'
           )
         ORDER BY a.criado_em DESC, a.id DESC
         LIMIT 30`,
      )
      .bind(
        access.context.comunidadeId,
        access.context.papel,
        access.context.userId,
      )
      .all<Record<string, unknown>>(),
    // Quem tem nível na hierarquia ou conduz algo, para a lista por nível.
    // Líder continua vendo só a própria linha.
    db
      .prepare(
        `SELECT uc.id AS vinculo, u.id AS usuario_id, u.nome, COALESCE(u.foto_perfil, '') AS foto, uc.papel,
          COALESCE(oc.titulo, '') AS titulo, COALESCE(oc.permissoes, '') AS permissoes,
          CASE WHEN c.proprietario_usuario_id = u.id THEN 1 ELSE 0 END AS responsavel,
          (SELECT m.nome FROM ministerios_comunidade m WHERE m.comunidade_id = uc.comunidade_id AND m.responsavel_usuario_id = u.id AND m.status = 'ATIVO' ORDER BY m.nome LIMIT 1) AS ministerio
         FROM usuario_comunidades uc
         JOIN comunidades c ON c.id = uc.comunidade_id
         JOIN usuarios u ON u.id = uc.usuario_id AND u.ativo = 1
         LEFT JOIN oficiais_comunidade oc ON oc.usuario_comunidade_id = uc.id
         WHERE uc.comunidade_id = ?1 AND uc.status = 'ATIVO'
           AND (uc.papel IN ('LIDER', 'PASTOR', 'ADMIN_COMUNIDADE', 'SUPERADMIN') OR TRIM(COALESCE(oc.titulo, '')) <> '' OR c.proprietario_usuario_id = u.id)
           AND (?2 <> 'LIDER' OR uc.usuario_id = ?3)
         ORDER BY u.nome COLLATE NOCASE LIMIT 500`,
      )
      .bind(access.context.comunidadeId, access.context.papel, access.context.userId)
      .all<{ vinculo: number; usuario_id: number; nome: string; foto: string; papel: string; titulo: string; permissoes: string; responsavel: number; ministerio: string | null }>(),
    loadRequestReaders(db, { communityId: access.context.comunidadeId, requesterId: 0, type: "ACONSELHAMENTO", pastoral: true }),
  ]);
  return Response.json(
    {
      leaders: leaders.results,
      history: history.results,
      pessoas: team.results.map((person) => ({
        vinculo: Number(person.vinculo), id: Number(person.usuario_id), nome: person.nome, foto: person.foto, titulo: person.titulo,
        nivel: hierarchyLevel(person.titulo, person.papel), funcao: serviceOf(person.permissoes), ministerio: person.ministerio || "",
        lidera: person.papel === "LIDER", administra: person.papel === "ADMIN_COMUNIDADE" || person.papel === "SUPERADMIN", responsavel: Boolean(person.responsavel),
      })),
      pastoral: pastoral.leitores.map((person) => person.nome),
      canManage: access.context.permissions.includes("officials.manage"),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
