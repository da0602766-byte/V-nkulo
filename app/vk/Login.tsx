"use client";
import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent } from "react";
import StableLink from "../components/StableLink";
import VinkuloMark from "../components/VinkuloMark";
import { navigateDocument } from "../lib/document-navigation";
import { emailFormatProblem } from "../lib/email-check";
import { motionAllowed } from "../lib/internal-motion";
import { brandName, ThemeButton } from "./open/Open";
import { k } from "./k";
import { buzz } from "./nav";
import { say, sayError } from "./say";
import { EmailField } from "./signup/parts";
import Sheet from "./Sheet";
import { snd } from "./sound";
import Toasts from "./Toasts";
import { Btn, Ic, Icn, Item } from "./ui";
import { WELCOME } from "./welcome";
import "./vk.css";

/** Sete pessoas soltas que se juntam no V: posição final, posição de partida, iniciais e cores. */
const PEOPLE = [
  [46, 40, 24, 150, "BC", "#DFF3E8", "#0B5B3D"], [82, 98, 100, 30, "DF", "#E6E6EC", "#33303F"], [118, 156, 52, 214, "CN", "#FBE7DA", "#8A3D0C"], [160, 214, 262, 204, "AR", "#DDEBFB", "#0B4A86"],
  [202, 156, 160, 60, "MP", "#FFF0CC", "#6B4700"], [238, 98, 306, 130, "FA", "#E9E2FA", "#3E1791"], [274, 40, 214, 22, "IT", "#FBE7DA", "#8A3D0C"],
] as const;
export function PeopleV() {
  return <svg className={k("vg")} viewBox="0 0 320 256" aria-hidden="true">
    <defs><linearGradient id="vg1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#C026F2" /><stop offset="1" stopColor="#6A1BF2" /></linearGradient><linearGradient id="vg2" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#6A1BF2" /><stop offset="1" stopColor="#28A8FF" /></linearGradient></defs>
    <path className={k("b0")} d="M46 40 160 214 274 40" /><path className={k("b1")} pathLength="1" d="M46 40 160 214" stroke="url(#vg1)" /><path className={k("b2")} pathLength="1" d="M160 214 274 40" stroke="url(#vg2)" />
    {PEOPLE.map(([x, y, fromX, fromY, name, back, front], index) => <g key={name} className={k("no")} style={{ "--x": `${x}px`, "--y": `${y}px`, "--sx": `${fromX}px`, "--sy": `${fromY}px`, "--i": index } as CSSProperties}><g className={k("fl")}><circle r="25" fill={back} /><text textAnchor="middle" dy="5.500" fill={front}>{name}</text></g></g>)}
  </svg>;
}

export const maskCpf = (value: string) => value.replace(/\D/g, "").slice(0, 11).replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");

