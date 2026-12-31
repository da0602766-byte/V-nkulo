import Link from "next/link";
import { getD1 } from "../../../db";
import { getCommunityTheme } from "../../lib/community-theme-storage";
import { openOutsideLink } from "../../lib/external-requests";
import { Stopped } from "../../vk/open/Access";
import AskCare from "../../vk/open/AskCare";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pedir oração ou visita | Vínkulo", robots: { index: false, follow: false } };

export default async function AskCarePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ tipo?: string }> }) {
  const { token } = await params, open = await openOutsideLink(getD1(), token);
  if (!open) return <Stopped t="Este link não recebe mais pedidos" s="A comunidade pode ter trocado o link. Peça um novo a quem enviou para você."><Link href="/comunidades">Conhecer comunidades</Link></Stopped>;
  const theme = await getCommunityTheme(open.community.id), kind = (await searchParams).tipo;
  return <AskCare token={token} community={{ nome: open.community.nome, cidade: open.community.cidade || "", paleta: theme.paletteId, capa: theme.cover }} start={kind === "oracao" ? "ORACAO" : kind === "visita" ? "VISITA" : null} />;
}
