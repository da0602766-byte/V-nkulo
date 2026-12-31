"use client";
import { useEffect, useState } from "react";
import type { CommunityModuleKey } from "../../lib/community-modules";
import { navigateDocument } from "../../lib/document-navigation";
import { ask, isAbort } from "../api";
import { Av, face, first, HqL, type Face } from "../face";
import { k } from "../k";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { moment } from "../time";
import AreasSheet from "../signup/Areas";
import { Btn, Ic, Item, Note, Opt, Tag } from "../ui";
import { Failed, Loading, Section } from "./parts";

type Someone = { id: number; nome: string; foto: string; papel: string; titulo: string };
type Project = {
  papel: "RESPONSAVEL" | "SUPORTE"; plano: { id: string; nome: string; preco: string; status: string; terminaEm: string | null } | null; responsavel: Someone | null;
  uso: { id: string; nome: string; usado: number; limite: number | null }[]; planos: { id: string; nome: string; descricao: string; preco: string }[];
  pedido: { planoId: string; nome: string; em: string } | null; passagem: { para: number; nome: string; ate: string } | null; administradores: Someone[];
};
type AreaChoice = { modulos: CommunityModuleKey[]; plano: { nome: string; modulos: CommunityModuleKey[] } };
type Guest = { papel: "CONVIDADO"; convite: { de: string; comunidade: string; ate: string } };
const API = "/api/pilot/assinatura";
const SUB = "Quem assina é responsável pelo projeto: define o plano, os administradores e a continuidade.";
const STATUS: Record<string, string> = { ATIVA: "Ativa", VENCIDA: "Vencida", SUSPENSA: "Suspensa", CANCELADA: "Cancelada", ENCERRADA: "Encerrada", PENDENTE: "Aguardando" };
const day = (value: string) => moment(value).toLocaleDateString("pt-BR", { day: "numeric", month: "long" });
const asFace = (person: Someone): Face => face({ id: person.id, nome: person.nome, foto_perfil: person.foto, titulo_oficial: person.titulo, papel: person.papel });
const send = (body: Record<string, unknown>, fallback: string) => ask(API, { body, fallback });

