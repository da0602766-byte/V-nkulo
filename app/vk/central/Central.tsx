"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AppIconName } from "../../components/AppIcon";
import FeedDriveStorageNotice from "../../components/FeedDriveStorageNotice";
import SafeImage from "../../components/SafeImage";
import type { CommunityTheme } from "../../lib/community-theme";
import { motionAllowed } from "../../lib/internal-motion";
import { momentIsActive } from "../../lib/feed-moments";
import { openArea } from "../../lib/open-area";
import { ask } from "../api";
import { Av, Avs, face, first, HqT, ini, type Face } from "../face";
import { HierarchySheet } from "../Hier";
import InviteSheet from "../Invite";
import { k } from "../k";
import { useParam, visit } from "../nav";
import { closeSheets } from "../Sheet";
import { moment } from "../time";
import Live from "../Live";
import Trip, { answer, type Respond, type TripSchedule } from "../Trip";
import { Block, Btn, Chips, Empty, Ic, Note, Tabs, Wait } from "../ui";
import { Art, communityColors, ministryLook } from "./art";
import { FEED_LIMIT, useFeed, useReturnToReading, type EventItem, type FeedItem } from "./feed";
import { openSection, type SectionId } from "../manage/sections";
import { Phrase } from "./Highlight";
import Manage from "./Manage";
import Peek from "./Peek";
import { OnlineBlock, PrayerBlock, usePresence } from "./People";
import Post from "./Post";
import { parkingOpen } from "../../lib/event-parking";
import { EditProfileSheet, EventSheet, eventWhen, MeSheet, type Community } from "./Profile";
import PublishSheet, { blankDraft, type Draft } from "./Publish";
import ShareSheet from "./Share";
import Start from "./Start";
import { asSpace, groupKey, SpaceBanner, SpaceStrip, useGroups, type Space } from "./Spaces";

type Team = { id: number; nome: string; categoria: string; lider: string; pessoas: { id: number; nome: string; foto?: string | null; titulo?: string | null; papel?: string | null }[] };
type Leader = { id: number; nome: string; foto: string; titulo: string; papel: string; nivel: number; vinculo?: number };
type ProfileData = { community: Community; canEdit: boolean; numeros?: { pessoas: number; ministerios: number | null; celulas: number | null; eventos: number | null }; equipes?: Team[]; lideres?: Leader[] };
type Tab = "mural" | "agenda" | "equipes" | "gestao";
const FILTERS = [["TODOS", "Para você"], ["COMUNICADOS", "Comunicados"], ["EVENTOS", "Eventos"], ["MINISTERIOS", "Dos grupos"]] as const;
type Filter = (typeof FILTERS)[number][0];
const fits = (post: FeedItem, filter: Filter) => filter === "TODOS" ? true : filter === "EVENTOS" ? post.categoria === "EVENTO"
  : filter === "MINISTERIOS" ? post.audiencia_tipo === "MINISTERIOS" || ["JUVENTUDE", "ACAO_SOCIAL"].includes(post.categoria) : post.categoria !== "EVENTO" && post.audiencia_tipo !== "MINISTERIOS";

export type CentralProps = {
  communityId: number; communityName: string; communitySlug: string; permissions: string[]; access?: string[]; initialFeed: FeedItem[]; me: Face; userId: number; theme: CommunityTheme;
  /** Áreas que esta pessoa pode abrir; os atalhos seguem esta lista. */
  areas: string[]; counts: { avisos: number; eventos: number; escalas: number; pedidos: number }; canChat: boolean; /** Partes da Gestão que esta pessoa abre. */ sections: SectionId[]; isOwner: boolean; readOnly: boolean; onNotices: () => void; onPerson: (membershipId: number) => void;
};

