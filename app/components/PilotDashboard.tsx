"use client";
import { navigateDocument } from '../lib/document-navigation';
import { noticeFromRoute } from '../lib/notice-step';
import { preloadWorkspace } from '../lib/workspace-preload';
import { OPEN_AREA_EVENT, cancelAction, startAction, type OpenAreaDetail } from "../lib/open-area";
import SafeImage from "./SafeImage";
import VinkuloLoading from "./VinkuloLoading";
import type { VisitorArea } from "../lib/visitor-area";
import dynamic from "next/dynamic";
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PilotFeatureState } from "../lib/pilot-data";
import type { TenantContext, TenantMembership } from "../lib/tenant";
import { communityThemeStyle, type CommunityTheme } from "../lib/community-theme";
import GlobalVisualEditor from "./GlobalVisualEditorLazy";
import PilotNotificationCenter, {
  type NotificationUnreadSummary,
} from "./PilotNotificationCenter";
import { initializeChatSounds, playChatSound, setChatPlayer } from "../lib/chat-sounds";
import { incomingChatArrivals, type ChatArrivalConversation } from "../lib/chat-arrivals";
import OfflineModeEntry from "./OfflineModeEntry";
import { ANDROID_OFFLINE_AVAILABLE } from "../lib/android-offline-availability";
import WorkspaceErrorBoundary from "./WorkspaceErrorBoundary";
import { moduleWait } from "../vk/module-wait";
import WorkspaceDeck from "./WorkspaceDeck";
import { useWorkspaceDraftNavigation, WorkspaceDrafts } from "./WorkspaceDrafts";
import TemporaryAccessBanner from "../vk/access/Banner";
import CloseDetailsOnOutside from "./CloseDetailsOnOutside";
import "../vk/vk.css";
import Explore from "../vk/open/Explore";
import { WELCOME } from "../vk/welcome";
import Hello, { type HelloWay } from "../vk/Hello";
import Nudge from "../vk/Nudge";
import PraySheet from "../vk/Pray";
import { communityColors } from "../vk/central/art";
import { useMenuPrefs } from "../vk/menu-prefs";
import type { NudgeOption } from "../lib/nudges";
import { favoriteIds, toggleFavorite } from "../lib/menu-favorites";
import Central from "../vk/central/Central";
import { SideHighlight } from "../vk/central/Highlight";
import type { FeedItem as FeedPost } from "../vk/central/feed";
import { Av, face, ini, type Face } from "../vk/face";
import { accessFrom } from "../vk/Hier";
import { Dock, Rail, Top, View as Stage, type Area, type MenuControl } from "../vk/Frame";
import { k } from "../vk/k";
import { fromOldAddress, isOldManagement, sectionsFor } from "../vk/manage/sections";
import { pickShortcuts, USUAL_SHORTCUTS } from "../lib/mobile-shortcuts";
import { AccountSheet, AppearanceSheet, CreateSheet, FavoritesSheet, LeaveSheet, MenuSheet, ShortcutSheet, type CreateAction } from "../vk/Menus";
import { leave, onNavigate, visit } from "../vk/nav";
import Page from "../vk/page";
import { say, sayError } from "../vk/say";
import { closeSheets } from "../vk/Sheet";
import { canManageRequests } from "../lib/request-access";
import { helloDue, markHello, markPrayed, prayedToday, setHello, useNewSignal } from "../vk/signals";
import { snd } from "../vk/sound";
import Toasts from "../vk/Toasts";
import { Btn, Empty, Head, Ic } from "../vk/ui";
import { dropCopies, keepOnlyCopy } from "../lib/navigation-copy";

const moduleLoading = moduleWait("Carregando esta área…");
const Account = dynamic(() => import("../vk/account/Account"), { loading: moduleLoading });
const Bonds = dynamic(() => import("../vk/account/Bonds"), { loading: moduleLoading });
const Board = dynamic(() => import("../vk/manage/Board"), { loading: moduleLoading });
const Fio = dynamic(() => import("../vk/fio/Fio"), { loading: moduleLoading });
const Ministries = dynamic(() => import("../vk/ministry/Ministries"), { loading: moduleLoading });
const Calendar = dynamic(() => import("../vk/calendar/Calendar"), { loading: moduleLoading });
const Networks = dynamic(() => import("../vk/account/Networks"), { loading: moduleLoading });
const Parking = dynamic(() => import("../vk/parking/Parking"), { loading: moduleLoading });
const People = dynamic(() => import("../vk/people/People"), { loading: moduleLoading });
const MyArea = dynamic(() => import("../vk/people/People").then((module) => module.MyArea), { loading: moduleLoading });
const Chat = dynamic(() => import("../vk/chat/Chat"), { loading: moduleLoading });
const Requests = dynamic(() => import("../vk/requests/Requests"), { loading: moduleLoading });
const Visitors = dynamic(() => import("../vk/visitors/Visitors"), { loading: moduleLoading });
const Cells = dynamic(() => import("../vk/cells/Cells"), { loading: moduleLoading });


const EditorialSidebarSchedule = dynamic(() => import("./EditorialSidebarSchedule"), { loading: () => null });
type FeedItem = {
  id: number;
  titulo: string;
  resumo: string;
  conteudo: string;
  categoria: string;
  visibilidade: "COMUNIDADE" | "PLATAFORMA";
  status: "RASCUNHO" | "PUBLICADA";
  origem: string;
  criado_em: string;
  autor_nome?: string | null;
};
type CommunityProfile = {
  nome: string;
  slug: string;
  descricao: string;
  cidade: string;
};
type View =
  | "inicio"
  | "fio"
  | "eventos"
  | "ministerios"
  | "visitantes"
  | "celulas"
  | "estacionamento"
  | "redes"
  | "membro"
  | "comunidade"
  | "comunidades"
  | "visual-editor"
  | "pessoas"
  | "solicitacoes"
  | "mensagens"
  | "conta";
type NavigationFocus = { anchor?: string; event?: string };
const MENU: { id: View; label: string; permission: string }[] = [
  { id: "inicio", label: "Início", permission: "dashboard.view" },
  { id: "fio", label: "Fio do dia", permission: "dashboard.view" },
  { id: "eventos", label: "Agenda", permission: "events.view" },
  { id: "ministerios", label: "Ministérios", permission: "ministries.view" },
  { id: "solicitacoes", label: "Pedidos", permission: "dashboard.view" },
  { id: "visitantes", label: "Visitantes", permission: "visitors.view" },
  { id: "celulas", label: "Células", permission: "cells.view" },
  { id: "estacionamento", label: "Estacionamento", permission: "parking.view" },
  { id: "redes", label: "Redes e unidades", permission: "networks.view" },
  { id: "membro", label: "Painel do membro", permission: "dashboard.view" },
  { id: "pessoas", label: "Pessoas", permission: "people.view" },
  { id: "comunidade", label: "Gestão da comunidade", permission: "dashboard.view" },
];