type Pending = { email: string; trocar: boolean; enviado: boolean };
async function post(address: string, body: Record<string, string>, method = "POST") {
  const response = await fetch(address, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin", signal: AbortSignal.timeout(20000) })
    .catch((error: Error) => { throw new Error(error.name === "TimeoutError" ? "A conexão demorou. Tente novamente." : "Sem conexão. Verifique sua internet e tente novamente."); });
  const result = await response.json().catch(() => ({ error: "Não foi possível conectar. Tente novamente." })) as { error?: string; redirect?: string; confirmar?: Pending; email?: string };
  if (!response.ok) throw new Error(result.error || "Não foi possível concluir.", { cause: result.confirmar });
  return result;
}

/** Só aceita link do próprio Vínkulo: usa o caminho, nunca o endereço de fora. */
function pathOf(link: string, areas: string[]) {
  try {
    const path = new URL(link.trim(), window.location.origin).pathname.split("/").filter(Boolean);
    return path.length === 2 && areas.includes(path[0]) && /^[\w-]{8,200}$/.test(path[1]) ? `/${path[0]}/${path[1]}` : "";
  } catch { return ""; }
}
const LINKS = {
  convite: { t: "Entrar com convite", s: "O link já traz sua comunidade e seu perfil. Se ele expirou, peça outro para a liderança.", l: "Cole o link do convite", areas: ["convite", "cadastro-membro"] },
  contrato: { t: "Link de contratação", s: "O link chega para quem vai ser responsável por uma comunidade. Com ele você escolhe o plano e cria seu acesso.", l: "Cole o link de contratação", areas: ["contratacao"] },
};

export default function Login({ initialMessage = "", returnTo = "", siteName: name = "Vínkulo" }: { initialMessage?: string; returnTo?: string; siteName?: string }) {
  const siteName = brandName(name);
  const [recovering, setRecovering] = useState(false), [sent, setSent] = useState(false), [message, setMessage] = useState(initialMessage), [cpf, setCpf] = useState(""), [password, setPassword] = useState(""), [visible, setVisible] = useState(false);
  const [state, setState] = useState<"" | "load" | "done">(""), [ready, setReady] = useState(false), [typing, setTyping] = useState(false), [leaving, setLeaving] = useState(false), [pending, setPending] = useState<Pending | null>(null), [sheet, setSheet] = useState<"" | "ajuda" | "novo" | keyof typeof LINKS>("");
  const form = useRef<HTMLFormElement>(null), secret = useRef<HTMLInputElement>(null), busy = useRef(false);
  useEffect(() => {
    let second = 0;
    const first = requestAnimationFrame(() => { second = requestAnimationFrame(() => setReady(true)); });
    // Ao voltar do painel pelo navegador, a tela está pronta para entrar de novo.
    const reset = () => { busy.current = false; setState(""); setLeaving(false); };
    window.addEventListener("pageshow", reset);
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); window.removeEventListener("pageshow", reset); };
  }, []);
  const fail = (text: string) => {
    setMessage(text); setState(""); busy.current = false;
    if (motionAllowed()) form.current?.animate?.([{ transform: "none" }, { transform: "translateX(-7px)" }, { transform: "translateX(6px)" }, { transform: "translateX(-3px)" }, { transform: "none" }], { duration: 320 });
    snd("erro"); buzz([20, 40, 20]);
  };
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    // O gerenciador de senhas pode preencher sem avisar a tela: vale o que está no campo.
    const data = new FormData(event.currentTarget), number = maskCpf(String(data.get("cpf") || "")), word = String(data.get("senha") || "");
    if (number.length < 14) return fail("Digite os 11 números do CPF.");
    if (!recovering && word.length < 8) return fail("CPF ou senha inválidos. Tente novamente ou recupere seu acesso.");
    busy.current = true; setState("load"); setMessage("");
    try {
      if (recovering) { await post("/api/auth/esqueci-senha", { cpf: number }); busy.current = false; setState(""); setSent(true); snd("ok"); return; }
      const result = await post("/api/auth/login", { cpf: number, senha: word, returnTo }), target = result.redirect || "/painel";
      setState("done"); buzz([8, 40, 14]);
      try { sessionStorage.setItem(WELCOME, "1"); } catch { /* sem armazenamento, só não há a saudação */ }
      window.setTimeout(() => { snd("entrar"); setLeaving(true); window.setTimeout(() => navigateDocument(target), motionAllowed() ? 620 : 0); }, motionAllowed() ? 430 : 0);
    } catch (error) {
      const cause = (error as Error).cause as Pending | undefined;
      if (cause?.email) { busy.current = false; setState(""); setPending(cause); } else fail((error as Error).message);
    }
  }
  const turn = () => { setRecovering(!recovering); setSent(false); setMessage(""); };
  const follow = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== "mouse" || window.innerWidth < 960 || !motionAllowed()) return;
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--mx", (event.clientX / box.width - .5).toFixed(3));
    event.currentTarget.style.setProperty("--my", (event.clientY / box.height - .5).toFixed(3));
  };
  const close = () => setSheet("");
  return <main className="vk" data-motion-experience="premium"><div className={k("lgw", ready && "pronto", typing && "dig", leaving && "foi")} data-a={cpf.length === 14 ? 1 : 0} data-b={password.length > 7 ? 1 : 0} onPointerMove={follow}>
    <section className={k("lga")}><PeopleV /><p className={k("lgs")}>Conecta. Edifica. Transforma.</p></section>
    <section className={k("lgf")}><div className={k("lgh")}><StableLink className={k("row")} href="/" aria-label={`${siteName}: início`} style={{ gap: 9 }}><VinkuloMark size={32} /><b className={k("d")} style={{ fontSize: 20 }}>{siteName}</b></StableLink><span className={k("row")} style={{ gap: 2 }}><button type="button" className={k("ib")} aria-label="Ajuda para entrar" onClick={() => setSheet("ajuda")}><Ic n="info" s={21} /></button><ThemeButton /></span></div>
      <form key={recovering ? "recuperar" : "entrar"} ref={form} className={k("lgb", recovering && "sf")} method="post" action={recovering ? "/api/auth/esqueci-senha" : "/api/auth/login"} noValidate onSubmit={submit} onFocus={(event) => { if (event.target.matches("input")) setTyping(true); }}>
        <input type="hidden" name="returnTo" value={returnTo} />
        <h1>{recovering ? "Vamos recuperar seu acesso" : "Um lugar para fazer parte"}</h1><p className={k("mute")} style={{ margin: "6px 0 18px" }}>{recovering ? "Informe seu CPF. A liderança responsável recebe o pedido para ajudar você." : "Entre no espaço da sua comunidade."}</p>
        {recovering && sent ? <div className={k("note v")}><Ic n="check" s={20} /><span>Se os dados corresponderem a uma conta, a liderança recebe um link seguro. Por privacidade, não confirmamos contas aqui.</span></div> : <>
          <label className={k("field")}><span>CPF</span><span className={k("fi")}><input name="cpf" inputMode="numeric" autoComplete="username" maxLength={14} placeholder="000.000.000-00" value={cpf} onChange={(event) => { const next = maskCpf(event.target.value), typed = cpf.length < 14 && next.length === 14; setCpf(next); setMessage(""); if (typed && document.activeElement === event.target) secret.current?.focus(); }} /><i className={k("okk")}><Ic n="check" s={15} /></i></span></label>
          {!recovering && <label className={k("field")} style={{ marginTop: 12 }}><span>Senha</span><span className={k("fi")}><input ref={secret} name="senha" type={visible ? "text" : "password"} autoComplete="current-password" maxLength={256} placeholder="Digite sua senha" value={password} onChange={(event) => { setPassword(event.target.value); setMessage(""); }} /><button type="button" className={k("ib")} aria-label={`${visible ? "Ocultar" : "Mostrar"} senha`} aria-pressed={visible} onClick={() => setVisible(!visible)}><Ic n={visible ? "olho" : "eye"} s={20} /></button></span></label>}</>}
        <p className={k("lgm")} role="alert">{message}</p>
        {!(recovering && sent) && <button type="submit" className={k("btn w", state)} aria-busy={state === "load" || undefined}><span className={k("lbl")}>{recovering ? "Pedir recuperação" : "Entrar"}</span><span className={k("st sp")}><i /></span><span className={k("st ck")}><Ic n="check" s={24} /></span></button>}
        <div className={k("row between")} style={{ marginTop: 4 }}><button type="button" className={k("link")} onClick={turn}>{recovering ? <><Ic n="back" s={17} />Voltar para entrar</> : "Esqueci minha senha"}</button>{!recovering && <button type="button" className={k("link")} onClick={() => setSheet("novo")}>Primeira vez aqui?</button>}</div></form>
      <StableLink className={k("item lgc")} href="/comunidades"><Icn n="sala" s={20} /><span className={k("g")}><b className={k("b")}>Conhecer comunidades</b><span className={k("mute sm")}>Veja quem está perto, sem entrar</span></span><Ic n="next" s={17} c="mute" /></StableLink>
      <footer className={k("xs mute")}><a href="/termos">Termos de uso</a> · <a href="/privacidade">Privacidade</a></footer></section></div>
    {sheet === "ajuda" && <Sheet t="Precisa de ajuda?" onClose={close} foot={<Btn c="s" i="info" onClick={() => { close(); requestAnimationFrame(() => window.dispatchEvent(new Event("vinkulo:open-help"))); }}>Falar com a equipe</Btn>}><div className={k("list")}>{([["lock", "Esqueci a senha", "Toque em “Esqueci minha senha” e informe o CPF."], ["people", "Meu CPF não é aceito", "Fale com a liderança: o cadastro pode estar com outro número."], ["shield", "Sua segurança", "O Vínkulo nunca pede sua senha por mensagem."]] as const).map(([icon, title, text]) => <div key={title} className={k("item")}><Icn n={icon} s={20} /><span className={k("g")}><b className={k("b")}>{title}</b><span className={k("mute sm")}>{text}</span></span></div>)}</div></Sheet>}
    {sheet === "novo" && <Sheet t="Primeira vez aqui?" onClose={close}><div className={k("list")}><Item i="link" ic="v" t="Recebi um convite" s="Abra o link que sua comunidade enviou para criar a conta" onClick={() => setSheet("convite")} /><Item i="chave" ic="v" t="Já tinha uma conta" s="Vincule seu CPF ao cadastro antigo" href="/vincular-cpf" /><Item i="sala" ic="v" t="Quero criar uma comunidade" s="Seja o responsável pelo projeto" href="/log1" /><Item i="card" ic="v" t="Tenho um link de contratação" s="Escolha o plano e crie seu acesso" onClick={() => setSheet("contrato")} /></div></Sheet>}
    {pending && <ConfirmSheet start={pending} cpf={cpf} senha={password} onClose={() => setPending(null)} />}
    {(sheet === "convite" || sheet === "contrato") && <LinkSheet key={sheet} kind={sheet} onBack={() => setSheet("novo")} onClose={close} />}
    <Toasts />
  </main>;
}

