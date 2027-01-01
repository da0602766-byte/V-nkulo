"use client";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { AppIconName } from "../../components/AppIcon";
import { HIERARCHY_MODELS, hierarchyModel } from "../../lib/community-hierarchy.mjs";
import type { Meeting, SetupData, SetupStep } from "../../lib/community-setup";
import { COMMUNITY_PALETTES, type CommunityPaletteId } from "../../lib/community-theme";
import { navigateDocument } from "../../lib/document-navigation";
import type { EntryRules } from "../../lib/entry";
import { motionAllowed } from "../../lib/internal-motion";
import type { TourData } from "../../lib/welcome-tour";
import Tour from "../account/Tour";
import { ask } from "../api";
import { communityColors } from "../central/art";
import CoverPicker from "../central/CoverPicker";
import { copyText } from "../central/Share";
import { first, HqM, HqPk, LEVELS } from "../face";
import { countAccess } from "../Hier";
import { k } from "../k";
import { accessKeys, useLadder, type Levels } from "../manage/Ladder";
import { buzz } from "../nav";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { Btn, Ic, Icn, Note, Opt, Tog } from "../ui";
import { useAreas } from "./Areas";
import { BackButton, Heading, RULES, SignupFrame } from "./parts";
import Phone from "./Phone";
import { hour, same, TEAMS, teamLook } from "./teams";

const FIRST: CommunityPaletteId[] = ["MAR", "VIOLETA", "TERRA", "FOLHA", "CEU", "GRAFITE"];
const LETTERS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"], DAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const STEPS: [SetupStep, AppIconName, string][] = [["cor", "cor", "Cores e capa"], ["mod", "grid", "Áreas"], ["cul", "cal", "Encontros"], ["min", "flag", "Ministérios"], ["hie", "degraus", "Hierarquia"], ["ent", "door", "Entrada"], ["con", "link", "Convites"]];
const MODELS = HIERARCHY_MODELS as unknown as Record<string, { label: string; detail: string; levels: Levels }>;
const HELP: [AppIconName, string, string][] = [["clock", "Preciso fazer tudo agora?", "Não. Toque em Terminar depois e volte pela Gestão, em Construção da comunidade."], ["people", "Quem já entrou vê esta tela?", "Não. Só quem é dono do projeto monta a comunidade."], ["edit", "Dá para mudar depois?", "Sim. Tudo o que você escolher aqui também fica na Gestão."]];
type Change = (next: Partial<SetupData>) => void;
type StepProps = { data: SetupData; change: Change; /** Guarda o que foi salvo e segue. */ done: (step: SetupStep, next?: Partial<SetupData>) => void; /** O que ainda não foi salvo, só para a prévia. */ draft: Change; /** Botão principal da etapa. */ act: (button: ReactNode) => ReactNode; skip: () => void };
const mark = (passo: SetupStep) => ask("/api/pilot/montagem", { body: { acao: "FEITO", passo }, fallback: "Não foi possível guardar esta etapa." });

