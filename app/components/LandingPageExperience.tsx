"use client";

import { useEffect, useRef } from "react";
import type { LandingPlan } from "../lib/platform-plans";
import Lights from "../vk/central/Lights";
import { k } from "../vk/k";
import { Faq, Go, Site, SiteFoot, SiteTop, startHref } from "../vk/site/parts";
import Story from "../vk/site/Story";
import { Ic, Icn } from "../vk/ui";
import type { AppIconName } from "./AppIcon";
import StableLink from "./StableLink";

type Props = { signedIn: boolean; panelHref: string; canEdit: boolean; plans: LandingPlan[]; siteName?: string; logoUrl?: string };

const AREAS: [AppIconName, string, string][] = [
  ["sprout", "Visitantes", "Quem chegou, quem cuida e qual é o próximo passo."],
  ["people", "Células", "Encontros, presença, relatórios e pedidos de entrada."],
  ["flag", "Ministérios e escalas", "Cada um confirma pelo celular. Você vê quem falta."],
  ["hands", "Pedidos", "Oração e visita chegam a quem pode responder."],
  ["cal", "Agenda e eventos", "O que vem aí, com confirmação de presença."],
  ["chat", "Mensagens", "As conversas da igreja, separadas das pessoais."],
  ["clock", "Fio do dia", "O que já foi, o que está acontecendo e o que falta."],
  ["car", "Estacionamento", "Vagas e veículos organizados em dia de culto."],
];
const ROLES: [string, string][] = [
  ["Para o pastor", "Abre o celular e sabe como a igreja está, quem chegou e quem está cuidando de quem."],
  ["Para quem lidera", "Monta a escala, registra o encontro e acompanha sua equipe sem planilha."],
  ["Para cada membro", "Vê a agenda, pede oração, confirma a escala e encontra seu lugar."],
];
const FAQS = [
  ["Preciso instalar algum aplicativo?", "Não. O Vínkulo abre no navegador do celular ou do computador."],
  ["Outra igreja consegue ver os nossos dados?", "Não. Cada comunidade é um espaço separado. Membros, células, pedidos e conversas ficam só com a sua igreja."],
  ["E dentro da igreja, todos veem tudo?", "Não. O que aparece depende do vínculo e das permissões que a liderança define para cada pessoa."],
  ["Posso usar a cara da minha igreja?", "Sim. Você coloca a logo, a capa e as cores da comunidade."],
  ["Quanto tempo leva para começar?", "O pedido leva cerca de dois minutos. Depois da análise, você recebe no celular um link só seu para escolher o plano e criar o acesso."],
] as const;

