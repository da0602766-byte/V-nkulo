"use client";
import { useState, type ReactNode } from "react";
import GlobalVisualEditor from "../../components/GlobalVisualEditorLazy";
import StableLink from "../../components/StableLink";
import VinkuloMark from "../../components/VinkuloMark";
import { navigateDocument } from "../../lib/document-navigation";
import { useThemePreference } from "../../lib/use-theme-preference";
import { Av } from "../face";
import { Dock, View } from "../Frame";
import { k } from "../k";
import { usePageInfo } from "../page";
import { say } from "../say";
import Sheet from "../Sheet";
import Toasts from "../Toasts";
import { Btn, Ic, Item } from "../ui";
import "../vk.css";

/** O nome gravado em maiúsculas é o padrão antigo da marca. */
export const brandName = (name: string) => name === "VÍNKULO" ? "Vínkulo" : name;
/** Toda página aberta tem um caminho para a ajuda. */
export const HelpLink = () => <p style={{ marginTop: 14 }}><button type="button" className={k("link")} onClick={() => window.dispatchEvent(new Event("vinkulo:open-help"))}><Ic n="info" s={17} />Ajuda e sugestões</button></p>;
export type Visitor = { id: number; nome: string; email: string; foto: string; dono: boolean } | null;
const nothing = () => undefined;

/** Moldura das páginas abertas: sem menu lateral, com a barra do polegar só para voltar e agir. */
export default function Open({ children, screen, canEdit = false }: { children: ReactNode; screen: string; canEdit?: boolean }) {
  const page = usePageInfo();
  return <div className="vk" data-motion-experience="premium" data-visual-editor-root data-editor-key="publico">
    <div className={k("solo")}><View>{children}</View>
      {page.back && <Dock shortcuts={[]} at="" go={nothing} onCreate={null} onMenu={nothing} onHold={nothing} />}</div>
    <Toasts />
    <GlobalVisualEditor canEdit={canEdit} communityName="Área pública da plataforma" screenId={screen} surface="public" />
  </div>;
}

const THEMES = { CLARO: "Tema claro", ESCURO: "Tema escuro", AUTO: "Tema do aparelho" } as const;
/** O primeiro toque sempre muda o que se vê; o terceiro volta a seguir o aparelho. */
function turnTheme(theme: keyof typeof THEMES): keyof typeof THEMES {
  const device = window.matchMedia("(prefers-color-scheme: dark)").matches ? "ESCURO" : "CLARO", other = device === "ESCURO" ? "CLARO" : "ESCURO";
  return theme === "AUTO" ? other : theme === other ? device : "AUTO";
}
export function ThemeButton({ storageId = "" }: { storageId?: string }) {
  const { theme, updateTheme } = useThemePreference(storageId);
  return <button type="button" className={k("ib")} aria-label="Tema claro ou escuro" onClick={() => { const next = turnTheme(theme); updateTheme(next); say({ i: "sun", t: THEMES[next] }); }}><Ic n="sun" s={21} /></button>;
}

/** Topo de quem visita: marca, aparência e entrar. Com sessão, a conta. */
export function OpenTop({ siteName: name, visitor, returnTo = "", canEdit = false, home = true }: { siteName: string; visitor: Visitor; returnTo?: string; canEdit?: boolean; /** Falso onde a pessoa ainda não tem para onde voltar. */ home?: boolean }) {
  const [account, setAccount] = useState(false), siteName = brandName(name);
  return <header className={k("pub")} data-editor-key="cabecalho-publico"><StableLink className={k("row")} href="/" aria-label={`${siteName}: início`} style={{ gap: 9, minHeight: 44 }}><VinkuloMark size={30} /><b className={k("d")} style={{ fontSize: 19 }}>{siteName}</b></StableLink>
    <span className={k("row")} style={{ gap: 4 }}>{canEdit && <span id="global-editor-toolbar-slot" className="global-editor-toolbar-slot" aria-label="Aparência" />}<ThemeButton storageId={visitor?.email} />
      {visitor ? <>{home && <button type="button" className={k("btn s sml")} aria-label="Minha comunidade" onClick={() => navigateDocument("/painel")}><span className={k("lbl")}><Ic n="home" s={18} />Minha comunidade</span></button>}<button type="button" className={k("ib")} aria-label="Minha conta" onClick={() => setAccount(true)}><Av p={{ id: visitor.id, nome: visitor.nome, foto: visitor.foto }} z={36} /></button></>
        : <Btn c="k sml" onClick={() => navigateDocument(`/login${returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : ""}`)}>Entrar</Btn>}</span>
    {account && visitor && <Sheet t="Minha conta" onClose={() => setAccount(false)}>
      <div className={k("row")} style={{ gap: 12, marginBottom: 14 }}><Av p={{ id: visitor.id, nome: visitor.nome, foto: visitor.foto }} z={52} /><span className={k("g")}><b className={k("b")} style={{ display: "block" }}>{visitor.nome}</b><span className={k("mute sm")} style={{ overflowWrap: "anywhere" }}>{visitor.email}</span></span></div>
      <div className={k("list")}>{visitor.dono && <Item i="shield" t="Área do proprietário" onClick={() => navigateDocument("/proprietario")} />}<Item i="home" t="Minha comunidade" onClick={() => navigateDocument("/painel")} /><Item i="edit" t="Meu perfil" onClick={() => navigateDocument("/painel?view=conta")} /></div>
      <form action="/api/auth/logout" method="post" style={{ marginTop: 14 }}><Btn c="s w" i="sair" type="submit">Sair</Btn></form></Sheet>}
  </header>;
}
