"use client";
import { Fragment, useState, useSyncExternalStore, type ReactNode } from "react";
import type { AppIconName } from "../components/AppIcon";
import { navigateDocument } from "../lib/document-navigation";
import type { OfficialNotice } from "../lib/notice-step";
import { k } from "./k";
import Sheet from "./Sheet";
import { SoundSheet } from "./Menus";
import Recado, { PLAN_PAGE } from "./Recado";
import { soundPreference, snd, subscribeSound } from "./sound";
import { ago, daysBetween, moment, relativeDay } from "./time";
import { useToday } from "./today";
import { Empty, Ic, Seg, Swipe, Wait } from "./ui";

export type Aviso = { id: number; title: string; message: string; createdAt: string; read: boolean; destination: string; senderName: string; ministry: string; category: string; area?: string; /** Recado da equipe do Vínkulo. */ official?: OfficialNotice | null };

/** Área, ícone e cor de cada aviso, como a prévia mostra. */
function look(item: Aviso): { ar: string; i: AppIconName; c: string } {
  if (item.official) return { ar: "Vínkulo", i: item.official.step === "ASSINATURA" ? "card" : "bell", c: item.official.pending ? "warn" : "v" };
  const text = `${item.category} ${item.area || ""} ${item.title} ${item.destination}`.toLocaleLowerCase("pt-BR");
  if (/estacion|vaga|parking/.test(text)) return { ar: "Estacionamento", i: "car", c: "warn" };
  if (/c[ée]lula/.test(text)) return { ar: "Células", i: "circle3", c: "ok" };
  if (/escala|minist/.test(text)) return { ar: "Ministérios", i: "flag", c: "v" };
  if (/evento/.test(text)) return { ar: "Calendário", i: "cal", c: "" };
  if (/pedido|ora[çc]|solicita/.test(text)) return { ar: "Pedidos", i: "hands", c: "v" };
  if (/visitante/.test(text)) return { ar: "Visitantes", i: "sprout", c: "" };
  if (/mensagem|chat/.test(text)) return { ar: "Mensagens", i: "chat", c: "" };
  if (/publica|mural|feed|coment/.test(text)) return { ar: "Comunidade", i: "home", c: "" };
  return { ar: "Vínkulo", i: "bell", c: "" };
}
/** Só o que espera uma resposta: o resto é novidade. */
const needs = (item: Aviso) => item.official ? item.official.pending : !item.read && /escala|convite|aprova|confirm|pedido|solicita|reserva|quer entrar|querem entrar|substitu/.test(`${item.category} ${item.area || ""} ${item.title}`.toLocaleLowerCase("pt-BR"));

export function BellButton({ unread, onClick }: { unread: number; onClick: () => void }) {
  return <button type="button" className={k("ib")} data-chama="avisos" onClick={onClick} aria-label={unread ? `Avisos: ${unread} não lidos` : "Avisos"}><Ic n="bell" s={23} />{unread > 0 && <span key={unread} className={k("badge")}>{unread > 9 ? "9+" : unread}</span>}</button>;
}

