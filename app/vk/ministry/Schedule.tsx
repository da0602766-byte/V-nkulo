"use client";
import { useMemo, useState, type FormEvent } from "react";
import { compareLoad } from "../../lib/ministry-recurrence";
import { openArea } from "../../lib/open-area";
import { ministryLook } from "../central/art";
import { Av, face, first, HqL } from "../face";
import { k } from "../k";
import { buzz } from "../nav";
import Page from "../page";
import { say, sayError } from "../say";
import PlaceField from "../Place";
import Sheet from "../Sheet";
import { Decline, hour, type Respond } from "../Trip";
import { cap, moment } from "../time";
import { Block, Btn, Empty, Hold, Ic, Icn, Item, Note, Opt, Tag } from "../ui";
import { Answer, Checks, LinkItems, Person, Songs } from "./parts";
import { AccessSheet, ShareSchedule } from "./Share";
import CheckSongs from "./CheckSongs";
import SongFinder from "./SongFinder";
import SongLine, { SongPick } from "./SongLine";
import { MAX_LINKS } from "./songs";
import { arrival, crew, dayText, hourText, localInput, over, plural, STATUS, thread, type Assignment, type Link, type Ministry, type Schedule, type Volunteer } from "./model";
import type { Store } from "./store";

type Open = "" | "menu" | "share" | "access" | "edit" | "cant" | "cancel" | "delete" | "add" | "steps" | "songs";

/** Quem pode entrar no lugar: livres no horário primeiro, depois quem serviu menos. */
export function candidates(store: Store, ministry: Ministry | undefined, schedule: Pick<Schedule, "id" | "inicia_em" | "termina_em"> & { designacoes?: Assignment[] }) {
  const from = moment(schedule.inicia_em).getTime(), to = moment(schedule.termina_em).getTime();
  const inside = new Set((schedule.designacoes || []).filter((item) => ["PENDENTE", "CONFIRMADA"].includes(item.status) || item.is_mine).map((item) => item.usuario_id));
  return (ministry?.voluntarios || []).filter((person) => !inside.has(person.usuario_id)).map((person) => {
    const clash = store.schedules.find((item) => item.id !== schedule.id && !["CANCELADA", "ENCERRADA", "RASCUNHO"].includes(item.status) && moment(item.inicia_em).getTime() < to && moment(item.termina_em).getTime() > from
      && item.designacoes.some((other) => other.usuario_id === person.usuario_id && ["PENDENTE", "CONFIRMADA"].includes(other.status)));
    return { person, clash, full: person.escalas_ativas >= person.limite_escalas };
  }).sort((left, right) => Number(Boolean(left.clash || left.full)) - Number(Boolean(right.clash || right.full)) || compareLoad(left.person, right.person));
}
export const loadText = (person: Volunteer) => person.escalas_ativas ? `${plural(person.escalas_ativas, "escala marcada", "escalas marcadas")}` : "Sem outra escala marcada";

