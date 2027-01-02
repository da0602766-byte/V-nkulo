import type { AppIconName } from "../../components/AppIcon";
import type { CommercialPlan } from "../../lib/commerce-types";
import type { OwnerArea, OwnerOverview } from "../../lib/owner-overview-types";
import { moment } from "../time";

export type { OwnerArea, OwnerOverview };
export type Row = Record<string, unknown>;
/** `sub` abre uma parte da área: um filtro em Pedidos, uma tela em Saúde ou Ajustes. */
export type Go = (area: OwnerArea, sub?: string) => void;
export type Subscription = { comunidade_id: number; comunidade_nome: string; plano_nome: string; plano_id: string; status: string; fundamento: string; referencia: string; inicia_em: string | null; termina_em: string | null; contrato: string };
export type PlanChange = { comunidade_id: number; comunidade_nome: string; plano_id: string; plano_nome: string; em: string; por: string | null };
export type PlanData = { plans: CommercialPlan[]; subscriptions: Subscription[]; unassigned: { id: number; nome: string }[]; changes: PlanChange[] };

export const AREAS: { id: OwnerArea; t: string; i: AppIconName; g: string }[] = [
  { id: "inicio", t: "Início", i: "home", g: "" }, { id: "pedidos", t: "Pedidos", i: "in", g: "" }, { id: "avisos", t: "Avisos", i: "bell", g: "" },
  { id: "comunidades", t: "Comunidades", i: "people", g: "Gestão" }, { id: "pessoas", t: "Pessoas", i: "card", g: "Gestão" }, { id: "planos", t: "Planos e receita", i: "star", g: "Gestão" },
  { id: "saude", t: "Saúde", i: "shield", g: "Sistema" }, { id: "ajustes", t: "Ajustes", i: "gear", g: "Sistema" },
];
/** Endereços da página antiga, que continuam em notificações e favoritos. */
const OLD: Record<string, [OwnerArea, string?]> = {
  overview: ["inicio"], decisions: ["pedidos"], requests: ["pedidos", "comunidades"], onboarding: ["pedidos", "contratacoes"], feedback: ["pedidos", "mensagens"], communities: ["comunidades"], users: ["pessoas"], deleted: ["pessoas", "inativas"],
  plans: ["planos"], finance: ["planos"], statistics: ["inicio"], performance: ["saude"], incidents: ["saude", "registro"], realtime: ["saude", "entregas"], audit: ["saude", "registro"], passwords: ["saude", "registro"], optimization: ["saude", "limpeza"],
  controls: ["ajustes"], appearance: ["ajustes", "aparencia"], editorial: ["ajustes", "editorial"], laboratory: ["ajustes", "abas"], integrations: ["ajustes", "integracoes"], publication: ["ajustes", "sincronizacao"], reset: ["ajustes", "reiniciar"],
};
export function readPlace(search: string): { area: OwnerArea; sub: string } {
  const params = new URLSearchParams(search), tab = params.get("tab") || "inicio", sub = (params.get("ver") || "").replace(/[^a-z0-9-]/g, "").slice(0, 40);
  if (AREAS.some((area) => area.id === tab)) return { area: tab as OwnerArea, sub };
  const [area, part] = OLD[tab] || ["inicio"];
  return { area, sub: part || "" };
}

export const plural = (total: number, one: string, more: string) => `${total.toLocaleString("pt-BR")} ${total === 1 ? one : more}`;
export const text = (value: unknown, fallback = "") => String(value ?? "").trim() || fallback;
export const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
export const has = (row: Row, query: string, keys: string[]) => !query || plain(keys.map((key) => text(row[key])).join(" ")).includes(plain(query.trim()));
export const money = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", ...(cents % 100 ? {} : { maximumFractionDigits: 0 }) }).format(cents / 100);
export const date = (value: unknown, time = false) => { const at = moment(text(value)); return Number.isNaN(at.getTime()) ? "Sem data" : at.toLocaleString("pt-BR", { day: "numeric", month: "short", year: "numeric", ...(time ? { hour: "2-digit", minute: "2-digit" } : {}) }).replace(/\./g, ""); };
export const safeJson = (value: unknown): Row => { try { const data = typeof value === "string" ? JSON.parse(value) : value; return data && typeof data === "object" && !Array.isArray(data) ? data as Row : {}; } catch { return {}; } };
export const rows = (value: unknown): Row[] => { try { const list = JSON.parse(text(value, "[]")); return Array.isArray(list) ? list.filter((row) => row && typeof row === "object") : []; } catch { return []; } };
/** Registro técnico em palavras: "COMUNIDADE_SUSPENSA" vira "Comunidade suspensa". */
export const human = (value: unknown) => { const words = text(value, "Ação").toLocaleLowerCase("pt-BR").replaceAll("_", " ").replace(/\bpelo proprietario\b/g, "").replace(/\blog1\b/g, "contratação").replace(/\bcriacao\b/g, "criação").replace(/\bsolicitacao\b/g, "solicitação").replace(/\bacao\b/g, "ação").replace(/\bsincronizacao\b/g, "sincronização").replace(/\bnotificacao\b/g, "notificação").replace(/\bpublicacao\b/g, "publicação").replace(/\bconfiguracao\b/g, "configuração").replace(/\busuario\b/g, "pessoa").replace(/\bseguranca\b/g, "segurança").replace(/\bconteudo\b/g, "conteúdo").replace(/\btemporario\b/g, "temporário").trim(); return words.charAt(0).toLocaleUpperCase("pt-BR") + words.slice(1); };
export const parsePlan = (contract: string): CommercialPlan | null => { const plan = safeJson(contract); return plan.id ? plan as unknown as CommercialPlan : null; };
export const subscriptionState = (item: Subscription, now: number): { t: string; c: string; days: number | null } => {
  if (item.status !== "ATIVA") return { t: item.status === "SUSPENSA" ? "Suspensa" : "Encerrada", c: "", days: null };
  if (!item.termina_em) return { t: "Ativa", c: "ok", days: null };
  const days = Math.ceil((moment(item.termina_em).getTime() - now) / 86400000);
  return days <= 0 ? { t: "Vencida", c: "bad", days } : days <= 30 ? { t: days === 1 ? "Vence amanhã" : `Vence em ${days} dias`, c: "warn", days } : { t: "Ativa", c: "ok", days };
};
