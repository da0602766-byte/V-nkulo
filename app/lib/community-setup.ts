import type { getD1 } from "../../db";
import { getSubscription } from "./commerce";
import { getCommunityHierarchy } from "./community-hierarchy-storage";
import { normalizeCommunityModules, type CommunityModuleKey } from "./community-modules";
import { getEntryRules, type EntryRules } from "./entry";
import type { CommunityCover, CommunityPaletteId } from "./community-theme";
import { getCommunityTheme } from "./community-theme-storage";
import { readInviteLevel } from "./invite-level";
import { publicPageKey, readPublicPage } from "./public-page";
import type { TenantContext } from "./tenant";

type Database = ReturnType<typeof getD1>;
/** Primeira arrumação da comunidade, guardada só até a assinante concluir. */
export const communitySetupKey = (communityId: number | string) => `community_setup:${communityId}`;
export const SETUP_STEPS = ["cor", "mod", "cul", "min", "hie", "ent", "con"] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];
export type Meeting = { dia: number; hora: string };
/** `refazer`: a comunidade já funciona e a assinante abriu a construção de novo. `adiado`: ela deixou para continuar depois. */
export type SetupState = { feito: SetupStep[]; encontros: Meeting[]; refazer: boolean; adiado: boolean };

export async function getCommunitySetup(db: Database, communityId: number): Promise<SetupState | null> {
  const row = await db.prepare("SELECT valor FROM configuracoes WHERE chave = ?").bind(communitySetupKey(communityId)).first<{ valor: string }>();
  if (!row) return null;
  try {
    const value = JSON.parse(row.valor) as { feito?: unknown; encontros?: unknown; refazer?: unknown; adiado?: unknown };
    return { feito: SETUP_STEPS.filter((step) => Array.isArray(value.feito) && value.feito.includes(step)), encontros: parseMeetings(value.encontros) || [], refazer: value.refazer === true, adiado: value.adiado === true };
  } catch { return { feito: [], encontros: [], refazer: false, adiado: false }; }
}

export function parseMeetings(value: unknown): Meeting[] | null {
  if (!Array.isArray(value) || value.length > 14) return null;
  const seen = new Map<string, Meeting>();
  for (const item of value as Partial<Meeting>[]) {
    const dia = Number(item?.dia), hora = String(item?.hora || "");
    if (!Number.isInteger(dia) || dia < 0 || dia > 6 || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) return null;
    seen.set(`${dia} ${hora}`, { dia, hora });
  }
  return [...seen.values()].sort((a, b) => a.dia - b.dia || a.hora.localeCompare(b.hora));
}

const DAY = 86_400_000, WEEKS = 8;
const NAMES = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"], PLURAL = ["Domingos", "Segundas", "Terças", "Quartas", "Quintas", "Sextas", "Sábados"];
const short = (hora: string) => `${Number(hora.slice(0, 2))}h${hora.endsWith("00") ? "" : hora.slice(3)}`;
export const meetingTitle = ({ dia }: Meeting) => `Encontro de ${NAMES[dia].toLowerCase()}`;
/** "Domingos, 9h e 18h · Quartas, 20h", no tamanho que a página pública aceita. */
export function meetingsText(meetings: Meeting[]) {
  let text = "";
  for (const dia of [...new Set(meetings.map((meeting) => meeting.dia))]) {
    const hours = meetings.filter((meeting) => meeting.dia === dia).map((meeting) => short(meeting.hora)), last = hours.pop();
    const next = `${text ? `${text} · ` : ""}${PLURAL[dia]}, ${hours.length ? `${hours.join(", ")} e ${last}` : last}`;
    if (next.length > 60) break;
    text = next;
  }
  return text;
}
/** As próximas oito datas de cada encontro, no horário de Brasília (UTC-3 o ano todo). */
export function meetingDates({ dia, hora }: Meeting, now: number) {
  const local = new Date(now - 3 * 3_600_000), midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) + 3 * 3_600_000;
  let first = midnight + ((dia - local.getUTCDay() + 7) % 7) * DAY + (Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3))) * 60_000;
  if (first <= now) first += 7 * DAY;
  return Array.from({ length: WEEKS }, (_, week) => new Date(first + week * 7 * DAY).toISOString());
}

/**
 * Põe os encontros da semana no calendário. Trocar a lista tira só o que esta
 * mesma etapa criou e ainda não aconteceu, sem mexer em evento de outra origem.
 */
