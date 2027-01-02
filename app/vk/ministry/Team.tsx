"use client";
import { useState, type CSSProperties } from "react";
import { ministryLook } from "../central/art";
import { Av, Avs, face, first, HqL } from "../face";
import { k } from "../k";
import { buzz, visit } from "../nav";
import Page from "../page";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { hour } from "../Trip";
import { cap, moment } from "../time";
import { Block, Btn, Count, Empty, Hold, Ic, Icn, Item, Opt, Seg, Tabs, Tag, Wait } from "../ui";
import { Checks, DateBox, LinkItems, Songs } from "./parts";
import TeamDocs from "./Docs";
import Repertoire from "./Repertoire";
import { ArchiveSheet, ChannelsSheet, IdentitySheet, LeadSheet } from "./Settings";
import { StepsSheet } from "./Schedule";
import { Documents, History } from "./Share";
import { confirmed, crew, DAYS, fields, nextText, over, PERIODS, plural, STATUS, suggestedSteps, type Link, type Ministry, type Schedule, type Team as Group, type Volunteer } from "./model";
import type { Store } from "./store";

export type TabId = "painel" | "escalas" | "equipe" | "equipes" | "check" | "rep" | "disp" | "docs" | "hist" | "conf";
const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");

export default function Team({ store, ministry, tab: asked, goTab, now, userId, permissions, fresh, favorite, onFavorite, canPeople, canChat, onSchedule, onPlan, onBack }: {
  store: Store; ministry: Ministry; tab: TabId; goTab: (tab: TabId) => void; now: number; userId: number; permissions: string[]; fresh: number; favorite: boolean; onFavorite: () => void; canPeople: boolean; canChat: boolean;
  onSchedule: (schedule: Schedule) => void; onPlan: (from?: Schedule) => void; onBack: () => void;
}) {
  const look = ministryLook(ministry.categoria), manage = Boolean(ministry.can_manage), plan = Boolean(ministry.can_schedule) && ministry.status === "ATIVO";
  const mine = ministry.voluntarios.find((person) => Boolean(person.is_mine) || person.usuario_id === userId);
  const all = store.schedules.filter((item) => item.ministerio_id === ministry.id), coming = all.filter((item) => !over(item, now)), past = all.filter((item) => over(item, now)).reverse();
  const next = coming.find((item) => ["PUBLICADA", "AGUARDANDO_CHECKLIST"].includes(item.status)) || coming[0];
  const tabs = ([["painel", "Painel"], ["escalas", "Escalas"], ["equipe", "Integrantes"], ["equipes", "Equipes"], ["check", "Checklist"], ["rep", "Repertório"], mine && ["disp", "Disponibilidade"], ["docs", "Documentos"], plan && ["hist", "Histórico"], manage && ["conf", "Ajustes"]] as const).filter(Boolean) as [TabId, string][];
  const tab = tabs.some(([id]) => id === asked) ? asked : "painel";
  const [links, setLinks] = useState<{ t: string; list: Link[] } | null>(null);
  const nothing = <Empty i="cal" t="Nenhuma escala por aqui" s={plan ? "Monte a primeira escala desta equipe." : "Quando houver, ela aparece aqui."} />;
  const checks = (item?: Schedule) => (store.checks || []).filter((check) => check.escala_id === item?.id);
  const lead = ministry.responsavel_nome;
  const action = plan ? <Btn i="plus" onClick={() => onPlan()}>Nova escala</Btn> : mine && tab !== "disp" ? <Btn i="clock" onClick={() => goTab("disp")}>Minha disponibilidade</Btn> : null;

  return <Page title={ministry.nome} back={onBack} action={action}>
    <div className={k("mcover narrow", ministry.banner_url && "foto")} style={{ "--mc": look.c, "--mi": look.k, marginTop: 8 } as CSSProperties}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {ministry.banner_url ? <img src={ministry.banner_url} alt="" /> : <Ic n={look.i} s={170} c="bigi" />}
      <div className={k("row between")}><Tag>{lead ? `${lead} lidera` : "Sem liderança definida"}</Tag><button type="button" className={k("ib")} aria-pressed={favorite} aria-label={`Favoritar ${ministry.nome}`} onClick={onFavorite}><Ic n="star" c={favorite ? "fav" : undefined} /></button></div>
      <div className={k("row between")} style={{ gap: 16 }}><div><h1>{ministry.nome}</h1><p style={{ marginTop: 4, opacity: .85 }}>{plural(ministry.total_integrantes, "integrante", "integrantes")}{next ? ` · próxima escala ${nextText(next.inicia_em).toLowerCase()}` : " · sem escala marcada"}</p></div>{plan && <span className={k("deskact")}><Btn c="sml" i="plus" onClick={() => onPlan()}>Nova escala</Btn></span>}</div></div>
    <Tabs label={`Áreas de ${ministry.nome}`} items={tabs} at={tab} go={goTab} />
    <div key={tab} className={k("narrow rise")} style={{ paddingTop: 16 }}>
      {tab === "painel" && <>
        {ministry.status === "INATIVO" && <p className={k("mute")} style={{ marginBottom: 14 }}>Este ministério está pausado. Reative em Ajustes para montar escalas.</p>}
        {next ? <><button type="button" className={k("card item")} style={{ padding: 16 }} onClick={() => onSchedule(next)}><DateBox at={next.inicia_em} /><span className={k("g")}><b className={k("b")}>{next.titulo}</b><span className={k("mute sm")}>{hour(moment(next.inicia_em))} · {confirmed(next)} de {crew(next).length} confirmados</span></span><Avs list={crew(next).slice(0, 3).map((item) => face(item))} z={32} /></button>
          {checks(next).length > 0 && <Block t="Checklist em andamento"><Checks store={store} schedule={next} items={checks(next)} /></Block>}</> : nothing}
        {ministry.descricao && <Block t="Sobre a equipe"><p className={k("mute")} style={{ whiteSpace: "pre-wrap", maxWidth: "60ch" }}>{ministry.descricao}</p></Block>}
        {ministry.categorias_visitantes.length > 0 && <Block t="Visitantes que a equipe acolhe"><div className={k("list")}>{ministry.categorias_visitantes.map((item) => <div key={item.id} className={k("item ln2")}><Icn n="walk" /><b className={k("b g")}>{item.nome}</b><span className={k("mute num")}>{item.total_visitantes}</span></div>)}</div></Block>}
        {(ministry.youtube_url || ministry.spotify_url) && <Block t="Canais oficiais"><LinkItems links={([ministry.youtube_url && { id: "yt", tipo: "YOUTUBE", titulo: ministry.youtube_url.replace(/^https?:\/\/(www\.)?/, ""), url: ministry.youtube_url }, ministry.spotify_url && { id: "sp", tipo: "SPOTIFY", titulo: ministry.spotify_url.replace(/^https?:\/\/(www\.)?/, ""), url: ministry.spotify_url }].filter(Boolean)) as Link[]} /></Block>}</>}
      {tab === "escalas" && <Schedules coming={coming} past={past} fresh={fresh} nothing={nothing} onSchedule={onSchedule} onRepeat={plan ? (item) => onPlan(item) : undefined} />}
      {tab === "equipe" && <People store={store} ministry={ministry} manage={manage} canPeople={canPeople} canChat={canChat} userId={userId} />}
      {tab === "equipes" && <Groups store={store} ministry={ministry} manage={manage} />}
      {tab === "check" && (!store.checks ? <Wait label="Carregando checklist" rows={3} /> : next && checks(next).length ? <><p className={k("mute sm")} style={{ marginBottom: 8 }}>{next.titulo} · {nextText(next.inicia_em)}</p><Checks store={store} schedule={next} items={checks(next)} /></> : <Empty i="list" t="Nenhum checklist" s="As tarefas da próxima escala aparecem aqui." />)}
      {tab === "rep" && <>{next && (next.repertorio.length > 0 || next.links_recursos.length > 0) ? <><p className={k("mute sm")} style={{ marginBottom: 8 }}>{next.titulo} · {nextText(next.inicia_em)}</p><Songs ministryId={ministry.categoria === "LOUVOR" ? ministry.id : 0} items={next.repertorio} links={next.links_recursos} onOpen={(t, list) => setLinks({ t, list })} /></>
        : !store.library.some((item) => item.ministerio_id === ministry.id) && ministry.categoria !== "LOUVOR" ? <Empty i="music" t="Sem repertório" s="Músicas e materiais das escalas aparecem aqui." /> : null}
        <Repertoire store={store} ministry={ministry} canManage={plan || manage} onOpen={(t, list) => setLinks({ t, list })} /></>}
      {tab === "disp" && mine && <Availability store={store} ministry={ministry} mine={mine} />}
      {tab === "docs" && <><TeamDocs key={ministry.id} ministryId={ministry.id} now={now} /><Docs schedules={[...coming, ...past].slice(0, 20)} all={all} checks={(store.checks || []).filter((item) => all.some((schedule) => schedule.id === item.escala_id))} reports={permissions.includes("reports.view")} /></>}
      {tab === "hist" && <History schedules={all} onSchedule={onSchedule} />}
      {tab === "conf" && <Settings store={store} ministry={ministry} onBack={onBack} />}
    </div>
    {links && <Sheet t={links.t} onClose={() => setLinks(null)}><LinkItems links={links.list} /></Sheet>}
  </Page>;
}

