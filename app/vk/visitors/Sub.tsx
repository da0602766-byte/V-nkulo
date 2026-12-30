"use client";
import type { ReactNode } from "react";
import { k } from "../k";
import Page from "../page";
import { Ic } from "../ui";

/** Parte interna de Visitantes. No celular o voltar mora na barra do polegar; no computador, em cima do título. */
export default function Sub({ title, back, action = null, children }: { title: string; back: () => void; action?: ReactNode; children: ReactNode }) {
  return <Page title={title} back={back} action={action}><button type="button" className={k("link deskact vback")} onClick={back}><Ic n="back" s={18} />Visitantes</button>{children}</Page>;
}
