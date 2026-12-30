"use client";
import { navigateDocument } from "../../lib/document-navigation";
import { ask } from "../api";
import { k } from "../k";
import Open, { OpenTop, type Visitor } from "../open/Open";
import Page from "../page";
import { Btn, Icn } from "../ui";

/** Um link levou a uma lista de outra comunidade: trocar só quando a pessoa confirma. */
export default function VisitorEntry({ siteName, visitor, community, destination }: { siteName: string; visitor: NonNullable<Visitor>; community: { id: number; name: string } | null; destination: string }) {
  return <Open screen="public:visitantes"><Page title="Visitantes" bare><OpenTop siteName={siteName} visitor={visitor} />
    <div className={k("narrow")}><div className={k("card")} style={{ padding: 22, margin: "18px 0 26px" }}><Icn n={community ? "sprout" : "lock"} c="v" />
      <h1 style={{ margin: "14px 0 6px" }}>{community ? `Visitantes de ${community.name}` : "Esta lista não está disponível"}</h1>
      <p className={k("mute")} style={{ marginBottom: 16 }}>{community ? "A lista é de outra comunidade sua. Ao abrir, você passa a usar o Vínkulo nela." : "Seu vínculo com essa comunidade pode ter acabado. Confira com quem compartilhou."}</p>
      <div className={k("row")} style={{ gap: 8, flexWrap: "wrap" }}>{community && <Btn run={async () => { await ask("/api/pilot/comunidade-ativa", { body: { comunidadeId: community.id }, fallback: "A comunidade não abriu. Tente de novo." }); navigateDocument(destination); return false; }}>Abrir a lista</Btn>}
        <Btn c="s" onClick={() => navigateDocument("/painel")}>Voltar ao painel</Btn></div></div></div></Page></Open>;
}
