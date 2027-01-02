"use client";
import { useRef, useState } from "react";
import type { AppIconName } from "../../components/AppIcon";
import { ask } from "../api";
import { k } from "../k";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { ago } from "../time";
import { Btn, Hold, Ic, Icn, Item, Note } from "../ui";
import type { Outside, Store } from "./store";

const ADDRESS = "/api/pilot/agenda/fora", MOST = 4 * 1024 * 1024;
type Way = "GOOGLE" | "OUTLOOK" | "APPLE" | "ARQUIVO";
const WAYS: Record<Way, { t: string; s: string; i: AppIconName; steps: string[]; hint: string }> = {
  GOOGLE: { t: "Google Agenda", s: "Android, Gmail", i: "cal", hint: "https://calendar.google.com/calendar/ical/…/basic.ics", steps: ["No computador, abra o Google Agenda e toque na engrenagem, depois em Configurações.", "Na lista da esquerda, escolha a sua agenda e desça até “Integrar agenda”.", "Copie o “Endereço secreto no formato iCal” e cole aqui."] },
  OUTLOOK: { t: "Outlook", s: "Hotmail, Microsoft 365", i: "send", hint: "https://outlook.live.com/owa/calendar/…/calendar.ics", steps: ["No Outlook pela internet, abra Configurações, Calendário e “Calendários compartilhados”.", "Em “Publicar um calendário”, escolha o seu e “Pode ver todos os detalhes”.", "Publique, copie o link que termina em .ics e cole aqui."] },
  APPLE: { t: "iPhone", s: "Calendário do iCloud", i: "phone", hint: "webcal://p00-caldav.icloud.com/published/…", steps: ["No app Calendário, toque em Calendários e no “i” ao lado do seu.", "Ligue “Calendário Público” e toque em Compartilhar Link.", "Copie o link e cole aqui. Quem tiver esse link também consegue ver."] },
  ARQUIVO: { t: "Arquivo .ics", s: "Qualquer outro aplicativo", i: "doc", hint: "", steps: ["No seu aplicativo de calendário, escolha exportar.", "Se vier compactado, abra antes e pegue o arquivo que termina em .ics.", "Envie aqui. É uma cópia: o que mudar lá depois não aparece sozinho."] },
};

/** Calendários que a pessoa já usa. Aparecem no Vínkulo só para ela, sem redigitar nada. */
export default function OutsideSheet({ store, now, onClose }: { store: Store; now: number; onClose: () => void }) {
  const [way, setWay] = useState<Way | "">(""), [one, setOne] = useState(""), [link, setLink] = useState(""), [name, setName] = useState(""), file = useRef<HTMLInputElement>(null);
  const item = store.outside.find((other) => other.id === one), list = store.outside, back = way || item ? () => { setWay(""); setOne(""); setLink(""); } : undefined;
  const added = async (body: Record<string, string>) => {
    const { calendario } = await ask<{ calendario: Outside }>(ADDRESS, { body, fallback: "Não foi possível trazer o calendário." });
    await store.refresh(); setWay(""); setLink("");
    say({ i: "cal", snd: "pub", t: `${calendario.nome} está no seu calendário`, s: calendario.total ? "Só você vê" : "Ele ainda não tem compromissos por perto" });
  };
  const send = async (picked?: File) => {
    if (!picked) return;
    if (picked.size > MOST) { say({ i: "doc", snd: "cuidado", t: "O arquivo passa de 4 MB", s: "Exporte só um calendário por vez" }); return; }
    try { await added({ arquivo: await picked.text(), nome: "" }); } catch (error) { sayError(error); }
  };
  const open = (next: Outside) => { setOne(next.id); setName(next.nome); };
  const foot = way && way !== "ARQUIVO" ? <Btn i="link" disabled={!link.trim()} run={() => added({ link: link.trim() })}>Trazer calendário</Btn> : way ? <Btn i="doc" onClick={() => file.current?.click()}>Escolher arquivo</Btn>
    : item ? <Btn disabled={!name.trim() || name.trim() === item.nome} run={async () => { await ask(ADDRESS, { method: "PATCH", body: { id: item.id, nome: name.trim() } }); await store.refresh(); setOne(""); }}>Salvar nome</Btn> : undefined;
  return <Sheet t={way ? WAYS[way].t : item ? item.nome : "Seus calendários"} stepKey={way || one || "lista"} onBack={back} onClose={onClose} foot={foot}>
    {way ? <div className={k("stack")}><ol className={k("pss")}>{WAYS[way].steps.map((text) => <li key={text}>{text}</li>)}</ol>
      {way === "ARQUIVO" ? <input ref={file} type="file" hidden accept=".ics,text/calendar" onChange={(event) => { const picked = event.target.files?.[0]; event.target.value = ""; void send(picked); }} />
        : <label className={k("field")}><span>Link do calendário</span><input inputMode="url" autoComplete="off" spellCheck={false} maxLength={1000} value={link} placeholder={WAYS[way].hint} onChange={(event) => setLink(event.target.value)} /></label>}
      <Note i="lock">O link fica guardado com proteção e só você vê esses compromissos. Ninguém da comunidade tem acesso, nem a liderança.</Note></div>
      : item ? <div className={k("stack")}><label className={k("field")}><span>Nome</span><input value={name} maxLength={60} onChange={(event) => setName(event.target.value)} /></label>
        {item.erro && <Note i="alert" c="warn">{item.erro} O que você vê é a última leitura.</Note>}
        {item.tipo !== "ARQUIVO" && <Btn c="s w" i="swap" run={async () => { const { calendario } = await ask<{ calendario: Outside }>(ADDRESS, { method: "PATCH", body: { id: item.id, agora: true } }); await store.refresh(); if (calendario.erro) throw new Error(calendario.erro); say({ i: "cal", t: "Calendário atualizado" }); }}>Atualizar agora</Btn>}
        <Hold i="trash" onDone={() => { void ask(`${ADDRESS}?id=${item.id}`, { method: "DELETE" }).then(async () => { setOne(""); await store.refresh(); say({ i: "trash", t: "Calendário tirado do Vínkulo", s: "No aplicativo de origem nada mudou" }); }).catch(sayError); }}>Segure para tirar daqui</Hold></div>
        : <>{list.length > 0 && <div className={k("list")}>{list.map((other) => <Item key={other.id} i={WAYS[other.tipo].i} ic="v" t={other.nome} s={other.erro ? "Precisa de atenção" : other.tipo === "ARQUIVO" ? "Cópia de arquivo" : `Atualizado ${ago(other.em, now)}`} end={<Ic n="next" s={18} c="mute" />} onClick={() => open(other)} />)}</div>}
          {!list.length && <p className={k("mute")} style={{ marginBottom: 6 }}>Traga o calendário que você já usa. Os compromissos aparecem aqui e continuam em dia, sem digitar de novo.</p>}
          {list.length < 5 && <><div className={k("lab")} style={{ margin: list.length ? "18px 0 8px" : "14px 0 8px" }}>{list.length ? "Trazer outro" : "Onde está o seu?"}</div>
            <div className={k("vias")}>{(Object.keys(WAYS) as Way[]).map((id) => <button key={id} type="button" onClick={() => setWay(id)}><Icn n={WAYS[id].i} s={20} /><span><b>{WAYS[id].t}</b><small>{WAYS[id].s}</small></span></button>)}</div></>}</>}
  </Sheet>;
}
