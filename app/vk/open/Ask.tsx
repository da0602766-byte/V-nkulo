"use client";
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { navigateDocument } from "../../lib/document-navigation";
import type { EntryOptions, WishNames } from "../../lib/entry";
import type { MyAsks, MyEntryAsk } from "../../lib/my-asks";
import { ask, isAbort } from "../api";
import { communityColors, ministryLook } from "../central/art";
import { HqM, HqPk, LEVELS } from "../face";
import { k } from "../k";
import { buzz } from "../nav";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { agoLong } from "../time";
import { Btn, Ic, Icn, Note, Opt, Slide, Tag, Wait } from "../ui";
import { PlaceLogo } from "./Directory";

const MAX = 4, DAYS: Record<string, string> = { DOM: "Domingo", SEG: "Segunda", TER: "Terça", QUA: "Quarta", QUI: "Quinta", SEX: "Sexta", SAB: "Sábado" };
type Step = "lugar" | "equipes" | "celula" | "recado";

/** Pedido de entrada em etapas curtas. A conta já existe: aqui só se escolhe o que é desta comunidade. */
export function AskSheet({ id, name, onSent, onClose }: { id: number; name: string; onSent: () => void; onClose: () => void }) {
  const [options, setOptions] = useState<EntryOptions | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0), [at, setAt] = useState(0);
  const [level, setLevel] = useState(0), [teams, setTeams] = useState<number[]>([]), [cell, setCell] = useState(0), [text, setText] = useState("");
  const address = `/api/pilot/comunidades/${id}/solicitacao`;
  useEffect(() => {
    const controller = new AbortController();
    ask<EntryOptions>(address, { signal: controller.signal, fallback: "O pedido não abriu agora." }).then((data) => { setOptions(data); setError(""); }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, [address, turn]);
  if (!options) return <Sheet t={`Participar da ${name}`} onClose={onClose} foot={error ? <Btn c="s" onClick={() => setTurn(turn + 1)}>Tentar de novo</Btn> : undefined}>{error ? <Note i="alert">{error}</Note> : <Wait label="Abrindo o pedido" rows={3} />}</Sheet>;

  const steps: Step[] = [...(options.nivel ? ["lugar" as const] : []), ...(options.ministerios.length ? ["equipes" as const] : []), ...(options.celulas.length ? ["celula" as const] : []), "recado"], step = steps[at];
  const next = () => { snd("toque"); setAt(at + 1); }, turnTeam = (team: number) => {
    if (!teams.includes(team) && teams.length >= MAX) { say({ snd: "erro", i: "info", t: `Escolha até ${MAX} ministérios` }); return; }
    setTeams(teams.includes(team) ? teams.filter((item) => item !== team) : [...teams, team]); buzz(8); snd("toque");
  };
  const wish: WishNames = { nivel: level, ministerios: options.ministerios.filter((item) => teams.includes(item.id)), celula: options.celulas.find((item) => item.id === cell) || null };
  const send = async () => { await ask(address, { body: { mensagem: text.trim(), desejo: { nivel: level, ministerios: teams, celula: cell } }, fallback: "Não foi possível enviar o pedido." }); onSent(); };
  const title = { lugar: "Qual é o seu lugar hoje?", equipes: "Onde você quer servir?", celula: "Você participa de uma célula?", recado: "Tudo certo para enviar?" }[step];
  return <Sheet t={title} onClose={onClose} onBack={at ? () => setAt(at - 1) : undefined} step={at + 1} steps={steps.length > 1 ? steps.length : undefined} stepKey={step}
    foot={step === "recado" ? <Slide onDone={send}>Deslize para enviar</Slide> : <Btn i="right" onClick={next}>{step === "equipes" && !teams.length ? "Decidir depois" : step === "celula" && !cell ? "Ainda não participo" : "Continuar"}</Btn>}>
    {step === "lugar" && <><p className={k("mute")} style={{ marginBottom: 12 }}>Se você já tem uma função na igreja, conte aqui. A liderança confirma antes de valer.</p><HqPk value={level} onPick={(value) => { setLevel(value); snd("toque"); buzz(6); }} label="Sua função hoje" /></>}
    {step === "equipes" && <><p className={k("mute")} style={{ marginBottom: 12 }}>Escolha até {MAX}. Cada equipe analisa o pedido antes de aceitar.</p>
      <div className={k("mmg mme")}>{options.ministerios.map((item) => { const on = teams.includes(item.id); return <button key={item.id} type="button" className={on ? k("on") : undefined} aria-pressed={on} onClick={() => turnTeam(item.id)}><Ic n={on ? "check" : ministryLook(item.categoria).i} s={23} /><span>{item.nome}</span></button>; })}</div></>}
    {step === "celula" && <><p className={k("mute")} style={{ marginBottom: 12 }}>A liderança da célula também recebe o seu pedido.</p>
      <div className={k("stack")} role="radiogroup" aria-label="Célula"><Opt on={!cell} go={() => setCell(0)}><Icn n="minus" s={20} /><b className={k("b")}>Ainda não participo</b></Opt>{options.celulas.map((item) => <Opt key={item.id} on={cell === item.id} go={() => setCell(item.id)}><Icn n="circle3" s={20} c={cell === item.id ? "v" : ""} /><span className={k("g")}><b className={k("b")} style={{ display: "block" }}>{item.nome}</b>{item.dias.length > 0 && <span className={k("mute sm")}>{item.dias.map((day) => DAYS[day] || day).join(", ")}</span>}</span></Opt>)}</div></>}
    {step === "recado" && <>{steps.length > 1 && <div style={{ marginBottom: 16 }}><Chosen wish={wish} /></div>}
      <label className={k("field")}><span>Mensagem para a comunidade <span className={k("mute")}>(opcional)</span></span><textarea style={{ minHeight: 88 }} maxLength={500} placeholder="Conte como conheceu a comunidade" value={text} onChange={(event) => setText(event.target.value)} /></label>
      <div style={{ marginTop: 14 }}><Note i="lock">{name} recebe seu nome, e-mail e estas respostas. Você entra depois que alguém da liderança aceitar.</Note></div></>}
  </Sheet>;
}

/** O que a pessoa escolheu, em uma lista curta. */
export function Chosen({ wish }: { wish: WishNames }) {
  return <div className={k("list")}><div className={k("item ln2")}><HqM h={wish.nivel} z={38} /><span className={k("g")}><b className={k("b")}>{LEVELS[wish.nivel]}</b><span className={k("mute sm")}>Função informada</span></span></div>
    {wish.ministerios.length > 0 && <div className={k("item ln2")}><Icn n="flag" s={20} /><span className={k("g")}><b className={k("b")} style={{ overflowWrap: "anywhere" }}>{wish.ministerios.map((item) => item.nome).join(", ")}</b><span className={k("mute sm")}>{wish.ministerios.length > 1 ? "Ministérios, cada um analisa" : "Ministério, a equipe analisa"}</span></span></div>}
    {wish.celula && <div className={k("item ln2")}><Icn n="circle3" s={20} /><span className={k("g")}><b className={k("b")}>{wish.celula.nome}</b><span className={k("mute sm")}>Célula, a liderança dela responde</span></span></div>}</div>;
}

/** Enviado, em análise e resposta: a pessoa sempre sabe em que pé está. */
export function Track({ item, now }: { item: MyEntryAsk; now: number }) {
  const done = item.estado !== "PENDENTE", accepted = item.estado === "APROVADA";
  const lines: [string, string][] = [["Pedido enviado", agoLong(item.pedidoEm, now)], [done ? "Pedido analisado" : "Em análise", done ? agoLong(item.respondidoEm, now) : `A liderança de ${item.nome} já foi avisada`], [done ? accepted ? "Você foi aceito" : "Não foi aceito desta vez" : "Resposta", done ? accepted ? "A comunidade está aberta para você" : "Você pode conversar com a liderança e pedir de novo" : "Aparece aqui e nos seus avisos"]];
  return <ol className={k("thread trk")}>{lines.map(([title, text], index) => { const state = index === 0 || done ? "done" : index === 1 ? "now" : ""; return <li key={index} className={k(state, done && !accepted && index === 2 && "no")} aria-current={state === "now" ? "step" : undefined}><span className={k("dt")}>{state === "done" && <Ic n={index === 2 && !accepted ? "x" : "check"} s={15} />}</span><b className={k("b")}>{title}</b><p className={k("mute sm")}>{text}</p></li>; })}</ol>;
}

/** Os pedidos da pessoa, conferidos de tempos em tempos enquanto a tela está à vista. */
export function useMyAsks(start: MyAsks | null = null, every = 30_000) {
  const [asks, setAsks] = useState(start), [now, setNow] = useState(0);
  const read = useCallback(async () => { try { setAsks(await ask<MyAsks>("/api/conta/pedidos")); } catch { /* tenta na próxima */ } setNow(Date.now()); }, []);
  useEffect(() => {
    const first = window.setTimeout(() => { if (start) setNow(Date.now()); else void read(); }, 0);
    const look = () => { if (document.visibilityState === "visible") void read(); };
    const timer = window.setInterval(look, every);
    document.addEventListener("visibilitychange", look);
    return () => { window.clearTimeout(first); window.clearInterval(timer); document.removeEventListener("visibilitychange", look); };
  }, [every, read, start]);
  return { asks, now, read };
}

const cancelEntry = (item: MyEntryAsk) => ask(`/api/pilot/comunidades/${item.comunidadeId}/solicitacao`, { method: "DELETE", body: {}, fallback: "Não foi possível cancelar o pedido." });
/** Folha do pedido: andamento, escolhas e cancelar. */
export function TrackSheet({ communityId, name, onClose, onCancelled, onAccepted }: { communityId: number; name: string; onClose: () => void; onCancelled: () => void; onAccepted: () => void }) {
  const { asks, now } = useMyAsks(null, 20_000), item = asks?.entradas.find((entry) => entry.comunidadeId === communityId), [sure, setSure] = useState(false);
  const foot = !item ? undefined : item.estado === "APROVADA" ? <Btn i="home" onClick={onAccepted}>Abrir a comunidade</Btn> : item.estado !== "PENDENTE" ? <Btn c="s" onClick={onClose}>Entendi</Btn>
    : sure ? <><Btn c="s" onClick={() => setSure(false)}>Manter</Btn><Btn c="bad" run={async () => { await cancelEntry(item); return onCancelled; }}>Cancelar pedido</Btn></> : <><Btn c="bad" onClick={() => setSure(true)}>Cancelar pedido</Btn><Btn c="s" onClick={onClose}>Fechar</Btn></>;
  return <Sheet t={sure ? "Cancelar este pedido?" : `Seu pedido para ${name}`} stepKey={sure ? "certeza" : "andamento"} step={sure ? 1 : 0} onBack={sure ? () => setSure(false) : undefined} onClose={onClose} foot={foot}>
    {!asks ? <Wait label="Abrindo o seu pedido" rows={3} /> : !item ? <p>Não há pedido aberto para {name}.</p> : sure ? <p>A liderança deixa de ver o seu pedido. Você pode enviar outro quando quiser.</p>
      : <><Track item={item} now={now} />{item.desejo && <><div className={k("lab")} style={{ margin: "4px 0" }}>O que você informou</div><Chosen wish={item.desejo} /></>}</>}</Sheet>;
}

/** Cartões de acompanhamento, para quem ainda não entrou e para Meus vínculos. */
export function AskCards({ data, now, read }: { data: MyAsks; now: number; read: () => Promise<void> }) {
  const [sure, setSure] = useState<MyEntryAsk | null>(null);
  const open = async (item: MyEntryAsk) => { await ask("/api/pilot/comunidade-ativa", { body: { comunidadeId: item.comunidadeId }, fallback: "Não foi possível abrir a comunidade agora." }); navigateDocument("/painel?view=inicio"); return false as const; };
  const dropCell = async (celula: number) => { try { await ask("/api/conta/pedidos", { method: "DELETE", body: { celula }, fallback: "Não foi possível cancelar o pedido." }); say({ i: "x", t: "Pedido cancelado" }); } catch (cause) { sayError(cause); } await read(); };
  return <div className={k("trks")}>{data.entradas.map((item) => <article key={item.comunidadeId} className={k("trkc")} data-e={item.estado} style={{ "--tc": communityColors(item.paleta)[0] } as CSSProperties}>
    <header><PlaceLogo place={{ nome: item.nome, logoUrl: item.logo, paletteId: item.paleta }} z={48} /><span className={k("g")}><b className={k("d")}>{item.nome}</b>{item.cidade && <span className={k("mute sm")}>{item.cidade}</span>}</span><Tag c={item.estado === "APROVADA" ? "ok" : item.estado === "RECUSADA" ? "bad" : "warn"}>{item.estado === "APROVADA" ? "Aceito" : item.estado === "RECUSADA" ? "Não aceito" : "Em análise"}</Tag></header>
    <Track item={item} now={now} />{item.desejo && <details className={k("more2")}><summary><Ic n="list" s={18} />O que você informou</summary><Chosen wish={item.desejo} /></details>}
    <footer>{item.estado === "APROVADA" ? <Btn i="home" run={() => open(item)}>Abrir a comunidade</Btn> : <><Btn c="s sml" onClick={() => navigateDocument(`/comunidades/${item.slug}${item.estado === "RECUSADA" ? "?pedir=1" : ""}`)}>{item.estado === "RECUSADA" ? "Pedir de novo" : "Ver a página"}</Btn>{item.estado === "PENDENTE" && <Btn c="bad sml" onClick={() => setSure(item)}>Cancelar pedido</Btn>}</>}</footer></article>)}
    {data.celulas.length > 0 && <div className={k("list")}>{data.celulas.map((item) => <div key={item.id} className={k("item ln2")}><Icn n="circle3" s={20} /><span className={k("g")}><b className={k("b")}>{item.celula}</b><span className={k("mute sm")}>{item.comunidade} · {agoLong(item.pedidoEm, now)}</span></span><Tag c={item.estado === "APROVADA" ? "ok" : item.estado === "RECUSADA" ? "bad" : "warn"}>{item.estado === "APROVADA" ? "Aceito" : item.estado === "RECUSADA" ? "Não aceito" : "Em análise"}</Tag>
      {item.estado === "PENDENTE" && <button type="button" className={k("ib")} aria-label={`Cancelar o pedido para ${item.celula}`} onClick={() => void dropCell(item.id)}><Ic n="x" s={17} /></button>}</div>)}</div>}
    {sure && <Sheet mid t="Cancelar este pedido?" onClose={() => setSure(null)} foot={<><Btn c="s" onClick={() => setSure(null)}>Manter</Btn><Btn c="bad" run={async () => { await cancelEntry(sure); return () => { setSure(null); say({ i: "x", t: "Pedido cancelado" }); void read(); }; }}>Cancelar pedido</Btn></>}><p>{sure.nome} deixa de ver o seu pedido. Você pode enviar outro quando quiser.</p></Sheet>}</div>;
}
