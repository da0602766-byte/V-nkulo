"use client";
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import StableLink from "../../components/StableLink";
import VinkuloMark from "../../components/VinkuloMark";
import { navigateDocument } from "../../lib/document-navigation";
import { motionAllowed } from "../../lib/internal-motion";
import { ask } from "../api";
import { HqM, LEVELS } from "../face";
import { k } from "../k";
import { maskCpf, PeopleV } from "../Login";
import { buzz } from "../nav";
import { Consent, EmailField, Field, PasswordField, refuse, RULES } from "../signup/parts";
import { snd } from "../sound";
import Toasts from "../Toasts";
import { Ic, Note } from "../ui";
import { WELCOME } from "../welcome";
import { ThemeButton } from "./Open";
import "../vk.css";

const openHelp = () => window.dispatchEvent(new Event("vinkulo:open-help"));
/** Moldura das telas de acesso: a mesma da entrada, com o V feito de pessoas. */
function Gate({ children, a = false, b = false, leaving = false }: { children: ReactNode; a?: boolean; b?: boolean; leaving?: boolean }) {
  const [ready, setReady] = useState(false);
  useEffect(() => { let second = 0; const first = requestAnimationFrame(() => { second = requestAnimationFrame(() => setReady(true)); }); return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); }; }, []);
  return <main className="vk" data-motion-experience="premium"><div className={k("lgw gate", ready && "pronto", leaving && "foi")} data-a={a ? 1 : 0} data-b={b ? 1 : 0}>
    <section className={k("lga")}><PeopleV /><p className={k("lgs")}>Conecta. Edifica. Transforma.</p></section>
    <section className={k("lgf")}><div className={k("lgh")}><StableLink className={k("row")} href="/login" aria-label="Vínkulo: voltar para a entrada" style={{ gap: 9, minHeight: 44 }}><VinkuloMark size={32} /><b className={k("d")} style={{ fontSize: 20 }}>Vínkulo</b></StableLink><span className={k("row")} style={{ gap: 2 }}><button type="button" className={k("ib")} aria-label="Ajuda" onClick={openHelp}><Ic n="info" s={21} /></button><ThemeButton /></span></div>
      <div className={k("lgb")}>{children}</div>
      <footer className={k("xs mute")}><a href="/termos">Termos de uso</a> · <a href="/privacidade">Privacidade</a></footer></section></div><Toasts /></main>;
}
const Title = ({ t, s }: { t: ReactNode; s?: ReactNode }) => <><h1>{t}</h1>{s && <p className={k("mute")} style={{ margin: "6px 0 18px" }}>{s}</p>}</>;
const Back = () => <div className={k("row")} style={{ marginTop: 4 }}><a className={k("link")} href="/login"><Ic n="back" s={17} />Voltar para entrar</a></div>;
const GoIn = ({ children = "Entrar", to = "/login" }: { children?: ReactNode; to?: string }) => <button type="button" className={k("btn w")} style={{ marginTop: 18 }} onClick={() => navigateDocument(to)}><span className={k("lbl")}>{children}</span></button>;
function Submit({ children, state }: { children: ReactNode; state: string }) {
  return <button type="submit" className={k("btn w", state)} aria-busy={state === "load" || undefined}><span className={k("lbl")}>{children}</span><span className={k("st sp")}><i /></span><span className={k("st ck")}><Ic n="check" s={24} /></span></button>;
}

