"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import SafeImage from "../../components/SafeImage";
import { REQUEST_KINDS, REQUEST_LOOK, defaultReach, firstName, requestAgo, type RequestKind } from "../../lib/request-look";
import { Av, face, HqL, HqT } from "../face";
import { k } from "../k";
import { useParam, visit } from "../nav";
import Page from "../page";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { Block, Btn, Chips, Empty, Ic, Icn, Item, Note, Seg, Swipe, Tag, Tog, Wait } from "../ui";
import CareSheet, { take } from "./Care";
import Compose, { newDraft, started, type Draft } from "./Compose";
import { ALL_STATUSES, statusName, type Pastor, type Row } from "./model";
import LimitsSheet from "./Limits";
import OutsideSheet from "./Outside";
import WhoSees from "./Readers";
import { QUEUE_ALL, useRequests, type RequestStore } from "./store";
import TrackSheet, { TrackCard } from "./Track";

/** Pedidos: um lugar para pedir cuidado e, para quem atende, a fila de quem espera. */
export default function Requests({ communityId, communityName }: { communityId: number; communityName: string }) {
  const store = useRequests();
  const { central, counts, mode, setMode } = store;
  const [draft, setDraft] = useState<Draft>(newDraft);
  const [compose, setCompose] = useState(0);
  const [tracking, setTracking] = useState(0);
  const [readers, setReaders] = useState(false);
  const [pastor, setPastor] = useState<Pastor | null>(null);
  const art = usePrayerArt(communityId), wanted = useParam("aba");
  // "Precisa de você", na Gestão, abre direto a fila de quem atende.
  useEffect(() => { if (wanted !== "atendimento" || !central.canOperate) return; setMode("queue"); visit({ aba: null }, "none", true); }, [wanted, central.canOperate, setMode]);

  const start = useCallback((kind: RequestKind | "") => {
    // Trocar de assunto leva o texto junto: nada do que foi escrito se perde.
    setDraft((current) => (!kind ? current : started(current) ? (current.kind === kind ? current : { ...current, kind, reach: defaultReach(kind), audience: [] }) : newDraft(kind)));
    setCompose((current) => current + 1);
  }, []);
  const end = (sent: boolean) => { setCompose(0); if (sent) setDraft(newDraft()); };
  useEffect(() => {
    const open = (kind: RequestKind) => (event: Event) => { event.preventDefault(); setMode("mine"); start(kind); };
    const prayer = open("ORACAO"), visit = open("VISITA");
    window.addEventListener("vinkulo:new-request", prayer); window.addEventListener("vinkulo:new-visit-request", visit);
    return () => { window.removeEventListener("vinkulo:new-request", prayer); window.removeEventListener("vinkulo:new-visit-request", visit); };
  }, [setMode, start]);
  useNotice(store);

  const chat = (userId: number) => { setTracking(0); setPastor(null); window.dispatchEvent(new CustomEvent("vinkulo:open-chat", { detail: { userId } })); };
  const tracked = store.mine.find((item) => item.id === tracking);
  const queue = central.canOperate && mode === "queue";

  return <Page title="Pedidos">
    {central.canOperate ? <div style={{ maxWidth: 420, margin: "8px 0 16px" }}><Seg label="Escolher visão" items={["Meu espaço", "Atendimento"]} at={queue ? 1 : 0} go={(index) => setMode(index ? "queue" : "mine")} /></div> : <div style={{ height: 8 }} />}
    {queue ? <Queue store={store} communityName={communityName} /> : <div className={k("cols")}><div>
      <div className={k("care", art && "foto")}>{art && <SafeImage src={art.url} alt={art.alt} />}<h1>Como podemos cuidar de você hoje?</h1><p>Você escolhe o que contar e sempre sabe quem vai ler.</p>
        <div className={k("two")}><button type="button" className={k("ct")} onClick={() => start("ORACAO")}><Ic n="hands" s={30} /><span><b>Oração</b><small>Vamos orar com você</small></span></button>
          <button type="button" className={k("ct alt")} onClick={() => start("VISITA")}><Ic n="walk" s={30} /><span><b>Visita</b><small>Receba alguém</small></span></button></div>
        <button type="button" className={k("trust")} onClick={() => setReaders(true)}><Ic n="shield" s={22} /><span className={k("g")}>Veja quem pode ler seus pedidos</span><Ic n="next" s={16} /></button></div>
      <div className={k("chips")} role="group" aria-label="Outros pedidos">{REQUEST_KINDS.slice(2).map((kind) => <button key={kind} type="button" className={k("chip")} onClick={() => start(kind)}><Ic n={REQUEST_LOOK[kind].icon} s={18} />{REQUEST_LOOK[kind].label}</button>)}</div>
      {!compose && started(draft) && <button type="button" className={k("opt")} style={{ marginTop: 12, maxWidth: 620 }} onClick={() => start("")}><Icn n="edit" c="v" /><span className={k("g")}><b className={k("b")}>Continuar de onde você parou</b><span className={k("mute sm cut")} style={{ display: "block" }}>{draft.title.trim() || draft.text.trim()}</span></span><Ic n="next" s={18} /></button>}
      <Block t="Acompanhe">{!store.ready ? <Wait label="Carregando seus pedidos" rows={2} />
        : store.failure ? <Empty i="alert" t="Não deu para carregar" s={store.failure}><Btn c="s" onClick={() => void store.load()}>Tentar de novo</Btn></Empty>
          : store.mine.length ? <div className={k("stack")}>{store.mine.map((item) => <TrackCard key={item.id} item={item} open={() => setTracking(item.id)} />)}{store.moreMine && <Btn c="s" run={store.moreMine}>Ver mais pedidos</Btn>}</div>
            : <Empty i="hands" t="Nenhum pedido ainda" s="Quando precisar, este espaço estará aqui." />}</Block></div>
      {(central.pastores.length > 0 || central.whatsappPreference.canConfigure) && <aside><Block t="Fale com um pastor"><div className={k("list")}>{central.pastores.map((item) => { const p = face(item); return <button key={item.id} type="button" className={k("item")} onClick={() => setPastor(item)}><Av p={p} z={46} on /><span className={k("g")}><b className={k("b")}>{item.nome}</b><HqL p={p} x="" /></span><span className={k("icn")} style={{ width: 44, height: 44 }}><Ic n="chat" s={20} /></span></button>; })}</div>
        {central.whatsappPreference.canConfigure && <Tog t="Disponibilizar meu WhatsApp" s={central.whatsappPreference.hasPhone ? "Os membros veem um botão para falar com você" : "Cadastre um telefone válido no perfil para ativar"} on={central.whatsappPreference.enabled} disabled={!central.whatsappPreference.hasPhone}
          go={(enabled) => { store.setup({ action: "TOGGLE_WHATSAPP", enabled }).then(() => say({ i: "phone", t: enabled ? "Seu WhatsApp está disponível" : "Seu WhatsApp não aparece mais" })).catch(sayError); }} />}</Block></aside>}
    </div>}

    {compose > 0 && <Compose key={compose} draft={draft} setDraft={setDraft} audience={store.audience} hasPhone={central.whatsappPreference.hasPhone} onClose={end} onSent={() => void store.load()} onTrack={(id) => { end(true); setMode("mine"); setTracking(id); }} />}
    {readers && <WhoSees onClose={() => setReaders(false)} />}
    {tracked && <TrackSheet key={tracked.id} item={tracked} onClose={() => setTracking(0)} onChat={chat} onResolve={(testimony, share) => store.resolve(tracked, testimony, share)} onDelete={() => store.remove(tracked.id)} />}
    {pastor && <PastorSheet pastor={pastor} onChat={() => chat(pastor.id)} onClose={() => setPastor(null)} />}
    <span className={k("vh")} role="status">{queue ? `${counts.open} pedidos na fila` : ""}</span>
  </Page>;
}

