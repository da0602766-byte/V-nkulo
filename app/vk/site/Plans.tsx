"use client";
import type { LandingPlan } from "../../lib/platform-plans";
import { k } from "../k";
import { Ic, Tag } from "../ui";
import { Faq, Go, Site, SiteFoot, SiteTop, startHref } from "./parts";

const number = new Intl.NumberFormat("pt-BR");
const LIMITS = { usuarios: "Pessoas com acesso", administradores: "Administradores", cadastros: "Visitantes cadastrados", celulas: "Células", ministerios: "Ministérios" };
/** Nomes internos que quem chega de fora não reconhece. */
const PLAIN: Record<string, string> = { Feed: "Mural da comunidade", Pedidos: "Pedidos de oração e visita", "Redes e unidades": "Mais de uma unidade" };
const STEPS = [["Você se apresenta", "Leva cerca de dois minutos."], ["O Vínkulo analisa", "A resposta chega no seu celular."], ["Você escolhe o plano", "Em um link só seu, com as condições por escrito."], ["Sua igreja entra no ar", "Com a logo, a capa e as cores dela."]];
const FAQS = [
  ["Vou pagar alguma coisa para pedir?", "Não. O pedido não cria cobrança. Você vê o valor e as condições antes de confirmar qualquer plano."],
  ["E se a igreja crescer além do plano?", "Fale com o suporte. As opções e os valores são apresentados antes de qualquer mudança."],
  ["Posso cancelar?", "As condições de duração e encerramento aparecem por escrito na proposta, antes da contratação."],
] as const;

function Plan({ plan, href, invite }: { plan: LandingPlan; href: string; invite: string }) {
  const [price, period] = plan.price.split(" / "), limits = (plan.limits || []).filter((item) => item.value !== 0), areas = plan.areas || plan.items;
  return <article className={k("wpc", plan.featured && "on")}>
    <header><h2>{plan.name}</h2>{plan.featured && <Tag c="v">Destaque</Tag>}</header>
    <p className={k("wpv")}><strong className={k("d")}>{price === "Gratuito" ? "R$ 0" : price}</strong>{period && <span>por {period}</span>}</p>
    {plan.description && plan.description !== plan.name && <p className={k("mute")}>{plan.description}</p>}
    <Go c={plan.featured ? "w" : "w k"} href={href}>{invite}</Go>
    {limits.length > 0 && <ul className={k("wpl")} aria-label={`Limites do plano ${plan.name}`}>{limits.map(({ key, value }) => <li key={key}>{LIMITS[key]}<b className={k("num")}>{value === null ? "a combinar" : `até ${number.format(value)}`}</b></li>)}</ul>}
    {areas.length > 0 && <ul className={k("wpa")} aria-label={`Incluído no plano ${plan.name}`}>{areas.map((item) => <li key={item}><Ic n="check" s={17} />{PLAIN[item] || item}</li>)}</ul>}
  </article>;
}

/** Planos: valor e limites à vista, e o que acontece depois do pedido. */
export default function Plans({ plans, signedIn, panelHref, siteName, logoUrl }: { plans: LandingPlan[]; signedIn: boolean; panelHref: string; siteName: string; logoUrl: string }) {
  const href = startHref({ signedIn, panelHref }), invite = signedIn ? "Abrir meu painel" : "Pedir minha comunidade", free = plans.some((plan) => plan.price === "Gratuito");
  const steps = <section className={k("wps")} aria-labelledby="depois-titulo"><h2 id="depois-titulo">O que acontece depois do pedido</h2><ol>{STEPS.map(([title, text]) => <li key={title}><b>{title}</b><span>{text}</span></li>)}</ol></section>;
  return <Site editorKey="planos-publicos" label="Planos do Vínkulo">
    <SiteTop siteName={siteName} logoUrl={logoUrl} signedIn={signedIn} canEdit={false} at="planos" />
    <div className={k("wbw wpt")}><h1>{!plans.length ? "Vamos conhecer sua igreja" : free ? "Comece sem pagar nada" : "Escolha pelo tamanho da sua igreja"}</h1>
      <p>{plans.length ? "Peça sua comunidade e confirme o plano só depois, com tudo por escrito." : "Os planos estão sendo preparados. Você já pode enviar seu pedido e falar com quem cuida do Vínkulo."}</p>{!plans.length && <Go href={href}>{invite}</Go>}</div>
    <div className={k("wbw wpg", plans.length < 2 && "um")}>{plans.length > 0 && <div className={k("wpp")}>{plans.map((plan) => <Plan key={plan.name} plan={plan} href={href} invite={invite} />)}</div>}{steps}</div>
    <section className={k("wbs wbw wbu")} aria-labelledby="duvidas-titulo"><div className={k("wbh")}><h2 id="duvidas-titulo">Antes de pedir</h2><p>Prefere conversar? <a className={k("link")} href="/contato">Fale com o suporte</a></p></div><Faq items={FAQS} /></section>
    <SiteFoot siteName={siteName} logoUrl={logoUrl} />
  </Site>;
}