type Values = Record<string, string>;
type Rules = Record<string, (value: string, all: Values) => string>;
/** Estado comum: aviso por campo, um envio por vez e o que veio do servidor. */
function useGate<T>(start: Values, rules: Rules, send: (values: Values) => Promise<T>, after: (result: T) => void) {
  const [values, setValues] = useState(start), [errors, setErrors] = useState<Values>({}), [message, setMessage] = useState(""), [state, setState] = useState<"" | "load" | "done">("");
  const busy = useRef(false);
  const put = (id: string, value: string) => { setValues((current) => ({ ...current, [id]: value })); setErrors((current) => ({ ...current, [id]: "" })); setMessage(""); };
  const field = (id: string, mask = (value: string) => value) => ({ id, name: id, value: values[id], error: errors[id], ok: Boolean(rules[id]) && !rules[id](values[id], values), onChange: (event: ChangeEvent<HTMLInputElement>) => put(id, mask(event.target.value)) });
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy.current) return;
    // Gerenciadores de senha às vezes preenchem sem avisar a tela.
    const form = event.currentTarget, typed = Object.fromEntries([...new FormData(form)].map(([id, value]) => [id, String(value)])), all = { ...values, ...typed };
    const found = Object.fromEntries(Object.entries(rules).map(([id, rule]) => [id, rule(all[id] || "", all)]).filter(([, text]) => text)) as Values, wrong = Object.keys(found);
    if (wrong.length) { setValues(all); setErrors(found); refuse(wrong, form); return; }
    busy.current = true; setState("load"); setMessage("");
    try { const result = await send(all); setState("done"); snd("ok"); buzz([8, 40, 14]); window.setTimeout(() => after(result), motionAllowed() ? 430 : 0); }
    catch (error) { busy.current = false; setState(""); setMessage((error as Error).message); snd("erro"); buzz([20, 40, 20]); }
  };
  return { values, field, put, errors, message, state, submit };
}
const same = (id: string) => (value: string, all: Values) => value && value === all[id] ? "" : "As duas senhas precisam ser iguais.";
const filled = (text: string) => (value: string) => value ? "" : text;

/** Para quem já tinha conta por e-mail: o CPF passa a ser a chave de entrada. */
export function BindCpf() {
  const [done, setDone] = useState("");
  const gate = useGate({ email: "", senha: "", cpf: "" }, { email: RULES.email, senha: filled("Digite a senha que você já usava."), cpf: RULES.cpf },
    ({ email, senha, cpf }) => ask<{ message?: string }>("/api/auth/vincular-cpf", { body: { email: email.trim(), senha, cpf }, fallback: "Não foi possível vincular agora. Tente novamente." }), (result) => setDone(result.message || "CPF vinculado."));
  if (done) return <Gate a b><Title t="Seu CPF está vinculado" /><Note c="v" i="check">{done}</Note><GoIn>Entrar com CPF</GoIn></Gate>;
  return <Gate a={!RULES.email(gate.values.email)} b={!RULES.cpf(gate.values.cpf)}><form method="post" action="/api/auth/vincular-cpf" noValidate onSubmit={gate.submit}><Title t="Seu acesso, agora pelo CPF" s="Confirme o e-mail e a senha que você já usava. Suas comunidades, permissões e dados continuam como estão." />
    <div className={k("stack")} style={{ gap: 12 }}><Field label="E-mail da conta" type="email" inputMode="email" autoComplete="email" maxLength={180} placeholder="voce@exemplo.com" {...gate.field("email")} />
      <PasswordField label="Senha atual" rules={false} autoComplete="current-password" placeholder="Digite sua senha" {...gate.field("senha")} /><Field label="CPF" inputMode="numeric" autoComplete="off" maxLength={14} placeholder="000.000.000-00" {...gate.field("cpf", maskCpf)} /></div>
    <p className={k("lgm")} role="alert">{gate.message}</p><Submit state={gate.state}>Vincular CPF</Submit><Back />
    <p className={k("mute sm")} style={{ marginTop: 6 }}>Se você entrava só pelo Google e não tem senha, peça à liderança um link para criar uma.</p></form></Gate>;
}

