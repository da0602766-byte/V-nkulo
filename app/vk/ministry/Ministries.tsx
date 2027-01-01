"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useBrowserStorage } from "../../components/useBrowserStorage";
import { ministryLook } from "../central/art";
import { k } from "../k";
import { buzz, leave, useParam, visit } from "../nav";
import Page from "../page";
import { say } from "../say";
import Trip, { answer, type Respond } from "../Trip";
import { moment } from "../time";
import { Block, Btn, Chips, Empty, Head, Ic, Item, Tag, Wait } from "../ui";
import Asks from "./Asks";
import { CATEGORIES, covered, month, nextText, over, type Ministry, type Schedule } from "./model";
import ScheduleView from "./Schedule";
import { NewMinistrySheet } from "./Settings";
import { useMinistries } from "./store";
import Team, { type TabId } from "./Team";
import Wizard, { type Start } from "./Wizard";

const parseIds = (raw: string | null): number[] => { try { const saved = JSON.parse(raw || "[]"); return Array.isArray(saved) ? saved.filter((id) => Number.isSafeInteger(id) && id > 0) : []; } catch { return []; } };
const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
const TABS: Record<string, TabId> = { painel: "painel", escalas: "escalas", integrantes: "equipe", equipe: "equipe", equipes: "equipes", checklist: "check", check: "check", repertorio: "rep", rep: "rep", disponibilidade: "disp", disp: "disp", documentos: "docs", relatorios: "docs", docs: "docs", historico: "hist", hist: "hist", configuracoes: "conf", conf: "conf" };

