"use client";
import { createContext, useContext, type ReactNode } from "react";
import { k } from "../k";
import { useWide } from "../nav";
import Page from "../page";
import { Btn, Empty, Wait } from "../ui";

/** No celular cada parte é uma tela por cima do menu e sabe voltar para ele. */
export const SectionBack = createContext<() => void>(() => undefined);
/** Botão principal da parte aberta e, no computador, o que fica ao lado dele. */
export type Actions = { main: ReactNode; side?: ReactNode } | null;

/**
 * Uma parte da Gestão. No celular o botão principal vai para a barra do
 * polegar; no computador ele fica no fim do conteúdo, onde `inline` pedir.
 */
export function Section({ t, s, actions = null, placed = false, stick = false, children }: { t: string; s?: string; actions?: Actions; placed?: boolean; stick?: boolean; children?: ReactNode }) {
  const wide = useWide(), back = useContext(SectionBack);
  return <Page title={wide ? "Gestão" : t} back={wide ? null : back} action={wide ? null : actions?.main}><div className={k("gpg rise")}>
    <div className={k("pagehead")} style={{ paddingBottom: 12 }}><h1>{t}</h1>{s && <p>{s}</p>}</div>
    {children}
    {wide && actions && !placed && <div className={k("row", stick && "hqsv")} style={stick ? undefined : { marginTop: 20 }}>{actions.side}{actions.main}</div>}
  </div></Page>;
}
/** O botão no meio do conteúdo, só no computador, como a prévia desenha. */
export function Inline({ children }: { children: ReactNode }) {
  return useWide() ? <div style={{ marginTop: 20 }}>{children}</div> : null;
}
export const Failed = ({ error, retry }: { error: string; retry: () => void }) => <Empty i="alert" t="Não abriu agora" s={error}><Btn c="s sml" onClick={retry}>Tentar de novo</Btn></Empty>;
export const Loading = ({ label, rows = 4 }: { label: string; rows?: number }) => <div style={{ paddingTop: 10 }}><Wait label={label} rows={rows} /></div>;
