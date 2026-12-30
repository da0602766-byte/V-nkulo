import { redirect } from "next/navigation";
import { getSessionState } from "../lib/local-auth";
import { getPlatformBranding } from "../lib/platform-branding";
import NoCommunity from "../vk/account/NoCommunity";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sua conta | Vínkulo", robots: { index: false, follow: false } };

export default async function NoCommunityPage() {
  const session = await getSessionState();
  if (!session.user) redirect(`/login?motivo=${session.reason}`);
  const { user } = session, branding = await getPlatformBranding();
  return <NoCommunity siteName={branding.siteName} visitor={{ id: user.id, nome: user.nome, email: user.email, foto: user.foto_perfil || "", dono: Boolean(user.system_owner) }} />;
}