// Ordem, nome e ícone de cada área no menu lateral e na folha "Tudo do Vínkulo".
const AREAS: { id: View; t: string; i: Area["i"]; g: string }[] = [
  { id: "fio", t: "Fio do dia", i: "clock", g: "Comunidade" },
  { id: "inicio", t: "Central", i: "home", g: "Comunidade" },
  { id: "eventos", t: "Calendário", i: "cal", g: "Comunidade" },
  { id: "pessoas", t: "Pessoas", i: "people", g: "Comunidade" },
  { id: "ministerios", t: "Ministérios", i: "flag", g: "Comunidade" },
  { id: "celulas", t: "Células", i: "circle3", g: "Comunidade" },
  { id: "solicitacoes", t: "Pedidos", i: "hands", g: "Cuidado" },
  { id: "mensagens", t: "Mensagens", i: "chat", g: "Cuidado" },
  { id: "visitantes", t: "Visitantes", i: "sprout", g: "Cuidado" },
  { id: "estacionamento", t: "Estacionamento", i: "car", g: "Operação" },
  { id: "comunidade", t: "Gestão", i: "gear", g: "Operação" },
  { id: "redes", t: "Redes", i: "share", g: "Operação" },
];
// Telas que abrem por dentro da conta: têm voltar, não menu próprio.
const INNER_VIEWS: Partial<Record<View, { t: string; back: View; s: string }>> = {
  membro: { t: "Meus vínculos", back: "inicio", s: "Seus dados, equipes e células nesta comunidade." },
  conta: { t: "Meu perfil e conta", back: "inicio", s: "Sua foto, seus dados e onde ficam seus arquivos." },
};
const VIEW_MODULE: Partial<Record<View, TenantContext["modules"][number]>> = {
  eventos: "events",
  ministerios: "ministries",
  visitantes: "visitors",
  celulas: "cells",
  estacionamento: "parking",
  redes: "networks",
  pessoas: "people",
};
const ROLE_LABELS: Record<string, string> = {
  MEMBRO: "Membro",
  LIDER: "Líder",
  PASTOR: "Pastoral",
  ADMIN_COMUNIDADE: "Administrador da comunidade",
  SUPERADMIN: "Superadministrador",
  PROPRIETARIO_VISUALIZADOR: "Proprietário · somente feed",
};
const MIN_FONT_SCALE = 0.85;
const MAX_FONT_SCALE = 1.25;
const DEFAULT_MOBILE_SHORTCUTS = USUAL_SHORTCUTS as View[];
// Até dezembro de 2026 estes eram os atalhos de fábrica, gravados sem a pessoa pedir.
const FORMER_MOBILE_SHORTCUTS = "inicio,eventos,solicitacoes";

// A tela pedida pode ter outro nome hoje; o endereço é acertado logo depois.
const entryView = (view: string) => (isOldManagement(view) ? "comunidade" : view === "avisos" ? "inicio" : view) as View;

type PilotDashboardProps = {
  active: TenantContext;
  memberships: TenantMembership[];
  feed: FeedItem[];
  features: PilotFeatureState;
  parkingEnabled: boolean;
  userName: string;
  userEmail: string;
  userPhotoUrl: string;
  /** Já viu a apresentação e não tem promoção esperando. */
  introduced?: boolean;
  systemOwner: boolean;
  initialView: string;
  visitors: VisitorArea;
  communityTheme: CommunityTheme;
};

export default function PilotDashboard(props: PilotDashboardProps) {
  const { active } = props;
  return (
    <WorkspaceDrafts key={`${active.comunidadeId}:${active.userId}:${active.permissions.join(",")}`}>
      <PilotDashboardContent {...props} />
    </WorkspaceDrafts>
  );
}


