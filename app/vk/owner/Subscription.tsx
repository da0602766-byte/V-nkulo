"use client";
import { useState, type ReactNode } from "react";
import { formatPlanPrice, type CommercialPlan } from "../../lib/commerce-types";
import { ask } from "../api";
import { k } from "../k";
import Sheet from "../Sheet";
import { Btn, Chips, Note, Opt } from "../ui";
import { date, parsePlan, type Subscription } from "./model";
import PlanForm from "./PlanForm";

const BASIS = [["GRATUITO", "Gratuito", "Só para plano sem valor"], ["CONFIRMACAO_EXTERNA", "Pagamento confirmado", "Você conferiu fora do Vínkulo"], ["ISENCAO", "Isenção", "Liberado sem cobrar"]] as const;
/** Assinatura de uma comunidade: plano, situação e como foi confirmada. */
export function SubscriptionSheet({ community, current, wanted, plans, note, onClose, onSaved }: { community: { id: number; nome: string }; current?: Subscription; wanted?: string; plans: CommercialPlan[]; note?: ReactNode; onClose: () => void; onSaved: () => Promise<void> | void }) {
  const active = plans.filter((plan) => plan.ativo), contract = current ? parsePlan(current.contrato) : null, asked = active.find((plan) => plan.id === wanted);
  const [draft, setDraft] = useState<CommercialPlan | null>(asked || contract || active[0] || null), [kept, setKept] = useState(Boolean(contract && !asked)), [adjusting, setAdjusting] = useState(false);
  const [status, setStatus] = useState<"ATIVA" | "SUSPENSA" | "ENCERRADA">((asked ? "ATIVA" : current?.status as "ATIVA") || "ATIVA"), [basis, setBasis] = useState<string>(current?.fundamento || (draft?.valor_centavos ? "CONFIRMACAO_EXTERNA" : "GRATUITO")), [reference, setReference] = useState("");
  const blocked = !draft || draft.valor_centavos === null || reference.trim().length < 8 || (basis === "GRATUITO" && draft.valor_centavos !== 0);
  const pick = (plan: CommercialPlan, keep: boolean) => { setDraft(plan); setKept(keep); if (plan.valor_centavos === 0) setBasis("GRATUITO"); else if (basis === "GRATUITO") setBasis("CONFIRMACAO_EXTERNA"); };
  return <Sheet t={adjusting ? "Condições desta igreja" : community.nome} onClose={onClose} onBack={adjusting ? () => setAdjusting(false) : undefined} stepKey={adjusting ? "c" : "a"}
    foot={adjusting ? <Btn onClick={() => setAdjusting(false)}>Pronto</Btn> : <Btn i="check" disabled={blocked} run={async () => { await ask("/api/proprietario/assinaturas", { method: "PATCH", body: { comunidadeId: community.id, plan: draft, status, fundamento: basis, referencia: reference.trim() }, fallback: "Não foi possível salvar a assinatura." }); return () => void onSaved(); }}>Salvar assinatura</Btn>}>
    {adjusting && draft ? <PlanForm plan={draft} onChange={setDraft} proposal /> : <div className={k("stack")}>{note}
      {current && <p className={k("mute sm")}>{[`Plano atual: ${current.plano_nome}`, current.inicia_em && `desde ${date(current.inicia_em)}`, current.termina_em ? `vence em ${date(current.termina_em)}` : "sem vencimento"].filter(Boolean).join(" · ")}</p>}
      <b className={k("b")}>Plano</b>{contract && <Opt on={kept} go={() => pick(contract, true)}><span className={k("g")}><b className={k("b")}>Manter o contrato atual</b><span className={k("mute sm")} style={{ display: "block" }}>{contract.nome} · {formatPlanPrice(contract)}</span></span></Opt>}
      {active.map((plan) => <Opt key={plan.id} on={!kept && draft?.id === plan.id} go={() => pick(plan, false)}><span className={k("g")}><b className={k("b")}>{plan.nome}</b><span className={k("mute sm")} style={{ display: "block" }}>{formatPlanPrice(!kept && draft?.id === plan.id ? draft : plan)}</span></span></Opt>)}
      {!active.length && !contract && <Note i="info">Ative um plano antes de criar a assinatura.</Note>}
      {draft && <button type="button" className={k("link")} onClick={() => setAdjusting(true)}>Ajustar valor e limites só para esta igreja</button>}
      <div><b className={k("b")}>Situação</b><Chips label="Situação" at={status} go={setStatus} items={[{ id: "ATIVA", t: "Ativa" }, { id: "SUSPENSA", t: "Suspensa" }, { id: "ENCERRADA", t: "Encerrada" }]} /></div>
      <b className={k("b")}>Como foi confirmada</b>{BASIS.map(([id, t, s]) => <Opt key={id} on={basis === id} go={() => setBasis(id)}><span className={k("g")}><b className={k("b")}>{t}</b><span className={k("mute sm")} style={{ display: "block" }}>{s}</span></span></Opt>)}
      <label className={k("field")}><span>Motivo ou comprovante</span><input maxLength={500} value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Ex.: Pix recebido em 10 de janeiro" /><small className={k("mute")}>Pelo menos 8 letras. Fica no registro de ações.</small></label>
    </div>}</Sheet>;
}
