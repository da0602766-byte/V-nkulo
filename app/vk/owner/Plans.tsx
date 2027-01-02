"use client";
import { useEffect, useState } from "react";
import { PLAN_LIMITS, formatPlanPrice, type CommercialPlan } from "../../lib/commerce-types";
import { ask } from "../api";
import { k } from "../k";
import { say } from "../say";
import Sheet from "../Sheet";
import { Block, Btn, Chips, Empty, Head, Ic, Note, Tag, Wait } from "../ui";
import { Ranks } from "./charts";
import { readPlans, useLoad } from "./data";
import { date, money, parsePlan, plural, subscriptionState, type Go, type OwnerOverview, type Subscription } from "./model";
import PlanForm from "./PlanForm";
import { SubscriptionSheet } from "./Subscription";

const blank = (): CommercialPlan => ({ id: crypto.randomUUID(), nome: "", descricao: "", valor_centavos: null, periodicidade: "MENSAL", duracao_dias: 30, ativo: false, contratavel: false, destaque: false, personalizado: false, modulos: [], recursos: [], limites: Object.fromEntries(PLAN_LIMITS.map((item) => [item.key, null])) as CommercialPlan["limites"], condicoes: "", versao: 0 });
type Filter = "todas" | "vencer" | "vencidas" | "sem-plano";

