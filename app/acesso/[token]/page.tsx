import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getD1 } from "../../../db";
import { getCommunityTheme } from "../../lib/community-theme-storage";
import { getSessionUser } from "../../lib/local-auth";
import { readSchedule } from "../../lib/schedule-reading";
import { getSecretaryScheduleDetail } from "../../lib/secretary-schedule";
import {
  getTemporaryAccessByToken,
  recordTemporaryAccessAudit,
  TEMPORARY_ACCESS_COOKIE,
  temporaryResourceLabel,
} from "../../lib/temporary-access";
import { listTenantMemberships } from "../../lib/tenant";
import Personal from "../../vk/access/Personal";
import Reading from "../../vk/access/Reading";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const metadata = { title: "Acesso temporário | Vínkulo", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

const instant = (value: string) => /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ? `${value.replace(" ", "T")}Z` : value;

export default async function TemporaryAccessPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ conteudo?: string }> }) {
  const token = (await params).token, db = getD1();
  const clock = await db.prepare("SELECT CAST(strftime('%s', 'now') AS INTEGER) * 1000 AS agora_ms").first<{ agora_ms: number }>();
  const serverNow = Number(clock?.agora_ms || 0), grant = await getTemporaryAccessByToken(db, token);
  if (!grant) notFound();
  const user = await getSessionUser();
  await recordTemporaryAccessAudit(db, grant, "ACESSO_TEMPORARIO_LINK_ABERTO", "SUCESSO", user?.id || null);
  const userMatches = Boolean(user && Number(user.id) === Number(grant.beneficiario_usuario_id));
  const memberships = userMatches && user ? await listTenantMemberships(user) : [];
  const communityMatches = memberships.some((membership) => membership.comunidadeId === Number(grant.comunidade_id) && membership.status === "ATIVO");
  const theme = await getCommunityTheme(Number(grant.comunidade_id));
  const house = { nome: grant.comunidade_nome, paleta: theme.paletteId, capa: theme.cover, logo: theme.logoUrl || "" };

  // A escala inteira só sai do servidor com tudo certo: pessoa, comunidade, horário, presença e este aparelho.
  const cookieToken = (await cookies()).get(TEMPORARY_ACCESS_COOKIE)?.value;
  const blocked =
    grant.recurso !== "ESCALA_LEITURA" ||
    grant.status !== "ATIVO" ||
    grant.designacao_status !== "CONFIRMADA" ||
    !userMatches ||
    !communityMatches ||
    cookieToken !== token;
  if ((await searchParams).conteudo === "1" && !blocked && user) {
    const schedule = await getSecretaryScheduleDetail(db, grant.escala_id, Number(grant.comunidade_id));
    if (!schedule) notFound();
    return <Reading token={token} house={house} reading={readSchedule(schedule, Number(user.id))} job={grant.funcao} startsAt={instant(grant.inicia_em)} endsAt={instant(grant.termina_em)} serverNow={serverNow} />;
  }
  return <Personal token={token} house={house} scheduleTitle={grant.escala_titulo} resourceLabel={temporaryResourceLabel(grant.recurso)} parking={grant.recurso === "ESTACIONAMENTO"} createdAt={instant(grant.criado_em)}
    initial={{ status: grant.status, serverNow, authenticated: Boolean(user), userMatches, communityMatches, beneficiaryName: grant.beneficiario_nome, assignmentStatus: grant.designacao_status, replacementCandidates: [], iniciaEm: instant(grant.inicia_em), terminaEm: instant(grant.termina_em), ensaio: null }} />;
}
