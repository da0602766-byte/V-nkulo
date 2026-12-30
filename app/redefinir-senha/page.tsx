import { NewPassword } from "../vk/open/Access";

export const metadata = { title: "Criar senha nova | Vínkulo", robots: { index: false, follow: false } };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  return <NewPassword token={String((await searchParams).token || "")} />;
}
