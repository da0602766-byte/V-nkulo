"use client";
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import SafeImage from "../../components/SafeImage";
import type { AppIconName } from "../../components/AppIcon";
import type { CentralData } from "../../lib/community-central";
import type { CommunityTheme } from "../../lib/community-theme";
import { highestAssignableLevel } from "../../lib/hierarchy-people";
import type { TenantContext } from "../../lib/tenant";
import { ask, isAbort } from "../api";
import { Art, communityColors } from "../central/art";
import { ini } from "../face";
import { k } from "../k";
import { leave, useParam, useWide, visit } from "../nav";
import Page from "../page";
import { plain } from "../people/model";
import { say } from "../say";
import { Block, Btn, Ic, Wait } from "../ui";
import Access from "./Access";
import { answered, Confirmations } from "./Chart";
import Build from "./Build";
import Continuity from "./Continuity";
import Entries from "./Entries";
import Hierarchy from "./Hierarchy";
import Leaders from "./Leaders";
import LiveServices from "./Live";
import type { Levels } from "./Ladder";
import Look from "./Look";
import Messages from "./Messages";
import { History, Modules, Offline, Privacy } from "./More";
import { SectionBack } from "./parts";
import Plan from "./Plan";
import Public from "./Public";
import Reports from "./Reports";
import { GROUPS, isSection, sectionsFor, type SectionId } from "./sections";

type Summary = {
  comunidade: { nome: string; slug: string; cidade: string; ativa: boolean }; membros: number; entradas: number | null; convites: number | null; lideres: number | null; destaque: boolean | null;
  estacionamento: boolean | null; continuidade: boolean | null; convidado: boolean; semResponsavel: number; reservas: number; celulas: number;
};
type Props = { active: TenantContext; name: string; /** Nome de quem está usando. */ person: string; theme: CommunityTheme; areas: string[]; onTheme: (theme: CommunityTheme) => void; onName: (name: string) => void; onParking: (on: boolean) => void };
const CLEAN = { parte: null, assunto: null, from: null, to: null, area: null, group: null, status: null };

