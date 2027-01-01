import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import PilotDashboard from "../components/PilotDashboard";
import Welcome from "../vk/account/Welcome";
import Setup from "../vk/signup/Setup";
import { getD1 } from "../../db";
import {
  getIntroductionState,
  getPendingPromotionNotice,
} from "../lib/recepcao";
import {
  getParkingModuleState,
  getPilotFeatureState,
  getPilotFeed,
} from "../lib/pilot-data";
import { loadSetup } from "../lib/community-setup";
import { getSessionState } from "../lib/local-auth";
import { getActiveTenantContext } from "../lib/tenant";
import { getCommunityTheme } from "../lib/community-theme-storage";
import { visitorArea } from "../lib/visitor-area";

export const dynamic = "force-dynamic";

// Esta lista precisa acompanhar o tipo View de PilotDashboard. Uma view que
// existe no menu mas falta aqui é aceita no clique e perdida no recarregamento,
// porque openView grava ?view= na URL e esta validação a devolve para "inicio".
const VALID_VIEWS = new Set([
  "inicio",
  "fio",
  "eventos",
  "ministerios",
  "visitantes",
  "celulas",
  "estacionamento",
  "redes",
  "membro",
  "lider",
  "comunidade",
  "comunidades",
  "relatorios",
  "avisos",
  "configuracoes",
  "continuidade",
  "pessoas",
  "solicitacoes",
  "conta",
  "mensagens",
]);

export default async function PilotPanelPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSessionState();
  if (!session.user) redirect(`/login?motivo=${session.reason}`);
  if (!session.user.ativo) redirect("/acesso-negado");
  const tenant = await getActiveTenantContext(session.user);
  if (!tenant.context) redirect("/sem-comunidade");
  const query = await searchParams, setup = await loadSetup(getD1(), tenant.context, session.user, query.construir === "1");
  if (setup) return <Setup data={setup} />;
  const requestedView = String(query.view || "inicio");
  const initialView = VALID_VIEWS.has(requestedView) ? requestedView : "inicio";
  const db = getD1();
  const [feed, features, parkingEnabled, communityTheme, promocao, introducao, visitors] =
    await Promise.all([
      // Other workspaces do not render the feed. CommunityHome fetches it on
      // mount when the user later navigates back to the overview.
      // Quem já tem a semana guardada neste navegador recebe só o que mudou.
      initialView === "inicio" && (await cookies()).get("vk_copia")?.value !== `${session.user.id}.${tenant.context.comunidadeId}`
        ? getPilotFeed(tenant.context.comunidadeId, session.user.id, tenant.context.permissions.includes("feed.moderate"), session.user.system_owner === true)
        : Promise.resolve([]),
      getPilotFeatureState(tenant.context.comunidadeId),
      getParkingModuleState(tenant.context.comunidadeId),
      getCommunityTheme(tenant.context.comunidadeId),
      getPendingPromotionNotice(
        db,
        tenant.context.comunidadeId,
        session.user.id,
      ),
      getIntroductionState(db, session.user.id, tenant.context.comunidadeId),
      visitorArea(tenant.context),
    ]);
  return (
    <>
      <PilotDashboard
        active={tenant.context}
        introduced={!promocao && introducao.plataforma && introducao.comunidade}
        memberships={tenant.memberships}
        feed={feed}
        features={features}
        parkingEnabled={parkingEnabled}
        userName={session.user.nome}
        userEmail={session.user.email}
        userPhotoUrl={session.user.foto_perfil || ""}
        systemOwner={Boolean(session.user.system_owner)}
        initialView={initialView}
        visitors={visitors}
        communityTheme={communityTheme}
      />
      <Welcome
        promocao={promocao}
        introducao={introducao}
        communityName={tenant.context.comunidadeNome}
        userName={session.user.nome}
        level={tenant.context.hierarchy?.level ?? 0}
      />
    </>
  );
}
