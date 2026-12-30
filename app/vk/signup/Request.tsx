"use client";
import { useState } from "react";
import { navigateDocument } from "../../lib/document-navigation";
import { ask } from "../api";
import { HqPk } from "../face";
import { k } from "../k";
import { maskCpf } from "../Login";
import { buzz } from "../nav";
import { sayError } from "../say";
import { snd } from "../sound";
import { Btn, Note, Slide, Tag } from "../ui";
import { BackButton, Consent, Field, Heading, maskPhone, ProjectCard, refuse, RULES, SignupFrame, Thread, useStages } from "./parts";

type Stage = "ini" | "voce" | "ident";
const leaveTo = () => navigateDocument("/login");
const clock = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

/** Primeira parte do cadastro do assinante: quem responde pelo projeto. Nenhuma conta nasce aqui. */
export default function Request() {
  const { stage, turn, go, back } = useStages<Stage>("ini");
  const [data, setData] = useState({ nome: "", tel: "", nas: "", cpf: "", h: 0, ok: false }), [errors, setErrors] = useState<Record<string, string>>({}), [sent, setSent] = useState<{ protocolo: string; hora: string } | null>(null);
  const put = (next: Partial<typeof data>) => { setData((current) => ({ ...current, ...next })); setErrors((current) => ({ ...current, ...Object.fromEntries(Object.keys(next).map((key) => [key, ""])) })); };
  const wrong = (keys: string[]) => Object.fromEntries(keys.map((key) => [key, key === "ok" ? data.ok ? "" : "Autorize o uso dos dados para a análise." : RULES[key as "nome"](data[key as "nome"])]).filter(([, text]) => text)) as Record<string, string>;
  const check = (keys: string[]) => { const found = wrong(keys), list = Object.keys(found); if (list.length) { setErrors(found); refuse(list, document.getElementById("etapa")); } return !list.length; };
  const next = () => { if (stage === "ini") { snd("toque"); go("voce"); } else if (stage === "voce" && check(["nome", "tel"])) { snd("toque"); go("ident"); } };
  const send = async () => {
    if (!check(["nome", "tel"])) { go("voce", "sb"); return false; }
    if (!check(["nas", "cpf", "ok"])) return false;
    try {
      const result = await ask<{ protocolo: string }>("/api/public/log1", { body: { nome: data.nome.trim(), telefone: data.tel, nascimento: data.nas, cpf: data.cpf, nivel: data.h, aceite: true }, fallback: "Não foi possível enviar agora. Tente novamente." });
      setSent({ protocolo: result.protocolo, hora: clock.format(new Date()) }); setData((current) => ({ ...current, cpf: "", nas: "" })); snd("trava"); window.scrollTo({ top: 0, behavior: "instant" });
      return true;
    } catch (error) { sayError(error); return false; }
  };
  const text = (id: "nome" | "tel" | "nas" | "cpf", mask = (value: string) => value) => ({ id, value: data[id], error: errors[id], ok: !RULES[id](data[id]), onChange: (event: React.ChangeEvent<HTMLInputElement>) => put({ [id]: mask(event.target.value) }) });
  const card = <ProjectCard p={{ nome: "", cidade: "", dono: data.nome, nivel: data.h, modulos: [] }} />;

  if (sent) return <SignupFrame stage="ana" turn="sf" left={card} foot={<Btn c="s" onClick={leaveTo}>Voltar para a entrada</Btn>}>
    <Tag c="warn">Em análise</Tag><div style={{ height: 12 }} />
    <Heading t="Recebemos sua solicitação" s={<>Protocolo <b className={k("num")}>{sent.protocolo.match(/.{1,4}/g)?.join(" ")}</b>. A resposta chega no celular terminado em {data.tel.slice(-4)}.</>} />
    <Thread now={1} items={[["Solicitação enviada", `Hoje, ${sent.hora.replace(":", "h")}`], ["Análise do Vínkulo", "Conferimos quem responde pelo projeto"], ["Plano e acesso", "Você recebe um link só seu"], ["Ativação", "Sua comunidade entra no ar"]]} />
    <div style={{ marginTop: 6 }}><Note i="shield">Nenhuma conta foi criada e nada foi cobrado. Se já havia uma solicitação sua em andamento, ela continua valendo.</Note></div></SignupFrame>;
  if (stage === "ini") return <SignupFrame stage={stage} turn={turn} left={card} onEnter={next} foot={<><BackButton label="Voltar para a entrada" onClick={leaveTo} /><Btn i="right" onClick={next}>Começar</Btn></>}>
    <Heading t="Comece o projeto da sua comunidade" s="Quem assina é dono do projeto: escolhe o plano, define a liderança e responde pelos dados." />
    <Thread now={0} items={[["Você se apresenta", "Leva dois minutos"], ["O Vínkulo analisa", "A resposta chega no seu celular"], ["Você escolhe o plano e cria o acesso", "Sem cobrança nesta etapa"], ["A comunidade entra no ar", "E você monta do seu jeito"]]} /></SignupFrame>;
  if (stage === "voce") return <SignupFrame stage={stage} step={0} turn={turn} left={card} onEnter={next} foot={<><BackButton onClick={() => back("ini")} /><Btn onClick={next}>Continuar</Btn></>}>
    <Heading t="Quem vai responder pelo projeto?" s="Essa pessoa assina o plano e pode convidar outros administradores depois." />
    <div className={k("stack")} style={{ gap: 14 }}><Field label="Nome completo" autoComplete="name" maxLength={120} placeholder="Nome e sobrenome" {...text("nome")} />
      <Field label="Celular com DDD" inputMode="tel" type="tel" autoComplete="tel-national" maxLength={16} placeholder="(00) 00000-0000" hint="É por ele que você recebe a resposta." {...text("tel", maskPhone)} />
      <div><div className={k("lab")} style={{ marginBottom: 8 }}>Sua hierarquia na comunidade</div><HqPk value={data.h} label="Sua hierarquia na comunidade" onPick={(h) => { put({ h }); buzz(8); snd("toque"); }} /></div></div></SignupFrame>;
  return <SignupFrame stage={stage} step={1} turn={turn} left={card} foot={<><BackButton onClick={() => back("voce")} /><div className={k("g", Object.keys(wrong(["nas", "cpf", "ok"])).length > 0 && "trv")}><Slide onDone={send}>Deslize para enviar</Slide></div></>}>
    <Heading t="Confirme que é você" s="O CPF identifica o responsável. A comunidade nunca vê esse número." />
    <div className={k("stack")} style={{ gap: 14 }}><Field label="Data de nascimento" type="date" min="1900-01-01" autoComplete="bday" {...text("nas")} />
      <Field label="CPF" inputMode="numeric" autoComplete="off" maxLength={14} placeholder="000.000.000-00" {...text("cpf", maskCpf)} />
      <div><Consent id="ok" on={data.ok} go={(ok) => put({ ok })} error={errors.ok}>Autorizo o uso dos meus dados para analisar esta solicitação, conforme a Política de Privacidade.</Consent><a className={k("link")} href="/privacidade" target="_blank" rel="noopener noreferrer">Ler a Política de Privacidade</a></div></div></SignupFrame>;
}