export default function ScheduleView({ store, schedule, ministry, now, respond, permissions, onBack, onRepeat }: {
  store: Store; schedule: Schedule; ministry?: Ministry; now: number; respond: Respond; permissions: string[]; communityName: string; onBack: () => void; onRepeat: () => void;
}) {
  const [open, setOpen] = useState<Open>(""), [person, setPerson] = useState<Assignment | null>(null), [swap, setSwap] = useState<Assignment | null>(null), [links, setLinks] = useState<{ t: string; list: Link[] } | null>(null);
  const manage = Boolean(schedule.can_manage), look = ministryLook(schedule.ministerio_categoria), team = crew(schedule), ok = team.filter((item) => item.status === "CONFIRMADA").length;
  const checks = (store.checks || []).filter((item) => item.escala_id === schedule.id), done = over(schedule, now), mine = schedule.designacoes.find((item) => Boolean(item.is_mine));
  const waiting = team.filter((item) => item.status === "PENDENTE").length, live = schedule.status === "PUBLICADA", draft = schedule.status === "RASCUNHO", meet = arrival(schedule);
  const [tone, status] = STATUS[schedule.status] || ["", "Rascunho"], start = moment(schedule.inicia_em), nodes = thread(schedule, now), at = nodes.findIndex((node) => !node.done);
  const address = `/api/pilot/escalas/${schedule.id}`, close = () => setOpen(""), canSteps = manage || Boolean(mine);
  const answerable = Boolean(mine) && live && !done;

  const confirm = async () => { await respond(schedule.id, "CONFIRMADA"); say({ i: "cal", t: "Presença confirmada", s: `${cap(start.toLocaleDateString("pt-BR", { weekday: "long" }))}${meet ? `, chegar às ${hourText(meet)}` : ""}` }); };
  const remind = async () => { const result = await store.act<{ lembrados?: number }>(address, { acao: "LEMBRAR_PENDENTES" }, "PATCH", "Os lembretes não saíram agora."); say({ i: "bell", t: "Lembrete enviado", s: `Só para quem ainda não respondeu: ${plural(result.lembrados || waiting, "pessoa", "pessoas")}` }); };
  const publish = async () => { await store.act(address, { acao: "PUBLICAR" }, "PATCH", "Não foi possível publicar a escala."); say({ i: look.i, snd: "pub", t: "Escala publicada", s: `${schedule.ministerio_nome} · ${plural(team.length, "pessoa avisada", "pessoas avisadas")}` }); };
  const mark = async (step: NonNullable<(typeof nodes)[number]["step"]>) => {
    const next = !step.feito;
    const paint = (value: boolean) => store.patchSchedule(schedule.id, (item) => ({ ...item, fio_etapas: item.fio_etapas.map((other) => other.id === step.id ? { ...other, feito: value } : other) }));
    buzz(10); paint(next);
    try { await store.act(address, { acao: "FIO_ETAPA", etapaId: step.id, feito: next }, "PATCH", "Não foi possível marcar a etapa."); if (next) say({ i: "ticks", t: "Etapa concluída", s: step.titulo }); }
    catch (error) { paint(!next); sayError(error); }
  };

  const action = manage ? draft ? <Btn i="send" run={publish}>Publicar escala</Btn>
    : live && !done && waiting > 0 ? <Btn i="bell" run={remind}>Avisar pendentes</Btn> : <Btn c="s" i="share" onClick={() => setOpen("share")}>Compartilhar</Btn>
    : answerable && mine?.status === "PENDENTE" ? <Btn i="check" run={confirm}>Confirmar presença</Btn> : <Btn c="s" i="share" onClick={() => setOpen("share")}>Compartilhar</Btn>;

  return <Page title={schedule.titulo} back={onBack} action={action}>
    <div className={k("cols")}><div>
      <div className={k("pagehead")}><div className={k("row between")}><span className={k("row")} style={{ gap: 7 }}><Tag style={{ background: look.c, color: look.k }}><Ic n={look.i} s={14} />{schedule.ministerio_nome}</Tag><Tag c={tone}>{status}</Tag></span>
        {manage && <button type="button" className={k("ib")} style={{ margin: "-9px 0" }} aria-haspopup="dialog" aria-label="Opções da escala" onClick={() => setOpen("menu")}><Ic n="more" /></button>}</div>
        <h1 style={{ marginTop: 12 }}>{schedule.titulo}</h1><p>{dayText(schedule.inicia_em)}, {hour(start)}{schedule.local ? ` · ${schedule.local}` : ""}</p>
        <span className={k("deskact")} style={{ marginTop: 16 }}>{action}</span></div>
      <div className={k("card")} style={{ maxWidth: 640 }}><div className={k("row between")} style={{ marginBottom: 10 }}><b className={k("b")}>Equipe confirmada</b><b className={k("b num")}>{ok}/{team.length}</b></div><div className={k("bar")}><i style={{ width: `${team.length ? ok / team.length * 100 : 0}%` }} /></div></div>
      {answerable && manage && mine?.status === "PENDENTE" && <div className={k("duo")} style={{ maxWidth: 440, marginTop: 14 }}><Btn c="s" onClick={() => setOpen("cant")}>Não posso</Btn><Btn i="check" run={confirm}>Confirmar</Btn></div>}
      {answerable && !manage && mine && ["PENDENTE", "CONFIRMADA"].includes(mine.status) && <button type="button" className={k("link")} style={{ marginTop: 10 }} onClick={() => setOpen("cant")}>Não vou poder ir</button>}
      {answerable && mine?.status === "INDISPONIVEL" && <Note i="swap">Você avisou que não pode. <button type="button" className={k("link")} onClick={() => void respond(schedule.id, "PENDENTE").catch(sayError)}>Desfazer</button></Note>}
      {schedule.equipes.some((item) => item.ponto_encontro || item.horario_encontro || item.funcao) && <div className={k("list")} style={{ marginTop: 10, maxWidth: 640 }}>{schedule.equipes.map((item) => <div key={item.equipe_id} className={k("item ln2")}><Icn n="mapin" /><span className={k("g")}><b className={k("b")}>{item.equipe_nome}{item.funcao ? ` · ${item.funcao}` : ""}</b><span className={k("mute sm")}>{[item.ponto_encontro, item.horario_encontro && `chegar às ${hourText(item.horario_encontro)}`].filter(Boolean).join(" · ") || "Sem ponto de encontro"}</span></span></div>)}</div>}
      <Block t="Equipe" link={manage && !done ? <button type="button" className={k("link")} onClick={() => setOpen("add")}><Ic n="plus" s={18} />Pessoa</button> : undefined}>{team.length ? <div className={k("list")}>{team.map((item) => {
        const out = !["PENDENTE", "CONFIRMADA"].includes(item.status);
        const end = out && manage && !done ? <Btn c="k sml" onClick={() => setSwap(item)}>Substituir</Btn> : <Answer item={item} />;
        return manage ? <div key={item.id} className={k("item")}><button type="button" className={k("lado")} aria-label={`Opções de ${item.nome}`} onClick={() => setPerson(item)}><Av p={face(item)} /><Name item={item} /></button>{end}</div> : <Person key={item.id} item={item} x={item.funcao} end={end} />;
      })}</div> : <Empty i="people" t="Ninguém escalado" s="Adicione pessoas para publicar esta escala.">{manage && <Btn c="s sml" i="plus" onClick={() => setOpen("add")}>Adicionar pessoa</Btn>}</Empty>}</Block>
      {checks.length > 0 && <Block t="Checklist"><Checks store={store} schedule={schedule} items={checks} /></Block>}
      {(schedule.repertorio.length > 0 || schedule.links_recursos.length > 0) && <Block t={schedule.ministerio_categoria === "LOUVOR" ? "Repertório" : "Materiais"} link={manage && !done ? <button type="button" className={k("link")} onClick={() => setOpen("songs")}>Ajustar</button> : undefined}><Songs ministryId={schedule.ministerio_categoria === "LOUVOR" ? schedule.ministerio_id : 0} items={schedule.repertorio} links={schedule.links_recursos} onOpen={(t, list) => setLinks({ t, list })} /></Block>}
      {schedule.observacoes && <Block t="Observações"><p className={k("mute")} style={{ whiteSpace: "pre-wrap", maxWidth: "60ch" }}>{schedule.observacoes}</p></Block>}
    </div><aside><Block t="Fio do Ministério" link={manage ? <button type="button" className={k("link")} onClick={() => setOpen("steps")}>Etapas</button> : undefined}><ol className={k("thread")}>{nodes.map((node, index) => { const inside = <><span className={k("dt")}>{node.done && <Ic n="check" s={15} />}</span><b className={k("b")}>{node.t}</b><p className={k("mute sm")}>{node.s}</p></>;
      return <li key={node.id} className={k(node.done ? "done" : index === at ? "now" : "")}>{node.step && canSteps ? <button type="button" className={k("etp")} aria-pressed={node.done} onClick={() => void mark(node.step!)}>{inside}</button> : inside}</li>; })}</ol></Block>
      {schedule.responsavel_nome && <p className={k("mute sm")}>Responsável: {schedule.responsavel_nome}</p>}</aside></div>

    {open === "menu" && <Sheet t="Opções da escala" onClose={close}><div className={k("list")}>
      {!["CANCELADA", "ENCERRADA"].includes(schedule.status) && <Item i="edit" t="Editar encontro" s="Nome, horários, local e observações" onClick={() => setOpen("edit")} />}
      {!["CANCELADA", "ENCERRADA"].includes(schedule.status) && <Item i="music" t="Repertório e materiais" onClick={() => setOpen("songs")} />}
      <Item i="list" t="Etapas do Fio" onClick={() => setOpen("steps")} />
      <Item i="cal" t="Repetir na semana seguinte" s="Copia equipe, tarefas e materiais" onClick={() => { close(); onRepeat(); }} />
      <Item i="share" t="Compartilhar" s="PDF, imagem, calendário e acesso temporário" onClick={() => setOpen("share")} />
      {["RASCUNHO", "AGENDADA", "PUBLICADA"].includes(schedule.status) && <Item i="x" t="Cancelar escala" s="A equipe é avisada" onClick={() => setOpen("cancel")} />}
      {Boolean(schedule.can_delete) && <Item i="trash" ic="bad" t={<span style={{ color: "var(--bad)" }}>Excluir escala</span>} onClick={() => setOpen("delete")} />}</div></Sheet>}
    {open === "share" && <ShareSchedule schedule={schedule} onClose={close} onAccess={manage && live ? () => setOpen("access") : undefined} />}
    {open === "access" && <AccessSheet schedule={schedule} onClose={close} onBack={() => setOpen("share")} />}
    {open === "cant" && <Decline schedule={schedule} respond={respond} onClose={close} />}
    {open === "edit" && <EditSheet store={store} schedule={schedule} ministry={ministry} onClose={close} />}
    {open === "songs" && <SongsSheet store={store} schedule={schedule} onClose={close} />}
    {open === "steps" && <StepsSheet t="Etapas do Fio" s="A equipe marca cada uma até o dia do encontro." steps={schedule.fio_etapas.map((step) => step.titulo)} onClose={close}
      save={async (titles) => { await store.act(address, { acao: "FIO_ETAPAS_DEFINIR", fioEtapas: titles.map((titulo) => schedule.fio_etapas.find((step) => step.titulo === titulo) || { titulo }) }, "PATCH", "Não foi possível salvar as etapas."); return () => { close(); say({ i: "list", t: "Etapas salvas" }); }; }} />}
    {open === "cancel" && <Sheet t="Cancelar esta escala?" onClose={close} foot={<><Btn c="s" onClick={close}>Voltar</Btn><Btn c="bad" run={async () => { await store.act(address, { acao: "CANCELAR" }, "PATCH", "Não foi possível cancelar."); return () => { close(); say({ i: "x", t: "Escala cancelada", s: "A equipe foi avisada" }); }; }}>Cancelar escala</Btn></>}><p className={k("mute")}>Ela sai da agenda da equipe, mas continua no histórico do ministério.</p></Sheet>}
    {open === "delete" && <Sheet t="Excluir esta escala?" onClose={close}><div className={k("stack")}><p className={k("mute")}>Ela deixa de aparecer para todo mundo, inclusive na agenda de quem confirmou.</p><Hold i="trash" onDone={() => { void store.act(address, { acao: "EXCLUIR" }, "PATCH", "Não foi possível excluir.").then(() => { close(); say({ i: "trash", t: "Escala excluída" }); onBack(); }).catch(sayError); }}>Segure para excluir</Hold></div></Sheet>}
    {open === "add" && <PickSheet t="Quem mais vai servir?" store={store} schedule={schedule} ministry={ministry} onClose={close} onDone={close} />}
    {swap && <PickSheet t="Escolher substituto" store={store} schedule={schedule} ministry={ministry} replace={swap} onClose={() => setSwap(null)} onDone={() => setSwap(null)} />}
    {person && <PersonSheet store={store} schedule={schedule} item={person} canPeople={permissions.includes("community.admin")} done={done} onClose={() => setPerson(null)} onSwap={() => { setSwap(person); setPerson(null); }} />}
    {links && <Sheet t={links.t} onClose={() => setLinks(null)}><LinkItems links={links.list} /></Sheet>}
  </Page>;
}
const Name = ({ item }: { item: Assignment }) => <span className={k("g")}><b className={k("b")}>{item.nome}</b><HqL p={face(item)} x={item.funcao} /></span>;