/** Plano, uso e quem responde pelo projeto. */
export default function Plan() {
  const [data, setData] = useState<Project | Guest | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0), [sheet, setSheet] = useState<"" | "plano" | "passar" | "aceitar">(""), [areas, setAreas] = useState<AreaChoice | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    ask<Project | Guest>(API, { signal: controller.signal, fallback: "A assinatura não abriu agora." }).then((next) => { setData(next); setError(""); }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, [turn]);
  const reload = () => setTurn((value) => value + 1);
  if (!data) return <Section t="Assinatura" s={SUB}>{error ? <Failed error={error} retry={reload} /> : <Loading label="Carregando a assinatura" />}</Section>;
  if (data.papel === "CONVIDADO") return <Section t="Assinatura" s="Alguém quer passar este projeto para você.">
    <div className={k("card")}><Tag c="v">Esperando você</Tag><h2 style={{ margin: "12px 0 4px" }}>{data.convite.comunidade}</h2><p className={k("mute")}>{data.convite.de} escolheu você para responder pelo projeto. O convite vale até {day(data.convite.ate)}.</p>
      <div className={k("row")} style={{ marginTop: 16, gap: 8 }}><Btn c="s" run={async () => { await send({ acao: "RECUSAR" }, "Não foi possível recusar agora."); return () => { say({ i: "x", t: "Convite recusado", s: "Nada mudou no projeto" }); navigateDocument("/painel?view=comunidade"); }; }}>Recusar</Btn><Btn i="check" onClick={() => setSheet("aceitar")}>Ver e aceitar</Btn></div></div>
    {sheet === "aceitar" && <AcceptSheet name={data.convite.comunidade} from={data.convite.de} onClose={() => setSheet("")} />}
  </Section>;

  const { plano, responsavel, uso, pedido, passagem } = data, owner = data.papel === "RESPONSAVEL";
  return <Section t="Assinatura" s={SUB}>
    <div className={k("asp")}><Tag>{plano ? STATUS[plano.status] || plano.status : "Sem contrato"}</Tag><b className={k("d")}>{plano?.nome || "Plano ainda não definido"}</b><span>{plano ? [plano.preco, plano.terminaEm && `${plano.status === "ATIVA" ? "Vai até" : "Terminou em"} ${day(plano.terminaEm)}`].filter(Boolean).join(" · ") : "Fale com a equipe do Vínkulo para combinar"}</span></div>
    {responsavel && <div className={k("row card")} style={{ marginTop: 12, padding: "12px 14px" }}><Av p={asFace(responsavel)} z={44} /><span className={k("g")}><b className={k("b")} style={{ display: "block" }}>{responsavel.nome}</b><HqL p={asFace(responsavel)} x="Responsável pelo projeto" /></span></div>}
    <h3 style={{ margin: "22px 0 10px" }}>Uso do plano</h3>
    <div className={k("vb")}>{uso.map((item) => <div key={item.id}><span className={k("row between sm")}><span>{item.nome}</span><b className={k("num")}>{item.limite === null ? item.usado : `${item.usado} de ${item.limite}`}</b></span>{item.limite !== null && <div className={k("bar")}><i style={{ width: `${Math.min(100, item.usado / Math.max(1, item.limite) * 100)}%`, ...(item.usado >= item.limite ? { background: "var(--bad)" } : {}) }} /></div>}</div>)}</div>
    {uso.every((item) => item.limite === null) && <p className={k("mute sm")} style={{ marginTop: 12 }}>Este contrato não tem limite de uso.</p>}
    {pedido && <div style={{ marginTop: 16 }}><Note c="v" i="clock">Você pediu o plano {pedido.nome} em {day(pedido.em)}. Nada muda até a equipe confirmar.{owner && <div style={{ marginTop: 10 }}><Btn c="s sml" run={async () => { await send({ acao: "CANCELAR_PEDIDO" }, "Não foi possível cancelar o pedido."); return () => { reload(); say({ i: "x", t: "Pedido cancelado" }); }; }}>Cancelar pedido</Btn></div>}</Note></div>}
    {passagem && <div style={{ marginTop: 16 }}><Note c="v" i="people">{passagem.nome} tem até {day(passagem.ate)} para aceitar o projeto. Até lá, tudo continua com você.{owner && <div style={{ marginTop: 10 }}><Btn c="s sml" run={async () => { await send({ acao: "CANCELAR_PASSAGEM" }, "Não foi possível cancelar a passagem."); return () => { reload(); say({ i: "x", t: "Passagem cancelada", s: "O projeto continua com você" }); }; }}>Cancelar passagem</Btn></div>}</Note></div>}
    {owner && <div className={k("list")} style={{ marginTop: 14 }}>
      {!pedido && data.planos.length > 0 && <button type="button" className={k("item ln2")} onClick={() => setSheet("plano")}><span className={k("icn")}><Ic n="swap" s={20} /></span><span className={k("g")}><b className={k("b")}>Pedir mudança de plano</b><span className={k("mute sm")}>A equipe do Vínkulo confirma as condições</span></span><Ic n="next" s={16} c="mute" /></button>}
      {plano?.status === "ATIVA" && <Item i="grid" t="Áreas ligadas" s="O que a comunidade usa, dentro do plano" onClick={() => void ask<AreaChoice>("/api/pilot/montagem", { fallback: "As áreas não abriram agora." }).then(setAreas).catch(sayError)} />}
      {!passagem && <button type="button" className={k("item ln2")} onClick={() => setSheet("passar")}><span className={k("icn")}><Ic n="people" s={20} /></span><span className={k("g")}><b className={k("b")}>Passar o projeto para outra pessoa</b><span className={k("mute sm")}>Exige sua senha e o aceite de quem recebe</span></span><Ic n="next" s={16} c="mute" /></button>}</div>}
    {areas && <AreasSheet start={areas.modulos} plan={areas.plano} onClose={() => setAreas(null)} onSaved={() => { setAreas(null); say({ i: "check", t: "Áreas atualizadas", s: "Abrindo de novo com a mudança" }); window.setTimeout(() => navigateDocument("/painel?view=comunidade&secao=assinatura"), 700); }} />}
    {sheet === "plano" && <PlanSheet project={data} onSent={reload} onClose={() => setSheet("")} />}
    {sheet === "passar" && <PassSheet people={data.administradores} onSent={reload} onClose={() => setSheet("")} />}
  </Section>;
}

function PlanSheet({ project, onSent, onClose }: { project: Project; onSent: () => void; onClose: () => void }) {
  const now = project.plano?.id || "", [picked, setPicked] = useState(now || project.planos[0]?.id || "");
  return <Sheet t="Mudar de plano" onClose={onClose} foot={<Btn disabled={!picked || picked === now} run={async () => { await send({ acao: "PEDIR_PLANO", planoId: picked }, "Não foi possível enviar o pedido."); return () => { onSent(); onClose(); say({ snd: "trava", i: "clock", t: "Pedido enviado", s: "Nada muda até a confirmação" }); }; }}>Enviar pedido</Btn>}>
    <div className={k("stack")} role="radiogroup" aria-label="Planos">{project.planos.map((plan) => <Opt key={plan.id} on={picked === plan.id} go={() => setPicked(plan.id)}><span className={k("g")}><b className={k("b")} style={{ display: "block" }}>{plan.nome}</b><span className={k("mute sm")}>{[plan.preco, plan.descricao].filter(Boolean).join(" · ")}</span></span>{plan.id === now ? <Tag c="v">Atual</Tag> : <span className={k("rd")} />}</Opt>)}</div>
  </Sheet>;
}