export default function AvisosSheet({ items, loading, message, now, communityId, userId, first, onClose, onOpen, onSeen, onDone, onReadAll, onClear, settings }: {
  items: Aviso[]; loading: boolean; message: string; now: number; communityId: number; userId: number; /** Aviso que já abre na tela. */ first: number; onClose: () => void; onOpen: (item: Aviso) => void; onSeen: (item: Aviso) => void; onDone: (item: Aviso) => void; onReadAll: () => void; onClear: () => void; settings: ReactNode;
}) {
  const waiting = items.filter(needs), news = items.filter((item) => !needs(item));
  const [tab, setTab] = useState<number | null>(null);
  const [opened, setOpened] = useState("");
  const [reading, setReading] = useState(first);
  const today = useToday(communityId, userId);
  const [sounds, setSounds] = useState(false);
  const on = useSyncExternalStore(subscribeSound, () => soundPreference().on, () => true);
  // O que está em aberto de verdade, mesmo que o aviso já tenha sido lido ou apagado.
  const duty = today?.escala, open: { id: string; i: AppIconName; c: string; t: string; s: string; to: string }[] = [
    ...(today?.plano && !waiting.some((item) => item.official?.step === "ASSINATURA") ? [{ id: "plano", i: "card" as const, c: today.plano.late ? "bad" : "warn", t: today.plano.t, s: today.plano.s, to: PLAN_PAGE }] : []),
    ...(duty?.pendente && !waiting.some((item) => new RegExp(`[?&]schedule=${duty.id}(&|$)`).test(item.destination)) ? [{ id: "escala", i: "flag" as const, c: "v", t: "Você tem uma escala para responder", s: [duty.titulo, now && relativeDay(duty.inicio, new Date(now))].filter(Boolean).join(" · "), to: "/painel?view=ministerios&tab=escalas" }] : []),
  ], total = waiting.length + open.length;
  const at = tab ?? (total || !news.length ? 0 : 1);
  const days: { label: string; list: Aviso[] }[] = [];
  for (const item of news) {
    const past = now ? daysBetween(moment(item.createdAt), new Date(now)) : 0;
    const label = past <= 0 ? "Hoje" : past === 1 ? "Ontem" : moment(item.createdAt).toLocaleDateString("pt-BR", { day: "numeric", month: "long" });
    const last = days[days.length - 1];
    if (last?.label === label) last.list.push(item); else days.push({ label, list: [item] });
  }
  const row = (item: Aviso) => {
    const style = look(item), done = { t: "Feito", i: "check" as const, go: () => { snd("ok"); onDone(item); } };
    return <Swipe key={item.id} r={done} l={done}><div className={k("nt", item.read && "lida")}>
      <span className={k("icn", style.c)}><Ic n={style.i} s={18} /></span>
      <button type="button" className={k("tx")} onClick={() => { if (item.destination && !item.official) onOpen(item); else setReading(item.id); }}><b>{item.title}</b><span>{item.message || [item.senderName, item.ministry].filter(Boolean).join(" · ")}</span></button>
      {needs(item) && !item.destination && !item.official ? <button type="button" className={k("ntb y")} onClick={done.go} aria-label={`Marcar como feito: ${item.title}`}><Ic n="check" s={17} /></button> : <time dateTime={item.createdAt}>{ago(item.createdAt, now)}</time>}
    </div></Swipe>;
  };
  const picked = items.find((item) => item.id === reading);
  if (picked) return <Recado key={picked.id} item={picked} now={now} today={today} communityId={communityId} onBack={() => setReading(0)} onClose={onClose} onSeen={onSeen} onSolved={(item) => { setReading(0); onDone(item); }} />;
  if (sounds) return <SoundSheet close={() => setSounds(false)}>{settings}</SoundSheet>;
  return <Sheet t="Avisos" pop onClose={onClose} x={<button type="button" className={k("ib")} onClick={() => setSounds(true)} aria-label="Sons e avisos"><Ic n={on ? "som" : "mudo"} s={21} /></button>}>
    <Seg label="Avisos" at={at} go={setTab} items={[`Precisa de você${total ? ` · ${total}` : ""}`, "Novidades"]} />
    {message && <p className={k("mute sm")} role="status" style={{ marginTop: 10 }}>{message}</p>}
    {loading && !items.length ? <Wait label="Carregando avisos" rows={3} /> : at === 0
      ? <div className={k("nts")} style={{ marginTop: 6 }}>{open.map((item) => <button key={item.id} type="button" className={k("nt")} onClick={() => navigateDocument(item.to)}><span className={k("icn", item.c)}><Ic n={item.i} s={18} /></span><span className={k("tx")}><b>{item.t}</b><span>{item.s}</span></span><Ic n="next" s={16} c="mute" /></button>)}
        {total ? waiting.map(row) : <Empty i="check" t="Tudo em dia" s="Nada esperando resposta sua." />}</div>
      : days.length ? <>{days.map((group, index) => {
        const areas = [...new Set(group.list.map((item) => look(item).ar))];
        return <Fragment key={group.label}>
          <div className={k("ntd")}><span>{group.label}</span>{index === 0 && group.list.some((item) => !item.read) && <button type="button" className={k("link sm")} onClick={() => { snd("ok"); onReadAll(); }}>Marcar como lidas</button>}</div>
          <div className={k("nts")}>{areas.map((area) => {
            const list = group.list.filter((item) => look(item).ar === area);
            if (list.length < 2) return row(list[0]);
            const key = `${group.label}:${area}`, style = look(list[0]), expanded = opened === key;
            return <Fragment key={key}>
              <button type="button" className={k("nt", list.every((item) => item.read) && "lida")} aria-expanded={expanded} onClick={() => setOpened(expanded ? "" : key)}>
                <span className={k("icn", style.c)}><Ic n={style.i} s={18} /></span><span className={k("tx")}><b>{list.length} novidades em {area}</b><span>{list.map((item) => item.title).join(", ")}</span></span><Ic n={expanded ? "down" : "next"} s={16} c="mute" /></button>
              {expanded && <div className={k("ntg rise")}>{list.map(row)}</div>}
            </Fragment>;
          })}</div>
        </Fragment>;
      })}{news.some((item) => item.read) && <button type="button" className={k("link sm")} style={{ marginTop: 10 }} onClick={onClear}>Limpar as já lidas</button>}</>
      : <Empty i="bell" t="Sem novidades" s="As próximas aparecem aqui." />}
  </Sheet>;
}
