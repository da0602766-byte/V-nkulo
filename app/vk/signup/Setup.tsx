"use client";
import { useEffect, useState } from "react";
import type { AppIconName } from "../../components/AppIcon";
import type { Meeting, SetupData, SetupStep } from "../../lib/community-setup";
import { COMMUNITY_PALETTES, type CommunityPaletteId } from "../../lib/community-theme";
import { navigateDocument } from "../../lib/document-navigation";
import { motionAllowed } from "../../lib/internal-motion";
import { ask } from "../api";
import { Art, communityColors } from "../central/art";
import { copyText } from "../central/Share";
import { HqM, HqPk, LEVELS } from "../face";
import { countAccess } from "../Hier";
import { k } from "../k";
import { PeopleV } from "../Login";
import { accessKeys } from "../manage/Ladder";
import { buzz } from "../nav";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { Btn, Ic, Icn, Tog } from "../ui";
import AreasSheet from "./Areas";
import { Heading, ProjectCard, RULES, SignupFrame } from "./parts";

const FIRST: CommunityPaletteId[] = ["MAR", "VIOLETA", "TERRA", "FOLHA", "CEU", "GRAFITE"];
const LETTERS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"], DAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"], SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const TEAMS: [string, AppIconName, string?][] = [["Louvor", "music", "LOUVOR"], ["Infantil", "kid", "CRIANCAS"], ["Recepção", "door", "RECEPCAO"], ["Mídia", "cam", "MIDIA"], ["Diaconia", "hands", "DIACONIA"], ["Jovens", "star"], ["Intercessão", "book", "INTERCESSAO"], ["Estacionamento", "car", "ESTACIONAMENTO"]];
const hour = (value: string) => `${Number(value.slice(0, 2))}h${value.endsWith("00") ? "" : value.slice(3)}`;
type Change = (next: Partial<SetupData>) => void;
type StepProps = { data: SetupData; change: Change; done: (step: SetupStep, next?: Partial<SetupData>) => void; onClose: () => void };
const mark = (passo: SetupStep) => ask("/api/pilot/montagem", { body: { acao: "FEITO", passo }, fallback: "Não foi possível guardar esta etapa." });

