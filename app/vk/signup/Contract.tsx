"use client";
import { useState } from "react";
import { HIERARCHY_MODELS, hierarchyModel } from "../../lib/community-hierarchy.mjs";
import { formatPlanPrice, PLAN_RESOURCES, type CommercialPlan, type PlanLimit } from "../../lib/commerce-types";
import { navigateDocument } from "../../lib/document-navigation";
import type { AppIconName } from "../../components/AppIcon";
import { ask } from "../api";
import { HqM, HqPk } from "../face";
import { k } from "../k";
import { maskCpf } from "../Login";
import { accessKeys, useLadder, type Levels } from "../manage/Ladder";
import { buzz } from "../nav";
import { sayError } from "../say";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { Btn, Empty, Ic, Icn, Note, Slide, Tag } from "../ui";
import { AREA_KEYS, AREAS, BackButton, Consent, EmailField, Field, Heading, PasswordField, ProjectCard, refuse, RULES, SignupFrame, Thread, useStages } from "./parts";

type Stage = "plano" | "com" | "hie" | "acesso" | "rev";
const ORDER: Stage[] = ["plano", "com", "hie", "acesso", "rev"], REQUIRED: Record<Stage, string[]> = { plano: ["pl"], com: ["com", "cid"], hie: [], acesso: ["email", "senha", "cpf"], rev: ["ac"] };
const LIMITS: [PlanLimit, string][] = [["usuarios", "Pessoas"], ["administradores", "Administradores"], ["celulas", "Células"], ["ministerios", "Ministérios"], ["cadastros", "Visitantes cadastrados"]];
const MODELS = HIERARCHY_MODELS as unknown as Record<string, { label: string; levels: Levels }>;
const MOST = 510;
const when = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const slug = (name: string) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 55);
const length = (plan: CommercialPlan) => plan.duracao_dias ? `Vale por ${plan.duracao_dias} ${plan.duracao_dias === 1 ? "dia" : "dias"}` : "";
/** O menor plano em que o grupo cabe; os sob medida só quando nenhum outro serve. */
const suited = (plans: CommercialPlan[], people: number) => plans.filter((plan) => people <= (plan.limites.usuarios ?? Infinity)).sort((a, b) => Number(a.personalizado) - Number(b.personalizado) || (a.limites.usuarios ?? Infinity) - (b.limites.usuarios ?? Infinity))[0]?.id || "";

