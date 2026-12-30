"use client";
import { useEffect, useState } from "react";
import type { AppIconName } from "../../components/AppIcon";
import { ask, isAbort } from "../api";
import { k } from "../k";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { cap, moment } from "../time";
import { Block, Btn, Chips, Hold, Ic, Note, Tag } from "../ui";
import { Failed, Loading, Section } from "./parts";

type Ask = { id: number; communityId: number; type: string; decision: string; reason: string; description: string; requesterId: number; requesterName: string; reviewReason: string | null; requestedAt: string };
type Data = { community: { id: number; status: string }; requests: Ask[]; protection: { activeLegalHolds: number }; canRequest: boolean };
type Kind = "DESATIVACAO" | "REATIVACAO" | "CANCELAMENTO";
const KINDS: [Kind, AppIconName, string, string][] = [["DESATIVACAO", "clock", "Pausar por um tempo", "Ninguém entra, nada é apagado"], ["REATIVACAO", "swap", "Reativar", "Volta tudo como estava"], ["CANCELAMENTO", "alert", "Encerrar a comunidade", "Com prazo e cópia dos dados"]];
const CATEGORIES: [string, string, boolean][] = [["SEM_USO", "Pouco uso", false], ["MUDANCA_ORGANIZACIONAL", "Mudança na igreja", false], ["DUPLICIDADE", "Cadastro repetido", false], ["PROBLEMA_TECNICO", "Problema técnico", false], ["SEGURANCA", "Segurança", true], ["DENUNCIA", "Denúncia", true], ["RETENCAO_LEGAL", "Questão legal", true]];
const DECISION: Record<string, [string, string]> = { APROVADA: ["Confirmada", "ok"], APROVADO: ["Confirmada", "ok"], RECUSADA: ["Recusada", "bad"], RECUSADO: ["Recusada", "bad"], CANCELADA: ["Cancelada por quem pediu", ""] };
const nameOf = (type: string) => KINDS.find(([id]) => id === type)?.[2] || "Solicitação";
const day = (value: string) => moment(value).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });

/** Pausar, voltar ou encerrar: sempre um pedido, nunca na hora. */
export default function Continuity({ me, onChanged }: { me: number; onChanged: () => void }) {
  const [data, setData] = useState<Data | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0), [kind, setKind] = useState<Kind | null>(null), [past, setPast] = useState<Ask | null>(null), [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    ask<Data>("/api/pilot/continuidade", { signal: controller.signal, fallback: "A continuidade não abriu agora." }).then((next) => { setData(next); setError(""); }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, [turn]);
  const title = { t: "Continuidade", s: "Para pausar, voltar ou encerrar a comunidade com segurança." }, reload = () => { setTurn((value) => value + 1); onChanged(); };
  if (!data) return <Section {...title}>{error ? <Failed error={error} retry={() => setTurn(turn + 1)} /> : <Loading label="Consultando a situação" />}</Section>;
  const mine = data.requests.filter((item) => item.communityId === data.community.id), open = mine.find((item) => item.decision === "PENDENTE"), done = mine.filter((item) => item.decision !== "PENDENTE");
  const stopped = !["ATIVA", "REATIVADA"].includes(data.community.status);
  const start = (next: Kind) => next === "REATIVACAO" && !stopped ? say({ i: "check", t: "A comunidade já está ativa" }) : next !== "REATIVACAO" && stopped ? say({ i: "info", t: "A comunidade já está parada", s: "Para voltar, escolha Reativar" }) : setKind(next);
  const cancel = async () => {
    if (!open || leaving) return;
    setLeaving(true);
    try { await ask("/api/pilot/continuidade", { body: { action: "CANCELAR", requestId: open.id }, fallback: "Não foi possível cancelar agora." }); say({ i: "x", t: "Solicitação cancelada" }); reload(); } catch (cause) { sayError(cause); } finally { setLeaving(false); }
  };
  return <Section {...title}>
    {open ? <div className={k("card")}><Tag c="warn">Em análise</Tag><h2 style={{ margin: "12px 0 4px" }}>{nameOf(open.type)}</h2><p className={k("mute")}>A equipe do Vínkulo confirma com você antes de qualquer mudança.</p>
      <p className={k("mute sm")} style={{ marginTop: 10 }}>Pedido de {open.requesterName}, em {day(open.requestedAt)}.</p>
      {open.requesterId === me && <div style={{ marginTop: 14 }}><Hold disabled={leaving} onDone={() => void cancel()}>Segure para cancelar</Hold></div>}</div>
      : data.canRequest ? <div className={k("stack half")}>{KINDS.map(([id, icon, label, detail], index) => <button key={id} type="button" className={k("opt")} onClick={() => start(id)}><span className={k("icn", index === 2 && "bad")}><Ic n={icon} s={20} /></span><span className={k("g")}><b className={k("b")} style={{ display: "block" }}>{label}</b><span className={k("mute sm")}>{detail}</span></span><Ic n="next" s={17} c="mute" /></button>)}</div>
        : <Note i="lock">Só quem responde pela comunidade faz este pedido.</Note>}
    {data.protection.activeLegalHolds > 0 && <div style={{ marginTop: 14 }}><Note c="v" i="shield">Parte dos registros está guardada por obrigação legal e continua protegida em qualquer caso.</Note></div>}
    {done.length > 0 && <Block t="Pedidos anteriores"><div className={k("list")}>{done.map((item) => { const [label, tone] = DECISION[item.decision] || [cap(item.decision.toLocaleLowerCase("pt-BR")), ""]; return <button key={item.id} type="button" className={k("item ln2")} onClick={() => setPast(item)}><span className={k("g")}><b className={k("b")}>{nameOf(item.type)}</b><span className={k("mute sm")}>{day(item.requestedAt)}</span></span><Tag c={tone}>{label}</Tag></button>; })}</div></Block>}
    {kind && <RequestSheet kind={kind} onSent={() => { setKind(null); reload(); }} onClose={() => setKind(null)} />}
    {past && <Sheet t={nameOf(past.type)} onClose={() => setPast(null)}><p className={k("mute")}>{past.requesterName}, em {day(past.requestedAt)}</p><div className={k("card")} style={{ marginTop: 14 }}><b className={k("b")}>{past.reason}</b><p style={{ marginTop: 6, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{past.description}</p></div>{past.reviewReason && <div className={k("card")} style={{ marginTop: 10 }}><b className={k("b")}>Resposta da equipe</b><p style={{ marginTop: 6, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{past.reviewReason}</p></div>}</Sheet>}
  </Section>;
}

function RequestSheet({ kind, onSent, onClose }: { kind: Kind; onSent: () => void; onClose: () => void }) {
  const [step, setStep] = useState(1), [category, setCategory] = useState("SEM_USO"), [text, setText] = useState(""), [proof, setProof] = useState(""), [password, setPassword] = useState(""), [word, setWord] = useState("");
  const [, label, needsProof] = CATEGORIES.find(([id]) => id === category)!, short = text.trim().length < 20, unproved = needsProof && proof.trim().length < 5;
  const send = async () => {
    await ask("/api/pilot/continuidade", { body: { action: "CRIAR_SOLICITACAO", type: kind, category, reason: `${nameOf(kind)}: ${label.toLocaleLowerCase("pt-BR")}`, description: text.trim(), evidence: proof.trim(), confirmation: "SOLICITAR", password }, fallback: "Não foi possível enviar a solicitação." });
    return () => { onSent(); say({ snd: "trava", i: "clock", t: "Solicitação enviada", s: "Nada muda até a confirmação" }); };
  };
  return <Sheet t={nameOf(kind)} step={step} steps={3} stepKey={step} onBack={step > 1 ? () => setStep(step - 1) : undefined} onClose={onClose}
    foot={step < 3 ? <Btn disabled={step === 1 && (short || unproved)} onClick={() => setStep(step + 1)}>Continuar</Btn> : <Btn disabled={!password || word.trim().toUpperCase() !== "SOLICITAR"} run={send}>Enviar solicitação</Btn>}>
    {step === 1 ? <div className={k("stack")}><label className={k("field")}><span>Por que você quer fazer isso?</span><textarea maxLength={1600} placeholder="Conte o motivo" value={text} onChange={(event) => setText(event.target.value)} /></label>
      {text.trim() && short && <p className={k("mute sm")} role="status">Conte um pouco mais, com pelo menos 20 letras.</p>}
      <div><div className={k("lab")}>Assunto</div><Chips c="solto" label="Assunto" at={category} go={setCategory} items={CATEGORIES.map(([id, t]) => ({ id, t }))} /></div>
      {needsProof && <label className={k("field")}><span>O que comprova</span><textarea maxLength={900} placeholder="Onde a equipe encontra o registro: documento, conversa ou link" value={proof} onChange={(event) => setProof(event.target.value)} /></label>}</div>
      : step === 2 ? <ul className={k("stack")}>{["Nada muda para os membros durante a análise", "Os dados continuam guardados", "Você pode cancelar enquanto estiver em análise"].map((line) => <li key={line} className={k("row")} style={{ alignItems: "flex-start" }}><Ic n="check" s={20} /><span>{line}</span></li>)}</ul>
        : <div className={k("stack")}><label className={k("field")}><span>Sua senha</span><input type="password" autoComplete="current-password" maxLength={256} value={password} onChange={(event) => setPassword(event.target.value)} /></label><label className={k("field")}><span>Digite SOLICITAR para confirmar</span><input autoCapitalize="characters" autoComplete="off" value={word} onChange={(event) => setWord(event.target.value)} /></label></div>}
  </Sheet>;
}