/** Construção da comunidade: uma decisão por vez, com a prévia se montando ao lado. */
export default function Setup({ data: start }: { data: SetupData }) {
  const [data, setData] = useState(start), [draft, setDraft] = useState<Partial<SetupData>>({}), [live, setLive] = useState(""), [turn, setTurn] = useState("");
  const [at, setAt] = useState<SetupStep | "pronto" | "fim">(start.feito.length && !start.refazer ? STEPS.find(([step]) => !start.feito.includes(step))?.[0] || "fim" : "pronto");
  const [slot, setSlot] = useState<HTMLElement | null>(null), [tour, setTour] = useState<TourData | null>(null);
  useEffect(() => {
    if (at !== "fim") return;
    const timer = window.setTimeout(() => { setLive("noar pronto"); snd("pub"); buzz([10, 60, 20]); }, motionAllowed() ? 120 : 0);
    return () => { window.clearTimeout(timer); setLive(""); };
  }, [at]);
  const index = STEPS.findIndex(([step]) => step === at), total = data.feito.length, seen = { ...data, ...draft }, has = (step: SetupStep) => data.feito.includes(step);
  const go = (next: typeof at, back = false) => { setDraft({}); setTurn(back ? "sb" : "sf"); setAt(next); window.scrollTo({ top: 0, behavior: motionAllowed() ? "smooth" : "instant" }); };
  const after = () => go(STEPS[index + 1]?.[0] || "fim"), before = () => index > 0 ? go(STEPS[index - 1][0], true) : go("pronto", true);
  const change: Change = (next) => setData((current) => ({ ...current, ...next }));
  const done: StepProps["done"] = (step, next = {}) => { setData((current) => ({ ...current, ...next, feito: [...new Set([...current.feito, step])] })); snd("ok"); after(); };
  const act = (button: ReactNode) => slot && createPortal(button, slot);
  const later = async () => { await ask("/api/pilot/montagem", { body: { acao: "ADIAR" }, fallback: "Não foi possível sair agora. Tente de novo." }); return () => navigateDocument("/painel"); };
  const finish = async () => { await ask("/api/pilot/montagem", { body: { acao: "CONCLUIR" }, fallback: "Não foi possível abrir agora. Tente de novo." }); return () => navigateDocument("/painel"); };
  const phone = <Phone data={seen} at={index >= 0 ? at as SetupStep : ""} />, frame = { left: phone, caption: "A comunidade se monta enquanto você escolhe", home: "/painel", about: "Sobre a construção", items: HELP };

  if (at === "pronto") return <SignupFrame {...frame} stage="pronto" turn={turn} foot={<Btn i="right" onClick={() => { snd("toque"); go(STEPS.find(([step]) => !has(step))?.[0] || "cor"); }}>{total ? "Continuar" : "Começar"}</Btn>}>
    <Heading t={start.refazer ? `Vamos rever a ${data.nome}` : `${first(data.dono)}, a ${data.nome} está no ar`} s={start.refazer ? "Mude o que quiser. Nada sai do lugar para quem já participa até você salvar." : "Agora vamos deixar tudo com a cara de vocês. São sete escolhas rápidas."} />
    <ol className={k("trl")}>{STEPS.map(([step, icon, title], order) => <li key={step} style={{ "--i": order } as CSSProperties}><button type="button" onClick={() => go(step)}><Icn n={has(step) ? "check" : icon} s={20} c={has(step) ? "ok" : "v"} /><span>{title}</span></button></li>)}</ol>
    <p className={k("mute sm")} style={{ marginTop: 14 }}>Quando terminar, cada pessoa nova recebe uma apresentação da comunidade.</p><div style={{ marginTop: 4 }}><Later run={later} /></div></SignupFrame>;

  if (at === "fim") return <SignupFrame {...frame} stage="fim" live={live} turn={turn} foot={<><BackButton onClick={() => go("con", true)} /><Btn i="home" run={finish}>Abrir a comunidade</Btn></>}>
    <div className={k("fim")}><span><Ic n="check" s={34} /></span></div><Heading t={`A ${data.nome} está pronta`} s={total === STEPS.length ? "Tudo montado. Agora é com as pessoas." : `${total} de ${STEPS.length} escolhas feitas. O que faltou você completa na Gestão quando quiser.`} />
    <Btn c="s w" i="eye" run={async () => { const result = await ask<TourData>("/api/pilot/recepcao?passeio=rever", { fallback: "A apresentação não abriu agora." }); return () => setTour(result); }}>Ver o que uma pessoa nova vai ver</Btn>
    <div className={k("list")} style={{ marginTop: 14 }}>{STEPS.map(([step, icon, title]) => <button key={step} type="button" className={k("item ln2")} onClick={() => go(step, true)}><Icn n={has(step) ? "check" : icon} s={20} c={has(step) ? "ok" : ""} /><b className={k("b g")}>{title}</b><span className={k("mute sm")}>{has(step) ? "Pronto" : "Ficou para depois"}</span><Ic n="next" s={16} c="mute" /></button>)}</div>
    {tour && <Tour data={tour} name={data.dono} preview onClose={() => setTour(null)} />}</SignupFrame>;

  // Encontros e ministérios dependem de áreas que podem estar fora do plano ou desligadas.
  const need = at === "cul" ? "events" as const : at === "min" ? "ministries" as const : null, off = need && !data.modulos.includes(need);
  const props: StepProps = { data, change, done, draft: setDraft, act, skip: after };
  return <SignupFrame {...frame} stage={at} turn={turn} foot={<><BackButton onClick={before} /><span ref={setSlot} className={k("slt")} /></>}>
    <nav className={k("trh")} aria-label="Etapas da construção">{STEPS.map(([step, icon, title]) => <button key={step} type="button" className={k(has(step) && "done", step === at && "on")} aria-current={step === at ? "step" : undefined} aria-label={`${title}${has(step) ? ", pronto" : ""}`} onClick={() => { if (step !== at) go(step, STEPS.findIndex(([id]) => id === step) < index); }}><i><Ic n={has(step) && step !== at ? "check" : icon} s={17} /></i></button>)}</nav>
    {off ? <><Heading t={need === "events" ? "A área Eventos está desligada" : "A área Ministérios está desligada"} s={data.plano.modulos.includes(need) ? "Ligue em Áreas para montar esta parte, ou siga sem ela." : `Ela não faz parte do plano ${data.plano.nome}. Siga para a próxima etapa.`} />{data.plano.modulos.includes(need) && <Btn c="s" i="grid" onClick={() => go("mod", true)}>Abrir Áreas</Btn>}{act(<Btn i="right" onClick={after}>Seguir</Btn>)}</>
      : at === "cor" ? <Colors {...props} /> : at === "mod" ? <Areas {...props} /> : at === "cul" ? <Meetings {...props} /> : at === "min" ? <Teams {...props} /> : at === "hie" ? <Levels6 {...props} /> : at === "ent" ? <Entry {...props} /> : <Invites {...props} />}
    <div className={k("row between")} style={{ marginTop: 18 }}><Later run={later} />{!off && <button type="button" className={k("link")} onClick={after}>Pular esta etapa<Ic n="next" s={16} /></button>}</div></SignupFrame>;
}
function Later({ run }: { run: () => Promise<() => void> }) {
  const [busy, setBusy] = useState(false);
  return <button type="button" className={k("link")} disabled={busy} onClick={() => { setBusy(true); void run().then((leave) => leave()).catch((cause) => { setBusy(false); sayError(cause); }); }}>Terminar depois</button>;
}