const STEPS = ["Você escolhe um administrador e confirma com sua senha", "A pessoa aceita os termos em até 7 dias", "Até o aceite, tudo continua com você"];
const Password = ({ value, onChange }: { value: string; onChange: (value: string) => void }) => <label className={k("field")}><span>Sua senha</span><input type="password" autoComplete="current-password" maxLength={256} value={value} onChange={(event) => onChange(event.target.value)} /></label>;
function PassSheet({ people, onSent, onClose }: { people: Someone[]; onSent: () => void; onClose: () => void }) {
  const [step, setStep] = useState(1), [picked, setPicked] = useState(0), [password, setPassword] = useState(""), person = people.find((item) => item.id === picked);
  return <Sheet t={["Passar o projeto", "Quem vai receber", "Confirme que é você"][step - 1]} step={step} steps={3} stepKey={step} onBack={step > 1 ? () => { setPassword(""); setStep(step - 1); } : undefined} onClose={onClose}
    foot={step === 1 ? <Btn onClick={() => setStep(2)}>Continuar</Btn> : step === 2 ? <Btn disabled={!person} onClick={() => setStep(3)}>Continuar</Btn> : <Btn disabled={!password} run={async () => { await send({ acao: "PASSAR", usuarioId: picked, senha: password }, "Não foi possível enviar o convite."); return () => { onSent(); onClose(); say({ snd: "trava", i: "clock", t: "Convite enviado", s: `${first(person?.nome || "")} tem 7 dias para aceitar` }); }; }}>Enviar convite</Btn>}>
    {step === 1 ? <><p>A nova pessoa passa a responder pelo plano, pelos dados e pela continuidade da comunidade.</p><ol className={k("thread")} style={{ marginTop: 18 }}>{STEPS.map((text, index) => <li key={text} className={index ? undefined : k("now")}><span className={k("dt")} /><b className={k("b")}>{text}</b></li>)}</ol><p className={k("mute sm")}>Você continua administrando a comunidade. As fotos guardadas no seu Google Drive ficam no seu Drive.</p></>
      : step === 2 ? people.length ? <div className={k("stack")} role="radiogroup" aria-label="Administradores">{people.map((item) => <Opt key={item.id} on={picked === item.id} go={() => setPicked(item.id)} label={item.nome}><Av p={asFace(item)} z={42} /><span className={k("g")}><b className={k("b")} style={{ display: "block" }}>{item.nome}</b><HqL p={asFace(item)} x="Administra a comunidade" /></span><span className={k("rd")} /></Opt>)}</div>
        : <Note i="info">Ninguém além de você administra a comunidade. Abra Lideranças e funções, escolha a pessoa e ligue “Também administra a comunidade”.</Note>
        : <div className={k("stack")}><p>{person?.nome} vai receber um aviso para aceitar o projeto.</p><Password value={password} onChange={setPassword} /></div>}
  </Sheet>;
}

function AcceptSheet({ name, from, onClose }: { name: string; from: string; onClose: () => void }) {
  const [agreed, setAgreed] = useState(false), [password, setPassword] = useState("");
  return <Sheet t="Aceitar o projeto" onClose={onClose} foot={<Btn i="check" disabled={!agreed || !password} run={async () => { await send({ acao: "ACEITAR", senha: password, aceite: true }, "Não foi possível aceitar agora."); return () => { say({ snd: "ok", i: "check", t: "O projeto agora é seu", s: name }); window.setTimeout(() => navigateDocument("/painel?view=comunidade&secao=assinatura"), 900); }; }}>Aceitar projeto</Btn>}>
    <div className={k("stack")}><p>Você passa a responder pelo plano, pelos dados e pela continuidade de {name}. {first(from)} continua como administrador.</p>
      <Note i="info">A logo e as capas ficam no Vínkulo. As outras fotos guardadas no Google Drive de {first(from)} continuam lá: depois do aceite, conecte o seu Drive para novos envios.</Note>
      <label className={k("row card")} style={{ alignItems: "flex-start", cursor: "pointer" }}><input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} style={{ width: 22, height: 22, flex: "none" }} /><span>Li e aceito os <a className={k("link")} style={{ display: "inline", minHeight: 0, padding: 0 }} href="/termos" target="_blank" rel="noreferrer">termos de uso</a> e a <a className={k("link")} style={{ display: "inline", minHeight: 0, padding: 0 }} href="/privacidade" target="_blank" rel="noreferrer">política de privacidade</a> como responsável pelo projeto.</span></label>
      <Password value={password} onChange={setPassword} /></div>
  </Sheet>;
}
