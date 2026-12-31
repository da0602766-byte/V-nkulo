"use client";
import { useMemo, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { kmBetween, kmLabel } from "../../lib/distance";
import type { DirectoryCard, DirectoryData } from "../../lib/public-directory";
import { Art, communityColors } from "../central/art";
import { ini } from "../face";
import { k } from "../k";
import { plain } from "../people/model";
import Pic from "../Pic";
import Sheet from "../Sheet";
import { Block, Btn, Chips, Empty, Ic, Note, Opt, Tag } from "../ui";
import NearSheet, { type Near } from "./Near";
import { dayOf, hourOf, monthOf } from "./when";

export type Order = "nome" | "cidade" | "eventos";
export type Start = { q?: string; cidade?: string; ordem?: Order };
const ORDERS: [Order, string][] = [["nome", "Nome"], ["cidade", "Cidade"], ["eventos", "Mais eventos próximos"]];
const byName = (a: DirectoryCard, b: DirectoryCard) => a.nome.localeCompare(b.nome, "pt-BR");

export function PlaceLogo({ place, z = 56 }: { place: Pick<DirectoryCard, "nome" | "logoUrl" | "paletteId">; z?: number }) {
  return <span className={k("col")} style={{ "--z": `${z}px`, background: communityColors(place.paletteId)[0] } as CSSProperties}><Pic src={place.logoUrl} lazy>{ini(place.nome)}</Pic></span>;
}

/** Diretório: buscar, filtrar por cidade e abrir a página de cada comunidade. */
export default function Directory({ data, out, head, foot, start = {}, onOpen }: { data: DirectoryData; out: boolean; head?: ReactNode; foot?: ReactNode; start?: Start; onOpen?: (slug: string) => void }) {
  const cities = useMemo(() => [...new Set(data.comunidades.map((item) => item.cidade).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")), [data]);
  const [term, setTerm] = useState(start.q || ""), [city, setCity] = useState(start.cidade && cities.includes(start.cidade) ? start.cidade : ""), [order, setOrder] = useState<Order>(start.ordem || "nome"), [sorting, setSorting] = useState(false), [near, setNear] = useState<Near | null>(null), [asking, setAsking] = useState(false);
  const query = plain(term.trim());
  // Sem posição, conta a mesma cidade; quem não informou o CEP vai para o fim.
  const far = (item: DirectoryCard) => !near ? 0 : near.ponto && item.ponto ? kmBetween(near.ponto, item.ponto) : near.cidade && item.cidade === near.cidade ? 5 : Infinity;
  const list = data.comunidades.filter((item) => (!city || item.cidade === city) && plain(`${item.nome} ${item.cidade} ${item.descricao}`).includes(query))
    .sort((a, b) => near ? (far(a) === far(b) ? byName(a, b) : far(a) - far(b)) : order === "eventos" ? b.eventos - a.eventos || byName(a, b) : order === "cidade" ? a.cidade.localeCompare(b.cidade, "pt-BR") || byName(a, b) : byName(a, b));
  const link = (slug: string) => ({ href: `/comunidades/${slug}`, onClick: (event: MouseEvent) => { if (!onOpen || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); onOpen(slug); } });
  return <>{head}<div className={k("pgc")}><div className={k("pagehead")}><h1>Encontre uma comunidade para caminhar junto</h1></div>
    <div className={k("cobar")}><label className={k("search g")}><Ic n="search" /><input type="search" maxLength={80} placeholder="Nome, cidade ou história" aria-label="Buscar comunidade" value={term} onChange={(event) => setTerm(event.target.value)} /><button type="button" className={k("ib")} aria-label="Filtros e ordem" onClick={() => setSorting(true)}><Ic n="filter" /></button></label></div>
    <div className={k("row")} style={{ marginTop: 10, gap: 6 }}><button type="button" className={k("btn sml", near ? "k" : "s")} aria-pressed={Boolean(near)} onClick={() => setAsking(true)}><span className={k("lbl")}><Ic n="pin" s={17} />{near ? `Perto de ${near.nome}` : "Perto de mim"}</span></button>{near && <button type="button" className={k("link")} onClick={() => setNear(null)}>Limpar</button>}</div>
    {near && !list.some((item) => Number.isFinite(far(item))) && list.length > 0 && <p className={k("mute sm")} role="status" style={{ marginTop: 8 }}>Nenhuma destas comunidades informou o CEP ainda. A lista segue por nome.</p>}
    <Chips label="Cidade" at={city} go={setCity} items={[{ id: "", t: "Todas", n: data.comunidades.length }, ...cities.map((name) => ({ id: name, t: name, n: data.comunidades.filter((item) => item.cidade === name).length }))]} />
    {!query && !city && data.agenda.length > 0 && <Block t="Acontece nos próximos dias"><div className={k("stripe")}>{data.agenda.map((event) => <a key={event.id} className={k("evc")} {...link(event.slug)}><span className={k("date")}><span>{monthOf(event.iniciaEm)}</span><b>{dayOf(event.iniciaEm)}</b></span><span className={k("g")}><b className={k("b")}>{event.titulo}</b><span className={k("mute sm")}>{event.comunidade} · {hourOf(event.iniciaEm)}</span></span></a>)}</div></Block>}
    <section className={k("block")}><header><h2>{city ? `Em ${city}` : "Comunidades"}</h2><span className={k("mute sm")} aria-live="polite">{list.length} {list.length === 1 ? "encontrada" : "encontradas"}</span></header>
      <div className={k("comg rise")}>{list.length ? list.map((item) => <a key={item.id} className={k("comc")} {...link(item.slug)}><span className={k("art")}><Pic src={item.bannerUrl} full lazy><Art c={communityColors(item.paletteId)} k={item.cover} small /></Pic>{item.pedido === "PENDENTE" ? <Tag c="warn">Pedido enviado</Tag> : item.participa && !out ? <Tag c="v">Você participa</Tag> : null}</span>
        <PlaceLogo place={item} /><span className={k("in")}><b className={k("d")}>{item.nome}</b>{item.cidade && <span className={k("mute sm row")} style={{ gap: 4 }}><Ic n="pin" s={14} />{item.cidade}{near?.ponto && item.ponto && <b style={{ color: "var(--act-text)" }}>· {kmLabel(kmBetween(near.ponto, item.ponto))}</b>}</span>}<span className={k("ds")}>{item.descricao || "Conheça a página desta comunidade."}</span>
          <span className={k("row between ft")}><span className={k("sm mute")}>{item.horarios}</span>{item.eventos > 0 && <Tag><Ic n="cal" s={14} />{item.eventos} {item.eventos > 1 ? "eventos" : "evento"}</Tag>}</span></span></a>)
        : <div style={{ gridColumn: "1/-1" }}><Empty i="search" t="Nenhuma comunidade encontrada" s="Tente outro nome ou outra cidade."><Btn c="s" onClick={() => { setTerm(""); setCity(""); setOrder("nome"); setNear(null); }}>Limpar busca</Btn></Empty></div>}</div></section>
    <div style={{ marginTop: 26, maxWidth: 620 }}><Note i="shield">Só o que a comunidade tornou público aparece aqui. O restante fica protegido até a aprovação do seu pedido.</Note>{foot}</div></div>
    {sorting && <Sheet t="Ordenar" onClose={() => setSorting(false)}><div className={k("stack")} role="radiogroup" aria-label="Ordenar">{ORDERS.map(([id, label]) => <Opt key={id} on={!near && order === id} go={() => { setOrder(id); setNear(null); setSorting(false); }}><b className={k("b")}>{label}</b></Opt>)}</div></Sheet>}
    {asking && <NearSheet onClose={() => setAsking(false)} onPick={(next) => { setNear(next); setAsking(false); }} />}</>;
}