/** Gestão da comunidade: menu à esquerda no computador, telas empilhadas no celular. */
export default function Board({ active, name, person, theme, areas, onTheme, onName, onParking }: Props) {
  const wide = useWide(), wanted = useParam("secao"), [term, setTerm] = useState(""), [now, setNow] = useState(0), [turn, setTurn] = useState(0);
  const [summary, setSummary] = useState<Summary | null>(null);
  useEffect(() => {
    const first = window.setTimeout(() => setNow(Date.now()), 0), timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => { window.clearTimeout(first); window.clearInterval(timer); };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    ask<Summary>("/api/pilot/gestao", { signal: controller.signal }).then(setSummary).catch(() => undefined);
    return () => controller.abort();
  }, [turn]);
  const refresh = useCallback(() => setTurn((value) => value + 1), []);
  const open = useMemo(() => {
    const list = sectionsFor(active);
    return summary?.convidado && !list.includes("assinatura") ? [...list, "assinatura" as const] : list;
  }, [active, summary?.convidado]);
  // Um convite para assumir o projeto chega por aviso, antes de o resumo dizer que ele existe.
  const allowed = isSection(wanted) && (open.includes(wanted) || (wanted === "assinatura" && !summary)), at: SectionId | "inicio" = isSection(wanted) && allowed ? wanted : "inicio";
  const denied = Boolean(wanted) && !allowed && (wanted !== "assinatura" || Boolean(summary));
  useEffect(() => { if (!denied) return; visit({ ...CLEAN, secao: null }, "none", true); say({ i: "lock", t: "Seu nível não abre esta parte" }); }, [denied]);
  const go = useCallback((id: SectionId | "inicio") => visit({ ...CLEAN, secao: id === "inicio" ? null : id }, wide ? "none" : "push", wide), [wide]);
  useEffect(() => { if (wide) window.scrollTo({ top: 0, behavior: "instant" }); }, [wide, wanted]);
  const back = useCallback(() => leave({ ...CLEAN, secao: null }), []);

  const lines: Record<SectionId, string> = {
    entradas: summary?.entradas ? `${summary.entradas} esperando resposta` : summary ? "Tudo respondido" : "Quem quer participar", acessos: summary?.convites ? `${summary.convites} ${summary.convites === 1 ? "convite ativo" : "convites ativos"}` : summary ? "Nenhum convite ativo" : "Chame quem ainda não está aqui",
    hierarquia: "O que cada nível pode fazer", lideranca: summary?.lideres ? `${summary.lideres} ${summary.lideres === 1 ? "pessoa" : "pessoas"} com hierarquia` : "Quem conduz a comunidade",
    aparencia: "Cores, capa e identidade", destaque: summary ? summary.destaque ? "1 destaque no ar" : "Nenhum destaque" : "O que aparece na Central", publica: "O que visitantes enxergam", aovivo: "Horários e link do YouTube",
    relatorios: "Confirmações, células e presença", modulos: summary?.estacionamento === false && (active.modules as string[]).includes("parking") ? "Estacionamento pausado" : "Todos ativos", offline: "Usar sem internet",
    construcao: "Passo a passo e boas-vindas", assinatura: summary?.convidado ? "Um projeto espera o seu aceite" : "Plano e responsável pelo projeto", privacidade: "Conteúdo interno protegido", auditoria: "Quem mudou o quê", continuidade: summary?.continuidade ? "Solicitação em análise" : "Pausar ou encerrar",
  };
  const line = ([id, icon, title]: [SectionId, AppIconName, string]) => { const count = id === "entradas" ? summary?.entradas || 0 : 0; return <button key={id} type="button" className={k("item ln2", wide && at === id && "sel")} aria-current={wide && at === id ? "page" : undefined} onClick={() => go(id)}><span className={k("icn")}><Ic n={icon} s={20} /></span><span className={k("g")}><b className={k("b")}>{title}</b><span className={k("mute sm")}>{lines[id]}</span></span>{count ? <span className={k("badge")} style={{ minWidth: 22, height: 22 }}>{count}</span> : <Ic n="next" s={16} c="mute" />}</button>; };
  const groups = GROUPS.map(([title, items]) => [title, items.filter(([id]) => open.includes(id))] as const).filter(([, items]) => items.length), query = plain(term.trim());
  const found = query ? groups.flatMap(([, items]) => items).filter(([id, , title]) => plain(`${title} ${lines[id]}`).includes(query)) : [];
  const menu = <><label className={k("search")} style={{ margin: "4px 0 2px" }}><Ic n="search" /><input type="search" placeholder="O que você quer ajustar?" aria-label="Buscar ajuste" value={term} onChange={(event) => setTerm(event.target.value)} /></label>
    <nav aria-label="Partes da Gestão">{query ? found.length ? <div className={k("list")}>{found.map(line)}</div> : <p className={k("mute")} style={{ padding: "22px 4px" }}>Nada com esse nome.</p> : groups.map(([title, items]) => <div key={title}><div className={k("gl2")}>{title}</div><div className={k("list")}>{items.map(line)}</div></div>)}</nav></>;
  const overview = <Overview summary={summary} name={name} theme={theme} areas={areas} go={go} canPublic={open.includes("publica")} />;

  const owner = { community: active.isCommunityOwner, any: active.isCommunityOwner || active.isOwner }, can = (permission: string) => (active.permissions as string[]).includes(permission);
  const top = (levels: Levels) => owner.any || can("officials.manage") ? highestAssignableLevel(active, levels as Parameters<typeof highestAssignableLevel>[1]) : 0;
  const screen = at === "entradas" ? <Entries now={now} onChanged={refresh} /> : at === "acessos" ? <Access now={now} owner={owner} top={top} onChanged={refresh} /> : at === "hierarquia" ? <Hierarchy now={now} />
    : at === "lideranca" ? <Leaders now={now} canPeople={areas.includes("pessoas") && can("people.view")} canCharts={can("pastoral.panel.view")} onChanged={refresh} />
      : at === "aparencia" ? <Look members={summary?.membros ?? null} onTheme={onTheme} onName={onName} /> : at === "destaque" ? <Messages now={now} theme={theme} onChanged={refresh} /> : at === "publica" ? <Public /> : at === "aovivo" ? <LiveServices />
        : at === "relatorios" ? <Reports preferenceKey={`${active.comunidadeId}:${active.userId}`} canSchedule={active.isCommunityOwner} areas={areas} />
          : at === "modulos" ? <Modules modules={active.modules as string[]} canPark={can("parking.configure")} onParking={(on) => { onParking(on); refresh(); }} /> : at === "offline" ? <Offline /> : at === "construcao" ? <Build person={person} /> : at === "assinatura" ? <Plan />
            : at === "privacidade" ? <Privacy /> : at === "auditoria" ? <History now={now} /> : at === "continuidade" ? <Continuity me={active.userId} onChanged={refresh} /> : null;
  if (!wide) return screen ? <SectionBack.Provider value={back}>{screen}</SectionBack.Provider>
    : <Page title="Gestão"><div className={k("pagehead")} style={{ paddingBottom: 10 }}><h1>Gestão da comunidade</h1></div>{overview}<div style={{ marginTop: 24 }}>{menu}</div></Page>;
  return <div className={k("ges")}><div className={k("gesl")}><h1 style={{ margin: "10px 0 12px" }}>Gestão da comunidade</h1>
    <button type="button" className={k("item ln2", at === "inicio" && "sel")} aria-current={at === "inicio" ? "page" : undefined} onClick={() => go("inicio")}><span className={k("icn")}><Ic n="home" s={20} /></span><b className={k("b g")}>Visão geral</b></button>{menu}</div>
    <div className={k("gesr")} key={at}>{screen || <Page title="Gestão"><div className={k("gpg rise")}>{overview}{open.includes("relatorios") && <Teams openReports={() => go("relatorios")} />}</div></Page>}</div></div>;
}