/** Quanto entra, quem vence e o que cada plano oferece. */
export default function Plans({ sub, go, now, overview, onChanged }: { sub: string; go: Go; now: number; overview: OwnerOverview | undefined; onChanged: () => void }) {
  const { data, error, load } = useLoad(readPlans), [at, setAt] = useState<Filter>(sub === "sem-plano" ? "sem-plano" : "todas"), [plan, setPlan] = useState<CommercialPlan | null>(null), [picked, setPicked] = useState(0), [shown, setShown] = useState(20);
  const wanted = Number(/^c-(\d+)$/.exec(sub)?.[1] || 0);
  useEffect(() => { if (wanted) { const timer = window.setTimeout(() => setPicked(wanted), 0); return () => window.clearTimeout(timer); } }, [wanted]);
  const days = (item: Subscription) => subscriptionState(item, now).days, due = data?.subscriptions.filter((item) => { const left = days(item); return left != null && left > 0 && left <= 30; }) || [], late = data?.subscriptions.filter((item) => { const left = days(item); return left != null && left <= 0; }) || [];
  const list = (at === "vencer" ? due : at === "vencidas" ? late : data?.subscriptions || []).slice().sort((left, right) => (days(left) ?? 9e9) - (days(right) ?? 9e9));
  const current = data?.subscriptions.find((item) => item.comunidade_id === picked), loose = data?.unassigned.find((item) => item.id === picked), asked = data?.changes.find((item) => item.comunidade_id === picked);
  const close = () => { setPicked(0); if (wanted) go("planos"); }, use = (overview?.planos || []).slice().sort((left, right) => right.centavos - left.centavos), n = overview?.numeros;
  return <><Head t="Planos e receita" s="Valores, assinaturas e vencimentos."><Btn c="sml" i="plus" onClick={() => setPlan(blank())}>Novo plano</Btn></Head>
    {error && <Note i="alert" c="warn">{error} <button type="button" className={k("link")} onClick={() => void load()}>Tentar de novo</button></Note>}
    {n && <section className={k("okpi o3")} aria-label="Resumo"><div><span>Receita prevista</span><b className={k("num")}>{money(n.receita)}</b><small>por mês</small></div><div><span>Assinaturas ativas</span><b className={k("num")}>{n.assinaturas}</b><small>{plural(n.semPlano, "comunidade sem plano", "comunidades sem plano")}</small></div><div><span>Vencem em 30 dias</span><b className={k("num")}>{due.length}</b><small>{late.length ? plural(late.length, "já venceu", "já venceram") : "Nenhuma vencida"}</small></div></section>}
    {!data ? !error && <Wait label="Carregando planos" rows={6} /> : <>
      {data.changes.length > 0 && <button type="button" className={k("olinha")} onClick={() => go("pedidos", "planos")}><Ic n="swap" s={18} />{plural(data.changes.length, "comunidade pediu para trocar de plano", "comunidades pediram para trocar de plano")}<Ic n="next" s={18} /></button>}
      {use.length > 0 && <section className={k("ocard")} style={{ marginTop: 16 }}><header><div><h2>Receita por plano</h2><p>Valor mensal previsto pelos contratos ativos</p></div></header><Ranks tone="1" items={use.map((item) => ({ id: item.id, name: item.nome, value: item.centavos, show: money(item.centavos), detail: plural(item.n, "assinatura", "assinaturas") }))} /><p className={k("mute sm")} style={{ marginTop: 12 }}>É uma previsão. O Vínkulo não recebe nem confere pagamentos.</p></section>}
      <Block t="Assinaturas"><Chips label="Mostrar" at={at} go={(id) => { setAt(id); setShown(20); }} items={[{ id: "todas", t: "Todas", n: data.subscriptions.length }, { id: "vencer", t: "A vencer", n: due.length }, { id: "vencidas", t: "Vencidas", n: late.length }, { id: "sem-plano", t: "Sem plano", n: data.unassigned.length }]} />
        {at === "sem-plano" ? data.unassigned.length ? <div className={k("list olist")}>{data.unassigned.slice(0, shown).map((item) => <button key={item.id} type="button" className={k("item ln2")} onClick={() => setPicked(item.id)}><b className={k("b g cut")}>{item.nome}</b><span className={k("link")}>Definir plano</span></button>)}</div> : <Empty i="check" t="Todas têm plano" s="Nenhuma comunidade ativa está sem assinatura." />
          : list.length ? <div className={k("list olist")}>{list.slice(0, shown).map((item) => { const tag = subscriptionState(item, now), contract = parsePlan(item.contrato); return <button key={item.comunidade_id} type="button" className={k("item ln2")} onClick={() => setPicked(item.comunidade_id)}><span className={k("g")}><b className={k("b cut")}>{item.comunidade_nome}</b><span className={k("mute sm cut")}>{[contract?.nome || item.plano_nome, contract && formatPlanPrice(contract), item.termina_em && date(item.termina_em)].filter(Boolean).join(" · ")}</span></span><Tag c={tag.c}>{tag.t}</Tag></button>; })}</div> : <Empty i="star" t="Nada neste filtro" s="As assinaturas aparecem aqui quando existirem." />}
        {(at === "sem-plano" ? data.unassigned.length : list.length) > shown && <div style={{ marginTop: 14 }}><Btn c="s w" onClick={() => setShown(shown + 20)}>Mostrar mais</Btn></div>}</Block>
      <Block t="Planos oferecidos" link={<a className={k("link")} href="/planos" target="_blank" rel="noreferrer">Ver página pública</a>}>{data.plans.length ? <div className={k("oplans")}>{data.plans.map((item) => <button key={item.id} type="button" className={k("card", !item.ativo && "ooff")} onClick={() => setPlan(item)}><span className={k("row between")}><b className={k("b")}>{item.nome}</b><Tag c={item.contratavel ? "ok" : item.ativo ? "v" : ""}>{item.contratavel ? "À venda" : item.ativo ? "Ativo" : "Guardado"}</Tag></span><strong>{formatPlanPrice(item)}</strong><span className={k("mute sm")}>{[plural(item.modulos.length, "área", "áreas"), item.limites.usuarios == null ? "pessoas sem limite" : `até ${item.limites.usuarios} pessoas`, item.duracao_dias && `${item.duracao_dias} dias`].filter(Boolean).join(" · ")}</span></button>)}</div> : <Empty i="star" t="Nenhum plano ainda" s="Crie o primeiro para começar a oferecer." />}</Block></>}
    {plan && <Sheet t={plan.versao ? "Editar plano" : "Novo plano"} onClose={() => setPlan(null)} foot={<Btn i="check" disabled={plan.nome.trim().length < 2} run={async () => { await ask("/api/proprietario/planos", { method: "PUT", body: plan, fallback: "Não foi possível salvar o plano." }); return () => { setPlan(null); say({ i: "check", t: "Plano salvo", s: "Quem já assinou continua com o contrato dele." }); onChanged(); void load(); }; }}>Salvar plano</Btn>}><PlanForm plan={plan} onChange={setPlan} /></Sheet>}
    {data && (current || loose) && <SubscriptionSheet key={picked} community={{ id: picked, nome: current?.comunidade_nome || loose?.nome || "" }} current={current} wanted={asked?.plano_id} plans={data.plans} onClose={close} note={asked && <Note i="swap" c="v">Pediram o plano <b>{asked.plano_nome}</b> em {date(asked.em)}.</Note>} onSaved={async () => { close(); say({ i: "check", t: "Assinatura salva", s: current?.comunidade_nome || loose?.nome }); onChanged(); await load(); }} />}
  </>;
}
