"use client";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import PilotNotificationCenter from "../../components/PilotNotificationCenter";
import VinkuloMark from "../../components/VinkuloMark";
import WorkspaceErrorBoundary from "../../components/WorkspaceErrorBoundary";
import { favoriteIds, toggleFavorite } from "../../lib/menu-favorites";
import type { PilotFeatureState } from "../../lib/pilot-data";
import { ask } from "../api";
import { Av, face } from "../face";
import { Dock, Rail, Top, View as Stage, type Area, type MenuControl } from "../Frame";
import { k } from "../k";
import { AppearanceSheet, FavoritesSheet, LeaveSheet, MenuSheet, ShortcutSheet } from "../Menus";
import { useMenuPrefs } from "../menu-prefs";
import { leave, onNavigate, visit } from "../nav";
import Page from "../page";
import { say } from "../say";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { useFontScale } from "./scale";
import Toasts from "../Toasts";
import { Ic, Item, Note, Wait } from "../ui";
import "../vk.css";
import "./owner.css";
import Communities from "./Communities";
import { useLoad } from "./data";
import Health from "./Health";
import Home from "./Home";
import { AREAS, readPlace, type Go, type OwnerArea, type OwnerOverview } from "./model";
import Notices from "./Notices";
import People from "./People";
import Plans from "./Plans";
import Requests from "./Requests";
import Settings, { isSetting } from "./Settings";

const USUAL: OwnerArea[] = ["inicio", "pedidos", "avisos"], SHORTCUTS: OwnerArea[] = ["inicio", "pedidos", "comunidades"];
const readOverview = (signal: AbortSignal) => ask<OwnerOverview>("/api/proprietario/painel", { signal, fallback: "Não foi possível somar os números agora." });
const readShortcuts = (raw: string | null): OwnerArea[] => { try { const list = JSON.parse(raw || "null"); if (Array.isArray(list) && list.length === 3 && new Set(list).size === 3 && list.every((id) => AREAS.some((area) => area.id === id))) return list; } catch { /* usa os de sempre */ } return SHORTCUTS; };

