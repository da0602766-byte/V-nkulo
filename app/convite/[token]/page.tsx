import { notFound } from "next/navigation";
import { getD1 } from "../../../db";
import { INVITE_LEVEL_PREFIX, inviteLevelName, readInviteLevel } from "../../lib/invite-level";
import { sha256 } from "../../lib/local-auth";
import { AcceptInvite } from "../../vk/open/Access";

export const dynamic = "force-dynamic";

export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const invite = await getD1()
    .prepare(
      `SELECT i.email, i.papel, c.nome AS comunidade_nome, n.valor AS nivel
      FROM convites_comunidade i
      JOIN comunidades c ON c.id = i.comunidade_id
      LEFT JOIN configuracoes n ON n.chave = '${INVITE_LEVEL_PREFIX}' || i.id
      WHERE i.token_hash = ? AND i.status = 'PENDENTE' AND c.status='ATIVA'
        AND datetime(i.expira_em) > CURRENT_TIMESTAMP
      LIMIT 1`,
    )
    .bind(await sha256(token))
    .first<{ email: string; papel: string; comunidade_nome: string; nivel: string | null }>();
  if (!invite || !['MEMBRO','LIDER','ADMIN_COMUNIDADE'].includes(invite.papel)) notFound();
  const role = invite.papel === "LIDER" ? "líder" : invite.papel === "ADMIN_COMUNIDADE" ? "administrador da comunidade" : "", level = readInviteLevel(invite.nivel);
  return <AcceptInvite token={token} community={invite.comunidade_nome} email={maskEmail(invite.email)} level={level} role={role && level ? `${inviteLevelName(level)} e ${role}` : role} />;
}

function maskEmail(email: string) {
  const [name, domain] = email.split("@");
  return `${name.slice(0, 2)}***@${domain}`;
}
