"use client";
import { useEffect, useState } from "react";
import { chatSoundsEnabled, setChatSoundsEnabled } from "../../lib/chat-sounds";
import { ask, isAbort } from "../api";
import { Av, HqL, type Face } from "../face";
import ColorPick from "../Color";
import { AccessSheet } from "../Hier";
import { k } from "../k";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { setSoundPreference } from "../sound";
import { Btn, Empty, Ic, Note, Seg, Tog, Wait } from "../ui";
import { BACKS, COLOR_NAMES, COLORS, personFace, plain, purgeAt, type Look, type Person } from "./model";
import type { Inbox } from "./store";

/** Em comunidade grande a lista chega cortada: a busca completa vem do servidor. */
export function usePeople(inbox: Inbox, q: string) {
  const [found, setFound] = useState<{ term: string; people: Person[] }>({ term: "", people: [] });
  const term = q.trim();
  useEffect(() => {
    if (!inbox.limited || term.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => { ask<{ people?: Person[] }>(`/api/pilot/chat?q=${encodeURIComponent(term)}`, { signal: controller.signal }).then((result) => setFound({ term, people: result.people || [] })).catch((cause) => { if (!isAbort(cause)) sayError(cause); }); }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [inbox.limited, term]);
  const local = inbox.people.filter((person) => !term || plain([person.nome, person.titulo, person.ministerio].join(" ")).includes(plain(term)));
  const known = new Set(local.map((person) => person.id));
  return found.term === term && term ? [...local, ...found.people.filter((person) => !known.has(person.id))] : local;
}
export function PersonRow({ person, onOpen, delay }: { person: Person; onOpen: () => void; delay?: number }) {
  const who = personFace(person);
  return <button type="button" className={k("item li")} style={delay === undefined ? undefined : { animationDelay: `${delay}ms` }} onClick={onOpen}><Av p={who} z={46} on /><span className={k("g")}><b className={k("b")}>{who.nome}</b><HqL p={who} x={person.ministerio.split(",").filter(Boolean).join(", ") || undefined} /></span></button>;
}

export function NewSheet({ inbox, onOpen, onClose }: { inbox: Inbox; onOpen: (person: Person) => void; onClose: () => void }) {
  const [q, setQ] = useState(""), [side, setSide] = useState(0);
  const list = usePeople(inbox, q).filter((person) => !side || (side === 1 ? person.grupo !== "OFICIAL" : person.grupo === "OFICIAL"));
  return <Sheet t="Nova conversa" full onClose={onClose}>
    <label className={k("search")} style={{ marginBottom: 12 }}><Ic n="search" /><input type="search" placeholder="Digite um nome" aria-label="Buscar pessoa" value={q} onChange={(event) => setQ(event.target.value)} /></label>
    <Seg items={["Todos", "Membros", "Liderança"]} at={side} go={setSide} label="Quem mostrar" />
    <div className={k("list")} style={{ marginTop: 8 }}>{!inbox.ready ? <Wait label="Carregando pessoas" /> : list.length ? list.map((person, index) => <PersonRow key={person.id} person={person} delay={Math.min(index * 24, 240)} onOpen={() => onOpen(person)} />) : <Empty i="search" t="Ninguém encontrado" s="Tente outro nome." />}
      {inbox.limited && !q.trim() && list.length > 0 && <p className={k("mute sm")} style={{ padding: "12px 0" }}>Digite um nome para achar mais pessoas.</p>}</div>
  </Sheet>;
}

export const PurgeSheet = ({ at, onClose }: { at: string | null; onClose: () => void }) => <Sheet t="Limpeza semanal" onClose={onClose} foot={<Btn c="k" onClick={onClose}>Entendi</Btn>}><div className={k("stack")}>
  <p>Para proteger a privacidade de todos, as conversas são apagadas uma vez por semana.</p><Note i="clock"><span>Próxima limpeza: {purgeAt(at)}. Guarde antes o que for importante.</span></Note></div></Sheet>;

export function LookSheet({ inbox, look, onLook, onClose }: { inbox: Inbox; look: Look; onLook: (change: Partial<Look>) => void; onClose: () => void }) {
  const [sound, setSound] = useState(() => chatSoundsEnabled()), [shares, setShares] = useState<boolean | null>(null), [tint, setTint] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    ask<{ currentUserSharesLastSeen?: boolean }>("/api/pilot/presenca", { signal: controller.signal }).then((result) => setShares(result.currentUserSharesLastSeen !== false)).catch(() => undefined);
    return () => controller.abort();
  }, []);
  const share = (value: boolean) => { setShares(value); ask("/api/pilot/presenca", { method: "PATCH", body: { shareLastSeen: value }, fallback: "Não foi possível salvar a privacidade." }).catch((cause) => { setShares(!value); sayError(cause); }); };
  if (tint) return <Sheet t="Sua cor" stepKey="cor" step={2} onBack={() => setTint(false)} onClose={onClose} foot={<Btn i="check" onClick={() => { setTint(false); say({ i: "check", t: "Fundo do seu jeito", s: "Vale para as suas conversas neste aparelho" }); }}>Usar esta cor</Btn>}>
    <div className={k("camo conversa")} data-fundo="sua" style={{ "--fundo": look.livre } as React.CSSProperties} aria-hidden="true"><i>Oi! Tudo bem por aí?</i><i style={{ background: look.cor || "var(--act)" }}>Tudo ótimo, graças a Deus</i></div>
    <ColorPick value={look.livre} onChange={(livre) => onLook({ fundo: "sua", livre })} /></Sheet>;
  return <Sheet t="Seu chat, do seu jeito" stepKey="jeito" step={1} onClose={onClose}>
    <div className={k("lab")} style={{ marginBottom: 10 }}>Cor das suas mensagens</div>
    <div className={k("row")} style={{ flexWrap: "wrap" }}>{COLORS.map((color, index) => <button key={color} type="button" className={k("ib")} aria-label={COLOR_NAMES[index]} aria-pressed={look.cor === color} onClick={() => onLook({ cor: color })} style={{ background: color || "#6420E8", color: "#fff", width: 52, height: 52 }}>{look.cor === color && <Ic n="check" />}</button>)}</div>
    <div style={{ marginTop: 14 }}>
      <Tog t="Sons do chat" s="Ao enviar e receber, com o app aberto" on={sound} go={(value) => { setSound(value); setChatSoundsEnabled(value); setSoundPreference({ msg: value }); }} />
      <Tog t="Mostrar minha última atividade" s="Só quem compartilha também vê" on={shares !== false} disabled={shares === null} go={share} />
      {inbox.canPause && <Tog t="Receber mensagens de membros" s="Desligue quando precisar de um respiro" on={inbox.accepts} go={(value) => void inbox.setAccepts(value).then((ok) => { if (ok) say(value ? { i: "check", t: "Membros podem escrever para você" } : { i: "clock", t: "Membros não começam conversas com você", s: "Quem você já respondeu nesta semana ainda pode escrever.", d: 5200 }); })} />}
    </div>
    <div className={k("lab")} style={{ margin: "16px 0 10px" }}>Fundo da conversa</div>
    <div className={k("fundos")} role="group" aria-label="Fundo da conversa">{BACKS.map(([id, name]) => <button key={id} type="button" aria-pressed={look.fundo === id} onClick={() => onLook({ fundo: id })}><span data-fundo={id === "liso" ? undefined : id} aria-hidden="true"><i /><i style={{ background: look.cor || "var(--act)" }} /></span>{name}</button>)}
      <button type="button" aria-pressed={look.fundo === "sua"} aria-haspopup="dialog" onClick={() => { onLook({ fundo: "sua" }); setTint(true); }}><span data-fundo="sua" style={{ "--fundo": look.livre } as React.CSSProperties} aria-hidden="true"><i /><i style={{ background: look.cor || "var(--act)" }} /><em><Ic n="cor" s={17} /></em></span>Sua cor</button></div>
  </Sheet>;
}

/** Quem não abre a ficha vê o que o nível daquela pessoa cuida na comunidade. */
export function LevelSheet({ p, onClose }: { p: Face; onClose: () => void }) {
  const [levels, setLevels] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    ask<{ levels?: Record<string, number> }>("/api/pilot/hierarquia", { signal: controller.signal }).then((result) => setLevels(result.levels || {})).catch(() => undefined);
    return () => controller.abort();
  }, []);
  return <AccessSheet p={p} keys={levels ? Object.keys(levels).filter((key) => levels[key] <= (p.h || 0)) : []} onClose={onClose} />;
}
