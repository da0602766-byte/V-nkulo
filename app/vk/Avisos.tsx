"use client";
import { Fragment, useState, useSyncExternalStore, type ReactNode } from "react";
import type { AppIconName } from "../components/AppIcon";
import { k } from "./k";
import Sheet from "./Sheet";
import { SoundSheet } from "./Menus";
import { soundPreference, snd, subscribeSound } from "./sound";
import { ago, daysBetween, moment } from "./time";
import { Empty, Ic, Seg, Swipe, Wait } from "./ui";

export type Aviso = { id: number; title: string; message: string; createdAt: string; read: boolean; destination: string; senderName: string; ministry: string; category: string; area?: string };

/** Área, ícone e cor de cada aviso, como a prévia mostra. */
function look(item: Aviso): { ar: string; i: AppIconName; c: string } {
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
const needs = (item: Aviso) => !item.read && /escala|convite|aprova|confirm|pedido|solicita|reserva|quer entrar|querem entrar|substitu/.test(`${item.category} ${item.area || ""} ${item.title}`.toLocaleLowerCase("pt-BR"));

export function BellButton({ unread, onClick }: { unread: number; onClick: () => void }) {
  return <button type="button" className={k("ib")} data-chama="avisos" onClick={onClick} aria-label={unread ? `Avisos: ${unread} não lidos` : "Avisos"}><Ic n="bell" s={23} />{unread > 0 && <span key={unread} className={k("badge")}>{unread > 9 ? "9+" : unread}</span>}</button>;
}

export default function AvisosSheet({ items, loading, message, now, onClose, onOpen, onDone, onReadAll, onClear, settings }: {
  items: Aviso[]; loading: boolean; message: string; now: number; onClose: () => void; onOpen: (item: Aviso) => void; onDone: (item: Aviso) => void; onReadAll: () => void; onClear: () => void; settings: ReactNode;
}) {
  const waiting = items.filter(needs), news = items.filter((item) => !needs(item));
  const [tab, setTab] = useState<number | null>(null);
  const [opened, setOpened] = useState("");
  const [sounds, setSounds] = useState(false);
  const on = useSyncExternalStore(subscribeSound, () => soundPreference().on, () => true);
  const at = tab ?? (waiting.length || !news.length ? 0 : 1);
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
      <button type="button" className={k("tx")} onClick={() => onOpen(item)}><b>{item.title}</b><span>{item.message || [item.senderName, item.ministry].filter(Boolean).join(" · ")}</span></button>
      {needs(item) && !item.destination ? <button type="button" className={k("ntb y")} onClick={done.go} aria-label={`Marcar como feito: ${item.title}`}><Ic n="check" s={17} /></button> : <time dateTime={item.createdAt}>{ago(item.createdAt, now)}</time>}
    </div></Swipe>;
  };
  if (sounds) return <SoundSheet close={() => setSounds(false)}>{settings}</SoundSheet>;
  return <Sheet t="Avisos" pop onClose={onClose} x={<button type="button" className={k("ib")} onClick={() => setSounds(true)} aria-label="Sons e avisos"><Ic n={on ? "som" : "mudo"} s={21} /></button>}>
    <Seg label="Avisos" at={at} go={setTab} items={[`Precisa de você${waiting.length ? ` · ${waiting.length}` : ""}`, "Novidades"]} />
    {message && <p className={k("mute sm")} role="status" style={{ marginTop: 10 }}>{message}</p>}
    {loading && !items.length ? <Wait label="Carregando avisos" rows={3} /> : at === 0
      ? <div className={k("nts")} style={{ marginTop: 6 }}>{waiting.length ? waiting.map(row) : <Empty i="check" t="Tudo em dia" s="Nada esperando resposta sua." />}</div>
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
