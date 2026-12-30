import { getPlatformBranding } from "../lib/platform-branding";
import { getSessionUser } from "../lib/local-auth";
import { readDirectory } from "../lib/public-directory";
import { OpenDirectory } from "../vk/open/Pages";
import { visitorOf } from "../vk/open/visitor";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Comunidades | VÍNKULO",
  description:
    "Diretório público de comunidades no VÍNKULO. Encontre uma comunidade por cidade e conheça a página institucional antes de solicitar entrada.",
};

export default async function CommunitiesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; cidade?: string; ordem?: string }>;
}) {
  const params = await searchParams;
  const user = await getSessionUser();
  const [data, branding] = await Promise.all([readDirectory(user?.id || null), getPlatformBranding()]);
  const order = String(params.ordem);
  return (
    <OpenDirectory
      data={data}
      siteName={branding.siteName}
      visitor={visitorOf(user)}
      start={{
        q: String(params.q || "").trim().slice(0, 80),
        cidade: String(params.cidade || "").trim().slice(0, 120),
        ordem: order === "cidade" || order === "eventos" ? order : "nome",
      }}
    />
  );
}
