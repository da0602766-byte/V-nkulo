"use client";
import { useEffect, useState } from "react";
import { navigateDocument } from "../lib/document-navigation";
import { ask } from "./api";
import type { Aviso } from "./Avisos";
import { k } from "./k";
import { say } from "./say";
import Sheet from "./Sheet";
import { agoLong } from "./time";
import type { Today } from "./today";
import { Btn, Note, Tag } from "./ui";

export const PLAN_PAGE = "/painel?view=comunidade&secao=assinatura";

/** A mensagem inteira e o que fazer com ela. */
export default function Recado({ item, now, today, communityId, onBack, onClose, onSeen, onSolved }: {
  item: Aviso; now: number; today: Today | null; communityId: number; onBack: () => void; onClose: () => void; onSeen: (item: Aviso) => void; onSolved: (item: Aviso) => void;
}) {
  const { official } = item, [answering, setAnswering] = useState(false), [answer, setAnswer] = useState(""), writing = answering || official?.step === "RESPOSTA";
  useEffect(() => { if (!item.read) onSeen(item); }, [item, onSeen]);
  const openPlan = async () => {
    const mine = official?.communities || [];
    if (mine.length && !mine.includes(communityId)) await ask("/api/pilot/comunidade-ativa", { body: { comunidadeId: mine[0] }, fallback: "Não foi possível abrir a comunidade agora." });
    return () => navigateDocument(PLAN_PAGE);
  };
  const send = async () => {
    const form = new FormData();
    form.set("tipo", "RESPOSTA"); form.set("categoria", "OUTRO"); form.set("pagina", "/painel?view=avisos");
    form.set("mensagem", `Sobre “${item.title}”: ${answer.trim()}`);
    const response = await fetch("/api/feedback", { method: "POST", body: form }), result = await response.json().catch(() => null) as { error?: string } | null;
    if (!response.ok) throw new Error(result?.error || "Não foi possível enviar agora.");
    return () => { say({ snd: "env", i: "check", t: "Resposta enviada", s: "O retorno chega aqui no sino" }); if (official?.step === "RESPOSTA") onSolved(item); else { setAnswering(false); setAnswer(""); } };
  };
  const plan = official?.step === "ASSINATURA" && (!official.communities.length || official.communities.includes(communityId)) ? today?.plano : null;
  const foot = writing ? <>{answering && <Btn c="s fix" onClick={() => setAnswering(false)}>Voltar</Btn>}<Btn i="send" disabled={answer.trim().length < 2} run={send}>Enviar resposta</Btn></>
    : official?.step === "ASSINATURA" ? <><Btn c="s" onClick={() => setAnswering(true)}>Responder</Btn><Btn i="card" run={openPlan}>Ver assinatura</Btn></>
      : official ? <><Btn c="s" onClick={() => setAnswering(true)}>Responder</Btn><Btn onClick={onBack}>Entendi</Btn></> : <Btn onClick={onBack}>Entendi</Btn>;
  return <Sheet t={item.title} pop stepKey={`recado-${item.id}`} onBack={onBack} onClose={onClose} foot={foot}>
    <div className={k("row")} style={{ gap: 8, flexWrap: "wrap" }}><Tag c={official?.pending ? "warn" : ""}>{official ? official.pending ? "Precisa de você" : "Do Vínkulo" : item.senderName || item.ministry || "Aviso"}</Tag><time className={k("mute sm")} dateTime={item.createdAt}>{agoLong(item.createdAt, now)}</time></div>
    <p className={k("recado")}>{item.message || "Este aviso não tem outro texto."}</p>
    {plan && <Note i="card" c={plan.late ? "bad" : "warn"}><b>{plan.t}.</b> {plan.s}</Note>}
    {writing && <label className={k("field")} style={{ marginTop: 14 }}><span>Sua resposta</span><textarea rows={4} maxLength={2000} value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder="Só a equipe do Vínkulo lê" /></label>}
    {official?.pending && !answering && <button type="button" className={k("link sm")} style={{ marginTop: 12 }} onClick={() => onSolved(item)}>Já resolvi, tirar da lista</button>}
  </Sheet>;
}
