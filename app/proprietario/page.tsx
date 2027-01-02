import { redirect } from "next/navigation";
import Owner from "../vk/owner/Owner";
import { getPilotFeatureState } from "../lib/pilot-data";
import { getSessionState } from "../lib/local-auth";
import { getActiveTenantContext } from "../lib/tenant";

export const dynamic = "force-dynamic";

export default async function OwnerPage() {
  const session = await getSessionState();
  if (!session.user?.ativo || !session.user.system_owner) redirect('/proprietario/acesso');

  const tenant = await getActiveTenantContext(session.user);
  const currentCommunityId = tenant.context?.comunidadeId || 0;
  const features = await getPilotFeatureState(currentCommunityId);

  return (
    <Owner
      me={{ id: session.user.id, nome: session.user.nome, foto: session.user.foto_perfil || "" }}
      email={session.user.email}
      features={features}
      community={tenant.context ? { id: currentCommunityId, nome: tenant.context.comunidadeNome } : null}
    />
  );
}