function PastorSheet({ pastor, onChat, onClose }: { pastor: Pastor; onChat: () => void; onClose: () => void }) {
  const p = face(pastor);
  return <Sheet t={`Falar com ${firstName(pastor.nome)}`} onClose={onClose}>
    <div className={k("hero-p")}><Av p={p} z={84} on /><h2>{pastor.nome}</h2><HqT p={p} /></div>
    <div className={k("stack")}><button type="button" className={k("opt")} onClick={onChat}><Icn n="chat" c="v" /><span className={k("g")}><b className={k("b")}>Mensagem no Vínkulo</b><span className={k("mute sm")} style={{ display: "block" }}>Seu número não é mostrado</span></span></button>
      {pastor.whatsappUrl && <a className={k("opt")} href={pastor.whatsappUrl} target="_blank" rel="noopener noreferrer" onClick={onClose}><Icn n="phone" c="ok" /><span className={k("g")}><b className={k("b")}>WhatsApp</b><span className={k("mute sm")} style={{ display: "block" }}>Abre outro aplicativo e mostra seu número</span></span></a>}</div>
  </Sheet>;
}

const CHIP: Record<string, string> = { ORACAO: "oracao", VISITA: "visita", CONCLUIDOS: "ok" };
function Queue({ store, communityName }: { store: RequestStore; communityName: string }) {
  const { counts, filters, setFilters, rows, fresh, queueError, search, setSearch, central } = store;
  const [openKey, setOpenKey] = useState("");
  const [kept, setKept] = useState<Row | null>(null);
  const [finding, setFinding] = useState(false);
  const [options, setOptions] = useState(false);
  const [setup, setSetup] = useState(false), [outside, setOutside] = useState(false), [limits, setLimits] = useState(false);
  const pick = (category: string, unassigned = false) => setFilters({ ...filters, category, unassigned });
  const metrics: [string, number, boolean, () => void][] = [
    ["Urgente", counts.urgent, filters.category === "URGENTES", () => pick("URGENTES")],
    ["Sem responsável", counts.unassigned, filters.category === "PENDENTES" && filters.unassigned, () => pick("PENDENTES", true)],
    ["Retorno atrasado", counts.overdue, filters.category === "RETORNO", () => pick("RETORNO")],
    ["Na fila", counts.open, filters.category === "PENDENTES" && !filters.unassigned, () => pick("PENDENTES")],
  ];
  const extra = [filters.status, filters.owner, filters.since].filter(Boolean).length, filtered = JSON.stringify(filters) !== JSON.stringify(QUEUE_ALL) || Boolean(search.trim());
  // A folha acompanha a fila: mostra o pedido como está agora, mesmo que ele
  // tenha saído do filtro em uso. Sem acesso, a fila esvazia e a folha fecha.
  const current = rows.find((row) => row.key === openKey) || (openKey && kept?.key === openKey && (fresh || rows.length) ? kept : null);
  const open = (row: Row) => { setKept(row); setOpenKey(row.key); };
  const clear = () => { setSearch(""); setFilters(QUEUE_ALL); };
  return <>
    <div className={k("pagehead")} style={{ paddingTop: 0, position: "relative" }}><h1>Atendimento</h1><p>Quem está esperando por cuidado agora.</p>
      <span className={k("row")} style={{ gap: 0, position: "absolute", right: -10, top: -5 }}><button type="button" className={k("ib")} aria-label="Buscar pedidos" aria-expanded={finding || Boolean(search)} onClick={() => { if (finding) setSearch(""); setFinding(!finding); }}><Ic n={finding ? "x" : "search"} /></button>
        <button type="button" className={k("ib")} aria-haspopup="dialog" aria-label={extra ? `Filtros, ${extra} em uso` : "Filtros"} onClick={() => setOptions(true)}><Ic n="filter" />{extra > 0 && <i className={k("badge")}>{extra}</i>}</button></span></div>
    <button type="button" className={k("opt")} style={{ margin: "0 0 14px", maxWidth: 620 }} aria-haspopup="dialog" onClick={() => setOutside(true)}><Icn n="qr" c="v" /><span className={k("g")}><b className={k("b")}>Receber pedidos de fora</b><span className={k("mute sm")} style={{ display: "block" }}>Link e QR Code para quem não participa</span></span><Ic n="next" s={18} /></button>
    {finding && <label className={k("search narrow")} style={{ marginBottom: 14 }}><Ic n="search" /><input type="search" autoFocus value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nome, pedido ou observação" aria-label="Buscar pedidos" /></label>}
    <div className={k("met")} role="group" aria-label="Resumo do atendimento">{metrics.map(([label, count, on, choose]) => <button key={label} type="button" className={on ? k("on") : undefined} aria-pressed={on} onClick={on ? () => pick("PENDENTES") : choose}><b className={k("num")}>{count}</b><span>{label}</span></button>)}</div>
    <Chips label="Filtros rápidos" at={CHIP[filters.category] || ""} go={(id) => { const next = Object.keys(CHIP).find((item) => CHIP[item] === id)!; pick(filters.category === next ? "PENDENTES" : next); }} items={[{ id: "oracao", t: "Orações", n: counts.prayers }, { id: "visita", t: "Visitas", n: counts.visits }, { id: "ok", t: "Concluídos", n: counts.completed }]} />
    {queueError && <div style={{ marginTop: 12, maxWidth: 760 }}><Note i="alert" c="bad">{queueError}{fresh ? " Esta é a última lista que carregou." : ""} <button type="button" className={k("link")} onClick={() => void store.refresh()}>Tentar de novo</button></Note></div>}
    <div className={k("narrow list")} style={{ marginTop: 12 }}>{!fresh ? !queueError && <Wait label="Buscando pedidos" /> : rows.length ? rows.map((row) => <Swipe key={row.key} c="li"
      r={{ t: row.owner ? "Já assumido" : "Assumir", i: "hands", go: () => { if (row.owner) say({ i: "info", t: `Já está com ${firstName(row.owner.nome)}` }); else if (!row.final) take(store, row).catch(sayError); } }} l={{ t: "Abrir", i: "next", go: () => open(row) }}>
      <button type="button" className={k("item")} style={{ padding: "14px 0" }} aria-haspopup="dialog" onClick={() => open(row)}><Av p={row.person} z={48} /><span className={k("g")}><span className={k("row")} style={{ gap: 8 }}><b className={k("b cut")}>{row.title}</b>{row.urgent && !row.final && <Tag c="bad">Urgente</Tag>}{row.outside && <Tag c="v">De fora</Tag>}</span>
        <span className={k("mute sm")}>{row.person.nome} · {REQUEST_LOOK[row.category].label} · {requestAgo(row.date)}</span>
        <span className={k("sm")} style={{ color: `var(${row.overdue ? "--bad" : row.owner || row.final ? "--ink2" : "--act-text"})`, fontWeight: 600 }}>{row.final ? statusName(row.status) : `${row.overdue ? "Retorno atrasado · " : ""}${row.owner ? `Com ${firstName(row.owner.nome)}` : "Sem responsável"}`}</span></span><Ic n="next" s={18} c="mute" /></button></Swipe>)
      : <Empty i="check" t="Nada por aqui" s={filtered ? "Nenhum pedido neste filtro." : "Ninguém esperando agora."}>{filtered && <Btn c="s" onClick={clear}>Ver toda a fila</Btn>}</Empty>}</div>
    {fresh && (store.moreCare || store.moreGeneral) && <div className={k("narrow stack")} style={{ marginTop: 14 }}>{store.moreCare && <Btn c="s" run={store.moreCare}>Ver mais orações e visitas</Btn>}{store.moreGeneral && <Btn c="s" run={store.moreGeneral}>Ver mais pedidos</Btn>}</div>}
    {central.canManageRepositories && <div className={k("narrow list")} style={{ marginTop: 14 }}>{central.repositories.length > 0 && <Item i="flag" t="Quem recebe orações e visitas" s={central.repositories.map((item) => item.ministerio_nome).filter(Boolean).join(" e ") || "Sem ministério definido"} onClick={() => setSetup(true)} />}
      <Item i="clock" t="Limites de envio" s="Por hora, por dia e pausas" onClick={() => setLimits(true)} /></div>}

    {current && <CareSheet key={current.key} row={current} store={store} onClose={() => setOpenKey("")} />}
    {outside && <OutsideSheet communityName={communityName} onClose={() => setOutside(false)} />}
    {limits && <LimitsSheet onClose={() => setLimits(false)} />}
    {setup && <SetupSheet store={store} onClose={() => setSetup(false)} />}
    {options && <Sheet t="Filtros" onClose={() => setOptions(false)} foot={<><Btn c="s" onClick={clear}>Limpar</Btn><Btn onClick={() => setOptions(false)}>Ver pedidos</Btn></>}><div className={k("stack")}>
      <label className={k("field")}><span>Situação</span><select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value, category: event.target.value ? "TODOS" : "PENDENTES" })}><option value="">Todas</option>{ALL_STATUSES.map((status) => <option key={status} value={status}>{status === "FINALIZADO" ? "Concluído" : statusName(status)}</option>)}</select></label>
      <label className={k("field")}><span>Responsável</span><select value={filters.owner} onChange={(event) => setFilters({ ...filters, owner: event.target.value })}><option value="">Todos</option>{central.assignees.map((person) => <option key={person.id} value={person.id}>{person.nome}</option>)}</select></label>
      <label className={k("field")}><span>Recebidos desde</span><input type="date" value={filters.since} onChange={(event) => setFilters({ ...filters, since: event.target.value })} /></label>
      <Tog t="Só em acompanhamento" s={`${counts.progress} agora`} on={filters.category === "ACOMPANHAMENTO"} go={(on) => pick(on ? "ACOMPANHAMENTO" : "PENDENTES")} />
      <Tog t="Só sem responsável" on={filters.unassigned} go={(unassigned) => setFilters({ ...filters, unassigned })} />
      <Tog t="Mostrar também os concluídos" on={filters.category === "TODOS"} go={(on) => setFilters({ ...filters, category: on ? "TODOS" : "PENDENTES" })} />
    </div></Sheet>}
  </>;
}

