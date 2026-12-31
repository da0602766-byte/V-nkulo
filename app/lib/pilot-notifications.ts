import { createSystemNotification } from "./system-notifications";
import { EXTERNAL_EMAIL } from "./external-account";
import { accessHolderSql } from "./community-hierarchy.mjs";
import { getCommunityHierarchy } from "./community-hierarchy-storage";

type Database = Parameters<typeof createSystemNotification>[0];

export async function notifyUser(
  db: Database,
  input: {
    userId: number;
    title: string;
    message: string;
    entityId?: number;
    area?: "USUARIOS" | "DIACONIA" | "SOLICITACOES" | "CHECKLISTS" | "ESCALAS" | "EVENTOS";
    destination?: string;
    createdBy: string;
  },
) {
  // Quem pediu de fora não tem onde ler avisos: a resposta vai pelo telefone.
  if (await db.prepare("SELECT 1 FROM usuarios WHERE id = ? AND email = ?").bind(input.userId, EXTERNAL_EMAIL).first()) return;
  await createSystemNotification(db, {
    tipo: "IMPORTANTE",
    titulo: input.title,
    mensagem: input.message,
    area: input.area || "USUARIOS",
    entidadeId: input.entityId,
    usuarioId: input.userId,
    destinoRota: input.destination,
    criadoPor: input.createdBy,
  });
}

export async function notifyCommunityManagers(
  db: Database,
  input: {
    communityId: number;
    communityName: string;
    applicantName: string;
    requestId: number;
    createdBy: string;
  },
) {
  const hierarchy = await getCommunityHierarchy(input.communityId, db);
  const recipients = await db
    .prepare(
      `SELECT DISTINCT u.id
      FROM comunidades c
      JOIN usuarios u ON u.ativo = 1
      WHERE c.id = ?
        AND c.status = 'ATIVA'
        AND (
          u.id = c.proprietario_usuario_id
          OR EXISTS (
            SELECT 1
            FROM usuario_comunidades uc
            WHERE uc.usuario_id = u.id
              AND uc.comunidade_id = c.id
              AND uc.status = 'ATIVO'
              AND ${accessHolderSql(hierarchy?.levels, "ent", "uc.papel IN ('PASTOR', 'ADMIN_COMUNIDADE', 'SUPERADMIN')")}
          )
        )`,
    )
    .bind(input.communityId)
    .all<{ id: number }>();
  await Promise.all(
    recipients.results.map((recipient) =>
      notifyUser(db, {
        userId: Number(recipient.id),
        title: "Nova solicitação de entrada",
        message: `${input.applicantName} solicitou entrada em ${input.communityName}.`,
        entityId: input.requestId,
        area: "SOLICITACOES",
        destination: "/painel?view=comunidade&secao=entradas",
        createdBy: input.createdBy,
      }),
    ),
  );
}
