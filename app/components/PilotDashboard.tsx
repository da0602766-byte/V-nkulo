"use client";
import { navigateDocument } from '../lib/document-navigation';
import { preloadWorkspace } from '../lib/workspace-preload';
import { OPEN_AREA_EVENT, cancelAction, startAction, type OpenAreaDetail } from "../lib/open-area";
import SafeImage from "./SafeImage";
import CommunityHighlight from "./CommunityHighlight";
import InviteRevocationList from './InviteRevocationList';
import VinkuloLoading from "./VinkuloLoading";
import dynamic from "next/dynamic";
import { type CSSProperties, FormEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PilotFeatureState } from "../lib/pilot-data";
import type { TenantContext, TenantMembership } from "../lib/tenant";
import { communityThemeStyle, type CommunityTheme } from "../lib/community-theme";
import type { CommunityManagementView } from "./CommunityAdminWorkspace";
import GlobalVisualEditor from "./GlobalVisualEditorLazy";
import PilotNotificationCenter, {
  type NotificationUnreadSummary,
} from "./PilotNotificationCenter";
import { initializeChatSounds, playChatSound, setChatPlayer } from "../lib/chat-sounds";
import { incomingChatArrivals, type ChatArrivalConversation } from "../lib/chat-arrivals";
import OfflineModeEntry from "./OfflineModeEntry";
import { ANDROID_OFFLINE_AVAILABLE } from "../lib/android-offline-availability";
import WorkspaceErrorBoundary from "./WorkspaceErrorBoundary";
import WorkspaceDeck from "./WorkspaceDeck";
import { useWorkspaceDraftNavigation, WorkspaceDrafts } from "./WorkspaceDrafts";
import TemporaryAccessWatcher from "./TemporaryAccessWatcher";
import CloseDetailsOnOutside from "./CloseDetailsOnOutside";
import CommunityCentral from "./CommunityCentral";
import "../vk/vk.css";
import Central from "../vk/central/Central";
import { SideHighlight } from "../vk/central/Highlight";
import type { FeedItem as FeedPost } from "../vk/central/feed";
import { face, type Face } from "../vk/face";
import { Dock, Rail, Top, View as Stage, type Area } from "../vk/Frame";
import { k } from "../vk/k";
import { AccountSheet, AppearanceSheet, CreateSheet, LeaveSheet, MenuSheet, ShortcutSheet, type CreateAction } from "../vk/Menus";
import { leave, onNavigate, visit } from "../vk/nav";
import Page from "../vk/page";
import { say, sayError } from "../vk/say";
import { closeSheets } from "../vk/Sheet";
import { useNewSignal } from "../vk/signals";
import { snd } from "../vk/sound";
import Toasts from "../vk/Toasts";
import { Btn, Empty, Head, Wait } from "../vk/ui";