function Overview({ summary, name, theme, areas, go, canPublic }: { summary: Summary | null; name: string; theme: CommunityTheme; areas: string[]; go: (id: SectionId) => void; canPublic: boolean }) {
  const colors = communityColors(theme.paletteId), some = (count: number, one: string, many: string) => count === 1 ? one : `${count} ${many}`;
  const queue: [AppIconName, string, string, string, () => void][] = summary ? [
    ...(summary.convidado ? [["card", "v", "Um projeto espera o seu aceite", "Assinatura", () => go("assinatura")] as [AppIconName, string, string, string, () => void]] : []),
    ...(summary.entradas ? [["people", "v", some(summary.entradas, "Uma pessoa quer entrar", "pessoas querem entrar"), "Solicitações de entrada", () => go("entradas")] as [AppIconName, string, string, string, () => void]] : []),
    ...(summary.semResponsavel && areas.includes("solicitacoes") ? [["hands", "v", some(summary.semResponsavel, "Um pedido sem responsável", "pedidos sem responsável"), "Pedidos", () => visit({ ...CLEAN, view: "solicitacoes", secao: null, aba: "atendimento" }, "fade")] as [AppIconName, string, string, string, () => void]] : []),
    ...(summary.reservas && areas.includes("estacionamento") ? [["car", "warn", some(summary.reservas, "Uma reserva para aprovar", "reservas para aprovar"), "Estacionamento", () => visit({ ...CLEAN, view: "estacionamento", secao: null, aba: "operacao" }, "fade")] as [AppIconName, string, string, string, () => void]] : []),
    ...(summary.celulas && areas.includes("celulas") ? [["circle3", "warn", some(summary.celulas, "Uma célula sem relatório", "encontros sem relatório"), "Células", () => visit({ ...CLEAN, view: "celulas", secao: null, aba: "gestao" }, "fade")] as [AppIconName, string, string, string, () => void]] : []),
  ] : [];
  return <div className={k("gsa")}><div className={k("gsc")} style={{ "--gc": colors[0] } as CSSProperties}>{theme.bannerUrl ? <SafeImage className={k("gscf")} src={theme.bannerUrl} alt="" /> : <Art c={colors} k={theme.cover} />}
    <span className={k("col")} style={{ "--z": "54px", background: colors[0] } as CSSProperties}>{theme.logoUrl ? <SafeImage src={theme.logoUrl} alt="" /> : ini(name)}</span>
    <span className={k("g")}><b className={k("d")}>{name}</b><span>{summary ? `${summary.membros} ${summary.membros === 1 ? "membro" : "membros"} · ${summary.comunidade.ativa ? "ativa" : "parada"}` : "Carregando"}</span></span>{canPublic && <Btn c="sml" onClick={() => go("publica")}>Ver página</Btn>}</div>
    {queue.length > 0 && <Block t="Precisa de você"><div className={k("fila")}>{queue.map(([icon, tone, title, where, run]) => <button key={where} type="button" onClick={run}><span className={k("icn", tone)}><Ic n={icon} s={19} /></span><span className={k("g")}><b className={k("b")}>{title}</b><span className={k("mute sm")}>{where}</span></span><Ic n="next" s={16} c="mute" /></button>)}</div></Block>}</div>;
}

function Teams({ openReports }: { openReports: () => void }) {
  const [data, setData] = useState<CentralData | null>(null), [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    ask<CentralData>("/api/pilot/central?days=30&view=reports", { signal: controller.signal, fallback: "Os números não abriram agora." }).then(setData).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, []);
  if (data && !data.capabilities.schedules) return null;
  return <Block t="Confirmações por ministério" link={<button type="button" className={k("link")} onClick={openReports}>Relatórios</button>}>{data ? answered(data).length ? <Confirmations data={data} /> : <p className={k("mute")}>Nenhuma escala com resposta nos últimos 30 dias.</p> : error ? <p className={k("mute")} role="alert">{error}</p> : <Wait label="Somando as confirmações" rows={3} />}</Block>;
}