function SetupSheet({ store, onClose }: { store: RequestStore; onClose: () => void }) {
  const { repositories, ministries } = store.central;
  const [chosen, setChosen] = useState<Record<number, string>>(() => Object.fromEntries(repositories.map((item) => [item.id, String(item.ministerio_id || "")])));
  return <Sheet t="Quem recebe orações e visitas" onClose={onClose} foot={<Btn run={async () => {
    for (const item of repositories) if (item.status === "SUGERIDO" || String(item.ministerio_id || "") !== chosen[item.id]) await store.setup({ action: "CONFIRMAR_REPOSITORIO", repositoryId: item.id, ministryId: Number(chosen[item.id]) || null });
    return () => { onClose(); say({ i: "check", t: "Pronto", s: "Quem lidera o ministério passa a receber os pedidos" }); };
  }}>Salvar</Btn>}><div className={k("stack")}><p className={k("mute")}>Quem lidera o ministério escolhido passa a cuidar dos pedidos, junto com a liderança.</p>
    {repositories.map((item) => <label key={item.id} className={k("field")}><span>{item.tipo === "ORACAO" ? "Pedidos de oração" : "Pedidos de visita"}</span><select value={chosen[item.id] || ""} onChange={(event) => setChosen({ ...chosen, [item.id]: event.target.value })}><option value="">Sem ministério definido</option>{ministries.map((ministry) => <option key={ministry.id} value={ministry.id}>{ministry.nome}</option>)}</select></label>)}</div></Sheet>;
}

