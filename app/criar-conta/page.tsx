import { redirect } from "next/navigation";
import { getSessionUser } from "../lib/local-auth";
import { getPublicCommunityBySlug } from "../lib/pilot-data";
import { safeRelativeReturnPath } from "../lib/safe-return-path";
import { CreateAccount } from "../vk/open/Access";

export const dynamic = "force-dynamic";
export const metadata = { title: "Criar conta | Vínkulo", description: "Crie sua conta gratuita no Vínkulo e peça para participar da sua comunidade.", referrer: "same-origin" as const };

export default async function CreateAccountPage({ searchParams }: { searchParams: Promise<{ returnTo?: string }> }) {
  const returnTo = safeRelativeReturnPath((await searchParams).returnTo, "");
  if (await getSessionUser()) redirect(returnTo || "/painel");
  const slug = /^\/comunidades\/([a-z0-9-]{1,120})(?:[?#]|$)/.exec(returnTo)?.[1], place = slug ? await getPublicCommunityBySlug(slug) : null;
  return <CreateAccount returnTo={returnTo} community={place?.nome || ""} />;
}