const moduleLoading = () => <Wait label="Carregando esta área…" />;
const AccountProfileWorkspace = dynamic(() => import("./AccountProfileWorkspace"), { loading: moduleLoading });
const CommunityAdminWorkspace = dynamic(() => import("./CommunityAdminWorkspace"), { loading: moduleLoading });
const CommunityLifecycleWorkspace = dynamic(() => import("./CommunityLifecycleWorkspace"), { loading: moduleLoading });
const Fio = dynamic(() => import("../vk/fio/Fio"), { loading: moduleLoading });
const Ministries = dynamic(() => import("../vk/ministry/Ministries"), { loading: moduleLoading });
const EventsWorkspace = dynamic(() => import("./EventsWorkspace"), { loading: moduleLoading });
const LeadershipWorkspace = dynamic(() => import("./LeadershipWorkspace"), { loading: moduleLoading });
const NetworkWorkspace = dynamic(() => import("./NetworkWorkspace"), { loading: moduleLoading });
const ParkingWorkspace = dynamic(() => import("./ParkingWorkspace"), { loading: moduleLoading });
const HierarchySettings = dynamic(() => import("./HierarchySettings"), { loading: moduleLoading });
const People = dynamic(() => import("../vk/people/People"), { loading: moduleLoading });
const MyArea = dynamic(() => import("../vk/people/People").then((module) => module.MyArea), { loading: moduleLoading });
const PrivateChatWorkspace = dynamic(() => import("./PrivateChatWorkspace"), { loading: moduleLoading });
const Requests = dynamic(() => import("../vk/requests/Requests"), { loading: moduleLoading });
const CellsWorkspace = dynamic(() => import("./CellsWorkspace"), { loading: moduleLoading });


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
  | "lider"
  | "comunidade"
  | "continuidade"
  | "visual-editor"
  | "pessoas"
  | "solicitacoes"
  | "mensagens"
  | "conta"
  | "relatorios"
  | "avisos"
  | "configuracoes";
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
  { id: "lider", label: "Painel de liderança", permission: "leadership.panel.view" },
  { id: "pessoas", label: "Pessoas", permission: "people.view" },
  { id: "comunidade", label: "Central da Comunidade", permission: "dashboard.view" },
  { id: "relatorios", label: "Relatórios", permission: "reports.view" },
  { id: "avisos", label: "Avisos", permission: "dashboard.view" },
  { id: "configuracoes", label: "Configurações", permission: "dashboard.view" },
  { id: "continuidade", label: "Continuidade", permission: "community.lifecycle.request" },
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
// Telas que abrem por dentro da Gestão ou da conta: têm voltar, não menu próprio.
const INNER_VIEWS: Partial<Record<View, { t: string; back: View; s: string }>> = {
  membro: { t: "Meus vínculos", back: "inicio", s: "Seus dados, equipes e células nesta comunidade." },
  lider: { t: "Liderança", back: "comunidade", s: "Acompanhamento e decisões permitidas à liderança." },
  relatorios: { t: "Relatórios", back: "comunidade", s: "Escolha o período e consulte os registros." },
  avisos: { t: "Pendências e recados", back: "comunidade", s: "Recados recebidos e o que ainda não foi lido." },
  configuracoes: { t: "Configurações", back: "comunidade", s: "Cada assunto diz o que muda antes de salvar." },
  continuidade: { t: "Continuidade", back: "comunidade", s: "Situação da comunidade e preservação do histórico." },
  conta: { t: "Meu perfil e conta", back: "inicio", s: "Seus dados, sua senha e o que a comunidade vê." },
};
const COMMUNITY_MANAGEMENT_VIEWS: CommunityManagementView[] = [
  "membro",
  "lider",
  "pessoas",
  "continuidade",
];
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
const DEFAULT_MOBILE_SHORTCUTS: View[] = ["inicio", "solicitacoes", "mensagens"];
// Até dezembro de 2026 estes eram os atalhos de fábrica, gravados sem a pessoa pedir.
const FORMER_MOBILE_SHORTCUTS = "inicio,eventos,solicitacoes";

function normalizeMobileShortcuts(value: unknown, allowedViews: View[]) {
  const allowed = new Set(allowedViews);
  const saved = Array.isArray(value)
    ? value.filter((item): item is View => typeof item === "string" && allowed.has(item as View))
    : [];
  const normalized: View[] = [];
  for (const item of [...saved, ...DEFAULT_MOBILE_SHORTCUTS, ...allowedViews]) {
    if (!allowed.has(item) || normalized.includes(item)) continue;
    normalized.push(item);
    if (normalized.length === 3) break;
  }
  for (const item of DEFAULT_MOBILE_SHORTCUTS) {
    if (normalized.length === 3) break;
    if (!normalized.includes(item)) normalized.push(item);
  }
  return normalized;
}