/** Imagem que a comunidade escolheu para o cartão de cuidado. */
function usePrayerArt(communityId: number) {
  const [art, setArt] = useState<{ community: number; url: string; alt: string } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/pilot/community-highlight", { signal: controller.signal, cache: "no-store" }).then((response) => (response.ok ? response.json() : null)).then((data) => {
      if (data && !controller.signal.aborted && data.communityId === communityId) setArt({ community: communityId, url: data.highlight.prayerImageUrl || "", alt: data.highlight.prayerImageAlt || "" });
    }).catch(() => undefined);
    return () => controller.abort();
  }, [communityId]);
  return art?.url && art.community === communityId ? art : null;
}

/** Ao entrar pela barra: quem atende sabe quantos esperam. */
function useNotice(store: RequestStore) {
  const [asked, setAsked] = useState(0);
  const shown = useRef(0);
  const { central, centralReady, counts, mode, setMode } = store;
  useEffect(() => { const open = () => setAsked((value) => value + 1); window.addEventListener("vinkulo:requests-opened", open); return () => window.removeEventListener("vinkulo:requests-opened", open); }, []);
  useEffect(() => {
    if (!centralReady || asked === shown.current) return;
    shown.current = asked;
    if (central.canOperate && counts.open > 0 && mode === "mine") say({ snd: null, i: "hands", t: counts.open === 1 ? "1 pedido para cuidar" : `${counts.open} pedidos para cuidar`, s: counts.unassigned ? `${counts.unassigned} sem responsável` : "Todos com responsável", l: "Atender", f: () => setMode("queue") });
  }, [asked, central.canOperate, centralReady, counts.open, counts.unassigned, mode, setMode]);
}