/** Primeira entrada de quem assinou: a comunidade está no ar e falta deixá-la com a cara deles. */
export default function Setup({ data: start }: { data: SetupData }) {
  const [data, setData] = useState(start), [stage, setStage] = useState<"pronto" | "mont">(start.feito.length ? "mont" : "pronto"), [live, setLive] = useState(""), [open, setOpen] = useState<SetupStep | "">("");
  const [draft, setDraft] = useState<Partial<SetupData>>({});
  useEffect(() => {
    if (stage !== "pronto") return;
    let second = 0, timer = 0;
    const first = requestAnimationFrame(() => { second = requestAnimationFrame(() => { setLive("noar pronto"); timer = window.setTimeout(() => setLive("noar pronto foi"), motionAllowed() ? 900 : 0); }); });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); window.clearTimeout(timer); };
  }, [stage]);
  const change: Change = (next) => setData((current) => ({ ...current, ...next }));
  const close = () => { setOpen(""); setDraft({}); };
  const done: StepProps["done"] = (step, next = {}) => { change({ ...next, feito: [...new Set([...data.feito, step])] }); close(); snd("ok"); };
  const seen = { ...data, ...draft }, has = (step: SetupStep) => data.feito.includes(step);
  const card = <ProjectCard p={{ nome: data.nome, cidade: data.cidade, dono: data.dono, nivel: data.nivel, modulos: seen.modulos, paleta: has("cor") || draft.paleta ? seen.paleta : undefined, capa: seen.capa }} />;
  const finish = async () => { await ask("/api/pilot/montagem", { body: { acao: "CONCLUIR" }, fallback: "Não foi possível abrir agora. Tente de novo." }); return () => { snd("pub"); navigateDocument("/painel?view=comunidade"); }; };

  if (stage === "pronto") return <SignupFrame stage="pronto" live={live} left={card} home="/painel" foot={<Btn i="right" onClick={() => { snd("toque"); setStage("mont"); window.scrollTo({ top: 0, behavior: "instant" }); }}>Montar a comunidade</Btn>}>
    <div className={k("fst")}><PeopleV /></div><Heading t={`${data.nome} está no ar`} s={`O projeto é seu, ${data.dono.trim().split(/\s+/)[0]}. Agora deixe tudo com a cara de vocês.`} /></SignupFrame>;

  const several = (total: number, one: string, many: string) => `${total} ${total === 1 ? one : many}`;
  const steps: [SetupStep, AppIconName, string, string][] = [
    ["cor", "cor", "Cores e capa", has("cor") ? `Paleta ${COMMUNITY_PALETTES.find((item) => item.id === data.paleta)?.name || ""}` : "A identidade da comunidade"],
    ["mod", "grid", "Áreas ligadas", has("mod") ? several(data.modulos.length, "área ativa", "áreas ativas") : "Escolha o que vocês vão usar"],
    ["cul", "cal", "Encontros da semana", data.encontros.length ? data.encontros.map((item) => `${SHORT[item.dia]} ${hour(item.hora)}`).join(", ") : "Cultos e reuniões fixas"],
    ["min", "flag", "Primeiros ministérios", data.ministerios.length ? `${data.ministerios.slice(0, 3).join(", ")}${data.ministerios.length > 3 ? ` e mais ${data.ministerios.length - 3}` : ""}` : "Equipes que já servem"],
    ["con", "link", "Convidar e dar a hierarquia", data.convites.length ? several(data.convites.length, "convite pronto", "convites prontos") : "Quem ajuda você a cuidar"],
  ];
  // Encontros e ministérios dependem de áreas que podem estar fora do plano ou desligadas.
  const begin = (step: SetupStep) => {
    const need = step === "cul" ? "events" as const : step === "min" ? "ministries" as const : null;
    if (need && !data.modulos.includes(need)) { say({ snd: "erro", i: "lock", t: need === "events" ? "A área Eventos está desligada" : "A área Ministérios está desligada", s: data.plano.modulos.includes(need) ? "Ligue em “Áreas ligadas” e volte aqui" : `Não faz parte do plano ${data.plano.nome}` }); return; }
    setOpen(step);
  };
  const props = { data, change, done, onClose: close }, total = data.feito.length;
  return <SignupFrame stage="mont" turn="sf" left={card} caption="Assim todos vão ver" home="/painel" foot={<Btn i="right" run={finish}>Abrir a comunidade</Btn>}>
    <div className={k("row between")}><h1 className={k("g")} tabIndex={-1}>Monte do seu jeito</h1><span className={k("aro")} style={{ "--p": total / 5 } as React.CSSProperties} role="img" aria-label={`${total} de 5 ajustes prontos`}><b className={k("num")}>{total}/5</b></span></div>
    <p className={k("mute")} style={{ margin: "6px 0 12px" }}>Cinco ajustes rápidos. Dá para mudar tudo depois.</p>
    <div className={k("list")}>{steps.map(([step, icon, title, text]) => <button key={step} type="button" className={k("item ln2", has(step) && "feito")} onClick={() => begin(step)}><Icn n={has(step) ? "check" : icon} s={20} c={has(step) ? "ok" : "v"} /><span className={k("g")}><b className={k("b")}>{title}</b><span className={k("mute sm")}>{text}</span></span><Ic n="next" s={16} c="mute" /></button>)}</div>
    {open === "cor" && <Colors {...props} card={(paleta, capa) => <ProjectCard p={{ nome: data.nome, cidade: data.cidade, dono: data.dono, nivel: data.nivel, modulos: data.modulos, paleta, capa }} />} onDraft={setDraft} />}
    {open === "mod" && <AreasSheet start={data.modulos} plan={data.plano} onDraft={(modulos) => setDraft({ modulos })} onSaved={(modulos) => done("mod", { modulos })} onClose={close} />}
    {open === "cul" && <Meetings {...props} />}{open === "min" && <Teams {...props} />}{open === "con" && <Invites {...props} />}
  </SignupFrame>;
}

