"use client";
import { useEffect, useRef, useState, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";
import StableLink from "../../components/StableLink";
import VinkuloMark from "../../components/VinkuloMark";
import type { AppIconName } from "../../components/AppIcon";
import type { CommunityModuleKey } from "../../lib/community-modules";
import type { CommunityCover, CommunityPaletteId } from "../../lib/community-theme";
import { normalizeCpf, validBirthDate } from "../../lib/cpf";
import { emailFormatProblem, emailSuggestion } from "../../lib/email-check";
import { motionAllowed } from "../../lib/internal-motion";
import { Art, communityColors } from "../central/art";
import { HqT, ini } from "../face";
import { k } from "../k";
import { buzz } from "../nav";
import { ThemeButton } from "../open/Open";
import Sheet from "../Sheet";
import { snd } from "../sound";
import Toasts from "../Toasts";
import { Btn, Ic, Icn } from "../ui";
import "../vk.css";

export const AREAS: Record<CommunityModuleKey, { t: string; i: AppIconName; needs?: CommunityModuleKey }> = {
  events: { t: "Eventos", i: "cal" }, ministries: { t: "Ministérios e escalas", i: "flag" }, people: { t: "Pessoas e oficiais", i: "people" }, cells: { t: "Células", i: "circle3" },
  visitors: { t: "Visitantes", i: "sprout", needs: "cells" }, diaconia: { t: "Diaconia", i: "hands", needs: "ministries" }, parking: { t: "Estacionamento", i: "car", needs: "ministries" }, networks: { t: "Redes e unidades", i: "mapin" },
};
export const AREA_KEYS = Object.keys(AREAS) as CommunityModuleKey[];

export const maskPhone = (value: string) => {
  const n = value.replace(/\D/g, "").slice(0, 11), cut = n.length > 10 ? 7 : 6;
  return n.length < 3 ? n : n.length < 8 ? `(${n.slice(0, 2)}) ${n.slice(2)}` : `(${n.slice(0, 2)}) ${n.slice(2, cut)}-${n.slice(cut)}`;
};
/** Cada regra devolve o aviso, ou nada quando o campo está certo. O servidor confere tudo de novo. */
export const RULES = {
  nome: (value: string) => value.trim().split(/\s+/).length > 1 && value.trim().length > 4 ? "" : "Escreva nome e sobrenome.",
  tel: (value: string) => /^[1-9]{2}\d{8,9}$/.test(value.replace(/\D/g, "")) ? "" : "Informe o celular com DDD.",
  nas: (value: string) => validBirthDate(value) ? "" : "Informe sua data de nascimento.",
  cpf: (value: string) => normalizeCpf(value) ? "" : "Confira os números do CPF.",
  email: (value: string) => emailFormatProblem(value),
  senha: (value: string) => passwordRules(value).every(([, ok]) => ok) ? "" : "A senha ainda não cumpre as regras.",
  com: (value: string) => value.trim().length > 2 ? "" : "Escreva o nome da comunidade.",
  cid: (value: string) => value.trim().length > 1 ? "" : "Informe a cidade.",
};
export const passwordRules = (value: string): [string, boolean][] => [["8 caracteres", value.length > 7], ["Uma letra", /[A-Za-z]/.test(value)], ["Um número", /\d/.test(value)]];

export function Field({ id, label, error = "", ok = false, hint, side, ...input }: { id: string; label: string; error?: string; ok?: boolean; hint?: ReactNode; side?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  return <label className={k("field")}><span>{label}</span><span className={k("fi", error && "ruim")}><input id={`c-${id}`} aria-invalid={Boolean(error) || undefined} aria-describedby={`er-${id}`} {...input} />{side || <i className={k("okk", ok && "sim")}><Ic n="check" s={15} /></i>}</span>
    <span className={k("er")} id={`er-${id}`} role="alert">{error}</span>{hint && <span className={k("mute sm")}>{hint}</span>}</label>;
}
/** E-mail com sugestão quando parece erro de digitação ("gmial.com"). */
export function EmailField({ put, hint, ...props }: { put: (value: string) => void; value: string } & Omit<Parameters<typeof Field>[0], "side" | "value">) {
  const better = emailSuggestion(props.value);
  return <div><Field type="email" inputMode="email" autoComplete="email" maxLength={180} placeholder="voce@exemplo.com" hint={better ? undefined : hint} {...props} />{better && <button type="button" className={k("link")} onClick={() => { put(better); snd("toque"); }}>Você quis dizer {better}?</button>}</div>;
}
export type Place = { cidade: string; bairro: string; estado: string; logradouro: string };
/** Busca o endereço quando o CEP fica completo. Sem resposta do serviço, a pessoa segue. */
export function useCep(value: string) {
  const digits = value.replace(/\D/g, ""), [found, setFound] = useState<{ cep: string; place?: Place; missing?: boolean }>({ cep: "" });
  useEffect(() => {
    if (digits.length !== 8) return;
    const stop = new AbortController();
    void fetch(`/api/public/cep/${digits}`, { signal: stop.signal }).then(async (response) => setFound(response.ok ? { cep: digits, place: await response.json() as Place } : { cep: digits, missing: response.status === 404 || response.status === 400 })).catch(() => undefined);
    return () => stop.abort();
  }, [digits]);
  return found.cep === digits ? found : { cep: digits };
}
export const cepMask = (value: string) => value.replace(/\D/g, "").slice(0, 8).replace(/(\d{5})(\d)/, "$1-$2");
export const placeName = (place: Place) => [place.bairro, `${place.cidade}${place.estado ? ` - ${place.estado}` : ""}`].filter(Boolean).join(", ");
export function PasswordField({ rules = true, ...props }: { rules?: boolean; value: string } & Omit<Parameters<typeof Field>[0], "side" | "ok">) {
  const [visible, setVisible] = useState(false);
  return <div><Field autoComplete="new-password" maxLength={256} {...props} type={visible ? "text" : "password"} side={<button type="button" className={k("ib")} aria-label={`${visible ? "Ocultar" : "Mostrar"} senha`} aria-pressed={visible} onClick={() => setVisible(!visible)}><Ic n={visible ? "olho" : "eye"} s={20} /></button>} />
    {rules && <div className={k("rgs")}>{passwordRules(props.value).map(([text, ok]) => <span key={text} className={ok ? k("ok") : undefined}><Ic n="check" s={13} />{text}</span>)}</div>}</div>;
}
export function Consent({ id, on, go, error = "", children }: { id: string; on: boolean; go: (value: boolean) => void; error?: string; children: ReactNode }) {
  return <div><button type="button" id={`c-${id}`} className={k("chk cx", on && "on")} role="checkbox" aria-checked={on} aria-describedby={`er-${id}`} onClick={() => { buzz(8); snd("toque"); go(!on); }}><span className={k("bx")}><Ic n="check" s={16} /></span><span className={k("g")}>{children}</span></button><span className={k("er")} id={`er-${id}`} role="alert">{error}</span></div>;
}
export function Thread({ items, now }: { items: [string, string][]; now: number }) {
  return <ol className={k("thread")} style={{ marginTop: 18 }}>{items.map(([title, text], index) => <li key={title} className={index < now ? k("done") : index === now ? k("now") : undefined}><span className={k("dt")}>{index < now && <Ic n="check" s={15} />}</span><b className={k("b")}>{title}</b><p className={k("mute sm")}>{text}</p></li>)}</ol>;
}
export const Heading = ({ t, s }: { t: ReactNode; s?: ReactNode }) => <><h1 tabIndex={-1}>{t}</h1>{s && <p className={k("mute")} style={{ margin: "8px 0 20px" }}>{s}</p>}</>;

/** Mostra os avisos, treme a etapa e leva a pessoa ao primeiro campo que falta. */
export function refuse(keys: string[], root: HTMLElement | null) {
  snd("erro"); buzz([20, 40, 20]);
  if (motionAllowed()) root?.animate?.([{ transform: "none" }, { transform: "translateX(-7px)" }, { transform: "translateX(6px)" }, { transform: "none" }], { duration: 280 });
  requestAnimationFrame(() => document.getElementById(`c-${keys[0]}`)?.focus());
}

export type Project = { nome: string; cidade: string | null; dono: string; nivel: number; titulo?: string; papel?: string; modulos: readonly CommunityModuleKey[] | null; paleta?: CommunityPaletteId; capa?: CommunityCover };
const acronym = (name: string) => { const words = name.trim().split(/\s+/).filter((word) => word && !/^(d[aeo]s?|e|&)$/i.test(word)); return words.length ? ((words[0][0] || "") + (words[1]?.[0] || words[0][1] || "")).toUpperCase() : ""; };
/** Pedaço do cartão que dá um pulinho quando o que ele mostra muda. */
function Part({ c, sign, children }: { c?: string; sign: string; children: ReactNode }) {
  const [start] = useState(sign);
  return <div key={sign} className={k(c, sign !== start && "mud")}>{children}</div>;
}
/** A comunidade vai surgindo conforme a pessoa preenche. */
export function ProjectCard({ p }: { p: Project }) {
  const colors = p.paleta ? communityColors(p.paleta) : ["#1E1833", "#33275A", "#6A35E0"] as const, name = p.nome.trim(), city = p.cidade?.trim(), owner = p.dono.trim(), short = acronym(name), many = AREA_KEYS.filter((key) => p.modulos?.includes(key));
  return <div className={k("pj")}><Part c="pjc" sign={`${p.paleta} ${p.capa}`}><Art c={colors} k={p.capa || 0} /></Part>
    <Part c="pjs" sign={`${short} ${p.paleta}`}><span className={k("col")} style={{ "--z": "62px", background: colors[0] } as React.CSSProperties}>{short || <Ic n="sala" s={26} />}</span></Part>
    <div className={k("pjt")}><Part sign={name}>{name ? <b className={k("d cut")}>{name}</b> : <i className={k("sk")} />}</Part>{p.cidade !== null && <Part sign={city || ""}>{city ? <span className={k("mute sm row")} style={{ gap: 4 }}><Ic n="pin" s={14} /><span className={k("cut")}>{city}</span></span> : <i className={k("sk c")} />}</Part>}</div>
    {p.modulos && <Part c="pjm" sign={many.join()}>{many.length ? <>{many.slice(0, 7).map((key, index) => <span key={key} style={{ "--i": index } as React.CSSProperties} title={AREAS[key].t}><Ic n={AREAS[key].i} s={17} /></span>)}{many.length > 7 && <span>+{many.length - 7}</span>}</> : <i className={k("sk c")} />}</Part>}
    <Part c="pjr" sign={`${owner} ${p.nivel}`}><span className={k("av")} data-h={p.nivel || undefined} style={{ "--z": "34px", "--ac": "#E9E2FA", "--at": "#3E1791" } as React.CSSProperties}>{owner ? ini(owner) : <Ic n="people" s={17} />}</span>
      <span className={k("g")}><b className={k("b cut")}>{owner ? owner.split(/\s+/).slice(0, 2).join(" ") : "Você"}</b><span className={k("mute xs")}>{p.papel || "Responsável pelo projeto"}</span></span><HqT p={{ h: p.nivel, titulo: p.titulo || "" }} /></Part></div>;
}

type HelpItems = [AppIconName, string, string][];
const HELP: HelpItems = [
  ["people", "Quem é o assinante?", "A pessoa dona do projeto. Ela responde pelo plano e pode passar o projeto para outra pessoa."],
  ["clock", "Por que existe uma análise?", "Para garantir que cada comunidade tem um responsável de verdade."],
  ["card", "Quando eu pago?", "Só depois de confirmar as condições. Nenhuma tela deste cadastro cobra."],
];
/** Duas metades: o projeto tomando forma e a etapa atual. */
export function SignupFrame({ stage, step = -1, total = 7, about = "Sobre a assinatura", items = HELP, left, caption = "Seu projeto toma forma aqui", live = "", turn = "", home = "/login", children, foot, onEnter }: { stage: string; step?: number; total?: number; about?: string; items?: HelpItems; left: ReactNode; caption?: string; live?: string; turn?: string; home?: string; children: ReactNode; foot: ReactNode; onEnter?: () => void }) {
  const [help, setHelp] = useState(false), body = useRef<HTMLFormElement>(null), first = useRef(true);
  // Ao trocar de etapa, quem usa leitor de tela ouve o título novo.
  useEffect(() => { if (first.current) { first.current = false; return; } body.current?.querySelector("h1")?.focus({ preventScroll: true }); }, [stage]);
  const enter = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    const fields = [...event.currentTarget.querySelectorAll("input")], next = fields[fields.indexOf(event.target) + 1];
    if (next) next.focus(); else onEnter?.();
  };
  return <main className="vk" data-motion-experience="premium"><div className={k("asw", live)} data-s={stage}>
    <section className={k("asl")}><div className={k("asb")} aria-hidden="true"><i /><i /></div>{left}<p className={k("asg")}>{caption}</p></section>
    <section className={k("asr")}><div className={k("lgh")}><StableLink className={k("row")} href={home} aria-label="Vínkulo: voltar para a entrada" style={{ gap: 9, minHeight: 44 }}><VinkuloMark size={30} /><b className={k("d")} style={{ fontSize: 19 }}>Vínkulo</b></StableLink><span className={k("row")} style={{ gap: 2 }}><button type="button" className={k("ib")} aria-label="Ajuda" onClick={() => setHelp(true)}><Ic n="info" s={21} /></button><ThemeButton /></span></div>
      {step >= 0 && <div className={k("steps asp2")} role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={step + 1} aria-label={`Etapa ${step + 1} de ${total}`}>{Array.from({ length: total }, (_, index) => <i key={index} className={index <= step ? k("on") : undefined} />)}</div>}
      <form key={stage} ref={body} id="etapa" className={k("asf", turn)} method="post" noValidate onSubmit={(event) => event.preventDefault()} onKeyDown={enter}>{children}</form><div className={k("asft")}>{foot}</div></section></div>
    {help && <Sheet t={about} onClose={() => setHelp(false)} foot={<Btn c="s" i="info" onClick={() => { setHelp(false); requestAnimationFrame(() => window.dispatchEvent(new Event("vinkulo:open-help"))); }}>Falar com a equipe</Btn>}><div className={k("list")}>{items.map(([icon, title, text]) => <div key={title} className={k("item")}><Icn n={icon} s={20} /><span className={k("g")}><b className={k("b")}>{title}</b><span className={k("mute sm")}>{text}</span></span></div>)}</div></Sheet>}
    <Toasts /></main>;
}
/**
 * Etapas dentro da mesma página. O voltar do aparelho anda uma etapa por vez, e
 * recarregar recomeça do início, porque nada do que foi digitado fica guardado.
 */
export function useStages<T extends string>(start: T) {
  const [at, setAt] = useState<{ stage: T; turn: "" | "sf" | "sb" }>({ stage: start, turn: "" });
  useEffect(() => {
    const run = performance.timeOrigin;
    window.history.replaceState({ ...window.history.state, etapa: start, run, passo: 0 }, "");
    const move = (event: PopStateEvent) => { const state = event.state as { etapa?: T; run?: number } | null; if (state?.run === run && state.etapa) setAt({ stage: state.etapa, turn: "sb" }); };
    window.addEventListener("popstate", move);
    return () => window.removeEventListener("popstate", move);
  }, [start]);
  const depth = () => Number((window.history.state as { passo?: number } | null)?.passo || 0);
  const go = (stage: T, turn: "sf" | "sb" = "sf") => {
    window.history.pushState({ ...window.history.state, etapa: stage, run: performance.timeOrigin, passo: depth() + 1 }, "");
    setAt({ stage, turn }); window.scrollTo({ top: 0, behavior: "instant" });
  };
  const back = (stage: T) => { if (depth() > 0) window.history.back(); else setAt({ stage, turn: "sb" }); };
  return { ...at, go, back };
}
export const BackButton = ({ onClick, label = "Voltar" }: { onClick: () => void; label?: string }) => <button type="button" className={k("back")} aria-label={label} onClick={onClick}><Ic n="back" s={23} /></button>;
