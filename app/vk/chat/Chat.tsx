"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Av, first, HqT } from "../face";
import { k } from "../k";
import { leave, useParam, useWide, visit } from "../nav";
import Page from "../page";
import { sayError } from "../say";
import { Btn, Chips, Empty, Ic, Wait } from "../ui";
import Conv from "./Conv";
import { listTime, personFace, PLAIN, plain, purgeIn, readLook, saveLook, talkFace, type Conversation, type Look, type Person } from "./model";
import { LevelSheet, LookSheet, NewSheet, PersonRow, PurgeSheet, usePeople } from "./Sheets";
import { useInbox, type Inbox } from "./store";

type Filter = "todas" | "novas" | "OFICIAL" | "MEMBRO";
type Open = "" | "nova" | "limpeza" | "jeito" | "nivel";

export default function Chat({ target, sequence, canPeople, onOpened, onReading }: {
  /** Pessoa que outra tela pediu para abrir; quem fala com quem é decidido no servidor. */
  target: number | null; sequence: number; canPeople: boolean; onOpened: () => void; onReading: (userId: number | null) => void;
}) {
  const inbox = useInbox(), wide = useWide(), id = Number(useParam("conversation")) || 0;
  const [open, setOpen] = useState<Open>(""), [opening, setOpening] = useState(0), [look, setLook] = useState<Look | null>(null), [drafts] = useState(() => new Map<number, string>());
  const talk = inbox.talks.find((item) => Number(item.id) === id), me = inbox.me;
  const saved = useMemo(() => me ? readLook(me) : PLAIN, [me]), style = look || saved;
  const calls = useRef({ talkWith: inbox.talkWith, onOpened });
  useEffect(() => { calls.current = { talkWith: inbox.talkWith, onOpened }; });

  // Veio de outra tela: abre direto na conversa, e voltar retorna para lá.
  useEffect(() => {
    if (!target) return;
    const start = window.setTimeout(() => {
      setOpen(""); setOpening(target); calls.current.onOpened();
      calls.current.talkWith(target).then((next) => visit({ conversation: next }, "none", true)).catch(sayError).finally(() => setOpening(0));
    }, 0);
    return () => window.clearTimeout(start);
  }, [target, sequence]);
  useEffect(() => {
    const start = (event: Event) => { event.preventDefault(); setOpen("nova"); };
    window.addEventListener("vinkulo:new-chat", start);
    return () => window.removeEventListener("vinkulo:new-chat", start);
  }, []);
  const reading = talk ? Number(talk.participante_id) : null;
  useEffect(() => { onReading(reading); return () => onReading(null); }, [onReading, reading]);

  const show = useCallback((next: number) => { if (next !== id) visit({ conversation: next }, wide ? "none" : "push", wide); }, [id, wide]);
  const start = (person: Person) => {
    setOpen("");
    inbox.talkWith(person).then(show).catch(sayError);
  };
  const back = () => { if (wide) visit({ conversation: null }, "none", true); else leave({ conversation: null }); };
  const conv = talk ? <Conv key={id} talk={talk} me={me} now={inbox.now} look={style} wide={wide} drafts={drafts} onBack={back} onConfig={() => setOpen("jeito")}
    onPerson={() => { if (canPeople && talk.vinculo_id) visit({ view: "pessoas", pessoa: talk.vinculo_id, conversation: null }); else setOpen("nivel"); }} onRead={() => inbox.clear(id)} onChange={() => void inbox.refresh()} />
    : id && inbox.ready && !opening ? <Place><Empty i="chat" t="Esta conversa não está mais disponível" s="As conversas são apagadas uma vez por semana."><Btn c="s" onClick={back}>Voltar às conversas</Btn></Empty></Place>
    : id || opening ? <Opening person={inbox.people.find((person) => person.id === opening)} onBack={back} /> : null;
  const sheets = <>
    {open === "nova" && <NewSheet inbox={inbox} onOpen={start} onClose={() => setOpen("")} />}
    {open === "limpeza" && <PurgeSheet at={inbox.purgeAt} onClose={() => setOpen("")} />}
    {open === "jeito" && <LookSheet inbox={inbox} look={style} onLook={(change) => setLook((current) => { const next = { ...(current || saved), ...change }; if (me) saveLook(me, next); return next; })} onClose={() => setOpen("")} />}
    {open === "nivel" && talk && <LevelSheet p={talkFace(talk)} onClose={() => setOpen("")} />}
  </>;
  if (!wide && conv) return <Page title={talk ? talk.participante_nome : "Mensagens"} back={back} bare nodock>{conv}{sheets}</Page>;
  const side = <Side inbox={inbox} at={id} onOpen={(item) => show(Number(item.id))} onPerson={start} onSheet={setOpen} />;
  return <Page title="Mensagens" bare={wide}>{wide ? <div className={k("chat2")}><div className={k("lst")}>{side}</div>
    {conv || <Place><Empty i="chat" t="Escolha uma conversa" s="Ou comece uma nova com qualquer pessoa da comunidade."><Btn i="edit" onClick={() => setOpen("nova")}>Nova conversa</Btn></Empty></Place>}</div> : side}{sheets}</Page>;
}
const Place = ({ children }: { children: React.ReactNode }) => <div className={k("conv")} style={{ placeContent: "center", display: "grid" }}>{children}</div>;
function Opening({ person, onBack }: { person?: Person; onBack: () => void }) {
  const who = person && personFace(person);
  return <div className={k("conv")}><header><button type="button" className={k("ib bk")} onClick={onBack} aria-label="Voltar às conversas"><Ic n="back" s={24} /></button>{who && <span className={k("row g")} style={{ gap: 11 }}><Av p={who} z={42} on /><b className={k("b cut")}>{who.nome}</b></span>}</header><div className={k("msgs")}><Wait label="Abrindo a conversa" rows={3} /></div></div>;
}