function Colors({ data, done, onClose, card, onDraft }: StepProps & { card: (palette: CommunityPaletteId, cover: 0 | 1 | 2) => React.ReactNode; onDraft: (next: Partial<SetupData>) => void }) {
  const [look, setLook] = useState({ paleta: data.feito.includes("cor") ? data.paleta : FIRST[0], capa: data.capa });
  const pick = (next: Partial<typeof look>) => { const value = { ...look, ...next }; setLook(value); onDraft(value); snd("toque"); buzz(6); };
  const save = async () => { await ask("/api/pilot/community-theme", { method: "PATCH", body: { paletteId: look.paleta, cover: look.capa }, fallback: "Não foi possível salvar as cores." }); await mark("cor"); return () => done("cor", look); };
  return <Sheet full t="Cores e capa" onClose={onClose} foot={<Btn i="check" run={save}>Usar estas cores</Btn>}>
    <div className={k("mtp")}>{card(look.paleta, look.capa)}</div><div className={k("lab")} style={{ margin: "18px 0 10px" }}>Paleta</div>
    <div className={k("pals")}>{FIRST.map((id) => { const [a, b, d] = communityColors(id), on = look.paleta === id; return <button key={id} type="button" className={on ? k("on") : undefined} aria-pressed={on} onClick={() => pick({ paleta: id })}><i style={{ background: `linear-gradient(120deg,${a} 45%,${b} 45% 75%,${d} 75%)` }} />{COMMUNITY_PALETTES.find((item) => item.id === id)?.name}</button>; })}</div>
    <div className={k("lab")} style={{ margin: "18px 0 10px" }}>Desenho da capa</div>
    <div className={k("caps")}>{([0, 1, 2] as const).map((kind) => <button key={kind} type="button" className={look.capa === kind ? k("on") : undefined} aria-pressed={look.capa === kind} aria-label={`Desenho ${kind + 1}`} onClick={() => pick({ capa: kind })}><Art c={communityColors(look.paleta)} k={kind} /></button>)}</div></Sheet>;
}

function Meetings({ data, done, onClose }: StepProps) {
  const [list, setList] = useState<Meeting[]>(data.encontros), [day, setDay] = useState(0), [time, setTime] = useState("19:00");
  const add = () => {
    if (!/^\d{2}:\d{2}$/.test(time)) { say({ snd: "erro", i: "info", t: "Escolha o horário" }); return; }
    if (list.some((item) => item.dia === day && item.hora === time)) return;
    if (list.length >= 14) { say({ i: "info", t: "São até 14 encontros aqui", s: "Os outros você cria no Calendário" }); return; }
    setList([...list, { dia: day, hora: time }].sort((a, b) => a.dia - b.dia || a.hora.localeCompare(b.hora))); snd("ok");
  };
  const save = async () => { const result = await ask<{ encontros: Meeting[] }>("/api/pilot/montagem", { body: { acao: "ENCONTROS", encontros: list }, fallback: "Não foi possível criar os encontros." }); return () => done("cul", { encontros: result.encontros }); };
  return <Sheet t="Encontros da semana" onClose={onClose} foot={<Btn i="check" disabled={!list.length} run={save}>Salvar encontros</Btn>}>
    <div className={k("week cur")}>{LETTERS.map((letter, index) => <button key={index} type="button" className={day === index ? k("on") : undefined} aria-pressed={day === index} aria-label={DAYS[index]} onClick={() => { setDay(index); snd("toque"); buzz(6); }}>{letter}</button>)}</div>
    <div className={k("row")} style={{ margin: "14px 0" }}><label className={k("field g")}><span className={k("sr")}>Horário</span><input type="time" value={time} onChange={(event) => setTime(event.target.value)} /></label><Btn c="k" i="plus" onClick={add}>Adicionar</Btn></div>
    <div className={k("list")}>{list.map((item) => <div key={`${item.dia} ${item.hora}`} className={k("item ln2")}><Icn n="cal" s={20} c="v" /><b className={k("b g")}>{DAYS[item.dia]}, {hour(item.hora)}</b><button type="button" className={k("ib")} aria-label={`Tirar ${DAYS[item.dia]}, ${hour(item.hora)}`} onClick={() => setList(list.filter((other) => other !== item))}><Ic n="x" s={17} /></button></div>)}</div>
    {list.length ? <p className={k("mute sm")} style={{ marginTop: 10 }}>As próximas 8 semanas entram no calendário de todos.</p> : <p className={k("mute")}>Eles já nascem no calendário de todos.</p>}</Sheet>;
}