type PilotDashboardProps = {
  active: TenantContext;
  memberships: TenantMembership[];
  feed: FeedItem[];
  features: PilotFeatureState;
  parkingEnabled: boolean;
  userName: string;
  userEmail: string;
  userPhotoUrl: string;
  systemOwner: boolean;
  initialView: string;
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
  parkingEnabled,
  userName,
  userEmail,
  userPhotoUrl,
  systemOwner,
  initialView,
  communityTheme,
}: PilotDashboardProps) {
  const draftNavigation = useWorkspaceDraftNavigation();
  const allowDeparture = draftNavigation?.allowDeparture;
  const [view, setView] = useState<View>(initialView as View);
  const [sheet, setSheet] = useState<"menu" | "create" | "account" | "appearance" | "leave" | "shortcuts" | null>(null);
  const [shortcutSlot, setShortcutSlot] = useState(0);
  const [mobileShortcuts, setMobileShortcuts] = useState<View[]>(DEFAULT_MOBILE_SHORTCUTS);
  const mobileShortcutsLoadedKey = useRef<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const [accessInvalidated, setAccessInvalidated] = useState(false);
  const permissionScope = active.permissions.join(",");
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
  const [openingVisitors, setOpeningVisitors] = useState(false);
  useEffect(() => {
    const reset = () => setOpeningVisitors(false);
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);
  const [fontScale, setFontScale] = useState(1);
  const [fontScaleHydrated, setFontScaleHydrated] = useState(false);
  const [inviteMessage, setInviteMessage] = useState("");
  const [inviteLink, setInviteLink] = useState("");
  const [inviteLoading, setInviteLoading] = useState(false);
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
          (item.id !== "configuracoes" || active.isCommunityOwner || active.permissions.some(permission => ["community.theme.manage", "invites.manage", "parking.configure", "membership.requests.manage"].includes(permission))) &&
          (item.id !== "estacionamento" || parkingEnabled) &&
          (item.id !== "redes" || features.networkModuleEnabled) &&
          (item.id !== "lider" ||
            ["LIDER", "PASTOR", "ADMIN_COMUNIDADE", "SUPERADMIN"].includes(
              active.papel,
            )),
      ),
    [
      active.communityAccess,
      active.isOwner,
      active.isCommunityOwner,
      active.modules,
      active.papel,
      active.permissions,
      active.visitorPersonalAccess,
      features.networkModuleEnabled,
      parkingEnabled,
    ],
  );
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
      { id: "comunidades", t: "Comunidades", i: "sala", g: "Explorar", href: "/comunidades" },
    ];
  }, [allowedMenu, canChat, labModules, newSignal, unreadMessages, unreadNotifications]);
  const shortcutAreas = useMemo(() => areas.filter((area) => !area.href), [areas]);
  const mobileShortcutItems = useMemo(
    () => mobileShortcuts.map((id) => shortcutAreas.find((area) => area.id === id)).filter((area): area is Area => Boolean(area)),
    [mobileShortcuts, shortcutAreas],
  );
  const shortcutIds = shortcutAreas.map((area) => area.id).join(",");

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
      setMobileShortcuts(normalizeMobileShortcuts(saved, shortcutIds.split(",") as View[]));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [mobileShortcutStorageKey, shortcutIds]);

  function saveShortcuts(ids: string[]) {
    const next = normalizeMobileShortcuts(ids, shortcutIds.split(",") as View[]);
    setMobileShortcuts(next);
    if (mobileShortcutsLoadedKey.current !== mobileShortcutStorageKey) return;
    try {
      window.localStorage.setItem(`${mobileShortcutStorageKey}:v2`, JSON.stringify(next));
    } catch {
      // A troca continua funcional durante a sessão quando o armazenamento falha.
    }
  }

  const communityManagementItems = useMemo(
    () =>
      allowedMenu
        .filter((item) => COMMUNITY_MANAGEMENT_VIEWS.includes(item.id as CommunityManagementView))
        .map((item) => ({ id: item.id as CommunityManagementView, label: item.label, description: INNER_VIEWS[item.id]?.s || "Diretório, funções e oficiais da comunidade." })),
    [allowedMenu],
  );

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
      const candidate = new URL(window.location.href).searchParams.get("view");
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
    const stop = onNavigate(syncFromAddress);
    window.addEventListener("pageshow", syncFromAddress);
    return () => { stop(); window.removeEventListener("pageshow", syncFromAddress); };
  }, []);

  const permitted = (id: View) => id === "inicio" || id === "conta" || (id === "mensagens" && canChat) || allowedMenu.some((item) => item.id === id);
  const accessDeniedView = !permitted(view);
  const visibleView: View = accessDeniedView ? "inicio" : view;

  const openView = useCallback((nextView: View, focus?: NavigationFocus) => {
    setSheet(null);
    closeSheets();
    if (nextView === "visitantes") {
      if (openingVisitors) return;
      setOpeningVisitors(true);
      window.setTimeout(() => navigateDocument("/painel/visitantes" + (focus?.event === "vinkulo:new-visitor" ? "?novo=1" : "")), 60);
      return;
    }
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
  }, [openingVisitors]);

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

  // Ctrl+K continua abrindo a busca de áreas e pessoas.
  useEffect(() => {
    const openSearch = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setSheet("menu"); }
    };
    document.addEventListener("keydown", openSearch);
    return () => document.removeEventListener("keydown", openSearch);
  }, []);

  const can = (permission: string) => active.permissions.includes(permission);
  const hasArea = (id: View) => areas.some((area) => area.id === id);
  const createActions = (active.communityAccess === "FEED_ONLY" ? [] : [
    can("feed.publish") && { i: "mega", t: "Nova publicação", s: "Compartilhar no mural", run: () => openView("inicio", { event: "vinkulo:new-publication" }) },
    can("leadership.panel.view") && hasArea("fio") && { i: "clock", t: "Registrar no fio", s: "O que marcou o seu dia", run: () => openView("fio", { event: "vinkulo:new-thread-entry" }) },
    hasArea("fio") && { i: "note", t: "Novo post-it", s: "Uma lembrança só sua", run: () => openView("fio", { event: "vinkulo:new-note" }) },
    hasArea("solicitacoes") && { i: "hands", t: "Fazer um pedido", s: "Oração, visita ou apoio", run: () => openView("solicitacoes", { event: "vinkulo:new-request" }) },
    hasArea("eventos") && { i: "cal", t: "Novo compromisso", s: can("events.manage") ? "Seu ou da comunidade" : "No seu calendário", run: () => openView("eventos", { event: "vinkulo:new-event" }) },
    can("schedules.manage") && hasArea("ministerios") && { i: "flag", t: "Nova escala", s: "Escolher o ministério e montar a equipe", run: () => openView("ministerios", { event: "vinkulo:new-schedule" }) },
    hasArea("celulas") && active.papel !== "MEMBRO" && { i: "circle3", t: "Relatório da célula", s: "Presença do último encontro", run: () => openView("celulas", { event: "vinkulo:new-cell-report" }) },
    can("visitors.create") && hasArea("visitantes") && { i: "sprout", t: "Novo visitante", s: "Abrir o cadastro de visitante", run: () => openView("visitantes", { event: "vinkulo:new-visitor" }) },
    hasArea("estacionamento") && (can("parking.view")
      ? { i: "car", t: "Registrar entrada", s: "Portaria do estacionamento", run: () => openView("estacionamento", { event: "vinkulo:parking-action" }) }
      : { i: "car", t: "Reservar vaga", s: "Garanta seu lugar no culto", run: () => openView("estacionamento") }),
    canChat && { i: "chat", t: "Nova conversa", s: "Membros e liderança", run: () => openView("mensagens", { event: "vinkulo:new-chat" }) },
  ].filter(Boolean)) as CreateAction[];

  async function switchCommunity(comunidadeId: number) {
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
      navigateDocument("/painel?view=inicio");
      return;
    } catch (error) {
      sayError((error as Error).name === "TimeoutError" ? "A troca de comunidade demorou. Verifique sua conexão e tente novamente." : (error as Error).message);
    }
    setSwitching(false);
  }

  async function createInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setInviteLoading(true);
    setInviteMessage("");
    setInviteLink("");
    const body = Object.fromEntries(new FormData(formElement).entries());
    try {
      const response = await fetch("/api/pilot/convites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = (await response.json()) as { error?: string; inviteUrl?: string };
      if (!response.ok) throw new Error(result.error || "Não foi possível criar.");
      setInviteMessage("Convite de membro criado. Copie o link agora.");
      setInviteLink(result.inviteUrl || "");
      formElement.reset();
    } catch (error) {
      setInviteMessage((error as Error).message);
    } finally {
      setInviteLoading(false);
    }
  }

  if (accessInvalidated) return <p role="status">Atualizando seu acesso…</p>;

  const officialTitle = memberships.find((membership) => membership.comunidadeId === active.comunidadeId)?.tituloOficial;
  const me: Face = face({ nome: userName, foto_perfil: userPhotoUrl, titulo_oficial: officialTitle, papel: active.papel, id: active.userId });
  const roleText = active.communityAccess === "FEED_ONLY" ? "Proprietário · somente feed" : active.isOwner ? "Proprietário do sistema" : ROLE_LABELS[active.papel] || active.papel;
  const logo = <span className={k("av")} style={{ "--z": "36px", "--ac": "#123C49", "--at": "#fff" } as CSSProperties} aria-hidden="true">
    {communityTheme.logoUrl ? <SafeImage className={k("avf")} fallbackName={active.comunidadeNome} loading="lazy" src={communityTheme.logoUrl} alt="" /> : getInitials(active.comunidadeNome)}</span>;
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
      {openingVisitors && <VinkuloLoading label="Abrindo Visitantes…" />}
      {switching && <VinkuloLoading label="Entrando na comunidade…" />}
      <div className={k("app")}>
        <Rail areas={areas} at={INNER_VIEWS[visibleView]?.back === "comunidade" ? "comunidade" : visibleView} go={(id) => openView(id as View)} warm={(id) => preloadWorkspace(id)}>
          {systemOwner && <div className="vk-old pilot-dashboard" data-ui-version="v2" data-area="editorial"><EditorialSidebarSchedule onOpen={() => navigateDocument("/proprietario?tab=editorial")} /></div>}
          {visibleView === "inicio" && <SideHighlight key={active.comunidadeId} communityId={active.comunidadeId} />}
        </Rail>
        <div>
          <Top logo={logo} name={active.comunidadeNome} onWho={() => setSheet("account")}>
            {active.isOwner && active.communityAccess === "OWNER" && (
              <span id="global-editor-toolbar-slot" className="global-editor-toolbar-slot" aria-label="Aparência" />
            )}
            <PilotNotificationCenter look="vk" onUnreadChange={setUnreadNotifications} />
          </Top>
          <Stage>
            {active.temporaryAccess && (
              <TemporaryAccessWatcher
                resourceLabel={active.temporaryAccess.resource === "ESTACIONAMENTO" ? "Estacionamento" : "Escala em modo leitura"}
                endsAt={active.temporaryAccess.endsAt}
              />
            )}
            {accessDeniedView ? <Page title="Acesso negado"><div role="alert"><Empty i="lock" t="Esta área não está liberada para você" s="O seu perfil nesta comunidade não tem permissão para este recurso.">{homeActions}</Empty></div></Page> :
            <WorkspaceDeck<View> active={visibleView} onNavigate={openView} allowed={[...allowedMenu.map((item) => item.id), "conta", "inicio", "mensagens"]}>
              {(visibleView) => <WorkspaceErrorBoundary resetKey={`${active.comunidadeId}:${visibleView}`}>
                {visibleView === "inicio" && <Page title={active.comunidadeNome}>
                  <Central
                    key={active.comunidadeId}
                    communityId={active.comunidadeId}
                    communityName={active.comunidadeNome}
                    communitySlug={active.comunidadeSlug}
                    permissions={active.permissions}
                    initialFeed={feed as FeedPost[]}
                    me={me}
                    userId={active.userId}
                    theme={communityTheme}
                    areas={allowedMenu.map((item) => item.id)}
                    counts={{ avisos: unreadNotifications.total, eventos: unreadNotifications.eventos, escalas: unreadNotifications.escalas, pedidos: unreadNotifications.pedidos }}
                    canChat={canChat}
                    isAdmin={allowedMenu.some((item) => item.id === "configuracoes")}
                    isOwner={active.isCommunityOwner || active.isOwner}
                    readOnly={active.communityAccess === "FEED_ONLY"}
                    onNotices={openNotices}
                    access={active.hierarchy?.access}
                    onPerson={(id) => visit({ view: "pessoas", pessoa: id }, "push")}
                  /></Page>}
                {visibleView === "fio" && <Page title="Fio do dia"><Fio key={active.comunidadeId} permissions={active.permissions} hierarchyActive={Boolean(active.hierarchy)} areas={allowedMenu.map((item) => item.id)} /></Page>}
                {visibleView === "visitantes" && <a className={k("link")} href="/painel/visitantes">Abrir Visitantes</a>}
                {visibleView === "eventos" && <Page title="Calendário"><Island name="eventos"><EventsWorkspace permissions={active.permissions} communityName={active.comunidadeNome} communitySlug={active.comunidadeSlug} /></Island></Page>}
                {visibleView === "ministerios" && <Ministries key={active.comunidadeId} preferenceKey={`${active.comunidadeId}:${active.userId}`} permissions={active.permissions} communityName={active.comunidadeNome} userId={active.userId} canPeople={allowedMenu.some((item) => item.id === "pessoas")} canChat={canChat} />}
                {visibleView === "solicitacoes" && <Requests key={active.comunidadeId} communityId={active.comunidadeId} />}
                {visibleView === "celulas" && <Page title="Células"><Island name="celulas"><CellsWorkspace permissions={active.permissions} communityName={active.comunidadeNome} memberMode={active.papel === "MEMBRO"} /></Island></Page>}
                {visibleView === "estacionamento" && <Page title="Estacionamento"><Island name="estacionamento"><ParkingWorkspace key={active.comunidadeId} communityName={active.comunidadeNome} memberMode={!active.permissions.includes("parking.view")} reportsEnabled={active.permissions.includes("reports.view")} /></Island></Page>}
                {visibleView === "mensagens" && <Page title="Mensagens"><Island name="mensagens"><PrivateChatWorkspace key={active.comunidadeId} initialTargetUserId={chatTargetUserId} openSequence={chatOpenSequence} visible onReadingChange={handleReadingChat} onClose={() => leave({ view: "inicio", conversation: null })} /></Island></Page>}
                {visibleView === "pessoas" && <People key={active.comunidadeId} permissions={active.permissions} access={active.hierarchy?.access} canPlan={can("schedules.manage") && allowedMenu.some((item) => item.id === "ministerios")} canCheck={can("schedules.manage")} />}
                {visibleView === "redes" && features.networkModuleEnabled && <Page title="Redes"><Island name="redes"><NetworkWorkspace /></Island></Page>}
                {visibleView === "comunidade" && <Page title="Gestão"><Island name="comunidade"><CommunityCentral key={`${active.comunidadeId}:comunidade`} communityId={active.comunidadeId} mode="overview" reportsEnabled={active.permissions.includes("reports.view")} reportPreferenceKey={`${active.comunidadeId}:${active.userId}`} canScheduleReports={active.isCommunityOwner} userName={userName} allowedViews={[...allowedMenu.map((item) => item.id), "conta"]} onNotifications={openNotices} /></Island></Page>}
                {visibleView === "membro" && <Page title={INNER_VIEWS.membro!.t} back={() => leave({ view: INNER_VIEWS.membro!.back })}><Head t={INNER_VIEWS.membro!.t} s={INNER_VIEWS.membro!.s} />
                  <MyArea key={active.comunidadeId} permissions={active.permissions} access={active.hierarchy?.access} />
                  <Island name="membro"><CommunityCentral key={`member:${active.comunidadeId}`} communityId={active.comunidadeId} mode="member" reportsEnabled={active.permissions.includes("reports.view")} /></Island></Page>}
                {INNER_VIEWS[visibleView] && visibleView !== "membro" && <Inner id={visibleView} onBack={() => leave({ view: INNER_VIEWS[visibleView]!.back })}>
                  {(visibleView === "relatorios" || visibleView === "avisos") && <CommunityCentral
                    key={`${active.comunidadeId}:${visibleView}`} communityId={active.comunidadeId}
                    mode={visibleView === "relatorios" ? "reports" : "notices"}
                    reportsEnabled={active.permissions.includes("reports.view")}
                    reportPreferenceKey={`${active.comunidadeId}:${active.userId}`}
                    canScheduleReports={active.isCommunityOwner}
                    userName={userName} allowedViews={[...allowedMenu.map((item) => item.id), "conta"]}
                    onNotifications={openNotices} />}
                  {visibleView === "lider" && <>
                    <CommunityCentral key={`leadership:${active.comunidadeId}`} communityId={active.comunidadeId} mode="leadership" reportsEnabled={active.permissions.includes("reports.view")} />
                    <LeadershipWorkspace mode={active.permissions.includes("pastoral.panel.view") ? "pastoral" : "leader"} communityName={active.comunidadeNome} />
                  </>}
                  {visibleView === "conta" && <>{ANDROID_OFFLINE_AVAILABLE && <OfflineModeEntry />}<AccountProfileWorkspace /></>}
                  {visibleView === "configuracoes" && (
                    <CommunityAdminWorkspace
                      deviceSlot={ANDROID_OFFLINE_AVAILABLE ? <OfflineModeEntry /> : null}
                      contentSlot={active.permissions.includes("community.theme.manage") ? <CommunityHighlight key={`highlight:${active.comunidadeId}`} communityId={active.comunidadeId} editor /> : null}
                      hideManagementHub
                      hierarchySlot={active.isCommunityOwner || active.isOwner ? <HierarchySettings key={`hierarchy:${active.comunidadeId}`} /> : null}
                accessSlot={
                  active.permissions.includes("invites.manage") ? (
                    <>
                      <form className="pilot-form invite-generator" onSubmit={createInvite}>
                        <label>E-mail da pessoa<input name="email" type="email" required autoComplete="off" /></label>
                        <label>Perfil<select name="papel" defaultValue="MEMBRO"><option value="MEMBRO">Membro</option>{(active.isCommunityOwner || active.isOwner) && <><option value="LIDER">Líder</option><option value="ADMIN_COMUNIDADE">Administrador da comunidade</option></>}</select></label>
                        <label>Validade (horas)<input name="horas" type="number" min={1} max={168} defaultValue={48} required /></label>
                        <button disabled={inviteLoading}>{inviteLoading ? "Criando…" : "Criar convite"}</button>
                      </form>
                      {inviteMessage && <p className="pilot-form-message" role="status">{inviteMessage}</p>}
                      {inviteLink && <div className="invite-result"><label>Link individual<input readOnly value={inviteLink} onFocus={(event) => event.currentTarget.select()} /></label><button onClick={() => navigator.clipboard.writeText(inviteLink)}>Copiar link</button></div>}
                      <InviteRevocationList refreshKey={inviteLink} />
                    </>
                  ) : null
                }
                      managementItems={communityManagementItems}
                      onOpenManagementView={(nextView) => openView(nextView)}
                      canManageCommunity={active.permissions.includes("community.theme.manage")}
                      canManageRequests={active.permissions.includes("membership.requests.manage")}
                      canConfigureParking={active.permissions.includes("parking.configure")}
                      canManageRegistrationLinks={active.isCommunityOwner}
                    />
                  )}
                  {visibleView === "continuidade" && <CommunityLifecycleWorkspace key={active.comunidadeId} currentCommunityId={active.comunidadeId} />}
                </Inner>}
              </WorkspaceErrorBoundary>}
            </WorkspaceDeck>}
          </Stage>
        </div>
      </div>
      <Dock shortcuts={mobileShortcutItems} at={visibleView} go={(id) => openView(id as View)} onMenu={() => setSheet("menu")} menuSignal={newSignal && hasArea("fio")} menuCount={unreadNotifications.total}
        onCreate={createActions.length ? () => setSheet("create") : null} onHold={(slot) => { setShortcutSlot(slot); setSheet("shortcuts"); }} />
      {sheet === "menu" && <MenuSheet areas={areas} at={visibleView} go={(id) => openView(id as View)} notices={unreadNotifications.total} onNotices={openNotices} close={() => setSheet(null)}
        onShortcuts={() => { setShortcutSlot(0); setSheet("shortcuts"); }} onSounds={openSounds} onAppearance={() => setSheet("appearance")} onLeave={() => setSheet("leave")}
        onHelp={() => { setSheet(null); requestAnimationFrame(() => window.dispatchEvent(new CustomEvent("vinkulo:open-help"))); }}
        canSearchPeople={hasArea("pessoas") && can("people.view")} onPerson={(id) => visit({ view: "pessoas", pessoa: id }, "push")} />}
      {sheet === "create" && <CreateSheet actions={createActions} close={() => setSheet(null)} />}
      {sheet === "shortcuts" && <ShortcutSheet options={shortcutAreas} current={mobileShortcutItems.map((area) => area.id)} slot={shortcutSlot} save={saveShortcuts} close={() => setSheet(null)} />}
      {sheet === "appearance" && <AppearanceSheet storageId={userEmail} scale={fontScale} onScale={(value) => setFontScale(Math.min(MAX_FONT_SCALE, Math.max(MIN_FONT_SCALE, Math.round(value * 100) / 100)))} close={() => setSheet(null)} />}
      {sheet === "leave" && <LeaveSheet before={() => allowDeparture?.()} close={() => setSheet(null)} />}
      {sheet === "account" && <AccountSheet me={me} email={userEmail} role={roleText} slug={active.comunidadeSlug} owner={active.isOwner} switching={switching}
        community={{ id: active.comunidadeId, name: active.comunidadeNome, logo, detail: (about.communityId === active.comunidadeId && about.city) || "Comunidade ativa" }} about={about.communityId === active.comunidadeId ? about.text : ""}
        communities={memberships.map((membership) => ({ id: membership.comunidadeId, name: membership.comunidadeNome }))} onSwitch={(id) => void switchCommunity(id)}
        onAccount={() => openView("conta")} onNotes={allowedMenu.some((item) => item.id === "membro") ? () => openView("membro") : undefined} onAppearance={() => setSheet("appearance")} onLeave={() => setSheet("leave")} close={() => setSheet(null)} />}
      <Toasts onMore={openNotices} />
      {active.isOwner && active.communityAccess === "OWNER" && (
        <GlobalVisualEditor
          canEdit
          communityName={active.comunidadeNome}
          screenId={`panel:${visibleView}`}
        />
      )}
    </div>
  );
}

/** Tela que ainda usa o miolo antigo, dentro da moldura nova. */
function Island({ name, children }: { name: string; children: ReactNode }) {
  return <div className="vk-old pilot-dashboard" data-ui-version="v2" data-area={name}><div className="pilot-workspace">{children}</div></div>;
}

function Inner({ id, onBack, children }: { id: View; onBack: () => void; children: ReactNode }) {
  const area = INNER_VIEWS[id]!;
  return <Page title={area.t} back={onBack}><Head t={area.t} s={area.s} /><Island name={id}>{children}</Island></Page>;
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

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "US";
}