const Row = ({ item, fresh, onClick }: { item: Schedule; fresh?: boolean; onClick: () => void }) => { const [tone, name] = STATUS[item.status] || ["", "Rascunho"], start = moment(item.inicia_em); return <button type="button" className={k("item", fresh && "nova")} onClick={onClick}><DateBox at={item.inicia_em} /><span className={k("g")}><b className={k("b")}>{item.titulo}</b><span className={k("mute sm")}>{cap(start.toLocaleDateString("pt-BR", { weekday: "long" }).split("-")[0])}, {hour(start)} · {plural(crew(item).length, "pessoa", "pessoas")}</span></span><Tag c={tone}>{name}</Tag></button>; };
function Schedules({ coming, past, fresh, nothing, onSchedule, onRepeat }: { coming: Schedule[]; past: Schedule[]; fresh: number; nothing: React.ReactNode; onSchedule: (item: Schedule) => void; onRepeat?: (item: Schedule) => void }) {
  const [older, setOlder] = useState(false), [query, setQuery] = useState("");
  const fits = (item: Schedule) => plain(`${item.titulo} ${item.local} ${item.designacoes.map((person) => person.nome).join(" ")}`).includes(plain(query.trim()));
  const last = past.find((item) => item.status !== "CANCELADA") || coming.filter((item) => item.status === "PUBLICADA").at(-1);
  if (!coming.length && !past.length) return <>{nothing}</>;
  return <>
    {coming.length + past.length > 8 && <label className={k("search")} style={{ marginBottom: 10 }}><Ic n="search" /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Encontro ou pessoa" aria-label="Buscar escala" /></label>}
    {coming.length ? <div className={k("list")}>{coming.filter(fits).map((item) => <Row key={item.id} item={item} fresh={fresh === item.id} onClick={() => onSchedule(item)} />)}</div> : <>{nothing}</>}
    {(past.length > 0 || (onRepeat && last)) && <div className={k("row between")} style={{ marginTop: 14 }}>{past.length > 0 ? <button type="button" className={k("link")} aria-expanded={older || Boolean(query)} onClick={() => setOlder(!older)}>{older ? "Esconder encerradas" : `Ver encerradas (${past.length})`}</button> : <span />}{onRepeat && last && <button type="button" className={k("link")} onClick={() => onRepeat(last)}>Repetir a última</button>}</div>}
    {(older || Boolean(query)) && <div className={k("list rise")} style={{ opacity: .8 }}>{past.filter(fits).slice(0, 60).map((item) => <Row key={item.id} item={item} onClick={() => onSchedule(item)} />)}</div>}
  </>;
}

function People({ store, ministry, manage, canPeople, canChat, userId }: { store: Store; ministry: Ministry; manage: boolean; canPeople: boolean; canChat: boolean; userId: number }) {
  const [open, setOpen] = useState<Volunteer | null>(null), [adding, setAdding] = useState(false), [query, setQuery] = useState("");
  const list = ministry.voluntarios.filter((person) => plain(`${person.nome} ${person.funcao}`).includes(plain(query.trim())));
  return <>
    {ministry.voluntarios.length > 10 && <label className={k("search")} style={{ marginBottom: 10 }}><Ic n="search" /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nome ou função" aria-label="Buscar integrante" /></label>}
    {list.length ? <div className={k("list")}>{list.map((item) => { const person = face({ nome: item.nome, foto: item.foto_perfil, id: item.usuario_id, titulo: item.titulo_oficial }); return <div key={item.id} className={k("item")}><Av p={person} /><span className={k("g")}><b className={k("b")}>{item.nome}</b><HqL p={person} x={item.papel === "LIDER" ? "Líder da equipe" : item.funcao || "Integrante"} /></span>
      <button type="button" className={k("ib")} aria-label={`Abrir ${item.nome}`} onClick={() => setOpen(item)}><Ic n="next" s={18} /></button></div>; })}</div>
      : <Empty i="people" t={query ? "Ninguém com esse nome" : "Ninguém na equipe ainda"} s={manage && !query ? "Adicione quem serve com você." : ""} />}
    {manage && <div style={{ marginTop: 14 }}><Btn c="s w" i="plus" onClick={() => setAdding(true)}>Adicionar integrante</Btn></div>}
    {adding && <AddSheet store={store} ministry={ministry} onClose={() => setAdding(false)} />}
    {open && <MemberSheet store={store} ministry={ministry} item={ministry.voluntarios.find((person) => person.id === open.id) || open} manage={manage} canPeople={canPeople} canChat={canChat && open.usuario_id !== userId} onClose={() => setOpen(null)} />}
  </>;
}
function MemberSheet({ store, ministry, item, manage, canPeople, canChat, onClose }: { store: Store; ministry: Ministry; item: Volunteer; manage: boolean; canPeople: boolean; canChat: boolean; onClose: () => void }) {
  const [limit, setLimit] = useState(item.limite_escalas || 1), [leaving, setLeaving] = useState(false);
  const person = face({ nome: item.nome, foto: item.foto_perfil, id: item.usuario_id, titulo: item.titulo_oficial }), address = `/api/pilot/ministerios/${ministry.id}`;
  const see = manage || Boolean(ministry.can_schedule), remove = manage && (item.papel === "LIDER" ? Boolean(ministry.can_remove_leaders ?? ministry.can_remove_members ?? 1) : Boolean(ministry.can_remove_members ?? 1));
  const days = item.dias_disponiveis.length ? DAYS.filter(([id]) => item.dias_disponiveis.includes(id)).map(([, name]) => name).join(", ") : "Não informou os dias";
  if (leaving) return <Sheet t={`Tirar ${first(item.nome)} da equipe?`} onClose={onClose} onBack={() => setLeaving(false)} stepKey="sair" step={2} foot={<><Btn c="s" onClick={() => setLeaving(false)}>Voltar</Btn><Btn c="bad" run={async () => { await store.act(address, { acao: "REMOVER_VOLUNTARIO", voluntarioId: item.id }, "PATCH", "Não foi possível tirar da equipe."); return () => { onClose(); say({ i: "people", t: "Saiu da equipe", s: item.nome }); }; }}>Tirar da equipe</Btn></>}><p className={k("mute")}>{first(item.nome)} sai das próximas escalas de {ministry.nome}. O cadastro na comunidade continua igual.</p></Sheet>;
  return <Sheet t={item.nome} onClose={onClose} stepKey="pessoa" step={1}><div className={k("stack")}>
    <div className={k("item")}><Av p={person} z={56} /><span className={k("g")}><b className={k("b")}>{item.nome}</b><HqL p={person} x={item.papel === "LIDER" ? "Líder da equipe" : item.funcao || "Integrante"} /></span></div>
    {see && <><div className={k("item ln2")}><Icn n="clock" /><span className={k("g")}><b className={k("b")}>{days}</b><span className={k("mute sm")}>{PERIODS.find(([id]) => id === item.periodo_preferido)?.[1] || "Flexível"}</span></span></div>
      <div className={k("item ln2")}><Icn n="cal" /><span className={k("g")}><b className={k("b")}>{plural(item.escalas_ativas, "escala marcada", "escalas marcadas")}</b><span className={k("mute sm")}>Limite de {item.limite_escalas} ao mesmo tempo</span></span></div></>}
    {manage && <><b className={k("b")}>Quantas escalas pode ter ao mesmo tempo</b><Count value={limit} set={setLimit} min={1} max={52} label="escalas" unit={limit === 1 ? "escala" : "escalas"} />
      {limit !== item.limite_escalas && <Btn c="w" run={async () => { await store.act(address, { acao: "ATUALIZAR_LIMITE_ESCALAS", voluntarioId: item.id, limiteEscalas: limit }, "PATCH", "Não foi possível salvar o limite."); say({ t: "Limite salvo", s: `${item.nome}: ${plural(limit, "escala", "escalas")}` }); }}>Salvar limite</Btn>}</>}
    <div className={k("list")}>{canChat && <Item i="chat" t="Conversar" onClick={() => { onClose(); window.dispatchEvent(new CustomEvent("vinkulo:open-chat", { detail: { userId: item.usuario_id } })); }} />}
      {canPeople && Boolean(item.vinculo) && <Item i="people" t="Abrir ficha" s="Em Pessoas" onClick={() => { onClose(); visit({ view: "pessoas", pessoa: item.vinculo, ministry: null, tab: null }); }} />}
      {remove && <Item i="trash" ic="bad" t={<span style={{ color: "var(--bad)" }}>Tirar da equipe</span>} onClick={() => setLeaving(true)} />}</div></div></Sheet>;
}
function AddSheet({ store, ministry, onClose }: { store: Store; ministry: Ministry; onClose: () => void }) {
  const [query, setQuery] = useState(""), [picked, setPicked] = useState(0), [role, setRole] = useState(""), [leader, setLeader] = useState(0);
  const inside = new Set(ministry.voluntarios.map((item) => item.usuario_id));
  const list = store.users.filter((item) => !inside.has(item.id) && plain(item.nome).includes(plain(query.trim()))), user = store.users.find((item) => item.id === picked);
  const roles = [...new Set(ministry.voluntarios.map((item) => item.funcao).filter(Boolean))].slice(0, 8);
  if (user) return <Sheet t={`O que ${first(user.nome)} vai fazer?`} onClose={onClose} onBack={() => setPicked(0)} stepKey="funcao" step={2} foot={<Btn disabled={!role.trim()} run={async () => {
    await store.act(`/api/pilot/ministerios/${ministry.id}`, { acao: "ADICIONAR_VOLUNTARIO", usuarioId: user.id, funcao: role.trim(), papel: leader ? "LIDER" : "VOLUNTARIO", diasDisponiveis: [], periodoPreferido: "FLEXIVEL" }, "PATCH", "Não foi possível adicionar.");
    return () => { onClose(); say({ p: face(user), t: "Entrou na equipe", s: `${user.nome} · ${role.trim()}` }); };
  }}>Adicionar à equipe</Btn>}><div className={k("stack")}>
    <label className={k("field")}><span>Função</span><input value={role} maxLength={100} onChange={(event) => setRole(event.target.value)} placeholder="Ex.: Voz, Recepção, Projeção" /></label>
    {roles.length > 0 && <div className={k("chips")} style={{ flexWrap: "wrap" }}>{roles.map((name) => <button key={name} type="button" className={k("chip", role === name && "on")} onClick={() => setRole(name)}>{name}</button>)}</div>}
    <div><div className={k("lab")} style={{ marginBottom: 8 }}>Participa como</div><Seg label="Participa como" items={["Integrante", "Líder da equipe"]} at={leader} go={setLeader} /></div></div></Sheet>;
  return <Sheet t="Adicionar integrante" onClose={onClose} stepKey="quem" step={1}><div className={k("stack")}><label className={k("search")}><Ic n="search" /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar pessoa da comunidade" aria-label="Buscar pessoa" /></label>
    <div className={k("list")}>{list.slice(0, 40).map((item) => <button key={item.id} type="button" className={k("item ln2")} onClick={() => { buzz(6); setPicked(item.id); }}><Av p={face(item)} z={42} /><b className={k("b g")}>{item.nome}</b><Ic n="next" s={18} c="mute" /></button>)}</div>
    {!list.length && <Empty i="people" t="Ninguém encontrado" s={query ? "Confira o nome ou convide a pessoa para a comunidade." : "Todo mundo da comunidade já está nesta equipe."} />}
    {list.length > 40 && <p className={k("mute sm")}>Mostrando 40 de {list.length}. Busque pelo nome.</p>}</div></Sheet>;
}

const TINTS = [["#E9E2FA", "#35127F"], ["#DCEAFB", "#0A3E73"], ["#D9F2E4", "#0A4C34"], ["#FFE9C7", "#613C00"]];
const COLORS = ["#7C3AED", "#2563EB", "#0F9D6E", "#D97706", "#DB2777", "#475569"];
function Groups({ store, ministry, manage }: { store: Store; ministry: Ministry; manage: boolean }) {
  const [open, setOpen] = useState<Group | "nova" | null>(null);
  const photo = (id: number) => { const person = ministry.voluntarios.find((item) => item.id === id); return person && face({ nome: person.nome, foto: person.foto_perfil, id: person.usuario_id, titulo: person.titulo_oficial }); };
  return <>{store.teams.length ? <div className={k("stack")}>{store.teams.map((team, index) => { const inside = <><span className={k("icn")} style={{ background: TINTS[index % 4][0], color: TINTS[index % 4][1] }}><Ic n="people" /></span><span className={k("g")}><b className={k("b")}>{team.nome}</b><span className={k("mute sm")} style={{ display: "block" }}>{plural(team.membros.length, "integrante", "integrantes")}</span></span><Avs list={team.membros.slice(0, 3).map((item) => photo(item.voluntario_id) || face(item))} z={34} /></>;
    return manage ? <button key={team.id} type="button" className={k("card row")} style={{ textAlign: "left", width: "100%" }} onClick={() => setOpen(team)}>{inside}</button> : <div key={team.id} className={k("card row")}>{inside}</div>; })}</div>
    : <Empty i="people" t="Nenhuma equipe montada" s={manage ? "Separe quem costuma servir junto. Depois é só tocar para montar a escala." : "Quando a liderança separar as equipes, elas aparecem aqui."} />}
    {manage && <div style={{ marginTop: 14 }}><Btn c="s w" i="plus" onClick={() => setOpen("nova")}>Nova equipe</Btn></div>}
    {open && <GroupSheet store={store} ministry={ministry} team={open === "nova" ? null : open} onClose={() => setOpen(null)} />}</>;
}
function GroupSheet({ store, ministry, team, onClose }: { store: Store; ministry: Ministry; team: Group | null; onClose: () => void }) {
  const [name, setName] = useState(team?.nome || ""), [about, setAbout] = useState(team?.descricao || ""), [picked, setPicked] = useState<number[]>(team?.membros.map((item) => item.voluntario_id) || []), [query, setQuery] = useState("");
  const save = async () => {
    let id = team?.id || 0;
    if (!team) {
      const result = await store.act<{ id?: number }>("/api/pilot/ministerios/equipes", { ministerioId: ministry.id, nome: name.trim(), descricao: about.trim(), cor: COLORS[store.teams.length % COLORS.length], ordem: store.teams.length }, "POST", "Não foi possível criar a equipe.");
      id = Number(result.id) || (await store.loadTeams(ministry.id)).find((item) => item.nome === name.trim())?.id || 0;
    }
    if (id && (team || picked.length)) await store.act(`/api/pilot/ministerios/equipes/${id}`, { acao: "DEFINIR_MEMBROS", voluntarioIds: picked }, "PATCH", "Não foi possível salvar os integrantes.");
    await store.loadTeams(ministry.id);
    return () => { onClose(); say({ i: "people", t: team ? "Equipe salva" : "Equipe criada", s: `${name.trim()} · ${plural(picked.length, "integrante", "integrantes")}` }); };
  };
  const list = ministry.voluntarios.filter((item) => plain(`${item.nome} ${item.funcao}`).includes(plain(query.trim())));
  return <Sheet t={team ? team.nome : "Nova equipe"} onClose={onClose} foot={<Btn disabled={!name.trim()} run={save}>{team ? "Salvar" : "Criar equipe"}</Btn>}><div className={k("stack")}>
    {!team && <><label className={k("field")}><span>Nome da equipe</span><input value={name} maxLength={100} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Equipe da manhã" /></label><label className={k("field")}><span>Quando ela serve</span><input value={about} maxLength={300} onChange={(event) => setAbout(event.target.value)} placeholder="Opcional" /></label></>}
    <div className={k("row between")}><b className={k("b")}>Integrantes</b><span className={k("mute sm num")}>{picked.length} de {ministry.voluntarios.length}</span></div>
    {ministry.voluntarios.length > 10 && <label className={k("search")}><Ic n="search" /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nome ou função" aria-label="Buscar integrante" /></label>}
    {list.map((item) => <Opt key={item.id} on={picked.includes(item.id)} go={() => setPicked((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id])}><Av p={face({ nome: item.nome, foto: item.foto_perfil, id: item.usuario_id, titulo: item.titulo_oficial })} z={42} /><span className={k("g")}><b className={k("b")}>{item.nome}</b><span className={k("mute sm")} style={{ display: "block" }}>{item.funcao || "Integrante"}</span></span></Opt>)}
    {!ministry.voluntarios.length && <Empty i="people" t="Sem integrantes ainda" s="Adicione pessoas ao ministério primeiro." />}
    {team && <Hold i="trash" onDone={() => { void store.act(`/api/pilot/ministerios/equipes/${team.id}`, null, "DELETE", "Não foi possível excluir a equipe.").then(() => store.loadTeams(ministry.id)).then(() => { onClose(); say({ i: "trash", t: "Equipe excluída", s: team.nome }); }).catch(sayError); }}>Segure para excluir a equipe</Hold>}</div></Sheet>;
}

function Availability({ store, ministry, mine }: { store: Store; ministry: Ministry; mine: Volunteer }) {
  const [days, setDays] = useState(mine.dias_disponiveis), [period, setPeriod] = useState(Math.max(0, PERIODS.findIndex(([id]) => id === (mine.periodo_preferido || "FLEXIVEL"))));
  return <><h3 style={{ marginBottom: 12 }}>Quando posso servir</h3><div className={k("week")}>{DAYS.map(([id, name]) => <button key={id} type="button" className={k(days.includes(id) && "on")} aria-pressed={days.includes(id)} style={{ height: 58 }} onClick={() => { buzz(6); setDays((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]); }}>{name}</button>)}</div>
    <div style={{ margin: "18px 0" }}><Seg label="Período preferido" items={PERIODS.map(([, name]) => name)} at={period} go={setPeriod} /></div>
    <Btn c="w" run={async () => { await store.act(`/api/pilot/ministerios/${ministry.id}`, { acao: "ATUALIZAR_MINHA_DISPONIBILIDADE", diasDisponiveis: days, periodoPreferido: PERIODS[period][0] }, "PATCH", "Não foi possível salvar sua disponibilidade."); say({ t: "Disponibilidade salva", s: ministry.nome }); }}>Salvar disponibilidade</Btn></>;
}

function Docs({ schedules, all, checks, reports }: { schedules: Schedule[]; all: Schedule[]; checks: { status: string }[]; reports: boolean }) {
  const [at, setAt] = useState(0), picked = schedules.find((item) => item.id === at) || schedules[0], people = all.flatMap((item) => item.designacoes);
  return <>{picked && <Block t="PDF e imagem das escalas">{schedules.length > 1 && <label className={k("field")} style={{ marginBottom: 12 }}><span>De qual escala</span><select value={picked.id} onChange={(event) => setAt(Number(event.target.value))}>{schedules.map((item) => <option key={item.id} value={item.id}>{item.titulo} · {moment(item.inicia_em).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}</option>)}</select></label>}<Documents schedule={picked} /></Block>}
    {reports && all.length > 0 && <Block t="Números da equipe"><div className={k("stats")}>{([[all.filter((item) => item.status === "PUBLICADA").length, "publicadas"], [people.filter((item) => item.status === "CONFIRMADA").length, "confirmações"], [people.filter((item) => ["INDISPONIVEL", "AUSENTE"].includes(item.status)).length, "não puderam"], [checks.filter((item) => item.status === "FEITO").length, "tarefas feitas"]] as const).map(([total, name]) => <div key={name}><b className={k("num")}>{total}</b><span>{name}</span></div>)}</div></Block>}</>;
}

function Settings({ store, ministry, onBack }: { store: Store; ministry: Ministry; onBack: () => void }) {
  const [open, setOpen] = useState<"" | "nome" | "lider" | "canais" | "fio" | "fim">(""), close = () => setOpen("");
  const [on, setOn] = useState(Boolean(ministry.fio_habilitado));
  return <><div className={k("list")}>
    <Item i="edit" t="Nome, capa e descrição" onClick={() => setOpen("nome")} /><Item i="people" t="Liderança e categoria" onClick={() => setOpen("lider")} /><Item i="share" t="Canais oficiais" onClick={() => setOpen("canais")} /><Item i="list" t="Modelo do Fio do Ministério" onClick={() => setOpen("fio")} />
    <Item i="trash" ic="bad" t={<span style={{ color: "var(--bad)" }}>Arquivar ou excluir</span>} end={null} onClick={() => setOpen("fim")} /></div>
    {open === "nome" && <IdentitySheet store={store} ministry={ministry} onClose={close} />}{open === "lider" && <LeadSheet store={store} ministry={ministry} onClose={close} />}{open === "canais" && <ChannelsSheet store={store} ministry={ministry} onClose={close} />}
    {open === "fio" && <StepsSheet t="Modelo do Fio do Ministério" s="Toda escala nova já nasce com estas etapas. Cada uma pode mudar depois." steps={ministry.fio_etapas} suggestions={suggestedSteps(ministry.categoria)} onClose={close}
      extra={<button type="button" className={k("tog")} role="switch" aria-checked={on} onClick={() => setOn(!on)}><span className={k("g")}><b className={k("b")}>Usar nas escalas novas</b><span className={k("mute sm")} style={{ display: "block" }}>{on ? "As etapas entram sozinhas" : "As escalas nascem sem etapas"}</span></span><i /></button>}
      save={async (titles) => { await store.act(`/api/pilot/ministerios/${ministry.id}`, { ...fields(ministry), fioHabilitado: on, fioEtapas: titles }, "PATCH", "Não foi possível salvar o modelo."); return () => { close(); say({ i: "list", t: "Modelo salvo", s: ministry.nome }); }; }} />}
    {open === "fim" && <ArchiveSheet store={store} ministry={ministry} onClose={close} onGone={() => { close(); onBack(); }} />}</>;
}