export function FirstAccess({ token, login }: { token: string; login: string }) {
  const [leaving, setLeaving] = useState(false);
  const gate = useGate({ email: login, temporaria: "", nova: "", repetida: "" }, { email: RULES.email, temporaria: filled("Digite a senha temporária que você recebeu."), nova: (value, all) => RULES.senha(value) || (value === all.temporaria ? "Escolha uma senha diferente da temporária." : ""), repetida: same("nova") },
    ({ email, temporaria, nova, repetida }) => ask<{ redirect?: string }>("/api/auth/primeiro-acesso", { body: { token, email: email.trim(), temporaryPassword: temporaria, password: nova, confirmPassword: repetida }, fallback: "Não foi possível concluir o primeiro acesso." }),
    (result) => { try { sessionStorage.setItem(WELCOME, "1"); } catch { /* sem armazenamento, só não há a saudação */ } snd("entrar"); setLeaving(true); window.setTimeout(() => navigateDocument(result.redirect || "/painel"), motionAllowed() ? 620 : 0); });
  if (!token) return <Gate><Title t="Este link está incompleto" s="Abra o endereço inteiro que você recebeu ou peça outro para a liderança." /><GoIn>Voltar para a entrada</GoIn></Gate>;
  return <Gate a={Boolean(gate.values.temporaria)} b={!RULES.senha(gate.values.nova)} leaving={leaving}><form method="post" noValidate onSubmit={gate.submit}><Title t="Proteja sua nova conta" s="Confirme os dados que você recebeu e crie a senha dos próximos acessos." />
    <div className={k("stack")} style={{ gap: 12 }}><Field label="E-mail" type="email" inputMode="email" autoComplete="username" maxLength={180} {...gate.field("email")} /><PasswordField label="Senha temporária" rules={false} autoComplete="current-password" placeholder="A que você recebeu" {...gate.field("temporaria")} />
      <PasswordField label="Nova senha" placeholder="Crie uma senha" {...gate.field("nova")} /><PasswordField label="Repita a nova senha" rules={false} placeholder="Digite de novo" {...gate.field("repetida")} /></div>
    <p className={k("lgm")} role="alert">{gate.message}</p><Submit state={gate.state}>Salvar senha e entrar</Submit></form></Gate>;
}

export function NewPassword({ token }: { token: string }) {
  const [done, setDone] = useState(false);
  const gate = useGate({ senha: "", repetida: "" }, { senha: RULES.senha, repetida: same("senha") }, ({ senha }) => ask("/api/auth/redefinir-senha", { body: { senha, token }, fallback: "Não foi possível salvar a senha. Tente novamente." }), () => setDone(true));
  if (!token) return <Gate><Title t="Este link está incompleto" s="Abra o endereço inteiro que você recebeu ou peça outro para a liderança." /><GoIn>Voltar para a entrada</GoIn></Gate>;
  if (done) return <Gate a b><Title t="Senha nova criada" s="Agora é só entrar com seu CPF e a senha que você acabou de criar." /><GoIn /></Gate>;
  return <Gate a={!RULES.senha(gate.values.senha)} b={Boolean(gate.values.repetida) && gate.values.repetida === gate.values.senha}><form method="post" noValidate onSubmit={gate.submit}><Title t="Crie uma senha nova" s="Este link é só seu, funciona uma vez e vale por 30 minutos." />
    <div className={k("stack")} style={{ gap: 12 }}><PasswordField label="Nova senha" placeholder="Crie uma senha" {...gate.field("senha")} /><PasswordField label="Repita a nova senha" rules={false} placeholder="Digite de novo" {...gate.field("repetida")} /></div>
    <p className={k("lgm")} role="alert">{gate.message}</p><Submit state={gate.state}>Salvar senha</Submit><Back /></form></Gate>;
}

