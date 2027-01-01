import type { AppIconName } from "../../components/AppIcon";
import { ANDROID_OFFLINE_AVAILABLE } from "../../lib/android-offline-availability";
import { visit } from "../nav";

export type SectionId = "entradas" | "acessos" | "hierarquia" | "lideranca" | "aparencia" | "destaque" | "publica" | "aovivo" | "relatorios" | "modulos" | "offline" | "construcao" | "assinatura" | "privacidade" | "auditoria" | "continuidade";
export type Viewer = { permissions: readonly string[]; isOwner: boolean; isCommunityOwner: boolean; papel: string; communityAccess?: string; hierarchy?: { access: readonly string[] } | null };
/** Partes da Gestão, na ordem do menu. */
export const GROUPS: [string, [SectionId, AppIconName, string][]][] = [
  ["Pessoas e acesso", [["entradas", "people", "Solicitações de entrada"], ["acessos", "link", "Convites e cadastro"], ["hierarquia", "degraus", "Hierarquia e permissões"], ["lideranca", "medalha", "Lideranças e funções"]]],
  ["Aparência e conteúdo", [["aparencia", "cor", "Aparência"], ["destaque", "mega", "Mensagens e imagens"], ["publica", "door", "Página pública"], ["aovivo", "play", "Cultos ao vivo"]]],
  ["Operação", [["relatorios", "chart", "Relatórios"], ["modulos", "grid", "Módulos"], ["offline", "dl", "Modo offline"]]],
  ["Projeto", [["construcao", "sala", "Construção da comunidade"], ["assinatura", "card", "Assinatura"]]],
  ["Segurança", [["privacidade", "shield", "Privacidade"], ["auditoria", "list", "Histórico de ações"], ["continuidade", "clock", "Continuidade"]]],
];
const IDS = GROUPS.flatMap(([, items]) => items.map(([id]) => id));
export const isSection = (value: string | null): value is SectionId => (IDS as (string | null)[]).includes(value);

/** O que esta pessoa pode abrir. O servidor confere de novo em cada tela. */
export function sectionsFor({ permissions, isOwner, isCommunityOwner, papel, communityAccess, hierarchy }: Viewer): SectionId[] {
  if (communityAccess === "FEED_ONLY") return [];
  const can = (permission: string) => permissions.includes(permission), owner = isOwner || isCommunityOwner, admin = owner || papel === "ADMIN_COMUNIDADE" || papel === "SUPERADMIN";
  const open: Record<SectionId, boolean> = {
    entradas: can("membership.requests.manage"), acessos: can("invites.manage") || isCommunityOwner, hierarquia: owner,
    // Quem só lidera uma equipe vê os números dela em Relatórios.
    lideranca: can("leadership.panel.view") && (papel !== "LIDER" || can("officials.manage") || can("pastoral.panel.view")),
    aparencia: can("community.theme.manage"), destaque: can("community.theme.manage"), publica: can("community.theme.manage"), aovivo: can("community.theme.manage"),
    // Todo membro consulta os próprios números; a tela é de quem conduz.
    relatorios: can("reports.view") && (admin || can("leadership.panel.view") || Boolean(hierarchy?.access.includes("rel"))), modulos: admin || can("parking.configure"), offline: false,
    construcao: isCommunityOwner, assinatura: owner, privacidade: admin, auditoria: admin, continuidade: can("community.lifecycle.request"),
  };
  const list = IDS.filter((id) => open[id]);
  return ANDROID_OFFLINE_AVAILABLE && list.length ? IDS.filter((id) => open[id] || id === "offline") : list;
}

/** Abre uma parte da Gestão de qualquer tela. */
export const openSection = (secao: SectionId, parte: string | null = null) => visit({ view: "comunidade", secao, parte, aba: null, pessoa: null }, "push");

const TOPICS: Record<string, SectionId> = { hierarquia: "hierarquia", solicitacoes: "entradas", acessos: "acessos", aparencia: "aparencia", conteudo: "destaque", modulos: "modulos", privacidade: "privacidade", dispositivo: "offline" };
const ANCHORS: Record<string, string> = { "#destaque-lateral": "menu", "#mensagem-mural": "mural", "#imagem-pedidos": "pedidos" };
const OLD: Record<string, SectionId | null> = { relatorios: "relatorios", lider: "lideranca", continuidade: "continuidade", configuracoes: null };
export const isOldManagement = (view: string | null) => view !== null && view in OLD;
/** Avisos, atalhos e links antigos continuam chegando na parte certa. */
export function fromOldAddress(view: string, assunto: string | null, hash: string): { view: "comunidade"; secao: SectionId | null; parte: string | null; assunto: null } {
  const parte = view === "configuracoes" ? ANCHORS[hash] || null : null;
  return { view: "comunidade", secao: OLD[view] || (parte ? "destaque" : TOPICS[assunto || ""] || null), parte, assunto: null };
}