export default function Central({ communityId, communityName, communitySlug, permissions, access, initialFeed, me, userId, theme, areas, counts, canChat, sections, isOwner, readOnly, onNotices, onPerson }: CentralProps) {
  const can = (permission: string) => permissions.includes(permission), has = (area: string) => areas.includes(area);
  const canPublish = !readOnly && can("feed.publish"), moderator = can("feed.moderate"), canInvite = !readOnly && can("invites.manage");
  const managing = !readOnly && (sections.length > 0 || can("leadership.panel.view"));
  const space = asSpace(useParam("espaco")), choices = useGroups(!readOnly);
  const { posts, start, history, loading, error, more, load, refresh, loadMore } = useFeed(initialFeed, space, { user: userId, community: communityId });
  const [viewing, setViewing] = useState(0);
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [allEvents, setEvents] = useState<EventItem[] | null>(null), events = allEvents || start?.eventos || null;
  const [eventsError, setEventsError] = useState("");
  const [replied, setReplied] = useState<Record<number, TripSchedule>>({}), schedules = useMemo(() => (start?.escalas || []).map((item) => replied[item.id] || item), [replied, start]);
  const [now, setNow] = useState(0);
  const [sheet, setSheet] = useState<"" | "compartilhar" | "convidar" | "editar" | "eu" | "publicar" | "hierarquia">("");
  const [event, setEvent] = useState<EventItem | null>(null);
  const [editing, setEditing] = useState<FeedItem | null>(null);
  const [draft, setDraft] = useState<Draft>(blankDraft);
  const [fresh, setFresh] = useState(0);
  const [filter, setFilter] = useState<Filter>("TODOS");
  const [term, setTerm] = useState<string | null>(null);
  const presence = usePresence(!readOnly);
  const sentinel = useRef<HTMLDivElement>(null);
  const colors = communityColors(theme.paletteId);

  const asked = useParam("aba") as Tab | null, wanted = Number(useParam("publicacao")) || 0;
  const tabs: [Tab, string][] = readOnly ? [["mural", "Mural"]] : [["mural", "Mural"], ...(has("eventos") ? [["agenda", "Agenda"] as [Tab, string]] : []), ["equipes", "Equipes"], ...(managing ? [["gestao", "Gestão"] as [Tab, string]] : [])];
  const tab: Tab = tabs.some(([id]) => id === asked) ? asked! : "mural";
  const openTab = (next: Tab, center = false) => { visit({ aba: next === "mural" ? null : next }, "none", true); if (center) window.requestAnimationFrame(() => document.getElementById("central-partes")?.firstElementChild?.scrollIntoView({ behavior: motionAllowed() ? "smooth" : "auto", block: "center" })); };
  useReturnToReading(communitySlug, tab === "mural" && !wanted);

  useEffect(() => {
    const controller = new AbortController(), signal = controller.signal;
    const start = window.setTimeout(() => setNow(Date.now()), 0), timer = window.setInterval(() => setNow(Date.now()), 60_000);
    if (!readOnly) {
      ask<ProfileData>("/api/pilot/comunidades", { signal }).then(setProfile).catch(() => undefined);
    }
    return () => { controller.abort(); window.clearTimeout(start); window.clearInterval(timer); };
  // As permissões mudam junto com a comunidade, e a tela é remontada por comunidade.
  }, [communityId, readOnly]);

  // "Nova publicação" pode ser pedida de qualquer tela pelo botão Criar.
  useEffect(() => {
    if (!canPublish) return;
    const open = (request: Event) => { request.preventDefault(); closeSheets(); setEditing(null); setSheet("publicar"); };
    window.addEventListener("vinkulo:new-publication", open);
    return () => window.removeEventListener("vinkulo:new-publication", open);
  }, [canPublish]);

  useEffect(() => {
    const target = sentinel.current;
    if (!target || !more.has || !history || tab !== "mural") return;
    const observer = new IntersectionObserver((entries) => { if (entries[0]?.isIntersecting) void loadMore(); }, { rootMargin: "500px 0px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [history, loadMore, more.has, tab]);
  // A agenda inteira só é buscada quando a pessoa abre uma parte que usa.
  const needsAgenda = !readOnly && !allEvents && (tab === "agenda" || sheet === "publicar") && has("eventos");
  useEffect(() => {
    if (!needsAgenda) return;
    const controller = new AbortController();
    ask<{ eventos?: EventItem[] }>("/api/pilot/eventos", { signal: controller.signal, fallback: "A agenda não abriu agora." }).then((data) => setEvents(data.eventos || [])).catch((cause) => { if (!controller.signal.aborted) setEventsError((cause as Error).message); });
    return () => controller.abort();
  }, [needsAgenda]);

  const showPost = useCallback((id: number) => window.setTimeout(() => {
    const target = document.getElementById(`publicacao-${id}`);
    target?.focus({ preventScroll: true }); target?.scrollIntoView({ behavior: motionAllowed() ? "smooth" : "auto", block: "center" });
  }, 120), []);
  // Um link ou aviso pode apontar para uma publicação: ela vem para o centro.
  const found = posts.some((post) => post.id === wanted);
  useEffect(() => { if (!wanted || !found) return; const timer = showPost(wanted); return () => window.clearTimeout(timer); }, [found, showPost, wanted]);
  useEffect(() => { const id = Number(/^#publicacao-(\d+)$/.exec(window.location.hash)?.[1]); if (id) visit({ publicacao: id }, "none", true); }, []);

  const upcoming = useMemo(() => (events || []).filter((item) => item.status === "PUBLICADO" && moment(item.termina_em || item.inicia_em).getTime() >= (now || 0)).sort((left, right) => moment(left.inicia_em).getTime() - moment(right.inicia_em).getTime()), [events, now]);
  const mineEvents = useMemo(() => (events || []).filter((item) => item.criado_por === userId && item.status !== "CANCELADO"), [events, userId]);
  const parking = has("estacionamento");
  const canPark = (item: EventItem) => parking && parkingOpen(item, now);

  const trips = schedules.filter((item) => ["PUBLICADA", "AGUARDANDO_CHECKLIST"].includes(item.status) && moment(item.termina_em).getTime() >= now);
  const pending = trips.filter((item) => item.designacoes.some((mine) => Boolean(mine.is_mine) && mine.status === "PENDENTE"));
  const [answered, setAnswered] = useState(0);
  const trip = trips.find((item) => item.id === answered) || pending[0] || trips[0];
  const respond: Respond = async (id, status, substitute) => {
    await ask(`/api/pilot/escalas/${id}`, { method: "PATCH", body: answer(status, substitute), fallback: "Não foi possível registrar sua resposta." });
    setAnswered(id);
    const target = schedules.find((item) => item.id === id);
    if (target) setReplied((current) => ({ ...current, [id]: { ...target, designacoes: target.designacoes.map((mine) => mine.is_mine ? { ...mine, status } : mine) } }));
  };

  const query = (term || "").trim().toLocaleLowerCase("pt-BR");
  const visible = useMemo(() => posts.filter((post) => fits(post, filter) && (!query || `${post.titulo} ${post.conteudo || post.resumo} ${post.autor_nome || communityName}`.toLocaleLowerCase("pt-BR").includes(query))), [communityName, filter, posts, query]);

  // Quem modera lê tudo, mas a faixa mostra os grupos dela e os que têm publicação à vista.
  const groups = useMemo(() => { const seen = new Set(posts.flatMap((post) => post.destinos || []).map(groupKey)); return choices.filter((group) => group.meu || seen.has(groupKey(group)) || groupKey(group) === space); }, [choices, posts, space]);
  const group = groups.find((item) => groupKey(item) === space);
  const openSpace = (next: Space) => { setFilter("TODOS"); setTerm(null); visit({ espaco: next || null, publicacao: null }, "none", true); };
  const photos = useMemo(() => visible.filter((post) => post.imagem_url).map((post) => post.id), [visible]);
  const viewAt = photos.indexOf(viewing), shot = (id?: number) => { const post = id ? posts.find((item) => item.id === id) : undefined; return post && (post.imagem_thumbnail_url || post.imagem_url); };
  const view = viewAt < 0 ? undefined : { at: viewAt + 1, total: photos.length, before: photos[viewAt - 1] || 0, after: photos[viewAt + 1] || 0, previous: shot(photos[viewAt - 1]), next: shot(photos[viewAt + 1]) };
  // Quem desliza as fotos chega ao fim do que já veio: as próximas são buscadas antes.
  const nearEnd = viewAt >= 0 && viewAt >= photos.length - 2 && more.has && !more.busy && !more.error;
  useEffect(() => { if (nearEnd) void loadMore(); }, [loadMore, nearEnd]);
  const write = () => { setEditing(null); if (group?.publica) setDraft((current) => current.text.trim() ? current : { ...current, audience: group.k === "m" ? 1 : 2, teams: group.k === "m" ? [group.id] : [], cells: group.k === "c" ? [group.id] : [] }); setSheet("publicar"); };

  const community = profile?.community, name = community?.nome || communityName;
  const numbers = profile?.numeros;
  const stats = numbers ? ([[numbers.pessoas, "pessoas", "pessoa", () => has("pessoas") ? openArea("pessoas") : openTab("equipes", true)], [numbers.ministerios, "ministérios", "ministério", () => has("ministerios") ? openArea("ministerios") : openTab("equipes", true)],
    [numbers.celulas, "células", "célula", () => openArea("celulas")], [numbers.eventos, "eventos", "evento", () => openTab("agenda", true)]] as [number | null, string, string, () => void][]).filter(([value]) => value !== null) : [];
  const quick = ([["cal", "Calendário", "eventos", counts.eventos > 0], ["hands", "Pedidos", "solicitacoes", counts.pedidos > 0], ["circle3", "Células", "celulas", false], ["flag", "Equipes", "ministerios", counts.escalas > 0], ["car", "Vagas", "estacionamento", false]] as [AppIconName, string, string, boolean][]).filter(([, , area]) => has(area));
  const agenda = (limit: number) => eventsError && !events ? <p className={k("mute sm")}>{eventsError}</p> : !events ? <Wait label="Carregando a agenda" rows={2} /> : upcoming.length ? <div className={k("list")}>{upcoming.slice(0, limit).map((item) => { const date = moment(item.inicia_em); return <button key={item.id} type="button" className={k("item")} onClick={() => setEvent(item)}>
    <span className={k("date")}><span>{date.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "").toUpperCase()}</span><b className={k("num")}>{String(date.getDate()).padStart(2, "0")}</b></span><span className={k("g")}><b className={k("b cut")}>{item.titulo}</b><span className={k("mute sm")}>{eventWhen(item)} · {item.local || "Local a confirmar"}</span></span>{canPark(item) && <span className={k("tag v")}>Vagas</span>}</button>; })}</div>
    : <p className={k("mute")} style={{ padding: "6px 0 10px" }}>Nenhum evento marcado por enquanto.</p>;

  return <>
    {tab === "mural" && <Live now={now} />}
    {tab === "mural" && !readOnly && <Peek communityId={communityId} userId={userId} colors={colors} permissions={permissions} areas={areas} sections={sections} payer={isOwner} posts={posts} onPhoto={(id) => { setFilter("TODOS"); setTerm(null); setViewing(id); }} />}
    <div className={k("cover")} style={{ background: colors[0] }}>{theme.bannerUrl ? <SafeImage className={k("cimg")} src={theme.bannerUrl} alt="" fetchPriority="high" /> : <Art c={colors} k={theme.cover} />}</div>
    <div className={k("prof")}>
      <div className={k("row between")} style={{ alignItems: "flex-end" }}><div className={k("logo")}><div style={{ background: colors[0] }}>{theme.logoUrl ? <SafeImage src={theme.logoUrl} alt="" /> : ini(name)}</div></div>
        <div className={k("row")} style={{ gap: 8 }}><Btn c="s sml" i="share" onClick={() => setSheet("compartilhar")}>Compartilhar</Btn></div></div>
      <h1 style={{ marginTop: 14 }}>{name}</h1><p className={k("mute")} style={{ marginTop: 4 }}>@{community?.slug || communitySlug}{community?.cidade ? ` · ${community.cidade}` : ""}</p>
      {community?.descricao && <p style={{ marginTop: 10, maxWidth: "52ch" }}>{community.descricao}</p>}
      {stats.length > 0 && <div className={k("stats")}>{stats.map(([value, many, one, run]) => <button key={many} type="button" onClick={run}><b className={k("num")}>{value}</b><span>{value === 1 ? one : many}</span></button>)}</div>}
      {!readOnly && <div className={k("duo")} style={{ maxWidth: 440 }}>{canInvite && <Btn i="plus" onClick={() => setSheet("convidar")}>Convidar</Btn>}{profile?.canEdit ? <Btn c="s" onClick={() => setSheet("editar")}>Editar perfil</Btn> : <Btn c="s" onClick={() => setSheet("eu")}>Minha participação</Btn>}</div>}
    </div>
    {readOnly && <div style={{ marginTop: 18 }}><Note i="lock"><b className={k("b")}>Visualização protegida.</b> Esta comunidade é de outra pessoa. Você vê o mural, sem acesso a membros, configurações ou dados internos.</Note></div>}
    <div className="vk-old"><FeedDriveStorageNotice key={`${userId}:${communityId}`} currentUserId={userId} communityId={communityId} /></div>
    {!readOnly && <nav className={k("quick")} aria-label="Atalhos">{quick.map(([icon, label, area, signal]) => <button key={area} type="button" onClick={() => openArea(area)}><span className={k("o", signal && "new")}><Ic n={icon} s={26} /></span>{label}</button>)}
      <button type="button" onClick={onNotices} aria-label={counts.avisos ? `Avisos, ${counts.avisos} novos` : "Avisos"}><span className={k("o", counts.avisos > 0 && "new")}><Ic n="bell" s={26} /></span>Avisos</button></nav>}
    <div id="central-partes" style={{ display: "contents" }}>{tabs.length > 1 && <Tabs label="Partes da Central" items={tabs} at={tab} go={(next) => openTab(next)} />}</div>
    <div className={k(tab === "mural" && !readOnly && "cols")}><div className={k("rise")} key={tab}>
      {tab === "mural" && <>
        {trip && now > 0 && <section style={{ paddingTop: 18 }}><Trip schedule={trip} now={now} respond={respond} open={() => openArea("ministerios")} />{pending.length > 1 && <button type="button" className={k("link")} style={{ marginTop: 6 }} onClick={() => openArea("ministerios")}>Mais {pending.length - 1} {pending.length > 2 ? "escalas esperam" : "escala espera"} sua resposta</button>}</section>}
        {start?.primeira && !space && !readOnly && now > 0 && <Start seenKey={`vinkulo:comeco:${communityId}:${userId}`} name={name} start={start} pinned={posts.filter((post) => post.fixada)} onEvent={setEvent} onPost={showPost} onDuties={() => openArea("ministerios")} />}
        <Moments posts={posts} seenKey={`vinkulo:seen-moments:${communityId}:${userId}`} now={now} onOpen={(id) => { setFilter("TODOS"); setTerm(null); showPost(id); }} />
        <SpaceStrip groups={groups} at={space} go={openSpace} />
        {group && <SpaceBanner group={group} canOpen={has(group.k === "m" ? "ministerios" : "celulas")} onPublish={canPublish && group.publica ? write : undefined} />}
        {canPublish && !group && <button type="button" className={k("fala")} onClick={write}><Av p={me} z={38} /><span className={k("g mute")}>{draft.text.trim() ? "Continuar o que você estava escrevendo" : "O que você quer contar?"}</span><Ic n="img" s={21} /></button>}
        {!group && (posts.length > 4 || filter !== "TODOS" || term !== null) && <div className={k("filt")}>{term === null ? <><Chips label="Filtrar o mural" at={filter} go={setFilter} items={FILTERS.map(([id, t]) => ({ id, t }))} /><button type="button" className={k("ib")} onClick={() => setTerm("")} aria-label="Buscar no mural"><Ic n="search" /></button></>
          : <label className={k("search")}><Ic n="search" /><input type="search" autoFocus value={term} onChange={(input) => setTerm(input.target.value)} placeholder="Buscar no mural" aria-label="Buscar nas publicações carregadas" /><button type="button" className={k("ib")} onClick={() => setTerm(null)} aria-label="Fechar a busca"><Ic n="x" s={19} /></button></label>}</div>}
        {loading && !posts.length ? <div style={{ paddingTop: 18 }}><Wait label="Carregando publicações" rows={3} /></div>
          : error && !posts.length ? <Empty i="alert" t="O mural não abriu agora" s={error}><Btn c="s sml" onClick={() => void load()}>Tentar de novo</Btn></Empty>
            : visible.length ? visible.map((post) => <Post key={post.id} post={post} now={now} communityName={name} userId={userId} moderator={moderator} canChat={canChat} fresh={fresh === post.id} readOnly={readOnly} onView={setViewing} view={post.id === viewing ? view : undefined} onChanged={refresh} onEdit={(target) => { setEditing(target); setSheet("publicar"); }} />)
              : posts.length ? <Empty i="search" t="Nada por aqui com esse filtro" s="Tente outra palavra ou veja tudo."><Btn c="s sml" onClick={() => { setFilter("TODOS"); setTerm(null); }}>Ver tudo</Btn></Empty>
                : <Empty i="mega" t="Nenhuma publicação ainda" s={group ? `O que for só de ${group.nome} aparece aqui.` : "As novidades da sua comunidade aparecem aqui."}>{canPublish && (!group || group.publica) && <Btn c="s sml" i="plus" onClick={write}>Criar a primeira</Btn>}</Empty>}
        <div ref={sentinel} aria-hidden="true" />
        {more.busy && <Wait label="Carregando mais publicações" rows={1} />}
        {more.error && <Note i="alert">{more.error} <button type="button" className={k("link")} onClick={() => void loadMore()}>Tentar de novo</button></Note>}
        {more.has && !more.busy && !more.error && (posts.length < FEED_LIMIT ? <div style={{ marginTop: 16 }}>{!history && posts.length > 0 && <p className={k("mute sm")} style={{ marginBottom: 10, textAlign: "center" }}>Você está em dia com a semana.</p>}<Btn c="s w" i={history ? undefined : "clock"} onClick={() => void loadMore()}>{history ? "Carregar mais" : "Ver publicações anteriores"}</Btn></div> : <p className={k("mute sm")} style={{ marginTop: 16 }}>Você chegou às {FEED_LIMIT} publicações mais recentes. Use a busca para encontrar as mais antigas entre elas.</p>)}
      </>}
      {tab === "agenda" && <div className={k("narrow")} style={{ paddingTop: 8 }}>{agenda(12)}<div style={{ marginTop: 14 }}><Btn c="s w" i="cal" onClick={() => openArea("eventos")}>Abrir o calendário</Btn></div></div>}
      {tab === "equipes" && <>
        <div className={k("row between")} style={{ marginTop: 6 }}><h3>Quem lidera</h3><button type="button" className={k("link")} onClick={() => setSheet("hierarquia")}>Hierarquia</button></div>
        {!profile ? <Wait label="Carregando a liderança" rows={2} /> : profile.lideres?.length ? <div className={k("hqfx")}>{profile.lideres.map((leader) => { const person = face(leader); return <button key={leader.id} type="button" disabled={!leader.vinculo && (!canChat || leader.id === userId)} aria-label={leader.vinculo ? `Abrir a ficha de ${leader.nome}` : `Conversar com ${leader.nome}`}
          onClick={() => leader.vinculo ? onPerson(leader.vinculo) : window.dispatchEvent(new CustomEvent("vinkulo:open-chat", { detail: { userId: leader.id } }))}><Av p={{ ...person, on: presence.people.some((item) => item.userId === leader.id && item.online) }} z={62} on /><b className={k("cut")}>{first(leader.nome)}</b><HqT p={person} /></button>; })}</div>
          : <p className={k("mute")} style={{ padding: "8px 0 14px" }}>Ninguém recebeu um título ainda.</p>}
        <div className={k("narrow list")} style={{ paddingTop: 8 }}>{profile?.equipes?.map((team) => { const look = ministryLook(team.categoria); return <button key={team.id} type="button" className={k("item")} onClick={() => openArea("ministerios")}><span className={k("icn")} style={{ background: look.c, color: look.k }}><Ic n={look.i} /></span><span className={k("g")}><b className={k("b")}>{team.nome}</b><span className={k("mute sm")}>{team.lider ? `${team.lider} lidera` : "Sem responsável definido"}</span></span><Avs list={team.pessoas.map((person) => face(person))} z={30} max={3} /></button>; })}</div>
        {profile && !profile.equipes?.length && <Empty i="flag" t="Você ainda não está em um ministério" s="Quando alguém da liderança incluir você, a equipe aparece aqui." />}
        <OnlineBlock presence={presence} now={now} />
      </>}
      {tab === "gestao" && <Manage unread={counts.avisos} onNotices={onNotices} sections={sections} />}
    </div>
      {tab === "mural" && !readOnly && <aside>
        {has("eventos") && <Block t="Na agenda" link={<button type="button" className={k("link")} onClick={() => openTab("agenda", true)}>Ver tudo</button>}>{agenda(3)}</Block>}
        <OnlineBlock presence={presence} now={now} />
        {has("solicitacoes") && <PrayerBlock communityId={communityId} userId={userId} now={now} />}
        <Phrase communityId={communityId} communityName={name} slug={community?.slug || communitySlug} />
      </aside>}
    </div>

    {sheet === "compartilhar" && <ShareSheet t={`Compartilhar ${name}`} canChat={canChat} onClose={() => setSheet("")} url={`${window.location.origin}/comunidades/${community?.slug || communitySlug}`} message={`Conheça a comunidade ${name} no Vínkulo.`} note="Quem recebe vê só a página de apresentação. Para participar, a pessoa pede entrada ou recebe um convite." />}
    {sheet === "convidar" && <InviteSheet canPromote={isOwner} onClose={() => setSheet("")} />}
    {sheet === "editar" && community && <EditProfileSheet community={community} onClose={() => setSheet("")} onSaved={(next) => setProfile((current) => current && { ...current, community: next })} onAppearance={sections.includes("aparencia") ? () => { setSheet(""); openSection("aparencia"); } : undefined} />}
    {sheet === "eu" && <MeSheet me={me} permissions={permissions} access={access} onClose={() => setSheet("")} />}
    {sheet === "hierarquia" && <HierarchySheet onClose={() => setSheet("")} onAdjust={sections.includes("hierarquia") ? () => { setSheet(""); openSection("hierarquia"); } : undefined} />}
    {sheet === "publicar" && <PublishSheet key={editing?.id || "nova"} me={me} communityName={name} groups={choices} edit={editing || undefined} draft={draft} setDraft={setDraft} events={mineEvents} onClose={() => { setSheet(""); setEditing(null); }}
      onDone={async (result) => { if (tab !== "mural") openTab("mural"); setFilter("TODOS"); setTerm(null); if (result && space && space !== result.space) openSpace(""); else await refresh().catch(() => undefined); if (result) { setFresh(result.id); showPost(result.id); window.setTimeout(() => setFresh(0), 3000); } }} />}
    {event && <EventSheet event={event} colors={colors} canPark={canPark(event)} onClose={() => setEvent(null)} />}
  </>;
}

/** Publicações que o autor pôs em destaque por 24 horas. Sem nenhuma, some. */
function Moments({ posts, seenKey, now, onOpen }: { posts: FeedItem[]; seenKey: string; now: number; onOpen: (id: number) => void }) {
  const [seen, setSeen] = useState<number[]>([]);
  useEffect(() => {
    const sync = () => { try { const saved: unknown = JSON.parse(localStorage.getItem(seenKey) || "[]"); setSeen(Array.isArray(saved) ? saved.filter((id): id is number => typeof id === "number") : []); } catch { setSeen([]); } };
    const timer = window.setTimeout(sync, 0);
    window.addEventListener("storage", sync);
    return () => { window.clearTimeout(timer); window.removeEventListener("storage", sync); };
  }, [seenKey]);
  const list = posts.filter((post) => momentIsActive(post, now)).sort((left, right) => Number(seen.includes(left.id)) - Number(seen.includes(right.id))).slice(0, 12);
  if (!list.length) return null;
  const open = (id: number) => { setSeen((current) => { const next = [...new Set([...current, id])].slice(-500); try { localStorage.setItem(seenKey, JSON.stringify(next)); } catch { /* Vale nesta visita. */ } return next; }); onOpen(id); };
  return <div className={k("onl")} role="group" aria-label="Momentos das últimas 24 horas">{list.map((post) => { const person = face({ nome: post.autor_nome, foto: post.imagem_thumbnail_url || post.imagem_url || post.autor_foto, id: post.criado_por }); return <button key={post.id} type="button" onClick={() => open(post.id)} aria-label={`${seen.includes(post.id) ? "Rever" : "Ver"} momento: ${post.titulo}`}>
    <span className={k("mom", !seen.includes(post.id) && "new")}><Av p={{ ...person, h: 0 }} z={52} /></span><span className={k("cut")} style={{ maxWidth: "100%" }}>{post.titulo}</span></button>; })}</div>;
}