/** Senha certa, mas o e-mail da conta nova ainda não foi confirmado. */
function ConfirmSheet({ start, cpf, senha, onClose }: { start: Pending; cpf: string; senha: string; onClose: () => void }) {
  const [now, setNow] = useState(start), [email, setEmail] = useState(""), [fixing, setFixing] = useState(false);
  const again = async (): Promise<false> => {
    try { await post("/api/auth/login", { cpf, senha }); } catch (error) {
      const cause = (error as Error).cause as Pending | undefined;
      if (!cause?.email) throw error;
      setNow(cause);
      if (!cause.enviado) throw error;
      say({ i: "send", t: "Link enviado", s: `Confira ${cause.email} e a caixa de spam` });
      return false;
    }
    navigateDocument("/painel");
    return false;
  };
  const change = async (): Promise<false> => {
    const result = await post("/api/auth/confirmar-email", { cpf, senha, email: email.trim() }, "PATCH");
    setNow({ ...now, email: result.email || email, enviado: true }); setFixing(false); say({ i: "check", t: "E-mail corrigido", s: "O link novo já foi enviado" });
    return false;
  };
  if (fixing) return <Sheet mid t="Corrigir o e-mail" stepKey="corrigir" onBack={() => setFixing(false)} onClose={onClose} foot={<Btn i="send" disabled={Boolean(emailFormatProblem(email))} run={change}>Salvar e enviar o link</Btn>}><EmailField id="novo-email" label="E-mail certo" value={email} put={setEmail} onChange={(event) => setEmail(event.target.value)} /></Sheet>;
  return <Sheet mid t="Falta confirmar seu e-mail" stepKey="confirmar" onClose={onClose} foot={<Btn i="send" run={again}>{now.enviado ? "Já confirmei ou quero outro link" : "Tentar enviar de novo"}</Btn>}>
    <p>{now.enviado ? <>Enviamos um link para <b>{now.email}</b>. Toque nele para liberar a sua conta.</> : <>Não conseguimos enviar o link para <b>{now.email}</b> agora.</>}</p>
    <p className={k("mute sm")} style={{ margin: "10px 0" }}>Pode levar alguns minutos. Se não achar, olhe a caixa de spam. Vale sempre o link mais recente.</p>
    {now.trocar && <button type="button" className={k("link")} onClick={() => setFixing(true)}>Este e-mail está errado</button>}</Sheet>;
}

function LinkSheet({ kind, onBack, onClose }: { kind: keyof typeof LINKS; onBack: () => void; onClose: () => void }) {
  const { t, s, l, areas } = LINKS[kind], [link, setLink] = useState("");
  const go = () => { const path = pathOf(link, areas); if (path) navigateDocument(path); else sayError("Este não é um link do Vínkulo. Copie o endereço inteiro que você recebeu."); };
  return <Sheet t={t} onBack={onBack} onClose={onClose} foot={<Btn disabled={!link.trim()} onClick={go}>Continuar</Btn>}><p className={k("mute")} style={{ marginBottom: 14 }}>{s}</p><label className={k("field")}><span>{l}</span><input type="url" inputMode="url" autoComplete="off" placeholder="https://" value={link} onChange={(event) => setLink(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && link.trim()) { event.preventDefault(); go(); } }} /></label></Sheet>;
}