function Side({ inbox, at, onOpen, onPerson, onSheet }: { inbox: Inbox; at: number; onOpen: (talk: Conversation) => void; onPerson: (person: Person) => void; onSheet: (sheet: Open) => void }) {
  const [q, setQ] = useState(""), [filter, setFilter] = useState<Filter>("todas"), [seeking, setSeeking] = useState(false);
  const term = plain(q.trim()), unread = inbox.talks.filter((talk) => Number(talk.nao_lidas) > 0).length;
  const talks = inbox.talks.filter((talk) => (talk.ultima_mensagem || Number(talk.id) === at)
    && (filter === "todas" || (filter === "novas" ? Number(talk.nao_lidas) > 0 : talk.grupo === filter))
    && (!term || plain([talk.participante_nome, talk.titulo, talk.ministerio, talk.ultima_mensagem].join(" ")).includes(term)));
  const having = new Set(talks.map((talk) => Number(talk.participante_id))), found = usePeople(inbox, q);
  const people = term && filter !== "novas" ? found.filter((person) => !having.has(person.id) && (filter === "todas" || person.grupo === filter)) : [];
  const online = inbox.people.filter((person) => Number(person.online));
  return <>
    <div className={k("pagehead row between")} style={{ paddingBottom: 12 }}><h1 className={k("g")}>Mensagens</h1>
      <button type="button" className={k("ib fill")} onClick={() => onSheet("jeito")} aria-label="Preferências do chat"><Ic n="gear" /></button>
      <button type="button" className={k("ib fill")} onClick={() => onSheet("nova")} aria-label="Nova conversa"><Ic n="edit" /></button></div>
    <div onFocus={() => setSeeking(true)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget) && !term && filter === "todas") setSeeking(false); }}>
      <label className={k("search")}><Ic n="search" /><input type="search" placeholder="Conversa ou pessoa" aria-label="Buscar conversa" value={q} onChange={(event) => setQ(event.target.value)} /></label>
      {seeking && <div style={{ marginTop: 10 }}><Chips<Filter> label="Filtrar conversas" at={filter} go={setFilter} items={[{ id: "todas", t: "Todas" }, { id: "novas", t: "Não lidas", n: unread || null }, { id: "OFICIAL", t: "Liderança" }, { id: "MEMBRO", t: "Membros" }]} /></div>}
    </div>
    {online.length > 0 && <div className={k("onl")} role="group" aria-label="Online agora">{online.slice(0, 20).map((person) => <button key={person.id} type="button" onClick={() => onPerson(person)}><Av p={personFace(person)} z={60} on /><span className={k("cut")} style={{ maxWidth: 64 }}>{first(person.nome)}</span></button>)}</div>}
    <button type="button" className={k("row sm")} style={{ gap: 8, color: "var(--mute)", minHeight: 44 }} onClick={() => onSheet("limpeza")}><Ic n="lock" s={17} />{purgeIn(inbox.purgeAt, inbox.now)}<Ic n="next" s={14} /></button>
    {!inbox.ready ? inbox.error ? <Empty i="alert" t="Não deu para carregar" s={inbox.error}><Btn c="s" onClick={() => void inbox.refresh()}>Tentar de novo</Btn></Empty> : <Wait label="Carregando conversas" />
      : <div className={k("list")}>{talks.map((talk) => { const who = talkFace(talk), news = Number(talk.nao_lidas), on = Number(talk.id) === at;
        return <button key={talk.id} type="button" className={k("item")} aria-current={on || undefined} onClick={() => onOpen(talk)} style={on ? { background: "var(--bg2)", borderRadius: 18, padding: 10, margin: "0 -10px", width: "calc(100% + 20px)" } : undefined}>
          <Av p={who} z={52} on /><span className={k("g")} style={{ minWidth: 0 }}><span className={k("row")} style={{ gap: 7 }}><b className={k("b cut")}>{who.nome}</b><HqT p={who} /></span>
            <span className={k("sm cut")} style={{ color: `var(${news ? "--ink" : "--mute"})`, fontWeight: news ? 600 : 400 }}>{talk.ultima_mensagem ? `${Number(talk.ultimo_remetente_id) === inbox.me ? "Você: " : ""}${talk.ultima_mensagem}` : "Comece a conversa"}</span></span>
          <span style={{ display: "grid", justifyItems: "end", gap: 6 }}><span className={k("xs mute num")}>{talk.ultima_mensagem ? listTime(talk.atualizado_em, inbox.now) : ""}</span>{news ? <span className={k("badge")}>{Math.min(news, 99)}</span> : <span style={{ height: 18 }} />}</span></button>; })}
        {!talks.length && !people.length && (filter === "novas" ? <Empty i="check" t="Você leu tudo" s="Nada novo por aqui." /> : <Empty i="search" t="Nenhuma conversa" s="Procure uma pessoa para começar." />)}
        {people.length > 0 && <><div className={k("lab")} style={{ margin: "14px 0 4px" }}>Pessoas</div>{people.map((person) => <PersonRow key={person.id} person={person} onOpen={() => onPerson(person)} />)}</>}
      </div>}
  </>;
}