export default function Contract({ token, plans, expiresAt, owner, level }: { token: string; plans: CommercialPlan[]; expiresAt: string; owner: string; level: number | null }) {
  const { stage, turn, go, back } = useStages<Stage>("plano");
  const [data, setData] = useState({ pl: "", com: "", cid: "", email: "", senha: "", cpf: "", h: level || 0, q: 120 }), [errors, setErrors] = useState<Record<string, string>>({});
  // O aceite vale para um plano e uma versão: mudou o plano, precisa aceitar de novo.
  const [accepted, setAccepted] = useState(""), [levels, setLevels] = useState<Levels>({ ...MODELS.equilibrado.levels }), [done, setDone] = useState(false), [terms, setTerms] = useState(false);
  const plan = plans.find((item) => item.id === data.pl), proposal = plan ? `${plan.id} ${plan.versao}` : "", agreed = Boolean(proposal) && accepted === proposal;
  const modules = plan?.modulos || [], { stairs, editor } = useLadder({ levels, onChange: setLevels, modules });
  const put = (next: Partial<typeof data>) => { setData((current) => ({ ...current, ...next })); setErrors((current) => ({ ...current, ...Object.fromEntries(Object.keys(next).map((key) => [key, ""])) })); };
  const rule = (key: string) => key === "pl" ? plan ? "" : "Escolha um plano." : key === "ac" ? agreed ? "" : "Aceite os termos para continuar." : RULES[key as "com"](data[key as "com"]);
  const wrong = (at: Stage) => Object.fromEntries(REQUIRED[at].map((key) => [key, rule(key)]).filter(([, text]) => text)) as Record<string, string>;
  const check = (at: Stage) => { const found = wrong(at), list = Object.keys(found); if (list.length) { setErrors(found); refuse(list, document.getElementById("etapa")); } return !list.length; };
  const index = ORDER.indexOf(stage);
  const next = () => { if (stage !== "rev" && check(stage)) { snd("toque"); go(ORDER[index + 1]); } };
  const choose = (id: string) => { put({ pl: id }); snd("toque"); buzz(8); };
  const send = async () => {
    const missing = ORDER.slice(0, 4).find((at) => Object.keys(wrong(at)).length);
    if (missing) { check(missing); go(missing, "sb"); return false; }
    if (!check("rev") || !plan) return false;
    try {
      await ask(`/api/public/contratacao/${token}`, { body: { comunidadeNome: data.com.trim(), cidade: data.cid.trim(), email: data.email.trim(), cpf: data.cpf, senha: data.senha, planoId: plan.id, versao: plan.versao, hierarquia: levels, nivel: data.h, aceite: true }, fallback: "Não foi possível enviar agora. Tente novamente." });
      setData((current) => ({ ...current, senha: "", cpf: "" })); setDone(true); snd("trava"); window.scrollTo({ top: 0, behavior: "instant" });
      return true;
    } catch (error) { sayError(error); return false; }
  };
  const text = (id: "com" | "cid" | "email" | "cpf") => ({ id, value: data[id], error: errors[id], ok: !RULES[id](data[id]), onChange: (event: React.ChangeEvent<HTMLInputElement>) => put({ [id]: id === "cpf" ? maskCpf(event.target.value) : event.target.value }) });
  const card = <ProjectCard p={{ nome: data.com, cidade: data.cid, dono: owner, nivel: data.h, modulos: modules }} />;

  if (!plans.length) return <SignupFrame stage="plano" left={card} foot={<Btn c="s" onClick={() => navigateDocument("/login")}>Voltar para a entrada</Btn>}><Empty i="card" t="Nenhum plano liberado ainda" s="Fale com quem enviou este link para combinar as condições. O link continua valendo até o prazo." /></SignupFrame>;
  if (done && plan) return <SignupFrame stage="ati" turn="sf" left={card} foot={<Btn c="s" onClick={() => navigateDocument("/login")}>Voltar para a entrada</Btn>}>
    <Tag c="warn">Aguardando ativação</Tag><div style={{ height: 12 }} /><Heading t="Contratação enviada" s="Falta só a confirmação do Vínkulo. Avisamos pelo celular que você informou." />
    <Thread now={2} items={[["Solicitação aprovada", "Você recebeu o link de contratação"], ["Plano escolhido", plan.nome], ["Conferência final", "Condições e pagamento, quando houver"], ["Comunidade no ar", "Você entra com seu CPF e a senha que criou"]]} /></SignupFrame>;

  const frame = { stage, step: index + 2, turn, left: card, onEnter: next }, foot = <>{index > 0 && <BackButton onClick={() => back(ORDER[index - 1])} />}<Btn onClick={next}>Continuar</Btn></>;
  if (stage === "plano") return <SignupFrame {...frame} foot={foot}>
    <Heading t="Qual plano cabe na sua comunidade?" />
    <div className={k("qts")}><div className={k("row between")}><span>Quantas pessoas participam?</span><b className={k("d num")}>{data.q > 500 ? "Mais de 500" : data.q}</b></div>
      <input className={k("vol qtr")} type="range" min={10} max={MOST} step={10} value={data.q} aria-label="Quantas pessoas participam" aria-valuetext={data.q > 500 ? "Mais de 500" : `${data.q} pessoas`} style={{ "--v0": `${(data.q - 10) / (MOST - 10) * 100}%` } as React.CSSProperties}
        onChange={(event) => { const q = Number(event.target.value), best = suited(plans, q); if (best && (best !== suited(plans, data.q) || !plan)) { buzz(8); put({ q, pl: best }); } else put({ q }); }} /></div>
    <div className={k("plz")}>{plans.map((item) => { const on = item.id === data.pl; return <div key={item.id} className={k("plc", on && "on")}><button type="button" id={item === plans[0] ? "c-pl" : undefined} aria-pressed={on} onClick={() => choose(item.id)}><span className={k("g")}><b className={k("d")}>{item.nome}</b>{item.descricao && <span className={k("mute sm")}>{item.descricao}</span>}</span>{suited(plans, data.q) === item.id && <Tag c="v">Indicado</Tag>}<span className={k("rd")} /></button>
      <div className={k("plx")}><div><div className={k("pln")}><div className={k("plp")}><b className={k("b")}>{formatPlanPrice(item)}</b>{length(item) && <span className={k("mute sm")}>{length(item)}</span>}</div>
        <div className={k("pll")}>{LIMITS.map(([key, label]) => <span key={key}><b className={k("num")}>{item.limites[key]?.toLocaleString("pt-BR") ?? "Sem limite"}</b>{label}</span>)}</div>
        <div className={k("plm")}>{AREA_KEYS.filter((key) => item.modulos.includes(key)).map((key) => <span key={key}><Ic n={AREAS[key].i} s={15} />{AREAS[key].t}</span>)}{PLAN_RESOURCES.filter(({ key }) => item.recursos.includes(key)).map(({ key, label }) => <span key={key}><Ic n={key === "feed" ? "home" : key === "requests" ? "hands" : "chart"} s={15} />{key === "feed" ? "Mural" : label}</span>)}</div>
        {item.condicoes && <p className={k("mute sm")} style={{ marginTop: 12, whiteSpace: "pre-line" }}>{item.condicoes}</p>}</div></div></div></div>; })}</div>
    <span className={k("er")} role="alert">{errors.pl}</span><p className={k("mute sm")} style={{ marginTop: 14 }}>Este link é só seu e vale até {when.format(new Date(expiresAt))}.</p></SignupFrame>;
  if (stage === "com") return <SignupFrame {...frame} foot={foot}>
    <Heading t="Como a sua comunidade se chama?" s="Você pode mudar depois, com registro no histórico." />
    <div className={k("stack")} style={{ gap: 14 }}><Field label="Nome da comunidade" maxLength={120} autoComplete="organization" placeholder="Ex.: Raízes do Sul" {...text("com")} /><Field label="Cidade" maxLength={120} autoComplete="address-level2" placeholder="Ex.: Campinas" {...text("cid")} />
      {level === null && <div><div className={k("lab")} style={{ marginBottom: 8 }}>Sua hierarquia na comunidade</div><HqPk value={data.h} label="Sua hierarquia na comunidade" onPick={(h) => { put({ h }); buzz(8); snd("toque"); }} /></div>}</div>
    <p className={k("mute sm row")} style={{ gap: 6, marginTop: 6 }}><Ic n="link" s={16} /><span className={k("cut")}>{slug(data.com) ? `vinkulo.tech/comunidades/${slug(data.com)}` : "O endereço aparece aqui"}</span></p></SignupFrame>;
  if (stage === "hie") return <SignupFrame {...frame} left={stairs} caption="Toque em um degrau para ajustar" foot={foot}>
    <Heading t="Quem pode fazer o quê?" s="Escolha um ponto de partida e ajuste cada nível. Quem está acima também pode o que está abaixo." />{editor}</SignupFrame>;
  if (stage === "acesso") return <SignupFrame {...frame} foot={foot}>
    <Heading t="Crie o seu acesso" s="Já tem conta no Vínkulo? Use o mesmo e-mail, CPF e senha." />
    <div className={k("stack")} style={{ gap: 14 }}><EmailField label="E-mail" hint="Você confirma por um link quando a comunidade for ativada." put={(email) => put({ email })} {...text("email")} />
      <PasswordField id="senha" label="Senha" placeholder="Crie uma senha" value={data.senha} error={errors.senha} onChange={(event) => put({ senha: event.target.value })} />
      <Field label="Repita o CPF" inputMode="numeric" autoComplete="off" maxLength={14} placeholder="000.000.000-00" hint="Precisa ser o mesmo da solicitação." {...text("cpf")} /></div></SignupFrame>;

  const model = hierarchyModel(levels) as string, keys = accessKeys(modules);
  const rows: [AppIconName, string, string, React.ReactNode, Stage | ""][] = [
    ["people", "Responsável", owner, data.cpf ? `CPF final ${data.cpf.slice(-2)}` : "", ""], ["card", "Plano", plan?.nome || "", plan ? [formatPlanPrice(plan), length(plan)].filter(Boolean).join(" · ") : "", "plano"], ["sala", "Comunidade", data.com.trim(), data.cid.trim(), "com"],
    ["degraus", "Hierarquia", MODELS[model] ? `Modelo ${MODELS[model].label}` : "Ajustada por você", <span key="h" className={k("hqst")} style={{ marginTop: 4 }}>{[0, 1, 2, 3, 4, 5].map((value) => <span key={value} className={k("hqmn")}><HqM h={value} z={20} /><b className={k("num")}>{keys.filter((key) => levels[key] <= value).length}</b></span>)}</span>, "hie"], ["lock", "Acesso", data.email.trim(), data.senha ? "Senha criada" : "", "acesso"],
  ];
  return <SignupFrame {...frame} foot={<><BackButton onClick={() => back("acesso")} /><div className={k("g", !agreed && "trv")}><Slide onDone={send}>Deslize para contratar</Slide></div></>}>
    <Heading t="Confira antes de contratar" />
    <div className={k("list rvl")}>{rows.map(([icon, title, main, sub, to]) => <div key={title} className={k("item ln2")}><Icn n={icon} s={20} /><span className={k("g")}><span className={k("mute xs")}>{title}</span><b className={k("b cut")}>{main || "Não informado"}</b><span className={k("mute sm")}>{sub}</span></span>{to && <button type="button" className={k("link")} aria-label={`Alterar ${title.toLowerCase()}`} onClick={() => go(to, "sb")}>Alterar</button>}</div>)}</div>
    <div style={{ marginTop: 10 }}><Consent id="ac" on={agreed} go={(on) => { setAccepted(on ? proposal : ""); setErrors((current) => ({ ...current, ac: "" })); }} error={errors.ac}>Li as condições do plano e aceito os Termos de Uso e a Política de Privacidade.</Consent>
      <button type="button" className={k("link")} onClick={() => setTerms(true)}>Ler as condições e os termos</button></div>
    <div style={{ marginTop: 6 }}><Note i="card">Nada é cobrado agora. As condições de pagamento são confirmadas antes da ativação.</Note></div>
    {terms && plan && <Sheet t={`Plano ${plan.nome}`} onClose={() => setTerms(false)}><p style={{ whiteSpace: "pre-line" }}>{plan.condicoes || "Este plano não tem condições além do preço, dos limites e das áreas que você viu na escolha."}</p>
      <p className={k("mute sm")} style={{ marginTop: 10 }}>{[formatPlanPrice(plan), length(plan)].filter(Boolean).join(" · ")}</p>
      <div className={k("row")} style={{ gap: 18, marginTop: 8 }}><a className={k("link")} href="/termos" target="_blank" rel="noopener noreferrer">Termos de Uso</a><a className={k("link")} href="/privacidade" target="_blank" rel="noopener noreferrer">Política de Privacidade</a></div></Sheet>}</SignupFrame>;
}

/** O link expirou, foi usado ou trocado. Não conta qual foi o motivo. */
export function NoContract() {
  return <SignupFrame stage="plano" left={<ProjectCard p={{ nome: "", cidade: "", dono: "", nivel: 0, modulos: [] }} />} foot={<Btn c="s" onClick={() => navigateDocument("/login")}>Voltar para a entrada</Btn>}>
    <Heading t="Este link não está disponível" s="Ele pode ter vencido, sido trocado por outro ou já ter sido usado. Peça um novo link à equipe que entrou em contato." />
    <button type="button" className={k("link")} onClick={() => window.dispatchEvent(new Event("vinkulo:open-help"))}><Ic n="info" s={17} />Falar com a equipe</button></SignupFrame>;
}
