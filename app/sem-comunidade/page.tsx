import { redirect } from "next/navigation";
import { getD1 } from "../../db";
import { getSessionState } from "../lib/local-auth";
import { readMyAsks } from "../lib/my-asks";
import { getPlatformBranding } from "../lib/platform-branding";
import { getActiveTenantContext } from "../lib/tenant";
import NoCommunity from "../vk/account/NoCommunity";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sua conta | Vínkulo", robots: { index: false, follow: false } };

export default async function NoCommunityPage() {
  const session = await getSessionState();
  if (!session.user) redirect(`/login?motivo=${session.reason}`);
  const { user } = session;
  // Quem já foi aceito não fica parado na sala de espera.
  if ((await getActiveTenantContext(user)).context) redirect("/painel");
  const [branding, pedidos] = await Promise.all([getPlatformBranding(), readMyAsks(getD1(), user.id)]);
  return <NoCommunity siteName={branding.siteName} pedidos={pedidos} visitor={{ id: user.id, nome: user.nome, email: user.email, foto: user.foto_perfil || "", dono: Boolean(user.system_owner) }} />;
}
