"use client";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { motionAllowed } from "../../lib/internal-motion";
import { Av, first, HqT } from "../face";
import { k } from "../k";
import { buzz } from "../nav";
import { Btn, Empty, Ic, Note, Wait } from "../ui";
import EmojiSheet from "./Emoji";
import { dayName, onlyEmoji, presence, sameDay, talkFace, time, type Conversation, type Line, type Look } from "./model";
import { useThread } from "./store";

const QUICK = ["🙏", "❤️", "😊", "🎉", "🙌", "😂", "😢", "🔥", "👏", "🌿"];
export const lookStyle = (look: Look) => ({ ...(look.cor ? { "--cm": look.cor } : {}), ...(look.fundo === "sua" ? { "--fundo": look.livre } : {}) }) as CSSProperties;

export default function Conv({ talk, me, now, look, wide, drafts, onBack, onConfig, onPerson, onRead, onChange }: {
  talk: Conversation; me: number; now: number; look: Look; wide: boolean; drafts: Map<number, string>;
  onBack: () => void; onConfig: () => void; onPerson: () => void; onRead: () => void; onChange: () => void;
}) {
  const id = Number(talk.id), person = talkFace(talk);
  const thread = useThread({ id, userId: Number(talk.participante_id), me, onRead, onChange });
  const [text, setText] = useState(() => drafts.get(id) || ""), [emoji, setEmoji] = useState(false), [picker, setPicker] = useState(false);
  const root = useRef<HTMLDivElement>(null), list = useRef<HTMLDivElement>(null), field = useRef<HTMLTextAreaElement>(null);
  const near = useRef(true), opened = useRef(false);
  const all = [...thread.lines, ...thread.waiting], blocked = Boolean(talk.pausado) && !all.some((line) => Number(line.remetente_id) !== me);

  useLayoutEffect(() => {
    const node = list.current;
    if (!node || !thread.ready || !near.current) return;
    node.scrollTo({ top: node.scrollHeight, behavior: opened.current && motionAllowed() ? "smooth" : "instant" });
    opened.current = true;
  }, [thread.lines, thread.waiting, thread.typing, thread.ready]);
  // O teclado do celular encolhe só a área visível: a conversa cabe nela.
  useEffect(() => {
    const node = root.current, view = window.visualViewport;
    if (!node || !view || wide) return;
    let frame = 0;
    const fit = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => {
      if (view.scale !== 1) return;
      node.style.setProperty("--vvh", `${view.height}px`); node.style.setProperty("--vvt", `${view.offsetTop}px`);
      if (near.current && list.current) list.current.scrollTop = list.current.scrollHeight;
    }); };
    fit();
    view.addEventListener("resize", fit); view.addEventListener("scroll", fit);
    return () => { cancelAnimationFrame(frame); view.removeEventListener("resize", fit); view.removeEventListener("scroll", fit); node.style.removeProperty("--vvh"); node.style.removeProperty("--vvt"); };
  }, [wide]);
  useEffect(() => { const node = field.current; if (node) { node.style.height = "auto"; node.style.height = `${Math.min(130, node.scrollHeight)}px`; } }, [text]);

  const write = (value: string) => { setText(value); if (value) drafts.set(id, value); else drafts.delete(id); if (value.trim()) thread.tell(); };
  const send = (value: string) => { if (!value.trim()) return; near.current = true; buzz(8); void thread.send(value); };
  const submit = () => { if (!text.trim()) return; send(text); write(""); field.current?.focus(); };

  return <div className={k("conv")} style={lookStyle(look)} ref={root}>
    <header>
      <button type="button" className={k("ib bk")} onClick={onBack} aria-label="Voltar às conversas"><Ic n="back" s={24} /></button>
      <button type="button" className={k("row g")} style={{ textAlign: "left", gap: 11, minHeight: 48, minWidth: 0 }} onClick={onPerson}>
        <Av p={person} z={42} on /><span className={k("g")} style={{ minWidth: 0 }}><span className={k("row")} style={{ gap: 7 }}><b className={k("b cut")}>{person.nome}</b><HqT p={person} /></span>
          <span className={k("xs mute cut")}>{[presence(talk, now), talk.ministerio.split(",")[0]].filter(Boolean).join(" · ")}</span></span></button>
      <button type="button" className={k("ib")} onClick={onConfig} aria-label="Aparência da conversa"><Ic n="gear" /></button>
    </header>
    <div className={k("msgs")} data-fundo={look.fundo === "liso" ? undefined : look.fundo} ref={list} role="log" aria-label={`Mensagens com ${person.nome}`} tabIndex={0}
      onScroll={(event) => { const node = event.currentTarget; near.current = node.scrollHeight - node.scrollTop - node.clientHeight < 120; }}>
      <div className={k("day")}><Ic n="lock" s={13} />Só vocês dois veem esta conversa</div>
      {thread.gone ? <Empty i="chat" t="Esta conversa não está mais disponível" s="Ela foi apagada na limpeza da semana ou a pessoa saiu da comunidade."><Btn c="s" onClick={onBack}>Voltar às conversas</Btn></Empty>
        : !thread.ready ? <Wait label="Carregando mensagens" rows={3} />
        : thread.error && !all.length ? <Empty i="alert" t="Não deu para carregar" s={thread.error}><Btn c="s" onClick={() => void thread.reload()}>Tentar de novo</Btn></Empty>
        : !all.length ? <div className={k("empty")} style={{ margin: "auto" }}><Av p={person} z={84} /><h3 style={{ margin: "14px 0 4px", color: "var(--ink)" }}>Diga oi para {first(person.nome)}</h3><p>Uma boa conversa começa simples.</p></div>
        : all.map((line, index) => { const mine = Number(line.remetente_id) === me, next = all[index + 1], before = all[index - 1];
          return <Row key={line.key} line={line} mine={mine} last={!next || (Number(next.remetente_id) === me) !== mine} day={!before || !sameDay(before.criado_em, line.criado_em) ? dayName(line.criado_em, now || moment0(line)) : ""} step={index - (all.length - 10)} onRetry={() => void thread.retry(line)} />; })}
      {thread.typing && !thread.gone && <div className={k("bub typing l")} role="status" aria-label={`${first(person.nome)} está digitando`}><i /><i /><i /></div>}
    </div>
    {thread.gone ? null : blocked ? <div style={{ padding: "10px 14px calc(14px + var(--safe))" }}><Note i="lock">{first(person.nome)} não está recebendo mensagens de membros agora. Se precisar de ajuda, faça um pedido na aba Pedidos.</Note></div> : <>
      <div className={k("emo")} hidden={!emoji} role="group" aria-label="Enviar um emoji">{QUICK.map((item) => <button key={item} type="button" aria-label={`Enviar ${item}`} onClick={() => send(item)}>{item}</button>)}
        <button type="button" aria-label="Mais emojis" onClick={() => setPicker(true)} style={{ display: "grid", placeItems: "center", background: "var(--bg2)" }}><Ic n="plus" /></button></div>
      <form className={k("comp")} onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <button type="button" className={k("ib")} aria-label="Emojis" aria-expanded={emoji} onClick={() => setEmoji(!emoji)}><Ic n="smile" s={25} /></button>
        <textarea ref={field} rows={1} maxLength={2000} placeholder="Mensagem" aria-label="Escreva uma mensagem" value={text} onChange={(event) => write(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && wide) { event.preventDefault(); submit(); } }} />
        {text.length > 1800 && <span className={k("xs mute num")} style={{ alignSelf: "center" }}>{text.length}/2000</span>}
        <button type="submit" className={k("send")} disabled={!text.trim()} aria-label="Enviar"><Ic n="send" s={21} /></button>
      </form></>}
    {picker && <EmojiSheet onClose={() => setPicker(false)} onPick={(item) => {
      const node = field.current, start = node?.selectionStart ?? text.length, end = node?.selectionEnd ?? text.length;
      if (text.length - (end - start) + item.length > 2000) return;
      write(text.slice(0, start) + item + text.slice(end)); setPicker(false);
      window.setTimeout(() => { node?.focus(); node?.setSelectionRange(start + item.length, start + item.length); }, 60);
    }} />}
  </div>;
}
// Antes do relógio da tela começar, a própria mensagem serve de referência.
const moment0 = (line: Line) => Date.parse(line.criado_em.includes("T") ? line.criado_em : `${line.criado_em.replace(" ", "T")}Z`);