/** Área do proprietário com a mesma moldura das comunidades. */
export default function Owner({ me: person, email, features, community }: { me: { id: number; nome: string; foto: string }; email: string; features: PilotFeatureState; community: { id: number; nome: string } | null }) {
  const search = useSyncExternalStore(onNavigate, () => window.location.search, () => ""), { area, sub } = readPlace(search);
  const [sheet, setSheet] = useState<"" | "menu" | "account" | "favorites" | "appearance" | "leave" | "shortcuts">(""), [slot, setSlot] = useState(0), [now, setNow] = useState(0), [unread, setUnread] = useState(0), [turn, setTurn] = useState(0);
  const [shortcuts, setShortcuts] = useState(SHORTCUTS), [scale, setScale] = useFontScale(email), close = () => setSheet("");
  const { data, error, load } = useLoad(readOverview, "", 120000), refresh = useCallback(() => void load(), [load]);
  useEffect(() => {
    const tick = () => setNow(Date.now()), start = window.setTimeout(() => { tick(); try { setShortcuts(readShortcuts(window.localStorage.getItem(`vinkulo:owner-dock:${person.id}`))); } catch { /* sem preferência local */ } }, 0), clock = window.setInterval(tick, 60_000);
    // Voltar para a aba mostra os números do momento.
    const back = () => { if (document.visibilityState === "visible") { tick(); refresh(); } };
    document.addEventListener("visibilitychange", back);
    return () => { window.clearTimeout(start); window.clearInterval(clock); document.removeEventListener("visibilitychange", back); };
  }, [person.id, refresh]);

  const go: Go = useCallback((next, part = "") => {
    const here = readPlace(window.location.search), deeper = here.area === next;
    visit({ tab: next === "inicio" ? null : next, ver: part || null }, deeper ? part ? "push" : "pop" : "fade", deeper && next === "pedidos");
    if (!deeper) setTurn((value) => value + 1);
  }, []);
  const open = (id: string) => go(id as OwnerArea);
  const waiting = data?.pendentes.total || 0, sick = data?.saude.filter((item) => item.estado === "atencao").length || 0;
  const areas: Area[] = AREAS.map((item) => ({ ...item, g: item.g || "Dia a dia", n: item.id === "pedidos" ? waiting : item.id === "saude" ? sick : undefined }));
  const [stored, savePrefs] = useMenuPrefs(`vinkulo:menu-proprietario:${person.id}`), prefs = { ...stored, fav: stored.fav || USUAL, open: { Gestão: true, Sistema: true, ...stored.open } };
  const control: MenuControl = { prefs, organize: () => setSheet("favorites"), fold: (group, on) => { savePrefs({ open: { ...prefs.open, [group]: on } }); snd("toque"); },
    star: (id) => { const before = favoriteIds(areas, prefs), next = toggleFavorite(before, id), name = areas.find((item) => item.id === id)?.t || "Área"; savePrefs({ fav: next }); say({ i: "star", t: next.length > before.length ? `${name} nas favoritas` : `${name} saiu das favoritas`, l: "Desfazer", f: () => savePrefs({ fav: before }) }); } };
  const me = face({ id: person.id, nome: person.nome, foto_perfil: person.foto }), inside = area === "ajustes" && isSetting(sub), title = AREAS.find((item) => item.id === area)!.t;
  const logo = <span className={k("omark")} aria-hidden="true"><VinkuloMark size={26} /></span>;
  const shared = { sub, go, now, onChanged: refresh };

  return <div className="vk" data-motion-experience="premium" data-owner-area>
    <div className={k("app")}>
      <Rail areas={areas} at={area} go={open} control={control} foot={<><button type="button" className={k("railme")} onClick={() => setSheet("account")} aria-label={`${me.nome}: conta e aparência`}><Av p={me} z={36} /><span className={k("g")}><b className={k("b cut")}>{me.nome}</b><span className={k("mute sm cut")}>Proprietário do sistema</span></span></button><button type="button" className={k("ib")} onClick={() => setSheet("leave")} aria-label="Sair da conta" title="Sair da conta"><Ic n="sair" s={20} /></button></>} />
      <div>
        <Top logo={logo} name="Proprietário" onWho={() => setSheet("account")}><PilotNotificationCenter look="vk" onUnreadChange={(summary) => setUnread(summary.total)} /></Top>
        <Stage><Page title={title} back={inside ? () => leave({ tab: "ajustes", ver: null }) : null}><WorkspaceErrorBoundary resetKey={`${area}:${sub}`}>
          {area === "inicio" ? data ? <Home data={data} name={person.nome} go={go} now={now || Date.parse(data.em)} /> : error ? <Note i="alert" c="warn">{error} <button type="button" className={k("link")} onClick={refresh}>Tentar de novo</button></Note> : <Wait label="Somando os números" rows={7} />
            : area === "pedidos" ? <Requests {...shared} /> : area === "comunidades" ? <Communities {...shared} /> : area === "pessoas" ? <People key={turn} sub={sub} onChanged={refresh} /> : area === "planos" ? <Plans key={turn} {...shared} overview={data} />
              : area === "avisos" ? <Notices sub={sub} go={go} now={now} /> : area === "saude" ? <Health {...shared} overview={data} /> : <Settings sub={sub} go={go} features={features} communityId={community?.id || 0} onChanged={refresh} />}
        </WorkspaceErrorBoundary></Page></Stage>
      </div>
    </div>
    <Dock shortcuts={shortcuts.map((id) => areas.find((item) => item.id === id)!)} at={area} go={open} onCreate={() => go("avisos", "novo")} onMenu={() => setSheet("menu")} menuCount={unread} onHold={(index) => { setSlot(index); setSheet("shortcuts"); }} hidden={areas.filter((item) => !shortcuts.includes(item.id as OwnerArea)).map((item) => item.id)} />
    {sheet === "menu" && <MenuSheet areas={areas} at={area} go={open} notices={unread} control={control} close={close} canSearchPeople={false} search="Buscar área" bell="Notificações" onPerson={() => undefined} onNotices={() => { close(); window.dispatchEvent(new CustomEvent("vinkulo:open-notifications")); }} onShortcuts={() => { setSlot(0); setSheet("shortcuts"); }} onSounds={() => { close(); window.dispatchEvent(new CustomEvent("vinkulo:open-sounds")); }} onAppearance={() => setSheet("appearance")} onLeave={() => setSheet("leave")}
      onHelp={() => { close(); requestAnimationFrame(() => window.dispatchEvent(new CustomEvent("vinkulo:open-help"))); }} extra={community && <Item i="people" t={`Voltar para ${community.nome}`} s="Painel da comunidade" href="/painel?view=inicio" end={null} />} />}
    {sheet === "account" && <Sheet t="Sua conta" onClose={close}><div className={k("row")} style={{ gap: 13, marginBottom: 12 }}><Av p={me} z={56} /><div className={k("g")}><b className={k("b")}>{me.nome}</b><p className={k("mute sm cut")}>{email}</p></div></div><div className={k("list")}>{community && <Item i="people" t={community.nome} s="Abrir o painel da comunidade" href="/painel?view=inicio" />}{community && <Item i="card" t="Meus dados" s="Foto, nome e senha" href="/painel?view=conta" />}<Item i="sun" t="Aparência" s="Tema, movimento e tamanho do texto" onClick={() => setSheet("appearance")} /><Item i="door" t="Ver o site público" href="/conhecer" /><Item i="sair" t="Sair da conta" onClick={() => setSheet("leave")} end={null} /></div></Sheet>}
    {sheet === "favorites" && <FavoritesSheet areas={areas} prefs={prefs} save={(fav) => savePrefs({ fav })} close={close} />}
    {sheet === "shortcuts" && <ShortcutSheet options={areas} current={shortcuts} slot={slot} close={close} save={(ids) => { const raw = JSON.stringify(ids); setShortcuts(readShortcuts(raw)); try { window.localStorage.setItem(`vinkulo:owner-dock:${person.id}`, raw); } catch { /* vale nesta visita */ } }} />}
    {sheet === "appearance" && <AppearanceSheet storageId={email} scale={scale} onScale={setScale} close={close} />}
    {sheet === "leave" && <LeaveSheet before={() => undefined} close={close} />}
    <Toasts onMore={() => window.dispatchEvent(new CustomEvent("vinkulo:open-notifications"))} />
  </div>;
}
