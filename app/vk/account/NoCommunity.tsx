"use client";
import { navigateDocument } from "../../lib/document-navigation";
import type { MyAsks } from "../../lib/my-asks";
import { first } from "../face";
import { k } from "../k";
import { AskCards, useMyAsks } from "../open/Ask";
import Open, { OpenTop, type Visitor } from "../open/Open";
import Page from "../page";
import { Btn, Icn } from "../ui";
import Account from "./Account";

/** Conta ativa que ainda não faz parte de nenhuma comunidade: o pedido vem primeiro. */
export default function NoCommunity({ siteName, visitor, pedidos }: { siteName: string; visitor: NonNullable<Visitor>; pedidos: MyAsks }) {
  const { asks, now, read } = useMyAsks(pedidos), data = asks || pedidos, any = data.entradas.length + data.celulas.length > 0, accepted = data.entradas.some((item) => item.estado === "APROVADA"), waiting = data.entradas.some((item) => item.estado === "PENDENTE");
  const title = accepted ? `${first(visitor.nome)}, a porta está aberta` : waiting ? `Falta pouco, ${first(visitor.nome)}` : `Oi, ${first(visitor.nome)}`;
  return <Open screen="public:sem-comunidade"><Page title="Sua conta" bare><OpenTop siteName={siteName} visitor={visitor} home={false} />
    <div className={k("semc")}><section aria-live="polite">{!any && <Icn n="people" c="v" />}<h1>{title}</h1><p className={k("mute")}>{accepted ? "A liderança aceitou você. É só entrar." : waiting ? "Esta tela se atualiza sozinha quando a liderança responder." : "Sua conta está pronta. Encontre a sua comunidade e peça para entrar."}</p>
      {any && <AskCards data={data} now={now} read={read} />}{!accepted && <Btn c={waiting ? "s w" : "w"} i="search" onClick={() => navigateDocument("/comunidades")}>{waiting ? "Ver outras comunidades" : "Encontrar minha comunidade"}</Btn>}</section>
      <Account />
      <form action="/api/auth/logout" method="post" style={{ marginTop: 20 }}><Btn c="s w" i="sair" type="submit">Sair da conta</Btn></form></div></Page></Open>;
}
