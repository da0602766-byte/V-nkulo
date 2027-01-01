import { getSessionUser } from "../lib/local-auth";
import { getPlatformBranding } from "../lib/platform-branding";
import { getLandingPlans } from "../lib/platform-plans";
import Plans from "../vk/site/Plans";

export const dynamic = "force-dynamic";
export const metadata = { title: "Planos | VÍNKULO", description: "Planos do Vínkulo para igrejas: valores, limites e o que acontece depois do pedido." };

export default async function PlansPage() {
  const [user, plans, branding] = await Promise.all([getSessionUser(), getLandingPlans(), getPlatformBranding()]);
  return <Plans plans={plans} signedIn={Boolean(user)} panelHref={user?.system_owner ? "/proprietario" : "/painel"} siteName={branding.siteName} logoUrl={branding.logoUrl} />;
}
