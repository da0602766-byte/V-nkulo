"use client";
import { useEffect, useRef, useState } from "react";
import type { AppIconName } from "../../components/AppIcon";
import { navigateDocument } from "../../lib/document-navigation";
import type { MemberRegistrationFormData } from "../../lib/member-registration";
import { k } from "../k";
import { maskCpf } from "../Login";
import { sayError } from "../say";
import { snd } from "../sound";
import { Btn, Chips, Icn, Note, Opt, Slide, Tag } from "../ui";
import { BackButton, Consent, EmailField, Field, Heading, PasswordField, placeName, ProjectCard, refuse, RULES, SignupFrame, useCep, useStages } from "./parts";

const DAYS = [["DOM", "Domingo", "dom"], ["SEG", "Segunda", "seg"], ["TER", "Terça", "ter"], ["QUA", "Quarta", "qua"], ["QUI", "Quinta", "qui"], ["SEX", "Sexta", "sex"], ["SAB", "Sábado", "sáb"]] as const;
const PERIODS = [["FLEXIVEL", "Flexível"], ["MANHA", "Manhã"], ["TARDE", "Tarde"], ["NOITE", "Noite"]] as const;
type Stage = "voce" | "acesso" | "lugar" | "equipe" | "rev";
const ORDER: Stage[] = ["voce", "acesso", "lugar", "equipe", "rev"];
const HELP: [AppIconName, string, string][] = [["lock", "Quem vê o que eu escrever?", "Só a gestão autorizada da comunidade que enviou este link."], ["cam", "E a minha foto?", "Você coloca depois do primeiro acesso. Ela fica no seu Google Drive ou no aparelho, nunca no Vínkulo."], ["people", "Já tenho conta", "Use o mesmo e-mail, CPF e senha: a comunidade entra na conta que você já tem."]];
const long = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const birth = (value: string) => value ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${value}T12:00:00Z`)) : "";
const maskCep = (value: string) => value.replace(/\D/g, "").slice(0, 8).replace(/(\d{5})(\d)/, "$1-$2");
function left(milliseconds: number) {
  const minutes = Math.ceil(milliseconds / 60000), days = Math.floor(minutes / 1440), hours = Math.floor(minutes % 1440 / 60);
  return days ? `${days} ${days === 1 ? "dia" : "dias"}${hours ? ` e ${hours}h` : ""}` : hours ? `${hours}h${minutes % 60 ? ` e ${minutes % 60} min` : ""}` : `${minutes} min`;
}

/** Cadastro pelo link da comunidade: a pessoa preenche a própria ficha e já cria o acesso. */
export default function Member({ token, registration }: { token: string; registration: MemberRegistrationFormData }) {
  const { communities } = registration, first = communities[0];
  const { stage, turn, go, back } = useStages<Stage>("voce");
  const [data, setData] = useState({ nome: "", nas: "", cep: "", email: "", cpf: "", senha: "", ok: false, com: first?.id || 0, uncao: first?.anointings[0]?.id || "", min: first?.ministries[0]?.id || 0, fun: 0, dias: [] as string[], periodo: "FLEXIVEL", extras: {} as Record<string, string> });
  const [errors, setErrors] = useState<Record<string, string>>({}), [done, setDone] = useState<"" | "pronto" | "confirmar">(""), cep = useCep(data.cep), sending = useRef(false), reloaded = useRef(false);
  const waiting = registration.state === "AGUARDANDO", open = registration.state === "ABERTO", target = Date.parse(waiting ? registration.opensAt : registration.closesAt);
  const [remaining, setRemaining] = useState(Math.max(0, target - registration.serverNow));
  useEffect(() => {
    if (!waiting && !open) return;
    const start = Date.now(), timer = window.setInterval(() => {
      const next = Math.max(0, target - registration.serverNow - (Date.now() - start));
      setRemaining(next);
      if (!next && waiting && !reloaded.current) { reloaded.current = true; window.location.reload(); }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [waiting, open, target, registration.serverNow]);

  const community = communities.find((item) => item.id === data.com), ministry = community?.ministries.find((item) => item.id === data.min), expired = open && remaining <= 0;
  const put = (next: Partial<typeof data>) => { setData((current) => ({ ...current, ...next })); setErrors((current) => ({ ...current, ...Object.fromEntries(Object.keys(next).map((key) => [key, ""])) })); };
  const rule = (key: string) => key === "cep" ? data.cep.replace(/\D/g, "").length !== 8 ? "Informe os 8 números do CEP." : cep.missing ? "Este CEP não existe. Confira os números." : "" : key === "ok" ? data.ok ? "" : "Aceite os termos para continuar." : key === "min" ? ministry ? "" : "Escolha um ministério." : key === "uncao" ? data.uncao ? "" : "Escolha sua unção."
    : key.startsWith("x:") ? data.extras[key.slice(2)]?.trim() ? "" : "Preencha este campo." : RULES[key as "nome"](data[key as "nome"]);
  const required: Record<Stage, string[]> = { voce: ["nome", "nas", "cep"], acesso: ["email", "cpf", "senha", "ok"], lugar: ["uncao", "min"], equipe: (ministry?.extraFields || []).filter((field) => field.required).map((field) => `x:${field.id}`), rev: [] };
  const wrong = (at: Stage) => Object.fromEntries(required[at].map((key) => [key, rule(key)]).filter(([, text]) => text)) as Record<string, string>;
  const check = (at: Stage) => { const found = wrong(at), list = Object.keys(found); if (list.length) { setErrors(found); refuse(list, document.getElementById("etapa")); } return !list.length; };
  const index = ORDER.indexOf(stage), next = () => { if (stage !== "rev" && check(stage)) { snd("toque"); go(ORDER[index + 1]); } };
  const send = async () => {
    if (sending.current || expired) return false;
    const missing = ORDER.find((at) => Object.keys(wrong(at)).length);
    if (missing) { check(missing); go(missing, "sb"); return false; }
    sending.current = true;
    try {
      const body = new FormData();
      Object.entries({ fullName: data.nome.trim(), email: data.email.trim(), cpf: data.cpf, senha: data.senha, cep: data.cep, birthDate: data.nas, communityId: data.com, anointing: data.uncao, ministryId: data.min, functionId: data.fun || "", period: data.periodo, acceptedTerms: data.ok }).forEach(([key, value]) => body.set(key, String(value)));
      data.dias.forEach((day) => body.append("availableDays", day));
      Object.entries(data.extras).forEach(([id, value]) => body.set(`extra:${id}`, value));
      const response = await fetch(`/api/public/cadastro-membro/${token}`, { method: "POST", body }), result = await response.json().catch(() => ({})) as { error?: string; confirmar?: boolean };
      if (!response.ok) throw new Error(result.error || "Não foi possível enviar o cadastro.");
      setData((current) => ({ ...current, senha: "", cpf: "" })); setDone(result.confirmar ? "confirmar" : "pronto"); snd("entrar"); window.scrollTo({ top: 0, behavior: "instant" });
      return true;
    } catch (error) { sayError(error); return false; } finally { sending.current = false; }
  };
  const text = (id: "nome" | "nas" | "cep" | "email" | "cpf", mask = (value: string) => value) => ({ id, value: data[id], error: errors[id], ok: !rule(id), onChange: (event: React.ChangeEvent<HTMLInputElement>) => put({ [id]: mask(event.target.value) }) });
  const card = <ProjectCard p={{ nome: community?.name || registration.title, cidade: null, dono: data.nome, nivel: 0, papel: ministry && index > 1 ? ministry.name : "Quem está chegando", modulos: null }} />;
  const frame = { stage, step: index, total: 5, turn, left: card, caption: "Seu lugar está esperando", about: "Sobre este cadastro", items: HELP, onEnter: next }, leaveTo = <Btn c="s" onClick={() => navigateDocument("/login")}>Voltar para a entrada</Btn>;
  const foot = <>{index > 0 && <BackButton onClick={() => back(ORDER[index - 1])} />}<Btn onClick={next}>Continuar</Btn></>;

  if (!open) return <SignupFrame {...frame} stage="ini" step={-1} foot={leaveTo}><Tag c={waiting ? "v" : "warn"}>{waiting ? "Ainda não abriu" : registration.state === "ENCERRADO" ? "Encerrado" : "Cancelado"}</Tag><div style={{ height: 12 }} />
    <Heading t={registration.title} s={waiting ? `O cadastro abre em ${long.format(new Date(registration.opensAt))}.` : registration.state === "ENCERRADO" ? "O prazo deste cadastro terminou. Peça um link novo à comunidade." : "A comunidade cancelou este cadastro. Peça um link novo a ela."} />
    {waiting && <Note c="v" i="clock">Falta {left(remaining)}. Esta página abre sozinha na hora.</Note>}</SignupFrame>;
  if (done) return <SignupFrame {...frame} stage="ana" step={-1} live="noar" turn="sf" foot={<Btn i="right" onClick={() => navigateDocument("/login")}>Entrar no Vínkulo</Btn>}><Heading t={`Que bom ter você em ${community?.name}`} s={done === "confirmar" ? "Falta só confirmar o seu e-mail para entrar." : "Seu cadastro está pronto. Entre com seu CPF e a senha que você criou."} />
    {done === "confirmar" && <Note c="v" i="send">Enviamos um link para {data.email.trim().toLowerCase()}. Toque nele e depois entre com CPF e senha. Se não achar, olhe a caixa de spam.</Note>}</SignupFrame>;

  const warn = expired && <div style={{ marginBottom: 14 }}><Note c="warn" i="clock">O prazo deste convite terminou. O que você escreveu continua aqui, mas não pode mais ser enviado. Peça um link novo à comunidade.</Note></div>;
  if (stage === "voce") return <SignupFrame {...frame} foot={foot}>{warn}<Heading t={registration.title} s={`Aberto até ${long.format(new Date(registration.closesAt))}${expired ? "" : `. Falta ${left(remaining)}`}.`} />
    <div className={k("stack")} style={{ gap: 14 }}><Field label="Nome completo" autoComplete="name" maxLength={120} placeholder="Nome e sobrenome" {...text("nome")} /><Field label="Data de nascimento" type="date" min="1900-01-01" autoComplete="bday" {...text("nas")} /><Field label="CEP" inputMode="numeric" autoComplete="postal-code" maxLength={9} placeholder="00000-000" hint={cep.place ? placeName(cep.place) : undefined} {...text("cep", maskCep)} error={errors.cep || (cep.missing ? rule("cep") : "")} /></div></SignupFrame>;
  if (stage === "acesso") return <SignupFrame {...frame} foot={foot}>{warn}<Heading t="Crie o seu acesso" s="É com ele que você entra na comunidade." />
    <div className={k("stack")} style={{ gap: 14 }}><EmailField label="E-mail" hint="Enviamos um link para confirmar que é seu." put={(email) => put({ email })} {...text("email")} /><Field label="CPF" inputMode="numeric" autoComplete="off" maxLength={14} placeholder="000.000.000-00" {...text("cpf", maskCpf)} /><PasswordField id="senha" label="Senha" placeholder="Crie uma senha" value={data.senha} error={errors.senha} onChange={(event) => put({ senha: event.target.value })} />
      <div><Consent id="ok" on={data.ok} go={(ok) => put({ ok })} error={errors.ok}>Concordo com os Termos de Uso e a Política de Privacidade.</Consent><div className={k("row")} style={{ gap: 18 }}><a className={k("link")} href="/termos" target="_blank" rel="noopener noreferrer">Termos</a><a className={k("link")} href="/privacidade" target="_blank" rel="noopener noreferrer">Privacidade</a></div></div></div></SignupFrame>;
  if (stage === "lugar") return <SignupFrame {...frame} foot={foot}>{warn}<Heading t="Seu lugar na comunidade" s="A liderança confere e pode ajustar depois." />
    {communities.length > 1 && <><div className={k("lab")} style={{ marginBottom: 8 }}>Comunidade</div><div role="radiogroup" aria-label="Comunidade" style={{ marginBottom: 16 }}>{communities.map((item) => <Opt key={item.id} on={item.id === data.com} go={() => put({ com: item.id, uncao: item.anointings[0]?.id || "", min: item.ministries[0]?.id || 0, fun: 0, extras: {} })}><b className={k("b g")}>{item.name}</b></Opt>)}</div></>}
    <div className={k("lab")} style={{ marginBottom: 8 }}>Unção</div><Chips c="wrapc" label="Unção" at={data.uncao} go={(uncao) => { put({ uncao }); snd("toque"); }} items={(community?.anointings || []).map((item) => ({ id: item.id, t: item.name }))} /><span className={k("er")} role="alert">{errors.uncao}</span>
    <div className={k("lab")} style={{ margin: "18px 0 8px" }}>Ministério</div>{community?.ministries.length ? <div role="radiogroup" aria-label="Ministério">{community.ministries.map((item) => <Opt key={item.id} on={item.id === data.min} go={() => { put({ min: item.id, fun: 0, extras: {} }); snd("toque"); }}><b className={k("b g")}>{item.name}</b></Opt>)}</div> : <p className={k("mute")}>Esta comunidade ainda não abriu nenhum ministério para cadastro.</p>}<span className={k("er")} role="alert">{errors.min}</span></SignupFrame>;
  if (stage === "equipe") return <SignupFrame {...frame} foot={foot}>{warn}<Heading t="Quando você pode servir?" s="Isso ajuda na hora de montar as escalas." />
    <div className={k("week cur")} role="group" aria-label="Dias disponíveis">{DAYS.map(([id, name, letter]) => { const on = data.dias.includes(id); return <button key={id} type="button" className={on ? k("on") : undefined} aria-pressed={on} aria-label={name} onClick={() => { setData((current) => ({ ...current, dias: current.dias.includes(id) ? current.dias.filter((day) => day !== id) : [...current.dias, id] })); snd("toque"); }}>{letter}</button>; })}</div>
    <div className={k("lab")} style={{ margin: "18px 0 8px" }}>Período preferido</div><Chips c="wrapc" label="Período preferido" at={data.periodo} go={(periodo) => { put({ periodo }); snd("toque"); }} items={PERIODS.map(([id, t]) => ({ id, t }))} />
    {ministry && ministry.functions.length > 0 && <><div className={k("lab")} style={{ margin: "18px 0 8px" }}>Função que interessa a você</div><Chips c="wrapc" label="Função que interessa a você" at={String(data.fun)} go={(fun) => { put({ fun: Number(fun) }); snd("toque"); }} items={[{ id: "0", t: "Combinar depois" }, ...ministry.functions.map((item) => ({ id: String(item.id), t: item.name }))]} /></>}
    {ministry && ministry.extraFields.length > 0 && <div className={k("stack")} style={{ gap: 14, marginTop: 18 }}>{ministry.extraFields.map((field) => <Field key={field.id} id={`x:${field.id}`} label={field.required ? field.label : `${field.label} (opcional)`} maxLength={500} value={data.extras[field.id] || ""} error={errors[`x:${field.id}`]} ok={Boolean(data.extras[field.id]?.trim())} onChange={(event) => { put({ extras: { ...data.extras, [field.id]: event.target.value } }); setErrors((current) => ({ ...current, [`x:${field.id}`]: "" })); }} />)}</div>}</SignupFrame>;

  const rows: [AppIconName, string, string, string, Stage][] = [
    ["people", "Você", data.nome.trim(), `${birth(data.nas)} · ${cep.place ? placeName(cep.place) : `CEP ${data.cep}`}`, "voce"], ["lock", "Acesso", data.email.trim(), `CPF final ${data.cpf.slice(-2)} · senha criada`, "acesso"],
    ["sala", "Comunidade", community?.name || "", community?.anointings.find((item) => item.id === data.uncao)?.name || "", "lugar"], ["flag", "Ministério", ministry?.name || "", ministry?.functions.find((item) => item.id === data.fun)?.name || "Função a combinar", "lugar"],
    ["cal", "Disponibilidade", data.dias.length ? DAYS.filter(([id]) => data.dias.includes(id)).map(([, name]) => name).join(", ") : "Dias a combinar", PERIODS.find(([id]) => id === data.periodo)?.[1] || "", "equipe"],
    ...(ministry?.extraFields || []).map((field): [AppIconName, string, string, string, Stage] => ["note", field.label, data.extras[field.id]?.trim() || "Não informado", "", "equipe"]),
  ];
  return <SignupFrame {...frame} foot={<><BackButton onClick={() => back("equipe")} /><div className={k("g")}><Slide disabled={expired} onDone={send}>Deslize para concluir</Slide></div></>}>{warn}<Heading t="Confira antes de criar sua conta" />
    <div className={k("list rvl")}>{rows.map(([icon, title, main, sub, to]) => <div key={title} className={k("item ln2")}><Icn n={icon} s={20} /><span className={k("g")}><span className={k("mute xs")}>{title}</span><b className={k("b")}>{main || "Não informado"}</b>{sub && <span className={k("mute sm")}>{sub}</span>}</span><button type="button" className={k("link")} aria-label={`Alterar ${title.toLowerCase()}`} onClick={() => go(to, "sb")}>Alterar</button></div>)}</div>
    <div style={{ marginTop: 10 }}><Note i="lock">As informações ficam restritas à gestão autorizada da comunidade.</Note></div></SignupFrame>;
}
