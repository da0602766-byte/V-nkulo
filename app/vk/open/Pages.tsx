"use client";
import { navigateDocument } from "../../lib/document-navigation";
import type { CommunityPageData, DirectoryData } from "../../lib/public-directory";
import { k } from "../k";
import { useWide } from "../nav";
import Page from "../page";
import { Ic } from "../ui";
import Community from "./Community";
import Directory, { type Start } from "./Directory";
import Open, { HelpLink, OpenTop, type Visitor } from "./Open";

type Shared = { siteName: string; visitor: Visitor };

/** /comunidades para quem chega de fora. */
export function OpenDirectory({ data, start, siteName, visitor }: Shared & { data: DirectoryData; start: Start }) {
  const canEdit = Boolean(visitor?.dono);
  return <Open screen="public:geral" canEdit={canEdit}><Page title="Comunidades"><Directory data={data} out={!visitor} start={start} head={<OpenTop siteName={siteName} visitor={visitor} canEdit={canEdit} />} foot={<HelpLink />} /></Page></Open>;
}

/** /comunidades/nome: no celular, voltar e pedir ficam na barra do polegar. */
export function OpenCommunity({ data, siteName, visitor }: Shared & { data: CommunityPageData }) {
  const canEdit = Boolean(visitor?.dono), wide = useWide(), address = `/comunidades/${data.comunidade.slug}`;
  const back = () => {
    let from: URL | null = null;
    try { from = new URL(document.referrer); } catch { from = null; }
    if (from?.origin === window.location.origin && from.pathname === "/comunidades") window.history.back();
    else navigateDocument("/comunidades");
  };
  return <Open screen="public:geral" canEdit={canEdit}><Community data={data} out={!visitor} canChat={false} back={back} head={wide ? <><OpenTop siteName={siteName} visitor={visitor} canEdit={canEdit} returnTo={address} /><div className={k("pgc")}><button type="button" className={k("btn s sml")} style={{ margin: "4px 0 12px" }} onClick={back}><span className={k("lbl")}><Ic n="back" s={18} />Todas as comunidades</span></button></div></> : null} foot={<HelpLink />} /></Open>;
}
