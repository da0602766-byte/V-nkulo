import { redirect } from "next/navigation";
import { getRuntimeEnv } from "../../../db/runtime-env";
import { getSessionState } from "../../lib/local-auth";
import { getPlatformBranding } from "../../lib/platform-branding";
import { getActiveTenantContext } from "../../lib/tenant";
import { visitorPanelPath } from "../../lib/visitor-area";
import VisitorEntry from "../../vk/visitors/Entry";

export const dynamic = "force-dynamic";
export const metadata = { title: "Visitantes | Vínkulo" };

/** Endereço antigo da área. Avisos, e-mails e o Google ainda apontam para cá. */
export default async function VisitorsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  // Na primeira entrada sem sessão o vinext pode entregar a busca vazia: o
  // endereço da própria requisição preserva o destino do aviso.
  const requestUrl = getRuntimeEnv().requestUrl, address = requestUrl ? new URL(requestUrl).searchParams : null;
  const param = (name: string) => { const value = address?.get(name) || query[name]; return typeof value === "string" && value ? value : null; };
  const asked = Number(param("comunidade") || 0), requested = Number.isSafeInteger(asked) && asked > 0 ? asked : 0;
  // Um convite de compartilhamento abre a lista da comunidade, não a pessoal.
  const read = (name: string) => param(name) || (requested && param("lista") !== "pessoal" ? name === "lista" ? "compartilhada" : name === "section" && !param("aba") && !param("visitante") && !param("id") ? "compartilhar" : null : null);
  const panel = visitorPanelPath(read), kept = new URL(panel, "https://vinkulo.local").searchParams;
  kept.delete("view"); kept.delete("google"); kept.delete("googleErro");
  if (requested) kept.set("comunidade", String(requested));
  const returnTo = `/painel/visitantes${kept.size ? `?${kept}` : ""}`;
  const session = await getSessionState();
  if (!session.user) redirect(`/login?motivo=${session.reason}&returnTo=${encodeURIComponent(returnTo)}`);
  if (!session.user.ativo) redirect("/acesso-negado");
  const tenant = await getActiveTenantContext(session.user);
  if (requested && requested !== tenant.context?.comunidadeId) {
    const selected = tenant.memberships.find((item) => item.comunidadeId === requested && item.status === "ATIVO"), branding = await getPlatformBranding(), { user } = session;
    return <VisitorEntry siteName={branding.siteName} visitor={{ id: user.id, nome: user.nome, email: user.email, foto: user.foto_perfil || "", dono: Boolean(user.system_owner) }} community={selected ? { id: selected.comunidadeId, name: selected.comunidadeNome } : null} destination={returnTo} />;
  }
  if (!tenant.context) redirect("/sem-comunidade");
  redirect(panel);
}
