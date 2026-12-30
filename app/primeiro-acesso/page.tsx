import { FirstAccess } from "../vk/open/Access";

export const dynamic = "force-dynamic";
export const metadata = { title: "Primeiro acesso | Vínkulo", robots: { index: false, follow: false } };

export default async function FirstAccessPage({ searchParams }: { searchParams: Promise<{ token?: string; login?: string }> }) {
  const params = await searchParams;
  return <FirstAccess token={String(params.token || "")} login={String(params.login || "")} />;
}
