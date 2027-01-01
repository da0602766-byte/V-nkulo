"use client";
import { useState, type ReactNode } from "react";
import StableLink from "../../components/StableLink";
import VinkuloMark from "../../components/VinkuloMark";
import { k } from "../k";
import { brandName, ThemeButton } from "../open/Open";
import Toasts from "../Toasts";
import { Ic } from "../ui";
import "../vk.css";
import "./site.css";

/** Para onde vai quem quer começar: pedido novo, ou o painel de quem já entrou. */
export type Way = { signedIn: boolean; panelHref: string };
export const startHref = ({ signedIn, panelHref }: Way) => signedIn ? panelHref : "/log1";

export const Go = ({ href, c = "", children }: { href: string; c?: string; children: ReactNode }) =>
  <StableLink className={k("btn", c)} href={href} showLoading><span className={k("lbl")}>{children}</span></StableLink>;

/** Topo das páginas de apresentação. */
export function SiteTop({ siteName, logoUrl, signedIn, canEdit, at }: { siteName: string; logoUrl: string; signedIn: boolean; canEdit: boolean; at: "inicio" | "planos" }) {
  const name = brandName(siteName), home = at === "inicio" ? "" : "/";
  return <header className={k("wbt")}><div>
    <StableLink className={k("row")} href="/" aria-label={`${name}: início`} style={{ gap: 9, minHeight: 44 }}><VinkuloMark logoUrl={logoUrl} size={30} /><b className={k("d")} style={{ fontSize: 19 }}>{name}</b></StableLink>
    <nav aria-label="Navegação principal"><a href={`${home}#fio-do-dia`}>Como funciona</a><a href={`${home}#recursos`}>Recursos</a><StableLink href="/planos" aria-current={at === "planos" ? "page" : undefined}>Planos</StableLink><StableLink href="/comunidades">Comunidades</StableLink></nav>
    <span className={k("row")} style={{ gap: 4 }}>{canEdit && <span id="global-editor-toolbar-slot" className="global-editor-toolbar-slot" aria-label="Aparência" />}<ThemeButton /><Go c="k sml" href={signedIn ? "/painel" : "/login"}>{signedIn ? "Abrir painel" : "Entrar"}</Go></span>
  </div></header>;
}

export function SiteFoot({ siteName, logoUrl }: { siteName: string; logoUrl: string }) {
  return <footer className={k("wbf")}><div className={k("wbw")}><span className={k("row")} style={{ gap: 9 }}><VinkuloMark logoUrl={logoUrl} size={26} /><b className={k("b")}>{brandName(siteName)}</b></span>
    <nav aria-label="Links institucionais"><StableLink href="/planos">Planos</StableLink><StableLink href="/comunidades">Comunidades</StableLink><button type="button" onClick={() => window.dispatchEvent(new Event("vinkulo:open-help"))}>Ajuda</button><StableLink href="/contato">Suporte</StableLink><StableLink href="/termos">Termos de uso</StableLink><StableLink href="/privacidade">Privacidade</StableLink><StableLink href="/creditos">Créditos</StableLink></nav></div></footer>;
}

/** Perguntas: uma aberta por vez. */
export function Faq({ items }: { items: readonly (readonly [string, string])[] }) {
  const [activeFaq, setActiveFaq] = useState<number | null>(null);
  return <div className={k("wbq")}>{items.map(([question, answer], index) => <div key={question}>
    <h3><button type="button" aria-expanded={activeFaq === index} aria-controls={`faq-${index}`} onClick={() => setActiveFaq(activeFaq === index ? null : index)}><span>{question}</span><Ic n="down" s={20} /></button></h3>
    <p id={`faq-${index}`} hidden={activeFaq !== index}>{answer}</p></div>)}</div>;
}

export function Site({ children, editorKey, label }: { children: ReactNode; editorKey: string; label: string }) {
  return <main className={k("wb")} data-motion-experience="premium" data-visual-editor-root data-editor-key={editorKey} aria-label={label}><div className="vk">{children}<Toasts /></div></main>;
}
