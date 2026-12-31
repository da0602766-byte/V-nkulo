"use client";
import { navigateDocument } from "../../lib/document-navigation";
import { first } from "../face";
import { k } from "../k";
import Open, { OpenTop, type Visitor } from "../open/Open";
import Page from "../page";
import { Btn, Icn } from "../ui";
import Account from "./Account";

/** Conta ativa que ainda não faz parte de nenhuma comunidade. */
export default function NoCommunity({ siteName, visitor }: { siteName: string; visitor: NonNullable<Visitor> }) {
  return <Open screen="public:sem-comunidade"><Page title="Sua conta" bare><OpenTop siteName={siteName} visitor={visitor} home={false} />
    <div className={k("narrow")}><div className={k("card")} style={{ padding: 22, margin: "18px 0 26px" }}><Icn n="people" c="v" /><h1 style={{ margin: "14px 0 6px" }}>Oi, {first(visitor.nome)}</h1><p className={k("mute")} style={{ marginBottom: 16 }}>Sua conta está ativa. Encontre a sua comunidade e peça para entrar.</p><Btn c="w" i="search" onClick={() => navigateDocument("/comunidades")}>Explorar comunidades</Btn></div></div>
    <Account />
    <form action="/api/auth/logout" method="post" className={k("narrow")} style={{ marginTop: 20 }}><Btn c="s w" i="sair" type="submit">Sair da conta</Btn></form></Page></Open>;
}
