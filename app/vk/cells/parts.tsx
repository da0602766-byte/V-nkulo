"use client";
import { useState } from "react";
import SafeImage from "../../components/SafeImage";
import { Art } from "../central/art";
import { Av, Avs, first } from "../face";
import { k } from "../k";
import { visit } from "../nav";
import { say } from "../say";
import Sheet from "../Sheet";
import { Block, Btn, Ic, Item, Swipe, Tag } from "../ui";
import { artOf, leaderFace, memberFace, requestFace, standing, whenText, type Cell, type JoinRequest } from "./model";
import type { Store } from "./store";

export const openCell = (id: number) => visit({ celula: id }, "push");

export function Spark({ bars }: { bars: number[] }) {
  const top = Math.max(...bars, 1);
  return <span className={k("spark")} role="img" aria-label={`Presença nas últimas seis semanas: ${bars.join(", ")}`}>{bars.map((value, index) => <i key={index} className={value ? undefined : k("z")} style={{ height: `${value ? value / top * 100 : 9}%`, animationDelay: `${index * 40}ms` }} />)}</span>;
}
const together = (cell: Cell) => { const people = cell.membros.filter((member) => member.kind === "COMMUNITY").map(memberFace); return people.length ? people : [leaderFace(cell)]; };

export function CellCard({ cell }: { cell: Cell }) {
  const look = artOf(cell), state = standing(cell), people = together(cell);
  return <button type="button" className={k("cell")} onClick={() => openCell(cell.id)}>
    <span className={k("art")} style={{ display: "block", background: look.c[0] }}>{cell.foto_capa ? <SafeImage loading="lazy" src={cell.foto_capa} alt="" /> : <Art c={look.c} k={look.k} />}<Tag>{whenText(cell)}</Tag></span>
    <span className={k("in")} style={{ display: "block" }}><b className={k("d")} style={{ fontSize: 19, display: "block" }}>{cell.nome}</b>
      <span className={k("mute sm")}>{[cell.endereco_publico || cell.rede, cell.temas.slice(0, 2).join(" e ") || leaderFace(cell).nome].filter(Boolean).join(" · ")}</span>
      <span className={k("row between")} style={{ marginTop: 13 }}><Avs list={people} z={30} max={3} /><Tag c={state === "mine" ? "v" : state === "waiting" ? "warn" : ""}>{state === "mine" ? "Você participa" : state === "waiting" ? "Aguardando resposta" : "Aberta"}</Tag></span></span>
  </button>;
}
export function MineCard({ cell, soon }: { cell: Cell; soon: string }) {
  return <button type="button" className={k("card dark")} style={{ width: "100%", maxWidth: 560, textAlign: "left" }} onClick={() => openCell(cell.id)}>
    <span className={k("row between")}><Tag style={{ background: "#2B2540", color: "#D9C8FF" }}>Minha célula</Tag><span className={k("mute sm")}>{soon}</span></span>
    <span className={k("row")} style={{ marginTop: 14, alignItems: "flex-end" }}><span className={k("g")}><b className={k("d")} style={{ fontSize: 28, display: "block" }}>{cell.nome}</b><span className={k("mute sm")}>{[whenText(cell), cell.endereco_publico].filter(Boolean).join(" · ")}</span></span><Avs list={together(cell)} z={36} max={3} /></span>
  </button>;
}

/** Quem pediu para entrar: aprovar e recusar por botão ou deslizando. */
export function Joining({ store, items }: { store: Store; items: { cell: Cell; item: JoinRequest }[] }) {
  const [reading, setReading] = useState<{ cell: Cell; item: JoinRequest } | null>(null);
  const answer = (cell: Cell, item: JoinRequest, yes: boolean) => {
    setReading(null);
    const undo = store.decide(cell, item, yes);
    if (yes) say({ p: requestFace(item), snd: "ok", t: `${first(item.nome)} entrou na ${cell.nome}`, s: "A pessoa recebe um aviso", l: "Desfazer", f: undo, d: 5000 });
    else say({ i: "x", t: "Pedido recusado", s: item.nome, l: "Desfazer", f: undo, d: 5000 });
  };
  return <Block t="Querem entrar"><div className={k("narrow list")}>{items.map(({ cell, item }) => <Swipe key={item.id} c="li" r={{ t: "Aprovar", i: "check", go: () => answer(cell, item, true) }} l={{ t: "Recusar", i: "x", bad: true, go: () => answer(cell, item, false) }}>
    <div className={k("item")}><button type="button" className={k("row g")} style={{ textAlign: "left", minWidth: 0 }} aria-label={`Ler o pedido de ${item.nome}`} onClick={() => setReading({ cell, item })}><Av p={requestFace(item)} z={46} /><span className={k("g")} style={{ minWidth: 0 }}><b className={k("b cut")}>{item.nome}</b><span className={k("mute sm cut")}>{cell.nome}{item.mensagem ? ` · ${item.mensagem}` : ""}</span></span></button>
      <button type="button" className={k("ib")} style={{ background: "var(--bad-soft)", color: "var(--bad)" }} aria-label={`Recusar ${item.nome}`} onClick={() => answer(cell, item, false)}><Ic n="x" s={20} /></button>
      <button type="button" className={k("ib")} style={{ background: "var(--ok-soft)", color: "var(--ok)" }} aria-label={`Aprovar ${item.nome}`} onClick={() => answer(cell, item, true)}><Ic n="check" s={20} /></button></div></Swipe>)}</div>
    {reading && <Sheet t={reading.item.nome} onClose={() => setReading(null)} foot={<><Btn c="s" i="x" onClick={() => answer(reading.cell, reading.item, false)}>Recusar</Btn><Btn i="check" onClick={() => answer(reading.cell, reading.item, true)}>Aprovar</Btn></>}><div className={k("stack")}>
      <p className={k("mute")}>Quer entrar na {reading.cell.nome}.</p>{reading.item.mensagem && <p style={{ whiteSpace: "pre-wrap" }}>{reading.item.mensagem}</p>}
      {reading.item.contato && <div className={k("list")}><Item i="phone" t={reading.item.contato} s="Contato que a pessoa deixou" end={null} /></div>}</div></Sheet>}</Block>;
}