/** Página inicial: uma promessa, a prova dela e um caminho para começar. */
export default function LandingPageExperience({ signedIn, panelHref, canEdit, plans, siteName = "Vínkulo", logoUrl = "" }: Props) {
  const start = startHref({ signedIn, panelHref }), invite = signedIn ? "Abrir meu painel" : "Começar com minha igreja", free = plans.find((plan) => plan.price === "Gratuito");
  useEffect(() => {
    // A página pode terminar de chegar depois que o navegador procurou a parte pedida no endereço.
    const frame = requestAnimationFrame(() => { const part = window.location.hash.slice(1); if (["recursos", "fio-do-dia", "como-funciona", "planos", "duvidas"].includes(part)) document.getElementById(part)?.scrollIntoView({ block: "start", behavior: "instant" }); });
    return () => cancelAnimationFrame(frame);
  }, []);
  const opening = useRef<HTMLElement>(null);
  useEffect(() => {
    // O aviso de instalar o aplicativo só aparece depois da abertura, para não cobrir o botão de começar.
    const root = document.documentElement, watcher = new IntersectionObserver(([entry]) => { root.toggleAttribute("data-abertura-vista", !entry.isIntersecting); }, { threshold: .15 });
    if (opening.current) watcher.observe(opening.current);
    return () => { watcher.disconnect(); root.removeAttribute("data-abertura-vista"); };
  }, []);
  return <Site editorKey="landing-page" label="VÍNKULO: gestão para igrejas e comunidades">
    <SiteTop siteName={siteName} logoUrl={logoUrl} signedIn={signedIn} canEdit={canEdit} at="inicio" />
    <section ref={opening} className={k("wbi")}>
      <picture><source media="(max-width:700px)" srcSet="/site/inicio-celular.webp" /><img src="/capas/19.webp" alt="" fetchPriority="high" decoding="async" /></picture><Lights />
      <div className={k("wbw")}><h1>Ninguém passa despercebido na sua igreja</h1>
        <p>Visitantes, células, escalas e pedidos em um só lugar, para a liderança cuidar de cada pessoa pelo nome.</p>
        <div className={k("wba")}><Go href={start}>{invite}</Go><a className={k("btn wbg")} href="#fio-do-dia"><span className={k("lbl")}>Ver como funciona</span></a></div>
        {free && !signedIn && <small>Tem plano gratuito. Nada é cobrado no pedido.</small>}</div>
    </section>
    <Story />
    <section className={k("wbs wbw")} id="recursos" aria-labelledby="recursos-titulo">
      <div className={k("wbh")}><h2 id="recursos-titulo">A semana inteira da igreja, no mesmo lugar</h2></div>
      <ul className={k("wbe")}>{AREAS.map(([icon, name, text]) => <li key={name}><Icn n={icon} s={20} /><span><b>{name}</b><small>{text}</small></span></li>)}</ul>
    </section>
    <section className={k("wbj")} aria-labelledby="papeis-titulo"><picture><source media="(max-width:700px)" srcSet="/capas/18-p.webp" /><img src="/capas/18.webp" alt="" loading="lazy" decoding="async" /></picture>
      <div className={k("wbw")}><h2 id="papeis-titulo">Cada pessoa vê o que precisa</h2><dl>{ROLES.map(([who, text]) => <div key={who}><dt>{who}</dt><dd>{text}</dd></div>)}</dl></div></section>
    {plans.length > 0 && <section className={k("wbs wbw")} id="planos" data-editor-key="landing-governanca" aria-labelledby="planos-titulo">
      <div className={k("wbh")}><h2 id="planos-titulo">{free ? "Comece sem pagar nada" : "Um plano para o tamanho da sua igreja"}</h2><p>Você confirma o plano e as condições só depois da análise do pedido.</p></div>
      <div className={k("wbz")}>{plans.map((plan) => <StableLink key={plan.name} href="/planos"><span className={k("g")}><b>{plan.name}</b>{plan.description && plan.description !== plan.name && <small>{plan.description}</small>}</span><strong className={k("d")}>{plan.price === "Gratuito" ? "R$ 0" : plan.price}</strong><Ic n="right" s={18} /></StableLink>)}</div>
      {canEdit && <p className={k("mute sm")}>Só você vê este aviso. <StableLink className={k("link")} href="/proprietario?tab=plans">Configurar planos</StableLink></p>}
    </section>}
    <section className={k("wbs wbw wbu")} id="duvidas" aria-labelledby="duvidas-titulo"><div className={k("wbh")}><h2 id="duvidas-titulo">Perguntas frequentes</h2><p>Ficou outra dúvida? <StableLink className={k("link")} href="/contato">Fale com o suporte</StableLink></p></div><Faq items={FAQS} /></section>
    <section className={k("wby wbw")} id="como-funciona">
      <div><h2>Traga sua igreja</h2><p>Você se apresenta em dois minutos e acompanha a resposta pelo celular.</p><Go href={start}>{invite}</Go></div>
      <div><h2>Já participa de uma?</h2><p>Encontre sua comunidade pelo nome ou pela cidade e peça para entrar.</p><Go c="s" href="/comunidades">Encontrar minha igreja</Go></div>
    </section>
    <SiteFoot siteName={siteName} logoUrl={logoUrl} />
  </Site>;
}