function Teams({ data, change, done, onClose }: StepProps) {
  const [picked, setPicked] = useState<string[]>([]), [other, setOther] = useState("");
  const { ministerios: ready, plano: { ministerios: limit } } = data, total = ready.length + picked.length, full = limit !== null && total >= limit;
  const same = (a: string, b: string) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }) === 0;
  const names = [...TEAMS.map(([name]) => name), ...[...ready, ...picked].filter((name) => !TEAMS.some(([team]) => same(team, name)))];
  const turn = (name: string) => { setPicked(picked.includes(name) ? picked.filter((item) => item !== name) : [...picked, name]); buzz(8); snd("toque"); };
  const add = () => { const name = other.trim(); if (name.length < 2) return; if (![...ready, ...picked].some((item) => same(item, name))) setPicked([...picked, TEAMS.find(([team]) => same(team, name))?.[0] || name]); setOther(""); snd("ok"); };
  const save = async () => {
    const made: string[] = [];
    try {
      for (const nome of picked) { await ask("/api/pilot/ministerios", { body: { nome, categoria: TEAMS.find(([team]) => team === nome)?.[2] || "OUTRO", status: "ATIVO", responsavelUsuarioId: data.userId }, fallback: `Não foi possível criar ${nome}.` }); made.push(nome); }
      await mark("min");
    } catch (error) { change({ ministerios: [...ready, ...made] }); setPicked(picked.filter((nome) => !made.includes(nome))); throw error; }
    return () => done("min", { ministerios: [...ready, ...made] });
  };
  return <Sheet t="Primeiros ministérios" x={<span className={k("mute sm num")}>{total}{limit !== null && ` de ${limit}`}</span>} onClose={onClose} foot={<Btn i="check" disabled={!picked.length} run={save}>Criar ministérios</Btn>}>
    <div className={k("mmg")}>{names.map((name) => { const exists = ready.some((item) => same(item, name)), on = exists || picked.includes(name); return <button key={name} type="button" className={on ? k("on") : undefined} aria-pressed={on} disabled={exists || (full && !on)} onClick={() => turn(name)}><Ic n={TEAMS.find(([team]) => same(team, name))?.[1] || "flag"} s={23} /><span>{name}</span></button>; })}</div>
    {full ? <p className={k("mute sm")} style={{ marginTop: 12 }}>Seu plano inclui {limit} {limit === 1 ? "ministério" : "ministérios"}.</p>
      : <div className={k("row")} style={{ marginTop: 14 }}><label className={k("field g")}><span className={k("sr")}>Outro ministério</span><input maxLength={60} placeholder="Outro ministério" value={other} onChange={(event) => setOther(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); add(); } }} /></label><Btn c="s" onClick={add}>Adicionar</Btn></div>}
    <p className={k("mute sm")} style={{ marginTop: 12 }}>Você começa como responsável por eles e passa para outra pessoa quando quiser.</p></Sheet>;
}

function Invites({ data, change, done, onClose }: StepProps) {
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
  return <Sheet t="Convidar e dar a hierarquia" onClose={onClose} foot={<Btn i="check" disabled={!data.convites.length} run={async () => { await mark("con"); return () => done("con"); }}>Concluir</Btn>}>
    <label className={k("field")}><span>E-mail</span><input type="email" inputMode="email" autoComplete="off" maxLength={180} placeholder="nome@exemplo.com" value={email} onChange={(event) => { setEmail(event.target.value); setError(""); }} /></label><span className={k("er")} role="alert">{error}</span>
    <div style={{ margin: "10px 0 4px" }}><HqPk value={level} onPick={(next) => { setLevel(next); snd("toque"); buzz(6); }} /></div>
    <p className={k("mute sm")} style={{ margin: "8px 0" }}>{data.niveis ? `Entra com ${countAccess(total)}.` : `Entra como ${LEVELS[level]}.`}</p>
    <div className={k("card")} style={{ padding: "4px 16px", marginBottom: 12 }}><Tog t="Também administra a comunidade" on={admin} go={setAdmin} /></div><Btn c="k w" i="plus" run={create}>Criar convite</Btn>
    <div className={k("list")} style={{ marginTop: 14 }}>{data.convites.map((item) => <div key={item.id} className={k("item ln2")}><HqM h={item.nivel} z={38} /><span className={k("g")}><b className={k("b cut")}>{item.email}</b><span className={k("mute sm")}>{LEVELS[item.nivel]}{item.admin && " e administrador"} · um uso, vale 3 dias</span></span>
      {links[item.id] && <button type="button" className={k("ib")} aria-label={`Copiar o convite de ${item.email}`} onClick={() => void copyText(links[item.id], "Convite copiado", "Envie para a pessoa convidada")}><Ic n="link" s={18} /></button>}
      <button type="button" className={k("ib")} aria-label={`Cancelar convite de ${item.email}`} onClick={() => void drop(item.id)}><Ic n="x" s={17} /></button></div>)}</div>
    {Object.keys(links).length > 0 && <p className={k("mute sm")} style={{ marginTop: 8 }}>Copie cada link antes de sair desta tela: ele aparece só agora.</p>}</Sheet>;
}
