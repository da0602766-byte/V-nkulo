"use client";
import { useRef, useState, type ChangeEvent } from "react";
import type { AppIconName } from "../../components/AppIcon";
import type { CommunityCover, CommunityPaletteId } from "../../lib/community-theme";
import { navigateDocument } from "../../lib/document-navigation";
import { PRAYERS, VISITS, type OutsideKind, type Suggestion } from "../../lib/prayer-suggestions";
import { ask } from "../api";
import { k } from "../k";
import { buzz } from "../nav";
import { sayError } from "../say";
import { BackButton, Consent, Field, Heading, maskPhone, placeName, ProjectCard, refuse, RULES, SignupFrame, useCep, useStages } from "../signup/parts";
import { snd } from "../sound";
import { Btn, Chips, Ic, Note, Slide, Tog } from "../ui";

type Stage = "ini" | "texto" | "onde" | "voce" | "fim";
const HELP: [AppIconName, string, string][] = [["lock", "Quem lê o meu pedido?", "Só a equipe de cuidado da comunidade. Ele nunca vai para o mural."], ["people", "Preciso ter conta?", "Não. Você pede daqui mesmo, sem senha e sem cadastro."], ["phone", "Como vão me responder?", "Pelo celular que você informar. Se for só oração, o celular é opcional."]];
const maskCep = (value: string) => value.replace(/\D/g, "").slice(0, 8).replace(/(\d{5})(\d)/, "$1-$2");
const PERIODS = [["QUALQUER", "Qualquer horário"], ["MANHA", "Manhã"], ["TARDE", "Tarde"], ["NOITE", "Noite"]] as const;
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());

function Pray({ item, open }: { item: Suggestion; open?: boolean }) {
  if (!item.pray) return null;
  return <details className={k("more2 pray")} open={open}><summary><Ic n="hands" s={18} />Uma oração para agora</summary><p>{item.pray}</p>{item.verse && <p className={k("mute sm")}>Para ler: {item.verse}</p>}</details>;
}

