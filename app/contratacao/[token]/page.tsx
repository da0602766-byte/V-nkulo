import { readContractLink, requestLevel, requestPlans } from "../../lib/contracting";
import Contract, { NoContract } from "../../vk/signup/Contract";

export const dynamic = "force-dynamic";
export const metadata = { title: "Contratação | Vínkulo", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, row = await readContractLink(token);
  if (!row) return <NoContract />;
  const [plans, level] = await Promise.all([requestPlans(row), requestLevel(row.id)]);
  // Do pedido só vai para a tela o que a própria pessoa precisa reconhecer.
  return <Contract token={token} plans={plans} expiresAt={row.expira_em} owner={row.nome.trim().split(/\s+/).slice(0, 2).join(" ")} level={level} />;
}
