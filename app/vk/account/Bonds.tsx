"use client";
import { useEffect, useState } from "react";
import type { CentralData } from "../../lib/community-central";
import { ask, isAbort } from "../api";
import { k } from "../k";
import { DateBox } from "../ministry/parts";
import { visit } from "../nav";
import { AskCards, useMyAsks } from "../open/Ask";
import { moment } from "../time";
import { Block, Btn, Empty, Item, Note, Seg, Tag, Wait } from "../ui";

const DAYS = [7, 30, 90];
const time = (value: string) => { const at = moment(value); return Number.isNaN(at.getTime()) ? "" : at.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); };
const schedule = (id: number) => visit({ view: "ministerios", schedule: id }, "push");

/** Participação da própria pessoa: escalas, equipes e o que vem na agenda. */
export default function Bonds({ communityId, onNotices }: { communityId: number; onNotices: () => void }) {
  const [period, setPeriod] = useState(1), [data, setData] = useState<CentralData | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    ask<CentralData>(`/api/pilot/central?days=${DAYS[period]}&scope=me`, { signal: controller.signal, fallback: "Sua participação não abriu agora." })
      .then((result) => { if (result.community?.id !== communityId) throw new Error("A comunidade aberta mudou. Atualize a página."); setData(result); setError(""); }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, [communityId, period, turn]);
  const mine = useMyAsks(), others = mine.asks && { ...mine.asks, entradas: mine.asks.entradas.filter((item) => item.comunidadeId !== communityId) };
  const again = <Btn c="s" onClick={() => setTurn(turn + 1)}>Tentar de novo</Btn>;
  if (error) return <Empty i="alert" t="Sua participação não abriu" s={error}>{again}</Empty>;
  if (!data) return <div className={k("narrow")}><Wait label="Buscando sua participação" rows={5} /></div>;
  const failed = (section: string) => data.errors.some((item) => item.section === section), waiting = data.schedules.filter((item) => item.pending > 0 || item.replacements > 0), unread = data.notices.filter((item) => !item.read).slice(0, 2);
  return <div className={k("narrow")}>
    {data.errors.length > 0 && <div style={{ marginTop: 14 }}><Note c="warn" i="alert">{data.errors.map((item) => item.message).join(" ")}</Note></div>}
    {others && others.entradas.length + others.celulas.length > 0 && <Block t="Seus pedidos"><AskCards data={others} now={mine.now} read={mine.read} /></Block>}
    {(waiting.length > 0 || unread.length > 0) && <Block t="Precisa de você"><div className={k("list")}>
      {waiting.slice(0, 4).map((item) => <Item key={item.id} i={item.replacements ? "swap" : "clock"} ic="warn" t={item.title} s={`${item.ministry} · ${time(item.startsAt)}`} end={<Tag c="warn">{item.replacements ? "Substituição pedida" : "Confirmar"}</Tag>} onClick={() => schedule(item.id)} />)}
      {unread.map((item) => <Item key={`n${item.id}`} i="bell" t={item.title} s={item.ministry || "Aviso não lido"} onClick={onNotices} />)}</div></Block>}
    {data.capabilities.schedules && <Block t="Minhas próximas escalas" link={<button type="button" className={k("link")} onClick={() => visit({ view: "ministerios", tab: "escalas" }, "push")}>Ver escalas</button>}>
      {data.schedules.length ? <div className={k("list")}>{data.schedules.slice(0, 5).map((item) => <Item key={item.id} lead={<DateBox at={item.startsAt} />} t={item.title} s={`${item.ministry}, ${time(item.startsAt)}`} onClick={() => schedule(item.id)} />)}</div> : !failed("schedules") && <Empty i="cal" t="Nenhuma escala por enquanto" s="Quando você for escalado, aparece aqui." />}</Block>}
    {data.capabilities.ministries && <Block t="Minhas equipes"><Seg label="Período" items={DAYS.map((days) => `${days} dias`)} at={period} go={setPeriod} />
      {data.ministries.length ? <div className={k("list")} style={{ marginTop: 6 }}>{data.ministries.map((item) => <Item key={item.id} i="flag" t={item.name} s={[item.leader, data.capabilities.schedules && `${item.schedules} ${item.schedules === 1 ? "escala" : "escalas"}, ${item.confirmed} ${item.confirmed === 1 ? "confirmada" : "confirmadas"}${item.absent ? `, ${item.absent} ${item.absent === 1 ? "ausência" : "ausências"}` : ""}`].filter(Boolean).join(" · ")} end={item.pending ? <Tag c="warn">{item.pending} a confirmar</Tag> : undefined} onClick={() => visit({ view: "ministerios", ministry: item.id }, "push")} />)}</div>
        : !failed("ministries") && <Empty i="flag" t="Você ainda não está em uma equipe" s="Veja as equipes e peça para servir em uma delas."><Btn c="s" onClick={() => visit({ view: "ministerios" }, "push")}>Ver ministérios</Btn></Empty>}</Block>}
    {data.capabilities.events && <Block t="Na agenda" link={<button type="button" className={k("link")} onClick={() => visit({ view: "eventos" }, "push")}>Ver calendário</button>}>
      {data.events.length ? <div className={k("list")}>{data.events.map((item) => <Item key={item.id} lead={<DateBox at={item.startsAt} />} t={item.title} s={[time(item.startsAt), item.location].filter(Boolean).join(" · ")} end={item.response === "CONFIRMADO" ? <Tag c="ok">Você vai</Tag> : undefined} onClick={() => visit({ view: "eventos", evento: item.id }, "push")} />)}</div> : !failed("events") && <Empty i="cal" t="Nada marcado" s="Os próximos eventos publicados aparecem aqui." />}</Block>}
  </div>;
}