function Colors({ data, done, draft, act }: StepProps) {
  const [look, setLook] = useState({ paleta: data.feito.includes("cor") || data.escolheuCor ? data.paleta : FIRST[0], capa: data.capa });
  const pick = (next: Partial<typeof look>) => { const value = { ...look, ...next }; setLook(value); draft(value); snd("toque"); buzz(6); };
  const save = async () => { await ask("/api/pilot/community-theme", { method: "PATCH", body: { paletteId: look.paleta, cover: look.capa }, fallback: "Não foi possível salvar as cores." }); await mark("cor"); return () => done("cor", look); };
  const ids = FIRST.includes(look.paleta) ? FIRST : [look.paleta, ...FIRST];
  return <><Heading t="As cores de vocês" s="Elas aparecem na capa, no perfil e na apresentação de quem chega." />
    <div className={k("pals")}>{ids.map((id) => { const [a, b, d] = communityColors(id), on = look.paleta === id; return <button key={id} type="button" className={on ? k("on") : undefined} aria-pressed={on} onClick={() => pick({ paleta: id })}><i style={{ background: `linear-gradient(120deg,${a} 45%,${b} 45% 75%,${d} 75%)` }} />{COMMUNITY_PALETTES.find((item) => item.id === id)?.name}</button>; })}</div>
    <div className={k("lab")} style={{ margin: "20px 0 10px" }}>Capa</div><CoverPicker colors={communityColors(look.paleta)} at={look.capa} onPick={(capa) => pick({ capa })} />{act(<Btn i="right" run={save}>Salvar e seguir</Btn>)}</>;
}

function Areas({ data, done, draft, act }: StepProps) {
  const { list, save, ready } = useAreas({ start: data.modulos, plan: data.plano, onDraft: (modulos) => draft({ modulos }), onSaved: (modulos) => done("mod", { modulos }) });
  return <><Heading t="O que vocês vão usar" s="O que ficar desligado não aparece para ninguém. Dá para ligar depois." />{list}{act(<Btn i="right" disabled={!ready} run={save}>Salvar e seguir</Btn>)}</>;
}