/** Conta livre: sem plano e sem convite. Quem pede para entrar não preenche tudo de novo. */
export function CreateAccount({ returnTo, community }: { returnTo: string; community: string }) {
  const [consent, setConsent] = useState(false), [sent, setSent] = useState(""), [leaving, setLeaving] = useState(false), login = `/login${returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : ""}`;
  const gate = useGate({ nome: "", email: "", cpf: "", senha: "", aceite: "" }, { nome: RULES.nome, email: RULES.email, cpf: RULES.cpf, senha: RULES.senha, aceite: () => consent ? "" : "Aceite os termos para continuar." },
    ({ nome, email, cpf, senha }) => ask<{ confirmar: boolean; redirect?: string }>("/api/public/conta", { body: { nome: nome.trim(), email: email.trim(), cpf, senha, aceite: true, returnTo }, fallback: "Não foi possível criar a conta agora. Tente novamente." }).then((result) => ({ ...result, email: email.trim() })),
    (result) => { if (result.confirmar) { setSent(result.email); return; } snd("entrar"); setLeaving(true); window.setTimeout(() => navigateDocument(result.redirect || "/sem-comunidade"), motionAllowed() ? 620 : 0); });
  if (sent) return <Gate a b><Title t="Falta confirmar o e-mail" s={<>Enviamos um link para <b>{sent}</b>. Abra para liberar a conta{community ? ` e continuar o pedido para ${community}` : ""}.</>} /><Note i="info">Não chegou? Olhe a caixa de spam. Ao tentar entrar, você também pode pedir outro link.</Note>
    <button type="button" className={k("btn s w")} style={{ marginTop: 18 }} onClick={() => navigateDocument(login)}><span className={k("lbl")}>Já confirmei, entrar</span></button></Gate>;
  return <Gate a={!RULES.cpf(gate.values.cpf)} b={!RULES.senha(gate.values.senha)} leaving={leaving}><form method="post" noValidate onSubmit={gate.submit}><Title t="Crie sua conta" s={community ? `É grátis. Em seguida você escolhe como quer participar da ${community}.` : "É grátis e serve para qualquer comunidade do Vínkulo."} />
    <div className={k("stack")} style={{ gap: 12 }}><Field label="Nome completo" autoComplete="name" maxLength={120} placeholder="Nome e sobrenome" {...gate.field("nome")} /><EmailField label="E-mail" put={(value) => gate.put("email", value)} {...gate.field("email")} />
      <Field label="CPF" inputMode="numeric" autoComplete="off" maxLength={14} placeholder="000.000.000-00" {...gate.field("cpf", maskCpf)} /><PasswordField label="Senha" placeholder="Crie uma senha" {...gate.field("senha")} />
      <Consent id="aceite" on={consent} go={(on) => { setConsent(on); gate.put("aceite", ""); }} error={gate.errors.aceite}>Aceito os Termos de Uso e a Política de Privacidade.</Consent></div>
    <p className={k("lgm")} role="alert">{gate.message}</p><Submit state={gate.state}>Criar minha conta</Submit>
    <div className={k("row")} style={{ marginTop: 4 }}><a className={k("link")} href={login}><Ic n="back" s={17} />Já tenho conta</a></div></form></Gate>;
}

/** O link do e-mail abre aqui; a confirmação só acontece no toque. */
export function ConfirmEmail({ token }: { token: string }) {
  const [done, setDone] = useState("");
  const gate = useGate({}, {}, () => ask<{ redirect?: string }>("/api/auth/confirmar-email", { body: { token }, fallback: "Não foi possível confirmar agora. Tente novamente." }), (result) => setDone(result.redirect || "/login"));
  if (!token) return <Gate><Title t="Este link está incompleto" s="Abra o endereço inteiro que chegou no seu e-mail." /><GoIn>Voltar para a entrada</GoIn></Gate>;
  if (done) return <Gate a b><Title t="E-mail confirmado" s="Sua conta está liberada. Entre com CPF e senha." /><GoIn to={done} /></Gate>;
  return <Gate a={gate.state === "load"}><form method="post" noValidate onSubmit={gate.submit}><Title t="Confirme que este e-mail é seu" s="É o último passo para liberar a sua conta." />
    <p className={k("lgm")} role="alert">{gate.message}</p><Submit state={gate.state}>Confirmar meu e-mail</Submit><Back /></form></Gate>;
}

