import { ConfirmEmail } from "../vk/open/Access";

export const metadata = { title: "Confirmar e-mail | Vínkulo", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

export default async function ConfirmEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  return <ConfirmEmail token={String((await searchParams).token || "")} />;
}