function Meetings({ data, done, draft, act }: StepProps) {
  const [list, setList] = useState<Meeting[]>(data.encontros), [day, setDay] = useState(0), [time, setTime] = useState("19:00");
  const put = (next: Meeting[]) => { setList(next); draft({ encontros: next }); };
  const add = () => {
    if (!/^\d{2}:\d{2}$/.test(time)) { say({ snd: "erro", i: "info", t: "Escolha o horário" }); return; }
    if (list.some((item) => item.dia === day && item.hora === time)) { say({ i: "info", t: "Esse encontro já está na lista" }); return; }
    if (list.length >= 14) { say({ i: "info", t: "São até 14 encontros aqui", s: "Os outros você cria no Calendário" }); return; }
    put([...list, { dia: day, hora: time }].sort((a, b) => a.dia - b.dia || a.hora.localeCompare(b.hora))); snd("ok"); buzz(8);
  };
  const save = async () => { const result = await ask<{ encontros: Meeting[] }>("/api/pilot/montagem", { body: { acao: "ENCONTROS", encontros: list }, fallback: "Não foi possível criar os encontros." }); return () => done("cul", { encontros: result.encontros }); };
  return <><Heading t="Quando vocês se encontram" s={data.refazer ? "O que já está no calendário continua lá. Adicione só os encontros que faltam." : "Cultos e reuniões fixas já nascem no calendário de todos."} />
    <div className={k("week curto")}>{LETTERS.map((letter, index) => <button key={index} type="button" className={day === index ? k("on") : undefined} aria-pressed={day === index} aria-label={DAYS[index]} onClick={() => { setDay(index); snd("toque"); buzz(6); }}>{letter}</button>)}</div>
    <div className={k("row")} style={{ margin: "14px 0" }}><label className={k("field g")}><span className={k("sr")}>Horário</span><input type="time" value={time} onChange={(event) => setTime(event.target.value)} /></label><Btn c="k" i="plus" onClick={add}>Adicionar</Btn></div>
    <div className={k("list")}>{list.map((item) => <div key={`${item.dia} ${item.hora}`} className={k("item ln2 rise")}><Icn n="cal" s={20} c="v" /><b className={k("b g")}>{DAYS[item.dia]}, {hour(item.hora)}</b><button type="button" className={k("ib")} aria-label={`Tirar ${DAYS[item.dia]}, ${hour(item.hora)}`} onClick={() => put(list.filter((other) => other !== item))}><Ic n="x" s={17} /></button></div>)}</div>
    {list.length > 0 && <p className={k("mute sm")} style={{ marginTop: 10 }}>As próximas 8 semanas entram no calendário.</p>}{act(<Btn i="right" disabled={!list.length} run={save}>Salvar e seguir</Btn>)}</>;
}

function Teams({ data, change, done, draft, act }: StepProps) {
  const [picked, setPicked] = useState<string[]>([]), [other, setOther] = useState("");
  const { ministerios: ready, plano: { ministerios: limit } } = data, total = ready.length + picked.length, full = limit !== null && total >= limit;
  const names = [...TEAMS.map(([name]) => name), ...[...ready, ...picked].filter((name) => !teamLook(name))];
  const put = (next: string[]) => { setPicked(next); draft({ ministerios: [...ready, ...next] }); };
  const turn = (name: string) => { put(picked.includes(name) ? picked.filter((item) => item !== name) : [...picked, name]); buzz(8); snd("toque"); };
  const add = () => { const name = other.trim(); if (name.length < 2) return; if (![...ready, ...picked].some((item) => same(item, name))) put([...picked, teamLook(name)?.[0] || name]); setOther(""); snd("ok"); };
  const save = async () => {
    const made: string[] = [];
    try {
      for (const nome of picked) { await ask("/api/pilot/ministerios", { body: { nome, categoria: teamLook(nome)?.[2] || "OUTRO", status: "ATIVO", responsavelUsuarioId: data.userId }, fallback: `Não foi possível criar ${nome}.` }); made.push(nome); }
      await mark("min");
    } catch (error) { change({ ministerios: [...ready, ...made] }); setPicked(picked.filter((nome) => !made.includes(nome))); throw error; }
    return () => done("min", { ministerios: [...ready, ...made] });
  };
  return <><Heading t="As equipes que servem" s="Quem chegar escolhe onde quer servir, e a liderança da equipe aceita ou não." />
    <div className={k("mmg mme")}>{names.map((name) => { const exists = ready.some((item) => same(item, name)), on = exists || picked.includes(name); return <button key={name} type="button" className={on ? k("on") : undefined} aria-pressed={on} disabled={exists || (full && !on)} onClick={() => turn(name)}><Ic n={teamLook(name)?.[1] || "flag"} s={23} /><span>{name}</span></button>; })}</div>
    {full ? <p className={k("mute sm")} style={{ marginTop: 12 }}>Seu plano inclui {limit} {limit === 1 ? "ministério" : "ministérios"}.</p>
      : <div className={k("row")} style={{ marginTop: 14 }}><label className={k("field g")}><span className={k("sr")}>Outro ministério</span><input maxLength={60} placeholder="Outro ministério" value={other} onChange={(event) => setOther(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); add(); } }} /></label><Btn c="s" onClick={add}>Adicionar</Btn></div>}
    <p className={k("mute sm")} style={{ marginTop: 12 }}>Você começa como responsável e passa para outra pessoa quando quiser.</p>{act(<Btn i="right" disabled={!total} run={save}>{picked.length ? picked.length === 1 ? "Criar e seguir" : `Criar ${picked.length} e seguir` : "Seguir"}</Btn>)}</>;
}