export function AcceptInvite({ token, community, email, level, role }: { token: string; community: string; email: string; level: number; role: string }) {
  const [consent, setConsent] = useState(false), [done, setDone] = useState("");
  const gate = useGate({ nome: "", email: "", cpf: "", senha: "", aceite: "" }, { nome: RULES.nome, email: RULES.email, cpf: RULES.cpf, senha: RULES.senha, aceite: () => consent ? "" : "Aceite os termos para continuar." },
    ({ nome, email: address, cpf, senha }) => ask<{ message?: string }>("/api/pilot/convites/aceitar", { body: { nome: nome.trim(), email: address.trim(), cpf, senha, aceite: true, token }, fallback: "Não foi possível aceitar agora. Tente novamente." }), (result) => setDone(result.message || "Entre com CPF e senha."));
  if (done) return <Gate a b><div style={{ display: "grid", justifyItems: "center", marginBottom: 14 }}><HqM h={level} z={92} c="br" /></div><Title t={`Você faz parte de ${community}`} s={done} /><GoIn /></Gate>;
  return <Gate a={!RULES.cpf(gate.values.cpf)} b={!RULES.senha(gate.values.senha)}><form method="post" action="/api/pilot/convites/aceitar" noValidate onSubmit={gate.submit}><Title t="Você foi convidado" s="O convite é só seu e deixa de valer depois de usado." />
    <div className={k("hqtp")} data-h={level} style={{ marginBottom: 16 }}><HqM h={level} z={52} c="br" /><span className={k("g")}><b className={k("d")} style={{ display: "block" }}>{community}</b><span className={k("mute sm")}>Você entra como {role || LEVELS[level]}</span></span></div>
    <div className={k("stack")} style={{ gap: 12 }}><Field label="Nome completo" autoComplete="name" maxLength={120} placeholder="Nome e sobrenome" {...gate.field("nome")} /><Field label="E-mail" type="email" inputMode="email" autoComplete="email" maxLength={254} placeholder="voce@exemplo.com" hint={`O mesmo que recebeu o convite: ${email}`} {...gate.field("email")} />
      <Field label="CPF" inputMode="numeric" autoComplete="off" maxLength={14} placeholder="000.000.000-00" {...gate.field("cpf", maskCpf)} /><div><PasswordField label="Senha" placeholder="Crie uma senha" {...gate.field("senha")} /><p className={k("mute sm")} style={{ marginTop: 6 }}>Já tem conta? Use a senha que você já usa.</p></div>
      <Consent id="aceite" on={consent} go={(on) => { setConsent(on); gate.put("aceite", ""); }} error={gate.errors.aceite}>Aceito os Termos de Uso e a Política de Privacidade.</Consent></div>
    <p className={k("lgm")} role="alert">{gate.message}</p><Submit state={gate.state}>Aceitar convite</Submit><Back /></form></Gate>;
}

/** Moldura para quando não há o que mostrar: endereço que não existe ou tela que falhou. */
export function Stopped({ t, s, children }: { t: string; s: string; children: ReactNode }) {
  return <Gate><Title t={t} s={s} />{children}</Gate>;
}

export function Denied() {
  return <Gate><Title t="Esta área não está aberta para você" s="Seu acesso não inclui este conteúdo. Se deveria incluir, fale com quem cuida da sua comunidade." />
    <button type="button" className={k("btn w")} onClick={() => navigateDocument("/painel")}><span className={k("lbl")}>Voltar para a comunidade</span></button><form action="/api/auth/logout" method="post" style={{ marginTop: 10 }}><button type="submit" className={k("btn s w")}><span className={k("lbl")}>Entrar com outra conta</span></button></form></Gate>;
}