export async function saveMeetings(db: Database, communityId: number, userId: number, setup: SetupState, meetings: Meeting[], now = Date.now()) {
  const gone = setup.encontros.filter((old) => !meetings.some((item) => item.dia === old.dia && item.hora === old.hora));
  const same = (item: Meeting) => meetingDates(item, now).map((date) => [meetingTitle(item), date] as const);
  const page = readPublicPage((await db.prepare("SELECT valor FROM configuracoes WHERE chave = ?").bind(publicPageKey(communityId)).first<{ valor: string }>())?.valor), before = meetingsText(setup.encontros);
  await db.batch([
    ...gone.flatMap(same).map(([title, date]) => db.prepare("DELETE FROM eventos_comunidade WHERE comunidade_id = ? AND criado_por = ? AND titulo = ? AND inicia_em = ? AND NOT EXISTS(SELECT 1 FROM confirmacoes_evento c WHERE c.evento_id = eventos_comunidade.id)").bind(communityId, userId, title, date)),
    ...meetings.flatMap(same).map(([title, date]) => db.prepare(
      `INSERT INTO eventos_comunidade (comunidade_id, titulo, descricao, categoria, inicia_em, local, publico, status, criado_por)
       SELECT ?1, ?2, '', 'CULTO', ?3, '', 0, 'PUBLICADO', ?4 WHERE NOT EXISTS (SELECT 1 FROM eventos_comunidade WHERE comunidade_id = ?1 AND titulo = ?2 AND inicia_em = ?3)`,
    ).bind(communityId, title, date, userId)),
    // Os horários da página pública acompanham, a menos que a pessoa já tenha escrito os dela.
    ...(!page.horarios || page.horarios === before ? [upsert(db, publicPageKey(communityId), JSON.stringify({ ...page, horarios: meetingsText(meetings) }), userId)] : []),
  ]);
}

export const upsert = (db: Database, key: string, value: string, userId: number) => db.prepare(
  `INSERT INTO configuracoes (chave, valor, atualizado_por, atualizado_em) VALUES (?, ?, ?, CURRENT_TIMESTAMP)
   ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_por = excluded.atualizado_por, atualizado_em = CURRENT_TIMESTAMP`,
).bind(key, value, String(userId));

/** Só áreas do plano, com as dependências ligadas junto. */
export function chooseModules(value: unknown, plan: readonly CommunityModuleKey[]): CommunityModuleKey[] | null {
  if (!Array.isArray(value) || !value.length || value.some((key) => !plan.includes(key as CommunityModuleKey))) return null;
  const chosen = normalizeCommunityModules(value, []);
  return chosen.every((key) => plan.includes(key)) ? chosen : null;
}

export type SetupData = SetupState & {
  nome: string; cidade: string; dono: string; nivel: number; paleta: CommunityPaletteId; capa: CommunityCover; escolheuCor: boolean;
  plano: { nome: string; modulos: CommunityModuleKey[]; ministerios: number | null }; modulos: CommunityModuleKey[]; niveis: Record<string, number> | null;
  ministerios: string[]; convites: { id: number; email: string; nivel: number; admin: boolean }[]; userId: number;
  entrada: EntryRules; versao: number;
};
/** Tudo o que a tela de montagem mostra. Nulo quando não há montagem pendente. */
export async function loadSetup(db: Database, context: TenantContext, user: { id: number; nome: string }, asked = false): Promise<SetupData | null> {
  if (!context.isCommunityOwner) return null;
  const id = context.comunidadeId, state = await getCommunitySetup(db, id);
  // Deixada para depois ou reaberta com a comunidade em uso, ela só aparece quando a assinante pede.
  if (!state || ((state.adiado || state.refazer) && !asked)) return null;
  const subscription = await getSubscription(id);
  if (!subscription?.active) return null;
  const [theme, hierarchy, place, ministries, invites, entrada] = await Promise.all([
    getCommunityTheme(id), getCommunityHierarchy(id, db),
    db.prepare("SELECT cidade_publica AS cidade FROM comunidades WHERE id = ?").bind(id).first<{ cidade: string | null }>(),
    db.prepare("SELECT nome FROM ministerios_comunidade WHERE comunidade_id = ? AND status = 'ATIVO' ORDER BY id").bind(id).all<{ nome: string }>(),
    db.prepare("SELECT i.id, i.email, i.papel, n.valor AS nivel FROM convites_comunidade i LEFT JOIN configuracoes n ON n.chave = 'invite_level:' || i.id WHERE i.comunidade_id = ? AND i.status = 'PENDENTE' AND datetime(i.expira_em) > CURRENT_TIMESTAMP ORDER BY i.id").bind(id).all<{ id: number; email: string; papel: string; nivel: string | null }>(),
    getEntryRules(db, id),
  ]);
  const { plan } = subscription;
  return {
    ...state, nome: context.comunidadeNome, cidade: place?.cidade || "", dono: user.nome, nivel: context.hierarchy?.level || 0, userId: user.id,
    paleta: theme.paletteId, capa: theme.cover, escolheuCor: state.feito.includes("cor"),
    plano: { nome: plan.nome, modulos: plan.modulos, ministerios: plan.limites.ministerios }, modulos: context.modules, niveis: hierarchy?.levels || null, versao: hierarchy?.version || 0, entrada,
    ministerios: ministries.results.map((item) => item.nome),
    convites: invites.results.map((item) => ({ id: Number(item.id), email: item.email, nivel: readInviteLevel(item.nivel), admin: item.papel === "ADMIN_COMUNIDADE" })),
  };
}