/** Ministérios: a próxima escala da pessoa, as equipes e tudo dentro de cada uma. */
export default function Ministries({ preferenceKey, permissions, communityName, userId, canPeople, canChat }: {
  preferenceKey: string; permissions: string[]; communityName: string; userId: number; canPeople: boolean; canChat: boolean;
}) {
  const ministryId = Number(useParam("ministry")) || 0, scheduleId = Number(useParam("schedule")) || 0, tab = TABS[useParam("tab") || ""] || "painel";
  const store = useMinistries(ministryId);
  const { ministries, schedules, ready, error, act, load, patchSchedule } = store;
  const [favorites, setFavorites] = useBrowserStorage(`ministry-favorites:${preferenceKey}`, parseIds);
  const [query, setQuery] = useState(""), [category, setCategory] = useState("TODAS");
  const [now, setNow] = useState(0);
  const [wizard, setWizard] = useState<Start | null>(null), [creating, setCreating] = useState(false);
  const [fresh, setFresh] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0), timer = window.setInterval(tick, 60000);
    return () => { window.clearTimeout(first); window.clearInterval(timer); };
  }, []);

  const plans = useMemo(() => ministries.filter((item) => Boolean(item.can_schedule) && item.status === "ATIVO"), [ministries]);
  const ministry = ministries.find((item) => item.id === ministryId), schedule = schedules.find((item) => item.id === scheduleId);
  // Um link só com a escala descobre de qual ministério ela é.
  useEffect(() => { if (scheduleId && !ministryId && schedule) visit({ ministry: schedule.ministerio_id }, "none", true); }, [ministryId, schedule, scheduleId]);

  const plan = useCallback((start: Start = {}) => {
    if (!plans.length) { say({ i: "lock", t: "Só líderes montam escalas" }); return; }
    setWizard(start);
  }, [plans]);
  const latest = useRef({ plan, ready, ministryId });
  useEffect(() => { latest.current = { plan, ready, ministryId }; });
  useEffect(() => {
    const open = (event: Event) => { if (!latest.current.ready) return; event.preventDefault(); latest.current.plan({ ministry: latest.current.ministryId || undefined }); };
    window.addEventListener("vinkulo:new-schedule", open);
    return () => window.removeEventListener("vinkulo:new-schedule", open);
  }, []);

  const respond: Respond = async (id, status, substitute) => {
    await act(`/api/pilot/escalas/${id}`, answer(status, substitute), "PATCH", "Não foi possível registrar sua resposta.");
    patchSchedule(id, (item) => ({ ...item, designacoes: item.designacoes.map((person) => person.is_mine ? { ...person, status } : person) }));
  };
  const favorite = (item: Ministry) => {
    const on = !favorites.includes(item.id);
    setFavorites((current) => on ? [...current, item.id] : current.filter((id) => id !== item.id));
    buzz(8); say({ i: "star", t: on ? "Favoritado" : "Removido dos favoritos", s: item.nome });
  };
  const openMinistry = (id: number) => visit({ ministry: id, tab: null, schedule: null });
  const openSchedule = (item: Pick<Schedule, "id" | "ministerio_id">) => visit({ ministry: item.ministerio_id, schedule: item.id, tab: null });
  const goTab = (next: TabId) => visit({ tab: next === "painel" ? null : next }, "none", true);

  const sheets = <>
    {wizard && <Wizard store={store} plans={plans} start={wizard} now={now} everyMinistry={store.canScheduleAll} onClose={() => setWizard(null)}
      onDone={(created) => { setWizard(null); if (created) { setFresh(created.id); window.setTimeout(() => setFresh(0), 3000); say({ ...created.say, l: "Ver", f: () => openSchedule({ id: created.id, ministerio_id: created.ministry }) }); } }} />}
    {creating && <NewMinistrySheet store={store} onClose={() => setCreating(false)} onDone={(id) => { setCreating(false); openMinistry(id); }} />}
  </>;

  if (scheduleId && schedule) return <>
    <ScheduleView key={schedule.id} store={store} schedule={schedule} ministry={ministries.find((item) => item.id === schedule.ministerio_id)} now={now} respond={respond} permissions={permissions} communityName={communityName}
      onBack={() => leave({ schedule: null, ministry: schedule.ministerio_id })} onRepeat={() => plan({ ministry: schedule.ministerio_id, from: schedule })} />{sheets}</>;
  if (ministryId && ministry) return <>
    <Team key={ministry.id} store={store} ministry={ministry} tab={tab} goTab={goTab} now={now} userId={userId} permissions={permissions} fresh={fresh} favorite={favorites.includes(ministry.id)} onFavorite={() => favorite(ministry)}
      canPeople={canPeople} canChat={canChat} onSchedule={openSchedule} onPlan={(from) => plan({ ministry: ministry.id, from })} onBack={() => leave({ ministry: null, tab: null })} />{sheets}</>;
  if ((ministryId || scheduleId) && ready) return <Page title="Ministérios" back={() => visit({ ministry: null, schedule: null, tab: null }, "pop", true)}>
    <Empty i="flag" t={scheduleId ? "Escala não encontrada" : "Ministério não encontrado"} s="Ela pode ter sido excluída, ou não faz mais parte das suas equipes."><Btn c="s sml" onClick={() => visit({ ministry: null, schedule: null, tab: null }, "pop", true)}>Ver ministérios</Btn></Empty></Page>;

  const mine = schedules.filter((item) => ["PUBLICADA", "AGUARDANDO_CHECKLIST"].includes(item.status) && !over(item, now) && item.designacoes.some((person) => Boolean(person.is_mine) && person.status !== "AUSENTE" && !covered(item, person)));
  const next = now ? mine[0] : undefined, waiting = mine.slice(1).filter((item) => item.designacoes.some((person) => Boolean(person.is_mine) && person.status === "PENDENTE"));
  const upcoming = (id: number) => schedules.find((item) => item.ministerio_id === id && !over(item, now) && ["PUBLICADA", "AGUARDANDO_CHECKLIST"].includes(item.status));
  const categories = [...new Set(ministries.map((item) => item.categoria))];
  const list = ministries.filter((item) => (category === "TODAS" || item.categoria === category) && plain(`${item.nome} ${item.responsavel_nome || ""} ${CATEGORIES[item.categoria] || ""}`).includes(plain(query.trim())))
    .sort((left, right) => Number(favorites.includes(right.id)) - Number(favorites.includes(left.id)));
  return <Page title="Ministérios">
    <Head t="Ministérios" s="Sua próxima escala e as equipes da comunidade.">{plans.length > 0 && <span className={k("deskact")}><Btn i="plus" onClick={() => plan()}>Nova escala</Btn></span>}</Head>
    {next && <Trip schedule={next} now={now} respond={respond} open={() => openSchedule(next)} />}
    {waiting.length > 0 && <div className={k("list")} style={{ maxWidth: 560, marginTop: 8 }}>{waiting.slice(0, 3).map((item) => { const start = moment(item.inicia_em); return <Item key={item.id} onClick={() => openSchedule(item)} lead={<span className={k("date")}><span>{month(start)}</span><b>{String(start.getDate()).padStart(2, "0")}</b></span>}
      t={item.titulo} s={`${item.ministerio_nome} · ${nextText(item.inicia_em)}`} end={<Tag c="warn">Responder</Tag>} />; })}</div>}
    {ready && <Asks now={now} onJoined={() => void load()} />}
    <Block t="Equipes" link={store.canCreate ? <button type="button" className={k("link")} onClick={() => setCreating(true)}><Ic n="plus" s={18} />Ministério</button> : undefined}>
      <label className={k("search narrow")} style={{ marginBottom: 14 }}><Ic n="search" /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Ministério ou liderança" aria-label="Buscar ministério" /></label>
      {categories.length > 1 && ministries.length > 8 && <Chips label="Filtrar por categoria" at={category} go={setCategory} items={[{ id: "TODAS", t: "Todos" }, ...categories.map((id) => ({ id, t: CATEGORIES[id] || "Outro" }))]} />}
      {!ready ? error ? <Empty i="alert" t="Os ministérios não abriram" s={error}><Btn c="s sml" run={async () => load()}>Tentar de novo</Btn></Empty> : <Wait label="Carregando ministérios" rows={3} />
        : !ministries.length ? <Empty i="flag" t="Nenhum ministério por aqui" s={store.canCreate ? "Crie a primeira equipe da comunidade." : "Peça para servir em uma equipe. Quando a liderança aceitar, ela aparece aqui."}>{store.canCreate && <Btn c="s sml" i="plus" onClick={() => setCreating(true)}>Criar ministério</Btn>}</Empty>
          : <div className={k("mgrid")}>{list.map((item) => { const look = ministryLook(item.categoria), at = upcoming(item.id); return <button key={item.id} type="button" className={k("mt")} style={{ "--mc": look.c, "--mi": look.k, ...(item.status === "INATIVO" ? { opacity: .55 } : {}) } as CSSProperties} onClick={() => openMinistry(item.id)}>
            <Ic n={look.i} s={104} c="bigi" /><span className={k("row between")}><Ic n={look.i} s={26} />{favorites.includes(item.id) && <Ic n="star" s={18} />}</span>
            <span><b>{item.nome}</b><small style={{ fontSize: 13, opacity: .8 }}>{item.status === "INATIVO" ? "Pausado" : at ? nextText(at.inicia_em) : "Sem escala marcada"}</small></span></button>; })}
            {!list.length && <p className={k("mute")} style={{ gridColumn: "1/-1" }}>Nenhum ministério com esse nome.</p>}</div>}
    </Block>
    {sheets}
  </Page>;
}
