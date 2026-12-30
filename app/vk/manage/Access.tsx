"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ask, isAbort } from "../api";
import { copyText } from "../central/Share";
import { Av, HqPk, LEVELS } from "../face";
import { countAccess } from "../Hier";
import { k } from "../k";
import { sendLater } from "../later";
import { buzz } from "../nav";
import { plain } from "../people/model";
import { say } from "../say";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { ago, moment } from "../time";
import { Block, Btn, Chips, Ic, Icn, Note, Tag, Tog } from "../ui";
import { accessKeys, type Levels } from "./Ladder";
import { Failed, Inline, Loading, Section } from "./parts";

type Invite = { id: number; email: string; papel: string; status: string; expira_em: string; usado_em: string | null; nivel: number };
type Link = { id: number; path: string; title: string; opensAt: string; closesAt: string; state: "AGUARDANDO" | "ABERTO" | "ENCERRADO" | "CANCELADO"; originCommunityName: string; totalSubmissions: number; maxUses: number; autoDelete: boolean };
type Submission = { id: number; linkId: number; fullName: string; email: string; cpf: string; cep: string; birthDate: string; anointing: string; photoUrl: string; ministryData: Record<string, unknown>; submittedAt: string; communityName: string; ministryName: string };
type Links = { links: Link[]; submissions: Submission[] };
type Ladder = { levels?: Levels; modules?: string[] };
const HOURS = [["24", "1 dia"], ["72", "3 dias"], ["168", "7 dias"]] as const;
type Hours = (typeof HOURS)[number][0];
const ROLE: Record<string, string> = { ADMIN_COMUNIDADE: " e administrador", LIDER: " e liderança" };
const STATE = { AGUARDANDO: "Programado", ABERTO: "Aberto", ENCERRADO: "Encerrado", CANCELADO: "Cancelado" };
const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const day = (value: string) => moment(value).toLocaleDateString("pt-BR", { day: "numeric", month: "long" });
const dayHour = (value: string) => `${day(value)}, ${moment(value).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
const inHours = (hours: number) => hours < 1 ? "vence em menos de 1 hora" : hours < 24 ? `vence em ${Math.round(hours)} ${Math.round(hours) === 1 ? "hora" : "horas"}` : `vence em ${Math.round(hours / 24)} ${Math.round(hours / 24) === 1 ? "dia" : "dias"}`;
const input = (value: Date) => new Date(value.getTime() - value.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const words = (value: string) => value.toLocaleLowerCase("pt-BR").split("_").filter(Boolean).map((part) => part[0].toLocaleUpperCase("pt-BR") + part.slice(1)).join(" ");

/**
 * Convites pessoais e, para a assinante, o link de cadastro. O convite já pode
 * trazer o nível; o servidor confere de novo quem o deu na hora do aceite.
 */
export default function Access({ now, owner, top, onChanged }: { now: number; owner: { community: boolean; any: boolean }; top: (levels: Levels) => number; onChanged: () => void }) {
  const [invites, setInvites] = useState<Invite[] | null>(null), [error, setError] = useState(""), [ladder, setLadder] = useState<Ladder>({});
  const [level, setLevel] = useState(0), [admin, setAdmin] = useState(false), [leads, setLeads] = useState(false), [email, setEmail] = useState(""), [hours, setHours] = useState<Hours>("24");
  const [ready, setReady] = useState<{ url: string; email: string; when: string } | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const load = useCallback((signal?: AbortSignal) => ask<{ invites: Invite[] }>("/api/pilot/convites", { signal, fallback: "Os convites não abriram agora." }).then((data) => { setInvites(data.invites); setError(""); }), []);
  useEffect(() => {
    const controller = new AbortController(), { signal } = controller;
    load(signal).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    ask<Ladder>("/api/pilot/hierarquia", { signal }).then(setLadder).catch(() => undefined);
    return () => controller.abort();
  }, [load]);

  const highest = ladder.levels ? top(ladder.levels) : 0;
  const keys = ladder.levels ? accessKeys(ladder.modules || []).filter((key) => ladder.levels![key] <= level).length : 0;
  const create = async () => {
    const to = email.trim();
    if (!MAIL.test(to)) { field.current?.focus(); say({ snd: "erro", i: "info", t: "Digite um e-mail válido" }); return false as const; }
    const made = await ask<{ inviteUrl: string }>("/api/pilot/convites", { body: { email: to, papel: admin ? "ADMIN_COMUNIDADE" : leads && level < 4 ? "LIDER" : "MEMBRO", nivel: level, horas: Number(hours) }, fallback: "Não foi possível criar o convite." });
    void load().catch(() => undefined); onChanged();
    return () => { snd("ok"); setEmail(""); setReady({ url: made.inviteUrl, email: to, when: inHours(Number(hours)) }); };
  };
  const revoke = (invite: Invite) => {
    const put = (status: string) => setInvites((current) => current && current.map((item) => item.id === invite.id ? { ...item, status } : item));
    put("REVOGADO");
    const cancel = sendLater("/api/pilot/convites", "PATCH", { id: invite.id }, { done: onChanged, failed: () => put("PENDENTE") });
    say({ i: "x", t: "Convite revogado", s: "O link deixa de funcionar", l: "Desfazer", f: () => { cancel(); put("PENDENTE"); } });
  };
  const open = (invite: Invite) => invite.status === "PENDENTE" && (!now || moment(invite.expira_em).getTime() > now);
  const life = (invite: Invite) => open(invite) ? now ? inHours((moment(invite.expira_em).getTime() - now) / 3600000) : "" : invite.status === "ACEITO" ? `usado ${ago(invite.usado_em, now)}`.trim() : invite.status === "REVOGADO" ? "revogado" : "venceu sem uso";
  const action = <Btn i="link" run={create}>Criar convite</Btn>;
  return <Section t="Convites e cadastro" actions={{ main: action }} placed>
    <HqPk value={level} to={highest} onPick={(next) => { setLevel(next); snd("toque"); buzz(6); }} />
    <p className={k("mute sm")} style={{ marginTop: 8 }}>{level ? `Entra como ${LEVELS[level]}, com ${countAccess(keys)}.` : "Entra como Membro e pode subir depois."}</p>
    {owner.any && <div className={k("card")} style={{ padding: "4px 16px", marginTop: 10 }}><Tog t="Também administra a comunidade" on={admin} go={setAdmin} />{level < 4 && !admin && <Tog t="Já entra na liderança" s="Vê o painel da própria equipe" on={leads} go={setLeads} />}</div>}
    {owner.any && admin && <div style={{ marginTop: 12 }}><Note c="warn" i="alert">Administradores mudam configurações e acessos. Convide só quem você conhece.</Note></div>}
    <label className={k("field")} style={{ marginTop: 16 }}><span>E-mail de quem vai receber</span><input ref={field} type="email" inputMode="email" autoComplete="off" maxLength={254} placeholder="nome@exemplo.com" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
    <div className={k("lab")} style={{ marginTop: 16 }}>Validade</div><Chips label="Validade" at={hours} go={setHours} items={HOURS.map(([id, t]) => ({ id, t }))} />
    <Inline>{action}</Inline>
    {owner.community && <Signup now={now} />}
    <Block t="Convites enviados">{!invites ? error ? <Failed error={error} retry={() => { setError(""); void load().catch((cause) => setError((cause as Error).message)); }} /> : <Loading label="Carregando os convites" rows={2} /> : invites.length ? <div className={k("list")}>{invites.map((invite) => <div key={invite.id} className={k("item ln2")}><Icn n="link" s={19} c={open(invite) ? "v" : ""} />
      <span className={k("g")}><b className={k("b cut")} style={{ display: "block" }}>{invite.email}</b><span className={k("mute sm")}>{[`${LEVELS[invite.nivel]}${ROLE[invite.papel] || ""}`, life(invite)].filter(Boolean).join(" · ")}</span></span>
      {open(invite) ? <button type="button" className={k("link")} style={{ color: "var(--bad)" }} onClick={() => revoke(invite)} aria-label={`Revogar o convite de ${invite.email}`}>Revogar</button> : <Tag>Encerrado</Tag>}</div>)}</div> : <p className={k("mute")} style={{ padding: "4px 0 10px" }}>Nenhum convite enviado ainda.</p>}</Block>
    {ready && <Sheet t="Convite pronto" onClose={() => setReady(null)} foot={<Btn i="link" onClick={() => void copyText(ready.url, "Convite copiado", "Envie para a pessoa convidada")}>Copiar link</Btn>}>
      <div className={k("lnk")}><span className={k("cut")}>{ready.url.replace(/^https?:\/\//, "")}</span></div><p className={k("mute sm")} style={{ marginTop: 10, overflowWrap: "anywhere" }}>Vale para um uso, só para {ready.email}, e {ready.when}. O link aparece só agora: copie antes de fechar.</p></Sheet>}
  </Section>;
}

type Draft = { id: number; title: string; opensAt: string; closesAt: string; maxUses: string; autoDelete: boolean };
/** Link de cadastro: a pessoa preenche a própria ficha e a assinante confere. */
function Signup({ now }: { now: number }) {
  const [data, setData] = useState<Links | null>(null), [error, setError] = useState(""), [draft, setDraft] = useState<Draft | null>(null), [closing, setClosing] = useState<Link | null>(null);
  const [picked, setPicked] = useState(0), [removing, setRemoving] = useState(false), [term, setTerm] = useState(""), [record, setRecord] = useState(0);
  const load = useCallback((signal?: AbortSignal) => ask<Links>("/api/pilot/cadastros-membros", { signal, fallback: "Os links de cadastro não abriram agora." }).then((next) => { setData(next); setError(""); }), []);
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, [load]);
  const live = (link: Link) => link.state === "ABERTO" || link.state === "AGUARDANDO";
  const main = data?.links.find((link) => link.state === "ABERTO") || data?.links.find(live), others = data?.links.filter((link) => link !== main) || [], link = data?.links.find((item) => item.id === picked);
  const copy = (item: Link) => void copyText(new URL(item.path, window.location.origin).toString(), "Link copiado", "Quem abrir preenche o próprio cadastro");
  const seats = (item: Link) => `${item.totalSubmissions} de ${item.maxUses} ${item.maxUses === 1 ? "vaga" : "vagas"}`;
  const about = (item: Link) => item.state === "AGUARDANDO" ? `Abre em ${dayHour(item.opensAt)}` : item.state === "ABERTO" ? `Aberto até ${day(item.closesAt)} · ${seats(item)}` : `${STATE[item.state]} · ${item.totalSubmissions} ${item.totalSubmissions === 1 ? "cadastro" : "cadastros"}`;
  const fresh = (title: string): Draft => { const start = new Date(), end = new Date(start.getTime() + 7 * 86400000); return { id: 0, title, opensAt: input(start), closesAt: input(end), maxUses: "50", autoDelete: true }; };
  const edit = (item: Link): Draft => ({ id: item.id, title: item.title, opensAt: input(moment(item.opensAt)), closesAt: input(moment(item.closesAt)), maxUses: String(item.maxUses), autoDelete: item.autoDelete });

  const [busy, setBusy] = useState(false);
  const start = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const now = new Date();
      await ask("/api/pilot/cadastros-membros", { body: { title: "Cadastro de membros", opensAt: now.toISOString(), closesAt: new Date(now.getTime() + 7 * 86400000).toISOString(), maxUses: 50, autoDelete: true }, fallback: "O cadastro não abriu agora." });
      await load(); say({ i: "link", t: "Cadastro por link aberto" });
    } catch (cause) { say({ snd: "erro", i: "alert", t: (cause as Error).message }); } finally { setBusy(false); }
  };
  /** Fechar um link que se limpa sozinho apagaria os cadastros junto: guardar é o padrão. */
  const close = async (item: Link, keep: boolean) => {
    if (keep && item.autoDelete) await ask("/api/pilot/cadastros-membros", { method: "PATCH", body: { id: item.id, title: item.title, opensAt: item.opensAt, closesAt: item.closesAt, autoDelete: false } });
    await ask("/api/pilot/cadastros-membros", { method: "PATCH", body: { id: item.id, action: "CANCEL" }, fallback: "O cadastro não fechou agora." });
    await load();
    return () => { setClosing(null); setPicked(0); say({ i: "link", t: "Cadastro por link fechado", s: item.totalSubmissions ? keep ? "Os cadastros recebidos continuam guardados" : "Os cadastros recebidos foram apagados" : undefined }); };
  };
  const shut = (item: Link) => { if (item.autoDelete && item.totalSubmissions) setClosing(item); else void close(item, true).then((done) => done()).catch((cause) => say({ snd: "erro", i: "alert", t: (cause as Error).message })); };
  const save = async () => {
    if (!draft) return false as const;
    const opens = new Date(draft.opensAt), closes = new Date(draft.closesAt), uses = Number(draft.maxUses);
    if (draft.title.trim().length < 3) throw new Error("Dê um nome para o link.");
    if (Number.isNaN(opens.getTime()) || Number.isNaN(closes.getTime()) || closes.getTime() - opens.getTime() < 5 * 60000) throw new Error("O fechamento precisa vir depois da abertura.");
    if (!Number.isInteger(uses) || uses < 1 || uses > 10000) throw new Error("Use de 1 a 10.000 cadastros.");
    await ask("/api/pilot/cadastros-membros", { method: draft.id ? "PATCH" : "POST", body: { ...(draft.id ? { id: draft.id } : {}), title: draft.title.trim(), opensAt: opens.toISOString(), closesAt: closes.toISOString(), maxUses: uses, autoDelete: draft.autoDelete }, fallback: "O período não foi salvo." });
    await load();
    return () => { setDraft(null); setPicked(0); say({ i: "check", t: draft.id ? "Período atualizado" : "Link de cadastro criado" }); };
  };
  const query = plain(term.trim()), found = (data?.submissions || []).filter((item) => !query || plain(`${item.fullName} ${item.communityName} ${item.ministryName}`).includes(query)), person = data?.submissions.find((item) => item.id === record);
  const facts = person ? [["E-mail", person.email], ["CPF", person.cpf || "Não informado"], ["CEP", person.cep], ["Nascimento", person.birthDate ? moment(person.birthDate).toLocaleDateString("pt-BR", { dateStyle: "medium" }) : "Não informado"], ["Unção", words(person.anointing)], ["Dias disponíveis", Array.isArray(person.ministryData.availableDays) && person.ministryData.availableDays.length ? person.ministryData.availableDays.join(", ") : "A combinar"],
    ["Período", words(String(person.ministryData.preferredPeriod || "FLEXIVEL"))], ["Função", String(person.ministryData.functionName || "A definir")]] : [];

  return <>
    <Block t="Link de cadastro" link={data && <button type="button" className={k("link")} onClick={() => setDraft(fresh(""))}>Novo link</button>}>
      {!data ? error ? <Failed error={error} retry={() => { setError(""); void load().catch((cause) => setError((cause as Error).message)); }} /> : <Loading label="Carregando o link de cadastro" rows={1} /> : <><div className={k("card")} style={{ padding: "4px 16px" }}><Tog t="Receber cadastros por link" s={main ? about(main) : "Fechado"} on={Boolean(main)} disabled={busy} go={(on) => on ? void start() : main && shut(main)} />
        {main && <div className={k("row rise")} style={{ padding: "4px 0 14px", gap: 8 }}><Btn c="s sml" i="link" onClick={() => copy(main)}>Copiar link</Btn><Btn c="s sml" onClick={() => setDraft(edit(main))}>Ajustar período</Btn></div>}</div>
        {others.length > 0 && <div className={k("list")} style={{ marginTop: 6 }}>{others.map((item) => <button key={item.id} type="button" className={k("item ln2")} onClick={() => setPicked(item.id)}><Icn n="link" s={19} c={live(item) ? "v" : ""} /><span className={k("g")}><b className={k("b cut")} style={{ display: "block" }}>{item.title}</b><span className={k("mute sm")}>{about(item)}</span></span><Ic n="next" s={16} c="mute" /></button>)}</div>}</>}
    </Block>
    {data && data.submissions.length > 0 && <Block t="Cadastros recebidos">
      {data.submissions.length > 5 && <label className={k("search")}><Ic n="search" /><input type="search" placeholder="Nome, comunidade ou ministério" aria-label="Buscar cadastro" value={term} onChange={(event) => setTerm(event.target.value)} /></label>}
      <div className={k("list")}>{found.map((item) => <button key={item.id} type="button" className={k("item ln2")} onClick={() => setRecord(item.id)}><Av p={{ id: item.id, nome: item.fullName, foto: item.photoUrl || null }} z={42} /><span className={k("g")}><b className={k("b")}>{item.fullName}</b><span className={k("mute sm")}>{[item.ministryName, ago(item.submittedAt, now)].filter(Boolean).join(" · ")}</span></span><Ic n="next" s={16} c="mute" /></button>)}</div>
      {!found.length && <p className={k("mute")} style={{ padding: "14px 4px" }}>Nenhum cadastro com esse nome.</p>}</Block>}
    {draft && <Sheet t={draft.id ? "Ajustar período" : "Novo link de cadastro"} onClose={() => setDraft(null)} foot={<Btn run={save}>{draft.id ? "Salvar" : "Criar link"}</Btn>}><div className={k("stack")}>
      <label className={k("field")}><span>Fecha em</span><input type="datetime-local" value={draft.closesAt} onChange={(event) => setDraft({ ...draft, closesAt: event.target.value })} /></label>
      <label className={k("field")}><span>Máximo de cadastros</span><input type="number" inputMode="numeric" min={1} max={10000} value={draft.maxUses} onChange={(event) => setDraft({ ...draft, maxUses: event.target.value })} /></label>
      <Tog t="Limpar cadastros vencidos" s="Apaga sozinho depois do prazo" on={draft.autoDelete} go={(autoDelete) => setDraft({ ...draft, autoDelete })} />
      <label className={k("field")}><span>Nome do link</span><input maxLength={100} placeholder="Cadastro de membros" value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
      <label className={k("field")}><span>Abre em</span><input type="datetime-local" value={draft.opensAt} onChange={(event) => setDraft({ ...draft, opensAt: event.target.value })} /></label>
      <p className={k("mute sm")}>O prazo entre abrir e fechar vai até 30 dias.</p></div></Sheet>}
    {closing && <Sheet pop t="Fechar o cadastro?" onClose={() => setClosing(null)} foot={<><Btn c="bad" run={() => close(closing, false)}>Fechar e apagar</Btn><Btn run={() => close(closing, true)}>Guardar e fechar</Btn></>}>
      <p>Este link se limpa sozinho, e {closing.totalSubmissions === 1 ? "1 cadastro já chegou" : `${closing.totalSubmissions} cadastros já chegaram`} por ele. Você quer guardar o que recebeu?</p></Sheet>}
    {link && !draft && !closing && <Sheet t={link.title} onClose={() => { setPicked(0); setRemoving(false); }} onBack={removing ? () => setRemoving(false) : undefined} stepKey={removing ? "apagar" : "link"} foot={removing ? <><Btn c="s" onClick={() => setRemoving(false)}>Voltar</Btn><Btn c="bad" run={async () => { await ask("/api/pilot/cadastros-membros", { method: "DELETE", body: { id: link.id }, fallback: "O link não foi excluído." }); await load(); return () => { setPicked(0); setRemoving(false); say({ i: "trash", t: "Link excluído" }); }; }}>Excluir de vez</Btn></>
      : live(link) ? <><Btn c="s fix" onClick={() => setDraft(edit(link))}>Ajustar</Btn><Btn i="link" onClick={() => copy(link)}>Copiar link</Btn></> : undefined}>
      {removing ? <p>{link.totalSubmissions ? `O link e ${link.totalSubmissions === 1 ? "o cadastro recebido" : `os ${link.totalSubmissions} cadastros recebidos`} por ele somem de vez. Não dá para desfazer.` : "O link some de vez. Não dá para desfazer."}</p> : <>
        <p className={k("mute")}>{STATE[link.state]} · de {dayHour(link.opensAt)} até {dayHour(link.closesAt)}</p><p className={k("mute")} style={{ marginTop: 6 }}>{seats(link)}{link.originCommunityName && ` · ${link.originCommunityName}`}</p>
        <div style={{ marginTop: 18 }}>{live(link) ? <Btn c="s w" i="lock" onClick={() => shut(link)}>Fechar este link</Btn> : <Btn c="bad w" i="trash" onClick={() => setRemoving(true)}>Excluir o link</Btn>}</div></>}</Sheet>}
    {person && <Sheet t={person.fullName} onClose={() => setRecord(0)}><div className={k("row")} style={{ gap: 14, marginBottom: 12 }}><Av p={{ id: person.id, nome: person.fullName, foto: person.photoUrl || null }} z={64} /><span className={k("g")}><b className={k("b")} style={{ display: "block" }}>{person.ministryName}</b><span className={k("mute sm")}>{person.communityName} · enviado em {dayHour(person.submittedAt)}</span></span></div>
      <div className={k("list")}>{facts.map(([name, value]) => <div key={name} className={k("item ln2")}><span className={k("g mute")}>{name}</span><b className={k("b")} style={{ textAlign: "right", overflowWrap: "anywhere", maxWidth: "62%" }}>{value || "Não informado"}</b></div>)}</div></Sheet>}
  </>;
}