function Levels6({ data, done, act }: StepProps) {
  const [levels, setLevels] = useState<Levels>(() => (data.niveis || { ...MODELS.equilibrado.levels }) as Levels), [fine, setFine] = useState(false), model = hierarchyModel(levels) as string, keys = accessKeys(data.modulos);
  const { stairs, editor } = useLadder({ levels, onChange: setLevels, modules: data.modulos });
  const save = async () => {
    if (data.niveis && JSON.stringify(data.niveis) === JSON.stringify(levels)) { await mark("hie"); return () => done("hie"); }
    const saved = await ask<{ version: number }>("/api/pilot/hierarquia", { method: "PATCH", body: { levels, version: data.versao, excecoes: "MANTER" }, fallback: "Não foi possível salvar a hierarquia." });
    await mark("hie"); return () => done("hie", { niveis: levels, versao: saved.version });
  };
  return <><Heading t="Quem pode fazer o quê" s="Escolha um jeito de trabalhar. Depois você libera por pessoa, se precisar." />
    <div className={k("stack")} role="radiogroup" aria-label="Jeito de trabalhar">{Object.entries(MODELS).map(([id, item]) => <Opt key={id} on={model === id} go={() => { setLevels({ ...item.levels }); snd("toque"); }}><span className={k("g")}><b className={k("b")} style={{ display: "block" }}>{item.label}</b><span className={k("mute sm")}>{item.detail}</span></span></Opt>)}</div>
    <div className={k("hqmi")} aria-label="Quantos acessos cada nível tem">{LEVELS.map((name, level) => { const count = keys.filter((key) => levels[key] <= level).length; return <span key={name}><i style={{ "--v": count / Math.max(1, keys.length) } as CSSProperties} /><HqM h={level} z={28} /><small>{name}</small><b className={k("num")}>{count}</b></span>; })}</div>
    <button type="button" className={k("link")} onClick={() => setFine(true)}><Ic n="edit" s={17} />{model ? "Ajustar nível por nível" : "Ajustado por você. Rever"}</button>
    {fine && <Sheet full t="Nível por nível" onClose={() => setFine(false)} foot={<Btn i="check" onClick={() => setFine(false)}>Pronto</Btn>}><div className={k("hqpn")}>{stairs}</div>{editor}</Sheet>}{act(<Btn i="right" run={save}>Salvar e seguir</Btn>)}</>;
}

const IDEAS = ["Que bom ter você aqui. Esta casa também é sua.", "Seja bem-vindo! Chegue cedo no domingo para a gente se conhecer.", "Você não está sozinho. Conte com a nossa oração e com a nossa amizade."];
function Entry({ data, done, draft, act }: StepProps) {
  const [rules, setRules] = useState<EntryRules>(data.entrada), put = (next: Partial<EntryRules>) => { const value = { ...rules, ...next }; setRules(value); draft({ entrada: value }); };
  const save = async () => { const result = await ask<{ entrada: EntryRules }>("/api/pilot/montagem", { body: { acao: "ENTRADA", entrada: rules }, fallback: "Não foi possível salvar a entrada." }); return () => done("ent", { entrada: result.entrada }); };
  return <><Heading t="Como as pessoas chegam" s="Pelo link, a pessoa entra na hora. Pela página pública, ela pede e vocês aceitam." />
    <label className={k("field")}><span>Recado de boas-vindas</span><textarea style={{ minHeight: 88 }} maxLength={280} placeholder="O que você diria na porta da igreja?" value={rules.boas} onChange={(event) => put({ boas: event.target.value })} /><span className={k("mute sm num")} style={{ textAlign: "right" }}>{rules.boas.length} de 280</span></label>
    {!rules.boas && <div className={k("ids")} role="group" aria-label="Ideias de recado">{IDEAS.map((text) => <button key={text} type="button" onClick={() => { put({ boas: text }); snd("toque"); }}>{text}</button>)}</div>}
    <div className={k("lab")} style={{ margin: "18px 0 2px" }}>No pedido, perguntar</div>
    <div className={k("card")} style={{ padding: "4px 16px" }}><Tog t="A função que a pessoa já tem" s="Vocês confirmam antes de valer" on={rules.nivel} go={(nivel) => put({ nivel })} /><Tog t="Onde ela quer servir" s="Cada ministério analisa" on={rules.ministerios} go={(ministerios) => put({ ministerios })} /><Tog t="Se participa de uma célula" s="A liderança da célula responde" on={rules.celula} go={(celula) => put({ celula })} /></div>{act(<Btn i="right" run={save}>Salvar e seguir</Btn>)}</>;
}