/** Escolher alguém: para substituir quem não pode ou para completar a equipe. */
function PickSheet({ t, store, schedule, ministry, replace, onClose, onDone }: { t: string; store: Store; schedule: Schedule; ministry?: Ministry; replace?: Assignment; onClose: () => void; onDone: () => void }) {
  const people = useMemo(() => candidates(store, ministry, schedule), [ministry, schedule, store]);
  const [busy, setBusy] = useState(false), [query, setQuery] = useState("");
  const free = people.find((item) => !item.clash && !item.full)?.person.id;
  const pick = async (person: Volunteer) => {
    if (busy) return;
    setBusy(true);
    try {
      await store.act(`/api/pilot/escalas/${schedule.id}`, { acao: "ADICIONAR_DESIGNACAO", voluntarioId: person.id, funcao: replace?.funcao || person.funcao || "Equipe", equipeId: replace?.equipe_id || null }, "PATCH", "Não foi possível convidar esta pessoa.");
      onDone();
      say({ p: face({ nome: person.nome, foto: person.foto_perfil, id: person.usuario_id, titulo: person.titulo_oficial }), t: schedule.status === "PUBLICADA" ? "Convite enviado" : "Pessoa adicionada", s: schedule.status === "PUBLICADA" ? `${first(person.nome)} recebeu a escala para confirmar` : person.nome });
    } catch (error) { sayError(error); setBusy(false); }
  };
  const visible = people.filter((item) => item.person.nome.toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR")));
  return <Sheet t={t} onClose={onClose} busy={busy}><div className={k("stack")}><p className={k("mute")}>Ordenado por quem está livre e tem menos escalas marcadas.</p>
    {people.length > 8 && <label className={k("search")}><Ic n="search" /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar pessoa" aria-label="Buscar pessoa" /></label>}
    {visible.map(({ person, clash, full }) => <button key={person.id} type="button" className={k("opt")} disabled={busy || Boolean(clash) || full} onClick={() => void pick(person)}><Av p={face({ nome: person.nome, foto: person.foto_perfil, id: person.usuario_id, titulo: person.titulo_oficial })} z={42} />
      <span className={k("g")}><b className={k("b")}>{person.nome}</b><span className={k("sm")} style={{ display: "block", color: clash || full ? "var(--warn)" : "var(--mute)" }}>{clash ? `Já está em ${clash.ministerio_nome} às ${hour(moment(clash.inicia_em))}` : full ? "Chegou ao limite de escalas" : loadText(person)}</span></span>{person.id === free && <Tag c="v">Sugestão</Tag>}</button>)}
    {!visible.length && <Empty i="people" t="Ninguém disponível" s="Adicione integrantes ao ministério para ter mais opções." />}</div></Sheet>;
}

function PersonSheet({ store, schedule, item, canPeople, done, onClose, onSwap }: { store: Store; schedule: Schedule; item: Assignment; canPeople: boolean; done: boolean; onClose: () => void; onSwap: () => void }) {
  const address = `/api/pilot/escalas/${schedule.id}`, phone = String(item.telefone || "").replace(/\D/g, "");
  const set = async (status: "AUSENTE" | "PENDENTE" | "CONFIRMADA", t: string) => { try { await store.act(address, { acao: "DEFINIR_STATUS_DESIGNACAO", designacaoId: item.id, status }, "PATCH", "Não foi possível mudar a presença."); onClose(); say({ i: "people", t, s: item.nome }); } catch (error) { sayError(error); } };
  return <Sheet t={item.nome} onClose={onClose}><Person item={item} x={item.funcao} end={<Answer item={item} />} /><div className={k("list")}>
    {!done && <Item i="swap" t="Substituir" s="Convidar outra pessoa para a mesma função" onClick={onSwap} />}
    {phone.length >= 10 && <Item i="phone" t="Chamar no WhatsApp" href={`https://wa.me/${phone.length <= 11 ? `55${phone}` : phone}`} />}
    {item.status !== "AUSENTE" ? <Item i="x" t="Marcar falta" s="Fica só no histórico da equipe" end={null} onClick={() => void set("AUSENTE", "Falta registrada")} /> : <Item i="check" t="Desfazer falta" end={null} onClick={() => void set("PENDENTE", "Falta desfeita")} />}
    {canPeople && <Item i="people" t="Abrir Pessoas" onClick={() => { onClose(); openArea("pessoas"); }} />}
    {!done && <Item i="trash" ic="bad" t={<span style={{ color: "var(--bad)" }}>Tirar da escala</span>} end={null} onClick={() => { void store.act(address, { acao: "REMOVER_DESIGNACAO", designacaoId: item.id }, "PATCH", "Não foi possível tirar da escala.").then(() => { onClose(); say({ i: "trash", t: "Tirado da escala", s: item.nome }); }).catch(sayError); }} />}</div></Sheet>;
}

const base = (schedule: Schedule) => ({ acao: "ATUALIZAR", ministerioId: schedule.ministerio_id, titulo: schedule.titulo, iniciaEm: moment(schedule.inicia_em).toISOString(), terminaEm: moment(schedule.termina_em).toISOString(), local: schedule.local, status: schedule.status, publicarEm: schedule.publicar_em,
  equipes: schedule.equipes.map((item) => ({ equipeId: item.equipe_id, funcao: item.funcao, pontoEncontro: item.ponto_encontro, horarioEncontro: item.horario_encontro })), observacoes: schedule.observacoes, responsavelUsuarioId: schedule.responsavel_usuario_id, repertorio: schedule.repertorio, links: schedule.links_recursos, designacoes: [], checklist: [], camposRespostas: schedule.campos_respostas || {} });

function EditSheet({ store, schedule, ministry, onClose }: { store: Store; schedule: Schedule; ministry?: Ministry; onClose: () => void }) {
  const [draft, setDraft] = useState(() => ({ titulo: schedule.titulo, from: localInput(moment(schedule.inicia_em)), to: localInput(moment(schedule.termina_em)), local: schedule.local, chegada: schedule.modelo_snapshot?.chegada || "", observacoes: schedule.observacoes, lead: String(schedule.responsavel_usuario_id || "") }));
  const [teams, setTeams] = useState(() => base(schedule).equipes);
  const set = (value: Partial<typeof draft>) => setDraft((current) => ({ ...current, ...value }));
  const save = async () => {
    const start = Date.parse(draft.from), end = Date.parse(draft.to);
    if (!draft.titulo.trim()) throw new Error("Dê um nome ao encontro.");
    if (!(start < end)) throw new Error("O término precisa ser depois do início.");
    await store.act(`/api/pilot/escalas/${schedule.id}`, { ...base(schedule), titulo: draft.titulo.trim(), iniciaEm: new Date(start).toISOString(), terminaEm: new Date(end).toISOString(), local: draft.local.trim(), chegada: draft.chegada, observacoes: draft.observacoes.trim(), responsavelUsuarioId: Number(draft.lead) || null, equipes: teams }, "PATCH", "Não foi possível salvar a escala.");
    return () => { onClose(); say({ i: "edit", t: "Escala atualizada", s: schedule.status === "PUBLICADA" ? "A equipe vê a mudança agora" : "" }); };
  };
  return <Sheet t="Editar encontro" onClose={onClose} foot={<Btn run={save}>Salvar</Btn>}><div className={k("stack")}>
    <label className={k("field")}><span>Nome do encontro</span><input value={draft.titulo} maxLength={140} onChange={(event) => set({ titulo: event.target.value })} /></label>
    <label className={k("field")}><span>Começa</span><input type="datetime-local" value={draft.from} onChange={(event) => set({ from: event.target.value })} /></label>
    <label className={k("field")}><span>Termina</span><input type="datetime-local" value={draft.to} onChange={(event) => set({ to: event.target.value })} /></label>
    <label className={k("field")}><span>Equipe chega</span><input type="time" value={draft.chegada} onChange={(event) => set({ chegada: event.target.value })} /></label>
    <PlaceField value={draft.local} max={180} recent={store.schedules.map((item) => item.local)} onChange={(local) => set({ local })} />
    <label className={k("field")}><span>Responsável pela escala</span><select value={draft.lead} onChange={(event) => set({ lead: event.target.value })}><option value="">Definir depois</option>{(ministry?.voluntarios || []).map((person) => <option key={person.id} value={person.usuario_id}>{person.nome}</option>)}{schedule.responsavel_usuario_id && !ministry?.voluntarios.some((person) => person.usuario_id === schedule.responsavel_usuario_id) && <option value={schedule.responsavel_usuario_id}>{schedule.responsavel_nome}</option>}</select></label>
    {store.teams.length > 0 && <TeamDuties teams={store.teams} value={teams} onChange={setTeams} />}
    <label className={k("field")}><span>Observações</span><textarea value={draft.observacoes} maxLength={1200} rows={4} onChange={(event) => set({ observacoes: event.target.value })} /></label></div></Sheet>;
}
export type Duty = { equipeId: number; funcao: string; pontoEncontro: string; horarioEncontro: string };
/** O que cada equipe faz neste encontro e onde ela se reúne antes. */
export function TeamDuties({ teams, value, onChange }: { teams: Store["teams"]; value: Duty[]; onChange: (value: Duty[]) => void }) {
  const change = (id: number, next: Partial<Duty>) => onChange(value.map((item) => item.equipeId === id ? { ...item, ...next } : item));
  return <div className={k("stack")}><b className={k("b")}>Equipes neste encontro</b>{teams.map((team) => { const at = value.find((item) => item.equipeId === team.id); return <div key={team.id} className={k("stack")} style={{ gap: 9 }}>
    <Opt on={Boolean(at)} go={() => onChange(at ? value.filter((item) => item.equipeId !== team.id) : [...value, { equipeId: team.id, funcao: "", pontoEncontro: "", horarioEncontro: "" }])}><Icn n="people" /><span className={k("g")}><b className={k("b")}>{team.nome}</b><span className={k("mute sm")} style={{ display: "block" }}>{plural(team.membros.length, "integrante", "integrantes")}</span></span></Opt>
    {at && <><label className={k("field")}><span>Função ou local da equipe</span><input value={at.funcao} maxLength={120} onChange={(event) => change(team.id, { funcao: event.target.value })} /></label><div className={k("dois")}><label className={k("field")}><span>Ponto de encontro</span><input value={at.pontoEncontro} maxLength={180} onChange={(event) => change(team.id, { pontoEncontro: event.target.value })} /></label><label className={k("field")}><span>Horário</span><input type="time" value={at.horarioEncontro} onChange={(event) => change(team.id, { horarioEncontro: event.target.value })} /></label></div></>}</div>; })}</div>;
}

function SongsSheet({ store, schedule, onClose }: { store: Store; schedule: Schedule; onClose: () => void }) {
  const [names, setNames] = useState(schedule.repertorio), [links, setLinks] = useState<Link[]>(schedule.links_recursos), [typed, setTyped] = useState(""), [checking, setChecking] = useState(false), [ok, setOk] = useState<string[]>([]);
  const library = store.library.filter((item) => item.ministerio_id === schedule.ministerio_id);
  const toggle = (item: (typeof library)[number]) => {
    if (names.includes(item.titulo)) { setNames(names.filter((name) => name !== item.titulo)); setLinks(links.filter((link) => link.titulo !== item.titulo)); return; }
    setNames([...names, item.titulo]);
    setLinks([...links, ...item.links.filter((link) => !links.some((other) => other.url === link.url)).map((link) => ({ id: String(link.id), tipo: link.tipo, titulo: item.titulo, url: link.url }))]);
  };
  const add = (event: FormEvent) => { event.preventDefault(); const name = typed.trim(); if (name && !names.includes(name)) setNames([...names, name]); setTyped(""); };
  const drop = (name: string) => { setNames((list) => list.filter((other) => other !== name)); setLinks((list) => list.filter((link) => link.titulo !== name)); };
  const pick = (name: string, found: Link[]) => { if (names.includes(name)) return; setNames([...names, name]); setLinks([...links, ...found.filter((link) => !links.some((other) => other.url === link.url)).map((link) => ({ ...link, titulo: name }))]); };
  const worship = schedule.ministerio_categoria === "LOUVOR";
  const known = (name: string) => schedule.links_recursos.some((link) => link.titulo === name) || library.some((item) => item.titulo === name && item.links.length > 0);
  const toCheck = worship ? names.filter((name) => !known(name)).map((title) => ({ title, links: links.filter((link) => link.titulo === title) })) : [], missing = toCheck.filter((item) => !ok.includes(item.title)).length;
  return <Sheet t={checking ? "Confira as músicas" : worship ? "Repertório" : "Materiais"} stepKey={checking ? "conferir" : "lista"} onBack={checking ? () => setChecking(false) : undefined} onClose={onClose} foot={missing ? <Btn disabled={checking} onClick={() => setChecking(true)}>{checking ? `Falta conferir ${missing}` : `Conferir ${plural(missing, "música", "músicas")}`}</Btn> : <Btn run={async () => { await store.act(`/api/pilot/escalas/${schedule.id}`, { ...base(schedule), repertorio: names, links: links.slice(0, MAX_LINKS) }, "PATCH", "Não foi possível salvar."); return () => { onClose(); say({ i: "music", t: worship ? "Repertório salvo" : "Materiais salvos" }); }; }}>Salvar</Btn>}>
    {checking ? <CheckSongs ministryId={schedule.ministerio_id} items={toCheck} ok={ok} onLinks={(title, found) => setLinks((was) => [...was.filter((link) => link.titulo !== title), ...found.map((link) => ({ ...link, titulo: title }))])} onOk={(title, on) => setOk((was) => on ? [...was.filter((name) => name !== title), title] : was.filter((name) => name !== title))} />
    : <div className={k("stack")}>{worship ? <SongFinder ministryId={schedule.ministerio_id} library={library} chosen={names} room={MAX_LINKS - links.length} onPick={pick} onDrop={drop} /> : <form onSubmit={add} className={k("row")} style={{ gap: 8 }}><label className={k("field g")}><span className={k("sr")}>Adicionar</span><input value={typed} maxLength={140} onChange={(event) => setTyped(event.target.value)} placeholder="Nome do material" /></label><button className={k("ib fill")} aria-label="Adicionar" disabled={!typed.trim()}><Ic n="plus" /></button></form>}
      {worship && names.length > 0 && <b className={k("b")}>{plural(names.length, "música escolhida", "músicas escolhidas")}</b>}{names.length > 0 && <div className={k("list")}>{names.map((name, index) => <div key={name} className={k("item ln2")}><Icn n={worship ? "music" : "book"} c="v" /><b className={k("b g")}>{name}</b><button type="button" className={k("ib")} aria-label={`Subir ${name}`} disabled={!index} onClick={() => setNames(names.map((other, at) => at === index - 1 ? name : at === index ? names[index - 1] : other))}><span style={{ transform: "rotate(180deg)" }}><Ic n="down" s={18} /></span></button><button type="button" className={k("ib")} aria-label={`Tirar ${name}`} onClick={() => drop(name)}><Ic n="x" s={18} /></button></div>)}</div>}
      {library.length > 0 && <><b className={k("b")}>Da biblioteca</b>{worship ? <div>{library.map((item) => { const on = names.includes(item.titulo); return <SongLine key={item.id} id={`ajustar:${item.id}`} ministryId={schedule.ministerio_id} title={item.titulo} links={item.links} sub={item.links.length ? plural(item.links.length, "link", "links") : "Sem links"} end={<SongPick name={item.titulo} on={on} go={() => toggle(item)} />} />; })}</div> : library.map((item) => <Opt key={item.id} on={names.includes(item.titulo)} go={() => toggle(item)}><Icn n={worship ? "music" : "book"} /><span className={k("g")}><b className={k("b")}>{item.titulo}</b><span className={k("mute sm")} style={{ display: "block" }}>{item.links.length ? plural(item.links.length, "link", "links") : "Sem links"}</span></span></Opt>)}</>}</div>}</Sheet>;
}

/** Lista curta e ordenada de etapas: usada na escala e no modelo do ministério. */
export function StepsSheet({ t, s, steps, suggestions = [], extra, save, onClose }: { t: string; s: string; steps: string[]; suggestions?: string[]; extra?: React.ReactNode; save: (titles: string[]) => Promise<() => void>; onClose: () => void }) {
  const [list, setList] = useState(() => steps.map((title, index) => ({ id: index + 1, title }))), [next, setNext] = useState(steps.length + 1);
  const add = (title = "") => { setList((current) => [...current, { id: next, title }]); setNext(next + 1); };
  const missing = suggestions.filter((title) => !list.some((item) => item.title === title));
  return <Sheet t={t} onClose={onClose} foot={<Btn run={() => save([...new Set(list.map((item) => item.title.trim()).filter(Boolean))])}>Salvar</Btn>}><div className={k("stack")}><p className={k("mute")}>{s}</p>{extra}
    {list.map((item, index) => <div key={item.id} className={k("row")} style={{ gap: 4 }}><label className={k("field g")}><span className={k("sr")}>Etapa {index + 1}</span><input value={item.title} maxLength={120} autoFocus={!item.title} placeholder="Ex.: Ensaio confirmado" onChange={(event) => setList(list.map((other) => other.id === item.id ? { ...other, title: event.target.value } : other))} /></label>
      <button type="button" className={k("ib")} disabled={!index} aria-label={`Subir etapa ${index + 1}`} onClick={() => setList(list.map((other, at) => at === index - 1 ? item : at === index ? list[index - 1] : other))}><span style={{ transform: "rotate(180deg)" }}><Ic n="down" s={18} /></span></button><button type="button" className={k("ib")} aria-label={`Tirar etapa ${index + 1}`} onClick={() => setList(list.filter((other) => other.id !== item.id))}><Ic n="x" s={18} /></button></div>)}
    {list.length < 12 && <Btn c="s w" i="plus" onClick={() => add()}>Etapa</Btn>}
    {missing.length > 0 && list.length < 12 && <div className={k("chips")} style={{ flexWrap: "wrap" }}>{missing.map((title) => <button key={title} type="button" className={k("chip")} onClick={() => add(title)}><Ic n="plus" s={16} />{title}</button>)}</div>}</div></Sheet>;
}