/** Pedir oração ou visita sem ter conta, pelo link ou QR Code da comunidade. */
export default function AskCare({ token, community, start }: { token: string; community: { nome: string; cidade: string; paleta: CommunityPaletteId; capa?: CommunityCover }; start: OutsideKind | null }) {
  const { stage, turn, go, back } = useStages<Stage>(start ? "texto" : "ini");
  const [kind, setKind] = useState<OutsideKind>(start || "ORACAO"), [data, setData] = useState({ tema: "", texto: "", pastores: false, nome: "", anonimo: false, tel: "", contato: "WHATSAPP", cep: "", rua: "", numero: "", complemento: "", dia: "", periodo: "QUALQUER", ok: false, site: "" });
  const [errors, setErrors] = useState<Record<string, string>>({}), sending = useRef(false), cep = useCep(data.cep), visit = kind === "VISITA";
  const put = (next: Partial<typeof data>) => { setData((current) => ({ ...current, ...next })); setErrors((current) => ({ ...current, ...Object.fromEntries(Object.keys(next).map((key) => [key, ""])) })); };
  const list = visit ? VISITS : PRAYERS, theme = list.find((item) => item.id === data.tema), order: Stage[] = visit ? ["texto", "onde", "voce"] : ["texto", "voce"], index = order.indexOf(stage);
  const street = data.rua || cep.place?.logradouro || "";
  const rule = (key: string) => key === "texto" ? data.texto.trim().length < 10 ? "Conte um pouco mais, do seu jeito." : theme && data.texto.trim() === theme.text.trim() && !/[.!?]$/.test(theme.text.trim()) ? "Complete a frase com o que você está vivendo." : ""
    : key === "cep" ? data.cep.replace(/\D/g, "").length !== 8 ? "Informe os 8 números do CEP." : cep.missing ? "Este CEP não existe. Confira os números." : ""
      : key === "rua" ? street.trim().length > 2 ? "" : "Informe a rua." : key === "numero" ? data.numero.trim() ? "" : "Informe o número."
        : key === "nome" ? data.anonimo || data.nome.trim().length > 1 ? "" : "Escreva o seu nome." : key === "tel" ? !data.tel && !visit ? "" : RULES.tel(data.tel) : data.ok ? "" : "Autorize para enviar.";
  const required: Record<Stage, string[]> = { ini: [], texto: ["texto"], onde: ["cep", "rua", "numero"], voce: ["nome", "tel", "ok"], fim: [] };
  const check = (at: Stage) => { const found = Object.fromEntries(required[at].map((key) => [key, rule(key)]).filter(([, text]) => text)) as Record<string, string>, keys = Object.keys(found); if (keys.length) { setErrors(found); refuse(keys, document.getElementById("etapa")); } return !keys.length; };
  const next = () => { if (index >= 0 && index < order.length - 1 && check(stage)) { snd("toque"); go(order[index + 1]); } };
  const begin = (chosen: OutsideKind) => { if (chosen !== kind) put({ tema: "", texto: list.some((item) => item.text === data.texto) ? "" : data.texto }); setKind(chosen); buzz(8); snd("toque"); go("texto"); };
  const pick = (id: string) => { const chosen = list.find((item) => item.id === id)!, free = !data.texto.trim() || list.some((item) => item.text.trim() === data.texto.trim()); put({ tema: id, ...(free ? { texto: chosen.text } : {}) }); snd("toque"); if (free) document.getElementById("c-texto")?.focus(); };
  const text = (id: "nome" | "tel" | "cep" | "rua" | "numero" | "complemento", mask = (value: string) => value) => ({ id, value: id === "rua" ? street : data[id], error: errors[id], ok: Boolean(id === "rua" ? street : data[id]) && !rule(id), onChange: (event: ChangeEvent<HTMLInputElement>) => put({ [id]: mask(event.target.value) }) });
  const send = async () => {
    if (sending.current) return false;
    const missing = order.find((at) => !check(at));
    if (missing) { if (missing !== stage) go(missing, "sb"); return false; }
    sending.current = true;
    try {
      await ask(`/api/public/pedidos/${token}`, { body: { tipo: kind, tema: data.tema, texto: data.texto.trim(), pastores: data.pastores, nome: data.nome.trim(), anonimo: data.anonimo, telefone: data.tel, contato: data.contato, aceite: data.ok, site: data.site, ...(visit ? { cep: data.cep, rua: street, numero: data.numero, complemento: data.complemento, dia: data.dia, periodo: data.periodo } : {}) }, fallback: "Não foi possível enviar agora. Tente novamente." });
      snd("trava"); go("fim"); return true;
    } catch (error) { sayError(error); return false; } finally { sending.current = false; }
  };
  const card = <ProjectCard p={{ nome: community.nome, cidade: community.cidade || null, dono: data.anonimo ? "" : data.nome, nivel: 0, papel: stage === "ini" ? "Quem precisa de cuidado" : visit ? "Pedido de visita" : "Pedido de oração", modulos: null, paleta: community.paleta, capa: community.capa }} />;
  const frame = { stage, step: index, total: order.length, turn, left: card, caption: "Você não precisa passar por isso só", about: "Sobre este pedido", items: HELP, onEnter: next, home: "/" };
  const foot = <><BackButton onClick={() => back(index > 0 ? order[index - 1] : "ini")} /><Btn onClick={next}>Continuar</Btn></>;

  if (stage === "fim") return <SignupFrame {...frame} step={-1} live="noar" foot={<Btn c="s" onClick={() => navigateDocument("/comunidades")}>Conhecer comunidades</Btn>}>
    <Heading t="Seu pedido chegou" s={visit ? "A equipe vai falar com você para combinar o melhor dia." : data.tel ? "A equipe vai orar por você e pode mandar uma mensagem." : "A equipe vai orar por você."} />
    {theme && <Pray item={theme} open />}<div style={{ marginTop: 14 }}><Note i="lock">Só a equipe de cuidado de {community.nome} lê o que você escreveu.</Note></div></SignupFrame>;
  if (stage === "ini" || index < 0) return <SignupFrame {...frame} step={-1} foot={<p className={k("mute sm")}>Sem cadastro e sem senha.</p>}>
    <Heading t="Como podemos cuidar de você?" s={`Seu pedido vai direto para a equipe de ${community.nome}.`} />
    <div className={k("two askc")}><button type="button" className={k("ct")} onClick={() => begin("ORACAO")}><Ic n="hands" s={30} /><span><b>Oração</b><small>Vamos orar com você</small></span></button><button type="button" className={k("ct alt")} onClick={() => begin("VISITA")}><Ic n="walk" s={30} /><span><b>Visita</b><small>Receba alguém em casa</small></span></button></div>
    <p className={k("mute sm")} style={{ marginTop: 18 }}>Se você corre perigo agora, ligue 190 ou 192. Para conversar a qualquer hora, o CVV atende no 188, de graça.</p></SignupFrame>;
  if (stage === "texto") return <SignupFrame {...frame} foot={foot}>
    <Heading t={visit ? "O que motiva a visita?" : "Pelo que vamos orar?"} s="Toque em um assunto para começar ou escreva do seu jeito." />
    <Chips c="wrapc" label="Sugestões" at={data.tema} go={pick} items={list.map((item) => ({ id: item.id, t: item.t }))} />
    <label className={k("field")} style={{ marginTop: 16 }}><span>{visit ? "Conte para a equipe" : "Seu pedido"}</span><textarea id="c-texto" rows={5} maxLength={2000} aria-invalid={Boolean(errors.texto) || undefined} aria-describedby="er-texto" value={data.texto} onChange={(event) => put({ texto: event.target.value })} placeholder="Escreva com suas palavras" /><span className={k("er")} id="er-texto" role="alert">{errors.texto}</span></label>
    {theme && <Pray item={theme} />}
    <Tog t="Só os pastores leem" s="Sem isso, a equipe de cuidado também lê" on={data.pastores} go={(pastores) => put({ pastores })} /></SignupFrame>;
  if (stage === "onde") return <SignupFrame {...frame} foot={foot}>
    <Heading t="Onde e quando?" s="A equipe confirma com você antes de ir." />
    <div className={k("stack")} style={{ gap: 14 }}><Field label="CEP" inputMode="numeric" autoComplete="postal-code" maxLength={9} placeholder="00000-000" hint={cep.place ? placeName(cep.place) : undefined} {...text("cep", maskCep)} error={errors.cep || (cep.missing ? rule("cep") : "")} />
      <Field label="Rua" autoComplete="address-line1" maxLength={160} {...text("rua")} /><div className={k("duo")}><Field label="Número" inputMode="numeric" maxLength={20} {...text("numero")} /><Field label="Complemento" maxLength={120} placeholder="Se houver" {...text("complemento")} ok={false} /></div>
      <label className={k("field")}><span>Melhor dia <span className={k("mute")}>(se quiser)</span></span><input type="date" min={today()} value={data.dia} onChange={(event) => put({ dia: event.target.value })} /></label>
      <div><div className={k("lab")} style={{ marginBottom: 8 }}>Melhor horário</div><Chips c="wrapc" label="Melhor horário" at={data.periodo} go={(periodo) => { put({ periodo }); snd("toque"); }} items={PERIODS.map(([id, t]) => ({ id, t }))} /></div></div></SignupFrame>;
  return <SignupFrame {...frame} foot={<><BackButton onClick={() => back(order[index - 1])} /><div className={k("g", required.voce.some((key) => rule(key)) && "trv")}><Slide onDone={send}>Deslize para enviar</Slide></div></>}>
    <Heading t="Como falamos com você?" s={visit ? "O celular é para combinar a visita." : "O celular é opcional, só se você quiser uma resposta."} />
    <div className={k("stack")} style={{ gap: 14 }}>{!data.anonimo && <Field label="Seu nome" autoComplete="name" maxLength={120} {...text("nome")} />}
      {!visit && <Tog t="Prefiro não dizer meu nome" on={data.anonimo} go={(anonimo) => put({ anonimo, nome: "" })} />}
      <Field label={visit ? "Celular com DDD" : "Celular com DDD (opcional)"} type="tel" inputMode="tel" autoComplete="tel-national" maxLength={16} placeholder="(00) 00000-0000" {...text("tel", maskPhone)} />
      {data.tel && <Chips c="wrapc" label="Como prefere ser chamado" at={data.contato} go={(contato) => { put({ contato }); snd("toque"); }} items={[{ id: "WHATSAPP", t: "WhatsApp" }, { id: "TELEFONE", t: "Ligação" }]} />}
      <label className={k("vh")} aria-hidden="true">Site<input tabIndex={-1} autoComplete="off" value={data.site} onChange={(event) => put({ site: event.target.value })} /></label>
      <div><Consent id="ok" on={data.ok} go={(ok) => put({ ok })} error={errors.ok}>Autorizo a equipe de cuidado de {community.nome} a ler este pedido e usar meu contato para responder.</Consent><a className={k("link")} href="/privacidade" target="_blank" rel="noopener noreferrer">Ler a Política de Privacidade</a></div></div></SignupFrame>;
}