function Invites({ data, change, done, act, skip }: StepProps) {
  const [email, setEmail] = useState(""), [level, setLevel] = useState(4), [admin, setAdmin] = useState(false), [error, setError] = useState(""), [links, setLinks] = useState<Record<number, string>>({});
  const total = data.niveis ? accessKeys(data.modulos).filter((key) => data.niveis![key] <= level).length : 0;
  const create = async () => {
    const to = email.trim();
    if (RULES.email(to)) { setError("Digite um e-mail válido."); snd("erro"); return false as const; }
    const made = await ask<{ id: number; inviteUrl: string }>("/api/pilot/convites", { body: { email: to, papel: admin ? "ADMIN_COMUNIDADE" : "MEMBRO", nivel: level, horas: 72 }, fallback: "Não foi possível criar o convite." });
    return () => { snd("env"); change({ convites: [...data.convites, { id: made.id, email: to, nivel: level, admin }] }); setLinks((current) => ({ ...current, [made.id]: made.inviteUrl })); setEmail(""); setError(""); setAdmin(false); };
  };
  const drop = async (id: number) => {
    const before = data.convites;
    change({ convites: before.filter((item) => item.id !== id) });
    try { await ask("/api/pilot/convites", { method: "PATCH", body: { id }, fallback: "Não foi possível cancelar o convite." }); say({ i: "x", t: "Convite cancelado", s: "O link deixou de funcionar" }); } catch (cause) { change({ convites: before }); sayError(cause); }
  };
  return <><Heading t="Quem cuida com você" s="Chame primeiro a liderança. Cada convite vale para uma pessoa." />
    <label className={k("field")}><span>E-mail</span><input type="email" inputMode="email" autoComplete="off" maxLength={180} placeholder="nome@exemplo.com" value={email} onChange={(event) => { setEmail(event.target.value); setError(""); }} /></label><span className={k("er")} role="alert">{error}</span>
    <div style={{ margin: "10px 0 4px" }}><HqPk value={level} onPick={(next) => { setLevel(next); snd("toque"); buzz(6); }} /></div>
    <p className={k("mute sm")} style={{ margin: "8px 0" }}>{data.niveis ? `Entra com ${countAccess(total)}.` : `Entra como ${LEVELS[level]}.`}</p>
    <div className={k("card")} style={{ padding: "4px 16px", marginBottom: 12 }}><Tog t="Também administra a comunidade" on={admin} go={setAdmin} /></div><Btn c="k w" i="plus" run={create}>Criar convite</Btn>
    <div className={k("list")} style={{ marginTop: 14 }}>{data.convites.map((item) => <div key={item.id} className={k("item ln2")}><HqM h={item.nivel} z={38} /><span className={k("g")}><b className={k("b cut")}>{item.email}</b><span className={k("mute sm")}>{LEVELS[item.nivel]}{item.admin && " e administrador"} · um uso, vale 3 dias</span></span>
      {links[item.id] && <button type="button" className={k("ib")} aria-label={`Copiar o convite de ${item.email}`} onClick={() => void copyText(links[item.id], "Convite copiado", "Envie para a pessoa convidada")}><Ic n="link" s={18} /></button>}
      <button type="button" className={k("ib")} aria-label={`Cancelar convite de ${item.email}`} onClick={() => void drop(item.id)}><Ic n="x" s={17} /></button></div>)}</div>
    {Object.keys(links).length > 0 && <div style={{ marginTop: 10 }}><Note i="link">Copie cada link antes de seguir: ele aparece só agora.</Note></div>}{act(<Btn i="right" run={async () => { if (!data.convites.length) return skip; await mark("con"); return () => done("con"); }}>{data.convites.length ? "Concluir" : "Convidar depois"}</Btn>)}</>;
}
