"use client";
import { PLAN_LIMITS, PLAN_RESOURCES, type CommercialPlan } from "../../lib/commerce-types";
import { COMMUNITY_MODULES, toggleCommunityModule } from "../../lib/community-modules";
import { k } from "../k";
import { Chips, Tog } from "../ui";

const PERIODS = [{ id: "MENSAL", t: "Por mês" }, { id: "ANUAL", t: "Por ano" }, { id: "UNICO", t: "Uma vez" }, { id: "PERSONALIZADO", t: "Combinado" }] as const;
/** Campos de um plano. `proposal` é a condição de uma igreja só, sem as opções de vitrine. */
export default function PlanForm({ plan, onChange, proposal = false }: { plan: CommercialPlan; onChange: (plan: CommercialPlan) => void; proposal?: boolean }) {
  const set = <K extends keyof CommercialPlan>(key: K, value: CommercialPlan[K]) => onChange({ ...plan, [key]: value });
  const whole = (value: string) => value === "" ? null : Math.max(0, Math.floor(Number(value) || 0));
  return <div className={k("stack")}>
    <label className={k("field")}><span>Nome do plano</span><input required maxLength={70} value={plan.nome} onChange={(event) => set("nome", event.target.value)} /></label>
    <div className={k("duo")}><label className={k("field")}><span>Valor em reais</span><input type="number" inputMode="decimal" min={0} max={1000000} step="0.01" placeholder="Sob proposta" value={plan.valor_centavos === null ? "" : plan.valor_centavos / 100} onChange={(event) => set("valor_centavos", event.target.value === "" ? null : Math.round(Number(event.target.value) * 100))} /></label>
      <label className={k("field")}><span>Vence em (dias)</span><input type="number" inputMode="numeric" min={1} max={36500} placeholder="Não vence" value={plan.duracao_dias ?? ""} onChange={(event) => set("duracao_dias", whole(event.target.value))} /></label></div>
    <Chips label="Cobrança" at={plan.periodicidade} go={(id) => set("periodicidade", id)} items={PERIODS.map((item) => ({ ...item }))} />
    <label className={k("field")}><span>Descrição curta</span><textarea rows={2} maxLength={400} value={plan.descricao} onChange={(event) => set("descricao", event.target.value)} /></label>
    {!proposal && <div><Tog t="Plano ativo" s="Pode ser usado em assinaturas" on={plan.ativo} go={(on) => onChange({ ...plan, ativo: on, contratavel: on && plan.contratavel })} /><Tog t="Aparece para contratar" s="Fica na página pública de planos" on={plan.contratavel} go={(on) => onChange({ ...plan, contratavel: on, ativo: on || plan.ativo })} /><Tog t="Destaque" s="Sai com a marca de mais indicado" on={plan.destaque} go={(on) => set("destaque", on)} /><Tog t="Sob medida" s="Você define as condições para cada igreja" on={plan.personalizado} go={(on) => set("personalizado", on)} /></div>}
    <div><div className={k("row between")}><b className={k("b")}>Áreas incluídas</b><span className={k("mute sm num")}>{plan.modulos.length} de {COMMUNITY_MODULES.length}</span></div><div className={k("omods")} role="group" aria-label="Áreas incluídas">{COMMUNITY_MODULES.map((item) => { const on = plan.modulos.includes(item.key); return <button key={item.key} type="button" className={k("chip", on && "on")} aria-pressed={on} title={item.description} onClick={() => set("modulos", toggleCommunityModule(plan.modulos, item.key, !on))}>{item.label}</button>; })}
      {PLAN_RESOURCES.map((item) => { const on = plan.recursos.includes(item.key); return <button key={item.key} type="button" className={k("chip", on && "on")} aria-pressed={on} onClick={() => set("recursos", on ? plan.recursos.filter((key) => key !== item.key) : [...plan.recursos, item.key])}>{item.label}</button>; })}</div></div>
    <div><b className={k("b")}>Limites</b><p className={k("mute sm")} style={{ margin: "2px 0 10px" }}>Em branco, não tem limite. Diminuir não apaga nada, só impede cadastros novos.</p><div className={k("duo")}>{PLAN_LIMITS.map(({ key, label }) => <label key={key} className={k("field")}><span>{label}</span><input type="number" inputMode="numeric" min={key === "usuarios" || key === "administradores" ? 1 : 0} max={1000000} placeholder="Sem limite" value={plan.limites[key] ?? ""} onChange={(event) => set("limites", { ...plan.limites, [key]: whole(event.target.value) })} /></label>)}</div></div>
    <label className={k("field")}><span>Condições (opcional)</span><textarea rows={3} maxLength={3000} value={plan.condicoes} onChange={(event) => set("condicoes", event.target.value)} /></label>
  </div>;
}