function Row({ line, mine, last, day, step, onRetry }: { line: Line; mine: boolean; last: boolean; day: string; step: number; onRetry: () => void }) {
  const big = onlyEmoji(line.mensagem), read = Boolean(line.lida_em), got = read || Boolean(line.entregue_em);
  const label = line.state === "sending" ? "Enviando" : line.state === "failed" ? "Não enviada" : read ? "Lida" : got ? "Entregue" : "Enviada";
  return <>{day && <div className={k("day")}>{day}</div>}
    <div className={k("bub", mine && "me", last && "l", big && "big")} style={step < 0 ? { animation: "none" } : { animationDelay: `${Math.min(step * 22, 200)}ms` }}>
      <span className={k("txm")}>{line.mensagem}</span><time dateTime={line.criado_em}>{time(line.criado_em)}
        {mine && <span role="img" aria-label={label} style={{ color: big ? "var(--blue)" : read ? "#9BE7FF" : undefined }}><Ic n={line.state === "failed" ? "alert" : line.state === "sending" ? "clock" : got ? "ticks" : "check"} s={14} /></span>}</time></div>
    {line.state === "failed" && <button type="button" className={k("link bad")} style={{ alignSelf: "flex-end", minHeight: 44 }} onClick={onRetry}>Não enviada. Tentar de novo</button>}</>;
}