function PilotDashboardContent({
  active,
  memberships,
  feed,
  features,
  parkingEnabled: parkingAtStart,
  userName,
  userEmail,
  userPhotoUrl,
  systemOwner,
  initialView,
  visitors,
  communityTheme: themeAtStart,
  introduced = true,
}: PilotDashboardProps) {
  const draftNavigation = useWorkspaceDraftNavigation();
  const allowDeparture = draftNavigation?.allowDeparture;
  const [view, setView] = useState<View>(entryView(initialView));
  // O que a Gestão muda aparece na hora, sem recarregar o painel.
  const [communityTheme, setCommunityTheme] = useState(themeAtStart), [communityName, setCommunityName] = useState(active.comunidadeNome), [parkingEnabled, setParkingEnabled] = useState(parkingAtStart);
  const [sheet, setSheet] = useState<"menu" | "create" | "account" | "appearance" | "leave" | "shortcuts" | "favorites" | null>(null);
  const [shortcutSlot, setShortcutSlot] = useState(0);
  const [mobileShortcuts, setMobileShortcuts] = useState<View[]>(DEFAULT_MOBILE_SHORTCUTS);
  const mobileShortcutsLoadedKey = useRef<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const [accessInvalidated, setAccessInvalidated] = useState(false);
  const permissionScope = active.permissions.join(",");
  useEffect(() => { void keepOnlyCopy(active.userId, active.comunidadeId); }, [active.comunidadeId, active.userId]);
  useEffect(() => {
    if (switching || accessInvalidated) return;
    const controller = new AbortController();
    let checking = false;
    const refreshAccess = async () => {
      if (checking || document.visibilityState !== "visible") return;
      checking = true;
      try {
        const response = await fetch("/api/pilot/comunidade-ativa", {
          cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        });
        let destination: string;
        if (response.status === 401) destination = "/login?motivo=sessao_expirada";
        else if (response.status === 403) destination = "/acesso-negado";
        else if (response.ok) {
          const { context } = await response.json() as { context: TenantContext | null };
          if (
            context?.userId === active.userId &&
            context.comunidadeId === active.comunidadeId &&
            context.permissions.join(",") === permissionScope
          ) return;
          destination = "/painel?view=inicio";
        } else return;
        if (controller.signal.aborted) return;
        allowDeparture?.();
        setAccessInvalidated(true);
        // O acesso mudou: o que estava guardado pode ter deixado de ser permitido.
        await dropCopies();
        window.location.replace(destination);
      } catch {
        // A network failure leaves the last verified scope available.
      } finally {
        checking = false;
      }
    };
    const revalidate = () => { void refreshAccess(); };
    const timer = window.setInterval(revalidate, 60_000);
    document.addEventListener("visibilitychange", revalidate);
    window.addEventListener("pageshow", revalidate);
    window.addEventListener("online", revalidate);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", revalidate);
      window.removeEventListener("pageshow", revalidate);
      window.removeEventListener("online", revalidate);
    };
  }, [accessInvalidated, active.comunidadeId, active.userId, allowDeparture, permissionScope, switching]);
  const [fontScale, setFontScale] = useState(1);
  const [fontScaleHydrated, setFontScaleHydrated] = useState(false);
  const [about, setAbout] = useState({ communityId: 0, text: "", city: "" });
  const [unreadMessages, setUnreadMessages] = useState(0);
  const unreadTotalRef = useRef(0);
  const unreadByConversationRef = useRef<{ comunidadeId: number; porConversa: Map<number, number> } | null>(null);
  const openChatRef = useRef<(userId: number) => void>(() => {});
  const [unreadNotifications, setUnreadNotifications] =
    useState<NotificationUnreadSummary>({
      total: 0,
      escalas: 0,
      eventos: 0,
      pedidos: 0,
      mensagens: 0,
      sistema: 0,
    });
  const [chatTargetUserId, setChatTargetUserId] = useState<number | null>(null);
  const [chatOpenSequence, setChatOpenSequence] = useState(0);
  const newSignal = useNewSignal();
  const labModules = useLabModules(active.comunidadeId);
  // O chat decide quando tocar; o som em si é o mesmo do resto do Vínkulo.
  useEffect(() => {
    setChatPlayer((kind) => snd(kind === "sent" ? "env" : "msg"));
    const stop = initializeChatSounds(active.userId);
    return () => { stop(); setChatPlayer(null); };
  }, [active.userId]);
  const readingChatUserRef = useRef<number | null>(null);
  const clearChatTarget = useCallback(() => setChatTargetUserId(null), []);
  const handleReadingChat = useCallback((id: number | null) => { readingChatUserRef.current = id; }, []);

  useEffect(() => {
    const initial = window.setTimeout(() => {
      try {
        const individualKey = `vinkulo:font-scale:${userEmail.trim().toLowerCase()}`;
        const saved = Number(window.localStorage.getItem(individualKey) ?? "1");
        setFontScale(saved >= MIN_FONT_SCALE && saved <= MAX_FONT_SCALE ? Math.round(saved * 100) / 100 : 1);
      } catch {
        // Mantém o tamanho padrão quando a preferência local não está disponível.
      } finally {
        setFontScaleHydrated(true);
      }
    }, 0);
    return () => window.clearTimeout(initial);
  }, [userEmail]);

  useEffect(() => {
    if (!fontScaleHydrated) return;
    const root = document.documentElement;
    root.style.zoom = String(fontScale);
    root.style.setProperty("--vinkulo-ui-scale", String(fontScale));
    root.style.setProperty("--vinkulo-ui-scale-inverse", String(1 / fontScale));
    root.dataset.vinkuloScale = fontScale > 1 ? "ampliado" : fontScale < 1 ? "reduzido" : "normal";
    root.style.setProperty("--vinkulo-glass-alpha", "0.62");
    root.dataset.dataSaver = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData ? "true" : "false";
    try {
      window.localStorage.setItem(
        `vinkulo:font-scale:${userEmail.trim().toLowerCase()}`,
        String(fontScale),
      );
      window.localStorage.setItem("vinkulo:font-scale", String(fontScale));
    } catch {
      // A preferência continua ativa na sessão atual.
    }
    window.dispatchEvent(new CustomEvent("vinkulo:network-mode"));
  }, [fontScale, fontScaleHydrated, userEmail]);

  const allowedMenu = useMemo(
    () =>
      MENU.filter(
        (item) =>
          (active.permissions.includes(item.permission) ||
            (item.id === "visitantes" && active.visitorPersonalAccess) ||
            (item.id === "estacionamento" && active.permissions.includes("parking.reserve")) ||
            (active.isOwner && item.id === "pessoas")) &&
          (!VIEW_MODULE[item.id] ||
            active.modules.includes(VIEW_MODULE[item.id]!)) &&
          (active.communityAccess !== "FEED_ONLY" ||
            ["inicio", "pessoas"].includes(
              item.id,
            )) &&
          (item.id !== "comunidade" || sectionsFor(active).length > 0) &&
          (item.id !== "estacionamento" || parkingEnabled) &&
          (item.id !== "redes" || features.networkModuleEnabled),
      ),
    [active, features.networkModuleEnabled, parkingEnabled],
  );
  const managing = allowedMenu.some((item) => item.id === "comunidade");
  const mobileShortcutStorageKey = useMemo(
    () => `vinkulo:mobile-shortcuts:${userEmail.trim().toLowerCase()}:${active.comunidadeId}`,
    [active.comunidadeId, userEmail],
  );
  const canChat = active.communityAccess !== "FEED_ONLY";
  const areas = useMemo<Area[]>(() => {
    const counts: Partial<Record<View, number>> = {
      eventos: unreadNotifications.eventos, ministerios: unreadNotifications.escalas,
      solicitacoes: unreadNotifications.pedidos, mensagens: unreadMessages,
    };
    return [
      ...AREAS.filter((area) => area.id === "mensagens" ? canChat : allowedMenu.some((item) => item.id === area.id))
        .map((area) => ({ ...area, n: counts[area.id] || 0, sig: area.id === "fio" && newSignal })),
      ...labModules.map((module) => ({ id: `modulo:${module.id}`, t: module.name, i: "cubo" as const, g: "Abas da comunidade", href: `/painel/modulos/${module.id}` })),
      { id: "comunidades", t: "Comunidades", i: "sala", g: "Explorar" },
    ];
  }, [allowedMenu, canChat, labModules, newSignal, unreadMessages, unreadNotifications]);
  const shortcutAreas = useMemo(() => areas.filter((area) => !area.href), [areas]);
  const mobileShortcutItems = useMemo(
    () => mobileShortcuts.map((id) => shortcutAreas.find((area) => area.id === id)).filter((area): area is Area => Boolean(area)),
    [mobileShortcuts, shortcutAreas],
  );
  const shortcutIds = shortcutAreas.map((area) => area.id).join(",");

  // Favoritas e grupos do menu desta pessoa, nesta comunidade.
  const [menuPrefs, saveMenuPrefs] = useMenuPrefs(`vinkulo:menu:${active.userId}:${active.comunidadeId}`);
  const organize = useCallback(() => setSheet("favorites"), []);
  const menuControl: MenuControl = {
    prefs: menuPrefs, organize,
    fold: (group, open) => { saveMenuPrefs({ open: { ...menuPrefs.open, [group]: open } }); snd("toque"); },
    star: (id) => {
      const before = favoriteIds(areas, menuPrefs), next = toggleFavorite(before, id), added = next.length > before.length, name = areas.find((area) => area.id === id)?.t || "Área";
      saveMenuPrefs({ fav: next });
      say({ i: "star", t: added ? `${name} nas favoritas` : `${name} saiu das favoritas`, l: "Desfazer", f: () => saveMenuPrefs({ fav: before }) });
    },
  };
  useEffect(() => { window.addEventListener("vinkulo:organize-menu", organize); return () => window.removeEventListener("vinkulo:organize-menu", organize); }, [organize]);

  // Recepção: só na primeira entrada do dia e nunca por cima de um link direto.
  const [welcoming, setWelcoming] = useState(false), [praying, setPraying] = useState(false);
  const helloKey = `${active.userId}:${active.comunidadeId}`;
  useEffect(() => {
    if (active.communityAccess === "FEED_ONLY" || active.temporaryAccess) return;
    const { searchParams, hash } = new URL(window.location.href), direct = Boolean(hash) || [...searchParams.keys()].some((name) => name !== "view") || (searchParams.get("view") || "inicio") !== "inicio";
    if (direct || !helloDue(helloKey)) return;
    markHello(helloKey);
    // No dia da apresentação ou de uma promoção, a pessoa já tem uma tela de boas-vindas.
    if (!introduced) return;
    try { sessionStorage.removeItem(WELCOME); } catch { /* A recepção já cumprimenta. */ }
    const timer = window.setTimeout(() => setWelcoming(true), 0);
    return () => window.clearTimeout(timer);
  }, [active.communityAccess, active.temporaryAccess, helloKey, introduced]);

  useEffect(() => {
    mobileShortcutsLoadedKey.current = null;
    const timer = window.setTimeout(() => {
      let saved: unknown = null;
      try {
        saved = JSON.parse(window.localStorage.getItem(`${mobileShortcutStorageKey}:v2`) || "null");
        if (!saved) {
          const former: unknown = JSON.parse(window.localStorage.getItem(mobileShortcutStorageKey) || "null");
          if (Array.isArray(former) && former.join(",") !== FORMER_MOBILE_SHORTCUTS) saved = former;
        }
      } catch {
        // Usa os atalhos padrão quando a preferência local não pode ser lida.
      }
      mobileShortcutsLoadedKey.current = mobileShortcutStorageKey;
      setMobileShortcuts(pickShortcuts(saved, shortcutIds.split(",") as View[]));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [mobileShortcutStorageKey, shortcutIds]);

  function saveShortcuts(ids: string[]) {
    const next = pickShortcuts(ids, shortcutIds.split(",") as View[]);
    setMobileShortcuts(next);
    if (mobileShortcutsLoadedKey.current !== mobileShortcutStorageKey) return;
    try {
      window.localStorage.setItem(`${mobileShortcutStorageKey}:v2`, JSON.stringify(next));
    } catch {
      // A troca continua funcional durante a sessão quando o armazenamento falha.
    }
  }

  useEffect(() => {
    if (active.communityAccess === "FEED_ONLY") return;
    let cancelled = false;
    let syncing = false;
    const syncUnread = async () => {
      if (syncing || cancelled) return;
      syncing = true;
      try {
        const response = await fetch("/api/pilot/chat?summary=1", { cache: "no-store" });
        if (!response.ok) return;
        const payload = (await response.json()) as { conversations?: ChatArrivalConversation[]; messageNotificationsEnabled?: boolean; };
        if (cancelled) return;
        const conversations = payload.conversations || [];
        const total = conversations.reduce(
          (soma, conversation) => soma + Number(conversation.nao_lidas || 0),
          0,
        );
        unreadTotalRef.current = total;
        setUnreadMessages(total);

        // Compara com a leitura anterior para descobrir em qual conversa a
        // mensagem chegou. A primeira sincronização só marca o ponto de
        // partida: entrar no painel não pode disparar aviso de mensagem
        // antiga.
        const snapshot = new Map(
          conversations.map((conversation) => [
            Number(conversation.id || 0),
            Number(conversation.ultima_recebida_id || 0),
          ]),
        );
        // O retrato vale só para a comunidade em que foi tirado: ao trocar de
        // comunidade as conversas são outras, e comparar as duas listas
        // faria uma mensagem antiga passar por recém-chegada.
        const stored = unreadByConversationRef.current;
        const previous =
          stored && stored.comunidadeId === active.comunidadeId ? stored.porConversa : null;
        unreadByConversationRef.current = {
          comunidadeId: active.comunidadeId,
          porConversa: snapshot,
        };
        const audible = incomingChatArrivals(conversations, previous, null, payload.messageNotificationsEnabled !== false)[0];
        if (audible) playChatSound("received", Number(audible.ultima_recebida_id));
        const arrived = incomingChatArrivals(conversations, previous, readingChatUserRef.current, payload.messageNotificationsEnabled !== false)[0];
        if (!arrived) return;
        const sender = Number(arrived.participante_id || 0);
        say({
          p: { nome: String(arrived.participante_nome || "Alguém da comunidade"), foto: arrived.participante_foto || null, id: sender, h: 0 },
          t: String(arrived.participante_nome || "Alguém da comunidade"), s: String(arrived.ultima_recebida || "Nova mensagem"),
          l: "Responder", f: () => openChatRef.current(sender), snd: null,
        });
      } catch {
        // O atalho continua funcional mesmo quando a contagem não responde.
      } finally { syncing = false; }
    };
    void syncUnread();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void syncUnread();
    }, 5_000);
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void syncUnread();
    };
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [active.communityAccess, active.comunidadeId]);


  // Apresentação da comunidade na folha da conta: só busca quando ela abre.
  useEffect(() => {
    if (sheet !== "account" || about.communityId === active.comunidadeId) return;
    const controller = new AbortController();
    fetch("/api/pilot/comunidades", { cache: "no-store", signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((result: { community?: CommunityProfile } | null) => {
        if (result?.community && !controller.signal.aborted) setAbout({ communityId: active.comunidadeId, text: result.community.descricao || "", city: result.community.cidade || "" });
      }).catch(() => undefined);
    return () => controller.abort();
  }, [about.communityId, active.comunidadeId, sheet]);

  // O endereço é a fonte da verdade da área aberta, inclusive ao voltar.
  useEffect(() => {
    const syncFromAddress = () => {
      const { searchParams, hash } = new URL(window.location.href), candidate = searchParams.get("view");
      // Endereços de antes da Gestão nova: avisos, atalhos salvos e links enviados.
      if (candidate && isOldManagement(candidate)) { visit(fromOldAddress(candidate, searchParams.get("assunto"), hash), "none", true); return; }
      if (candidate === "avisos") { const id = noticeFromRoute(searchParams); visit({ view: "inicio", aviso: null, passo: null }, "none", true); window.setTimeout(() => window.dispatchEvent(new CustomEvent("vinkulo:open-notifications", { detail: { id } })), 300); return; }
      if (candidate === "comunidade" && !managing && !searchParams.get("secao")) { visit({ view: "inicio" }, "none", true); return; }
      // Mantém a rota solicitada no estado mesmo quando ela não é permitida,
      // para renderizar explicitamente o bloqueio em vez de deixar uma aba
      // anterior aberta sob uma URL não autorizada.
      setView((candidate as View | null) || "inicio");
      setSheet(null);
    };
    const currentAddress = new URL(window.location.href);
    if (!currentAddress.searchParams.get("view")) {
      currentAddress.searchParams.set("view", "inicio");
      window.history.replaceState({ ...window.history.state, view: "inicio" }, "", currentAddress);
    }
    const stop = onNavigate(syncFromAddress), first = window.setTimeout(syncFromAddress, 0);
    window.addEventListener("pageshow", syncFromAddress);
    return () => { stop(); window.clearTimeout(first); window.removeEventListener("pageshow", syncFromAddress); };
  }, [managing]);

  const permitted = (id: View) => id === "inicio" || id === "conta" || id === "comunidades" || id === "visitantes" || (id === "mensagens" && canChat) || allowedMenu.some((item) => item.id === id);
  const accessDeniedView = !permitted(view);
  const visibleView: View = accessDeniedView ? "inicio" : view;

  const openView = useCallback((nextView: View, focus?: NavigationFocus) => {
    setSheet(null);
    closeSheets();
    // O menu e as ligações antigas também pedem as partes da Gestão pelo nome.
    if (isOldManagement(nextView)) { visit(fromOldAddress(nextView, null, ""), "push"); return; }
    if ((nextView as string) === "avisos") { window.dispatchEvent(new CustomEvent("vinkulo:open-notifications")); return; }
    if (nextView === "solicitacoes") {
      window.setTimeout(() => window.dispatchEvent(new CustomEvent("vinkulo:requests-opened")), 320);
    }
    if (nextView === "visual-editor") {
      window.dispatchEvent(new CustomEvent("vinkulo:open-visual-editor"));
      return;
    }
    // Ações contextuais podem focar uma seção depois que a área monta.
    cancelAction();
    if (focus?.event) startAction(focus.event);
    else if (focus?.anchor) {
      const anchor = focus.anchor;
      window.setTimeout(() => document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth", block: "start" }), 220);
    }
    rememberRecentView(nextView);
    const address = new URL(window.location.href);
    const inner = [...address.searchParams.keys()].filter((name) => name !== "view");
    if (address.searchParams.get("view") === nextView && !inner.length) { window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    visit({ ...Object.fromEntries(inner.map((name) => [name, null])), view: nextView }, INNER_VIEWS[nextView] ? "push" : "fade");
  }, []);

  // O mural e o Fio convidam a pessoa para outra área. O convite vale só para as
  // áreas que já estão no menu dela; as permissões continuam no servidor.
  useEffect(() => {
    if (active.communityAccess === "FEED_ONLY") return;
    const open = (event: Event) => {
      const detail = (event as CustomEvent<OpenAreaDetail>).detail;
      if (detail?.view === "mensagens" || detail?.view === "conta") { openView(detail.view, detail.event ? { event: detail.event } : undefined); return; }
      const target = allowedMenu.find((item) => item.id === detail?.view);
      if (target) openView(target.id, detail.event ? { event: detail.event } : undefined);
    };
    window.addEventListener(OPEN_AREA_EVENT, open);
    return () => window.removeEventListener(OPEN_AREA_EVENT, open);
  }, [active.communityAccess, allowedMenu, openView]);

  // Quem quer conversar pede por evento, de qualquer tela. Quem pode falar com
  // quem continua sendo decidido em /api/pilot/chat.
  const openChat = useCallback((userId: number) => {
    if (active.communityAccess === "FEED_ONLY" || userId <= 0) return;
    setChatTargetUserId(userId);
    setChatOpenSequence((sequence) => sequence + 1);
    openView("mensagens");
  }, [active.communityAccess, openView]);
  useEffect(() => {
    openChatRef.current = openChat;
    const handleOpenChat = (event: Event) => openChat(Number((event as CustomEvent<{ userId?: number }>).detail?.userId || 0));
    window.addEventListener("vinkulo:open-chat", handleOpenChat);
    return () => window.removeEventListener("vinkulo:open-chat", handleOpenChat);
  }, [openChat]);

  // Nome e foto mudam aqui assim que a pessoa salva a própria conta.
  const [identity, setIdentity] = useState({ nome: userName, foto: userPhotoUrl });

  // Saudação de quem acabou de passar pela tela de entrada.
  const greeting = useRef({ name: userName, photo: userPhotoUrl, id: active.userId, place: active.comunidadeNome });
  useEffect(() => {
    try { if (!sessionStorage.getItem(WELCOME)) return; sessionStorage.removeItem(WELCOME); } catch { return; }
    const { name, photo, id, place } = greeting.current;
    const timer = window.setTimeout(() => say({ p: { nome: name, foto: photo || null, id, h: 0 }, t: "Que bom ter você aqui", s: place, snd: "toque" }), 420);
    return () => window.clearTimeout(timer);
  }, []);

  // Ctrl+K continua abrindo a busca de áreas e pessoas.
  useEffect(() => {
    const openSearch = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setSheet("menu"); }
    };
    document.addEventListener("keydown", openSearch);
    return () => document.removeEventListener("keydown", openSearch);
  }, []);

  const can = (permission: string) => active.permissions.includes(permission), sections = managing ? sectionsFor(active) : [];
  const hasArea = (id: View) => areas.some((area) => area.id === id);
  const createActions = (active.communityAccess === "FEED_ONLY" ? [] : [
    can("feed.publish") && { i: "mega", t: "Nova publicação", s: "Compartilhar no mural", run: () => openView("inicio", { event: "vinkulo:new-publication" }) },
    can("leadership.panel.view") && hasArea("fio") && { i: "clock", t: "Registrar no fio", s: "O que marcou o seu dia", run: () => openView("fio", { event: "vinkulo:new-thread-entry" }) },
    hasArea("fio") && { i: "note", t: "Novo post-it", s: "Uma lembrança só sua", run: () => openView("fio", { event: "vinkulo:new-note" }) },
    hasArea("solicitacoes") && { i: "hands", t: "Fazer um pedido", s: "Oração, visita ou apoio", run: () => openView("solicitacoes", { event: "vinkulo:new-request" }) },
    hasArea("eventos") && { i: "cal", t: "Novo compromisso", s: can("events.manage") ? "Seu ou da comunidade" : "No seu calendário", run: () => openView("eventos", { event: "vinkulo:new-event" }) },
    can("schedules.manage") && hasArea("ministerios") && { i: "flag", t: "Nova escala", s: "Escolher o ministério e montar a equipe", run: () => openView("ministerios", { event: "vinkulo:new-schedule" }) },
    can("cells.manage") && hasArea("celulas") && { i: "circle3", t: "Nova célula", s: "Quem lidera, dia e lugar", run: () => openView("celulas", { event: "vinkulo:new-cell" }) },
    hasArea("celulas") && active.papel !== "MEMBRO" && { i: "circle3", t: "Relatório da célula", s: "Presença do último encontro", run: () => openView("celulas", { event: "vinkulo:new-cell-report" }) },
    can("visitors.create") && hasArea("visitantes") && { i: "sprout", t: "Novo visitante", s: "Abrir o cadastro de visitante", run: () => openView("visitantes", { event: "vinkulo:new-visitor" }) },
    hasArea("estacionamento") && (can("parking.view")
      ? { i: "car", t: "Registrar entrada", s: "Portaria do estacionamento", run: () => openView("estacionamento", { event: "vinkulo:parking-action" }) }
      : { i: "car", t: "Reservar vaga", s: "Garanta seu lugar no culto", run: () => openView("estacionamento") }),
    canChat && { i: "chat", t: "Nova conversa", s: "Membros e liderança", run: () => openView("mensagens", { event: "vinkulo:new-chat" }) },
  ].filter(Boolean)) as CreateAction[];

  const attends = canManageRequests(active);
  const helloWays = ([
    hasArea("solicitacoes") && attends && { id: "solicitacoes", i: "hands", t: "Pedidos", s: "Cuidar de quem pediu", n: unreadNotifications.pedidos, run: () => openView("solicitacoes") },
    { id: "orar", i: "sprout", t: "Orar um minuto", s: "Por alguém daqui", run: () => setPraying(true) },
    hasArea("mensagens") && { id: "mensagens", i: "chat", t: "Mensagens", s: unreadMessages ? "Alguém te escreveu" : "Falar com alguém", n: unreadMessages, run: () => openView("mensagens") },
    hasArea("solicitacoes") && !attends && { id: "solicitacoes", i: "hands", t: "Fazer um pedido", s: "Oração ou visita", n: unreadNotifications.pedidos, run: () => openView("solicitacoes", { event: "vinkulo:new-request" }) },
    hasArea("eventos") && { id: "eventos", i: "cal", t: "Calendário", s: "Cultos e encontros", n: unreadNotifications.eventos, run: () => openView("eventos") },
    hasArea("ministerios") && { id: "ministerios", i: "flag", t: "Escalas", s: "Onde você serve", n: unreadNotifications.escalas, run: () => openView("ministerios") },
    hasArea("celulas") && { id: "celulas", i: "circle3", t: "Células", s: "Seu encontro", run: () => openView("celulas") },
    hasArea("fio") && { id: "fio", i: "clock", t: "Fio do dia", s: "Registrar algo", run: () => openView("fio") },
    hasArea("visitantes") && can("visitors.create") && { id: "visitantes", i: "door", t: "Visitantes", s: "Receber quem chega", run: () => openView("visitantes") },
    hasArea("estacionamento") && { id: "estacionamento", i: "car", t: "Estacionamento", s: can("parking.view") ? "Abrir a portaria" : "Garantir a vaga", run: () => openView("estacionamento") },
    hasArea("comunidade") && sections.length > 0 && { id: "comunidade", i: "gear", t: "Gestão", s: "Cuidar da comunidade", run: () => openView("comunidade") },
  ].filter(Boolean)) as HelloWay[];

  // Frases dos balõezinhos. O que tem aviso de verdade passa na frente.
  const nudges = ([
    unreadMessages > 0 && { id: "mensagens", at: "mensagens", text: "Alguém te escreveu. Quer ler agora?", live: true },
    unreadNotifications.escalas > 0 && { id: "escalas", at: "ministerios", text: "Tem escala esperando a sua resposta", live: true },
    unreadNotifications.total > 0 && { id: "avisos", at: "avisos", text: unreadNotifications.total === 1 ? "Chegou um aviso novo para você" : `Você tem ${unreadNotifications.total} avisos novos`, live: true },
    { id: "orou", at: "solicitacoes", text: "Já orou hoje?" },
    { id: "fio", at: "fio", text: "O que marcou o seu dia?" },
    attends && { id: "oracoes", at: "solicitacoes", text: "Já deu uma olhada nas orações?" },
    { id: "agenda", at: "eventos", text: "Viu o que vem por aí esta semana?" },
    { id: "celula", at: "celulas", text: "Já falou com a sua célula esta semana?" },
    { id: "organizar", at: "organizar", text: "Segure uma aba para ela virar favorita", once: true },
  ].filter(Boolean) as NudgeOption[]).filter((item) => item.id !== "orou" || !prayedToday());
  const openNudge = (item: NudgeOption) => { if (item.at === "avisos") openNotices(); else if (item.at === "organizar") organize(); else if (item.id === "orou") setPraying(true); else openView(item.at as View); };

  async function switchCommunity(comunidadeId: number, path = "/painel?view=inicio") {
    if (switching || comunidadeId === active.comunidadeId) return;
    if (draftNavigation?.hasDrafts && !window.confirm("Você tem alterações não salvas. Descartar o rascunho e trocar de comunidade?")) return;
    setSwitching(true);
    try {
      const response = await fetch("/api/pilot/comunidade-ativa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comunidadeId }),
        signal: AbortSignal.timeout(20000),
      });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Não foi possível trocar de comunidade.");
      allowDeparture?.();
      await dropCopies();
      navigateDocument(path);
      return;
    } catch (error) {
      sayError((error as Error).name === "TimeoutError" ? "A troca de comunidade demorou. Verifique sua conexão e tente novamente." : (error as Error).message);
    }
    setSwitching(false);
  }

  if (accessInvalidated) return <p role="status">Atualizando seu acesso…</p>;

  const officialTitle = memberships.find((membership) => membership.comunidadeId === active.comunidadeId)?.tituloOficial;
  const me: Face = face({ nome: identity.nome, foto_perfil: identity.foto, titulo_oficial: officialTitle, papel: active.papel, id: active.userId });
  const roleText = active.communityAccess === "FEED_ONLY" ? "Proprietário · somente feed" : active.isOwner ? "Proprietário do sistema" : ROLE_LABELS[active.papel] || active.papel;
  const logo = <span className={k("av")} style={{ "--z": "36px", "--ac": "#123C49", "--at": "#fff" } as CSSProperties} aria-hidden="true">
    {communityTheme.logoUrl ? <SafeImage className={k("avf")} fallbackName={communityName} loading="lazy" src={communityTheme.logoUrl} alt="" /> : ini(communityName)}</span>;
  const openSounds = () => { setSheet(null); window.dispatchEvent(new CustomEvent("vinkulo:open-sounds")); };
  const openNotices = () => { setSheet(null); window.dispatchEvent(new CustomEvent("vinkulo:open-notifications")); };
  const homeActions = <div className={k("stack")} style={{ maxWidth: 260, margin: "0 auto" }}><Btn c="k" onClick={() => openView("inicio")}>Ir para a Central</Btn></div>;

  return (
    <div
      className="vk"
      data-motion-experience="premium"
      data-community-palette={communityTheme.paletteId.toLowerCase()}
      data-visual-editor-root
      data-editor-key="painel"
      style={{
        ...communityThemeStyle(communityTheme.paletteId),
        ...(communityTheme.wallpaperUrl ? { "--community-wallpaper-image": `url("${communityTheme.wallpaperUrl}")` } : {}),
      } as CSSProperties}
    >
      <CloseDetailsOnOutside />
      {switching && <VinkuloLoading label="Entrando na comunidade…" />}
      <div className={k("app")}>
        <Rail areas={areas} at={visibleView} go={(id) => openView(id as View)} warm={(id) => preloadWorkspace(id)} control={menuControl}
          foot={<><button type="button" className={k("railme")} onClick={() => setSheet("account")} aria-label={`${me.nome}: conta e aparência`}><Av p={me} z={36} /><span className={k("g")}><b className={k("b cut")}>{me.nome}</b><span className={k("mute sm cut")}>{roleText}</span></span></button>
            <button type="button" className={k("ib")} onClick={() => setSheet("leave")} aria-label="Sair da conta" title="Sair da conta"><Ic n="sair" s={20} /></button></>}>
          {systemOwner && <div className="vk-old pilot-dashboard" data-ui-version="v2" data-area="editorial"><EditorialSidebarSchedule onOpen={() => navigateDocument("/proprietario?tab=editorial")} /></div>}
          {visibleView === "inicio" && <SideHighlight key={active.comunidadeId} communityId={active.comunidadeId} />}
        </Rail>
        <div>
          <Top logo={logo} name={communityName} onWho={() => setSheet("account")}>
            {active.isOwner && active.communityAccess === "OWNER" && (
              <span id="global-editor-toolbar-slot" className="global-editor-toolbar-slot" aria-label="Aparência" />
            )}
            <PilotNotificationCenter look="vk" communityId={active.comunidadeId} userId={active.userId} onUnreadChange={setUnreadNotifications} />
          </Top>
          <Stage wall={visibleView === "inicio" && Boolean(communityTheme.wallpaperUrl)}>
            {active.temporaryAccess && (
              <TemporaryAccessBanner
                label={active.temporaryAccess.resource === "ESTACIONAMENTO" ? "Estacionamento" : "Escala"}
                endsAt={active.temporaryAccess.endsAt}
              />
            )}
            {accessDeniedView ? <Page title="Acesso negado"><div role="alert"><Empty i="lock" t="Esta área não está liberada para você" s="O seu perfil nesta comunidade não tem permissão para este recurso.">{homeActions}</Empty></div></Page> :
            <WorkspaceDeck<View> active={visibleView} onNavigate={openView} allowed={[...allowedMenu.map((item) => item.id), "conta", "comunidades", "inicio", "mensagens", "visitantes"]}>
              {(visibleView) => <WorkspaceErrorBoundary resetKey={`${active.comunidadeId}:${visibleView}`}>
                {visibleView === "inicio" && <Page title={communityName}>
                  <Central
                    key={active.comunidadeId}
                    communityId={active.comunidadeId}
                    communityName={communityName}
                    communitySlug={active.comunidadeSlug}
                    permissions={active.permissions}
                    initialFeed={feed as FeedPost[]}
                    me={me}
                    userId={active.userId}
                    theme={communityTheme}
                    areas={allowedMenu.map((item) => item.id)}
                    counts={{ avisos: unreadNotifications.total, eventos: unreadNotifications.eventos, escalas: unreadNotifications.escalas, pedidos: unreadNotifications.pedidos }}
                    canChat={canChat}
                    sections={sections}
                    isOwner={active.isCommunityOwner || active.isOwner}
                    readOnly={active.communityAccess === "FEED_ONLY"}
                    onNotices={openNotices}
                    access={active.hierarchy?.access}
                    onPerson={(id) => visit({ view: "pessoas", pessoa: id }, "push")}
                  /></Page>}
                {visibleView === "fio" && <Page title="Fio do dia"><Fio key={active.comunidadeId} permissions={active.permissions} hierarchyActive={Boolean(active.hierarchy)} areas={allowedMenu.map((item) => item.id)} /></Page>}
                {visibleView === "visitantes" && <Visitors key={`${active.comunidadeId}:${active.userId}`} communityId={active.comunidadeId} userId={active.userId} userName={userName} permissions={active.permissions} area={visitors} />}
                {visibleView === "eventos" && <Page title="Calendário"><Calendar key={active.comunidadeId} slug={active.comunidadeSlug} canChat={canChat} can={{ manage: can("events.manage"), answer: can("events.rsvp"), park: hasArea("estacionamento"), schedules: hasArea("ministerios") }} /></Page>}
                {visibleView === "ministerios" && <Ministries key={active.comunidadeId} preferenceKey={`${active.comunidadeId}:${active.userId}`} permissions={active.permissions} communityName={communityName} userId={active.userId} canPeople={allowedMenu.some((item) => item.id === "pessoas")} canChat={canChat} />}
                {visibleView === "solicitacoes" && <Requests key={active.comunidadeId} communityId={active.comunidadeId} communityName={communityName} />}
                {visibleView === "celulas" && <Cells key={active.comunidadeId} canChat={canChat} />}
                {visibleView === "estacionamento" && <Parking key={active.comunidadeId} operates={active.permissions.includes("parking.view")} reports={active.permissions.includes("parking.view") && active.permissions.includes("reports.view")} />}
                {visibleView === "mensagens" && <Chat key={active.comunidadeId} target={chatTargetUserId} sequence={chatOpenSequence} canPeople={hasArea("pessoas")} onOpened={clearChatTarget} onReading={handleReadingChat} />}
                {visibleView === "pessoas" && <People key={active.comunidadeId} permissions={active.permissions} access={active.hierarchy?.access} canPlan={can("schedules.manage") && allowedMenu.some((item) => item.id === "ministerios")} canCheck={can("schedules.manage")} />}
                {visibleView === "redes" && features.networkModuleEnabled && <Networks />}
                {visibleView === "comunidade" && <Board key={active.comunidadeId} active={active} name={communityName} person={identity.nome} theme={communityTheme} areas={allowedMenu.map((item) => item.id)} onTheme={setCommunityTheme} onName={setCommunityName} onParking={setParkingEnabled} />}
                {visibleView === "membro" && <Page title={INNER_VIEWS.membro!.t} back={() => leave({ view: INNER_VIEWS.membro!.back })}><Head t={INNER_VIEWS.membro!.t} s={INNER_VIEWS.membro!.s} />
                  <MyArea key={active.comunidadeId} permissions={active.permissions} access={active.hierarchy?.access} />
                  <Bonds key={`membro:${active.comunidadeId}`} communityId={active.comunidadeId} onNotices={openNotices} /></Page>}
                {visibleView === "comunidades" && <Explore activeId={active.comunidadeId} home={communityName} onHome={() => openView("inicio")} canChat={canChat} onSwitch={switchCommunity} />}
                {visibleView === "conta" && <Page title={INNER_VIEWS.conta!.t} back={() => leave({ view: INNER_VIEWS.conta!.back })}><Head t={INNER_VIEWS.conta!.t} s={INNER_VIEWS.conta!.s} />{ANDROID_OFFLINE_AVAILABLE && <div className="vk-old pilot-dashboard"><OfflineModeEntry /></div>}<Account person={me} keys={active.hierarchy?.access || accessFrom(active.permissions)} onSaved={setIdentity} /></Page>}
              </WorkspaceErrorBoundary>}
            </WorkspaceDeck>}
          </Stage>
        </div>
      </div>
      <Dock shortcuts={mobileShortcutItems} at={visibleView} go={(id) => openView(id as View)} onMenu={() => setSheet("menu")} menuSignal={newSignal && hasArea("fio")} menuCount={unreadNotifications.total} hidden={shortcutAreas.filter((area) => !mobileShortcutItems.includes(area)).map((area) => area.id)}
        onCreate={createActions.length ? () => setSheet("create") : null} onHold={(slot) => { setShortcutSlot(slot); setSheet("shortcuts"); }} />
      {sheet === "menu" && <MenuSheet areas={areas} at={visibleView} go={(id) => openView(id as View)} notices={unreadNotifications.total} onNotices={openNotices} control={menuControl} close={() => setSheet(null)}
        onShortcuts={() => { setShortcutSlot(0); setSheet("shortcuts"); }} onSounds={openSounds} onAppearance={() => setSheet("appearance")} onLeave={() => setSheet("leave")}
        onHelp={() => { setSheet(null); requestAnimationFrame(() => window.dispatchEvent(new CustomEvent("vinkulo:open-help"))); }}
        canSearchPeople={hasArea("pessoas") && can("people.view")} onPerson={(id) => visit({ view: "pessoas", pessoa: id }, "push")} />}
      {sheet === "create" && <CreateSheet actions={createActions} close={() => setSheet(null)} />}
      {sheet === "favorites" && <FavoritesSheet areas={areas} prefs={menuPrefs} save={(fav) => saveMenuPrefs({ fav })} close={() => setSheet(null)} />}
      {welcoming && <Hello name={identity.nome} community={communityName} logo={logo} communityId={active.comunidadeId} userId={active.userId} colors={communityColors(communityTheme.paletteId)} ways={helloWays} manages={sections.includes("assinatura")}
        onClose={() => setWelcoming(false)} onQuiet={() => { setHello(false); setWelcoming(false); say({ i: "check", t: "Recepção desligada", s: "Para voltar, abra Menu e Sons e avisos" }); }} />}
      {praying && <PraySheet requests={0} onClose={() => setPraying(false)} onPray={markPrayed} />}
      {active.communityAccess !== "FEED_ONLY" && <Nudge storageKey={`vinkulo:baloes:${helloKey}`} options={nudges} at={visibleView} go={openNudge} />}
      {sheet === "shortcuts" && <ShortcutSheet options={shortcutAreas} current={mobileShortcutItems.map((area) => area.id)} slot={shortcutSlot} save={saveShortcuts} close={() => setSheet(null)} />}
      {sheet === "appearance" && <AppearanceSheet storageId={userEmail} scale={fontScale} onScale={(value) => setFontScale(Math.min(MAX_FONT_SCALE, Math.max(MIN_FONT_SCALE, Math.round(value * 100) / 100)))} close={() => setSheet(null)} />}
      {sheet === "leave" && <LeaveSheet before={() => allowDeparture?.()} close={() => setSheet(null)} />}
      {sheet === "account" && <AccountSheet me={me} email={userEmail} role={roleText} slug={active.comunidadeSlug} owner={active.isOwner} switching={switching}
        community={{ id: active.comunidadeId, name: communityName, logo, detail: (about.communityId === active.comunidadeId && about.city) || "Comunidade ativa" }} about={about.communityId === active.comunidadeId ? about.text : ""}
        communities={memberships.map((membership) => ({ id: membership.comunidadeId, name: membership.comunidadeNome }))} onSwitch={(id) => void switchCommunity(id)}
        onAccount={() => openView("conta")} onNotes={allowedMenu.some((item) => item.id === "membro") ? () => openView("membro") : undefined} onAppearance={() => setSheet("appearance")} onLeave={() => setSheet("leave")} close={() => setSheet(null)} />}
      <Toasts onMore={openNotices} />
      {active.isOwner && active.communityAccess === "OWNER" && (
        <GlobalVisualEditor
          canEdit
          communityName={communityName}
          screenId={`panel:${visibleView}`}
        />
      )}
    </div>
  );
}



/** Abas publicadas no laboratório de módulos da comunidade. */
function useLabModules(communityId: number) {
  const [result, setResult] = useState<{ communityId: number; modules: { id: string; name: string }[] }>({ communityId: 0, modules: [] });
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/modulos", { signal: controller.signal, cache: "no-store" })
      .then((response) => response.ok ? response.json() : { modules: [] })
      .then((data: { modules?: { id: string; name: string }[] }) => { if (!controller.signal.aborted) setResult({ communityId, modules: data.modules || [] }); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [communityId]);
  return result.communityId === communityId ? result.modules : NO_MODULES;
}
const NO_MODULES: { id: string; name: string }[] = [];

function rememberRecentView(view: View) {
  try {
    const saved = JSON.parse(window.localStorage.getItem("vinkulo:recent-views") || "[]") as unknown;
    const current = Array.isArray(saved) ? saved.filter((item): item is string => typeof item === "string" && item !== view) : [];
    window.localStorage.setItem("vinkulo:recent-views", JSON.stringify([view, ...current].slice(0, 5)));
  } catch {
    // A navegação não depende do armazenamento local.
  }
}

