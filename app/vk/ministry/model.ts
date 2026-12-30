import type { TripSchedule } from "../Trip";
import { hour, longDay } from "../Trip";
import { cap, moment } from "../time";

export type Volunteer = { id: number; ministerio_id: number; usuario_id: number; nome: string; funcao: string; papel: "VOLUNTARIO" | "LIDER"; dias_disponiveis: string[]; periodo_preferido: string; limite_escalas: number; escalas_ativas: number; is_mine: number; foto_perfil?: string | null; titulo_oficial?: string | null; vinculo?: number };
export type Ministry = {
  id: number; nome: string; descricao: string; categoria: string; status: "ATIVO" | "INATIVO"; youtube_url: string; spotify_url: string; banner_url: string; total_integrantes: number; confirmacoes_pendentes: number;
  responsavel_titulo_oficial?: string | null; responsavel_usuario_id: number | null; responsavel_nome: string | null; criado_em: string; can_manage: number; can_schedule: number; can_remove_members?: number; can_remove_leaders?: number;
  can_archive?: number; can_delete: number; fio_habilitado: number; fio_etapas: string[]; voluntarios: Volunteer[]; categorias_visitantes: { id: number; nome: string; total_visitantes: number }[];
};
export type User = { id: number; nome: string; papel: string; foto_perfil?: string | null; titulo_oficial?: string | null };
export type AnswerStatus = "PENDENTE" | "CONFIRMADA" | "INDISPONIVEL" | "SUBSTITUICAO_SOLICITADA" | "AUSENTE";
export type Assignment = { id: number; voluntario_id: number; usuario_id: number; equipe_id: number | null; equipe_nome: string | null; nome: string; funcao: string; status: AnswerStatus; is_mine: number; telefone?: string; foto_perfil?: string | null; titulo_oficial?: string | null };
export type ScheduleTeam = { equipe_id: number; equipe_nome: string; equipe_cor: string; funcao: string; ponto_encontro: string; horario_encontro: string };
export type LinkType = "YOUTUBE" | "SPOTIFY" | "CIFRA_CLUB" | "GOOGLE_DRIVE" | "PERSONALIZADO";
export type Link = { id: string | number; tipo: LinkType; titulo: string; url: string };
export type Step = { id: string; titulo: string; feito: boolean; feitoEm: string | null; feitoPor: number | null };
export type Schedule = Omit<TripSchedule, "designacoes" | "equipes"> & {
  equipe_id: number | null; equipe_nome: string | null; equipes: ScheduleTeam[]; designacoes: Assignment[]; status: "RASCUNHO" | "AGENDADA" | "PUBLICADA" | "AGUARDANDO_CHECKLIST" | "ENCERRADA" | "CANCELADA";
  publicar_em: string | null; observacoes: string; responsavel_usuario_id: number | null; responsavel_nome: string | null; repertorio: string[]; links_recursos: Link[]; fio_etapas: Step[]; criado_em: string;
  campos_respostas?: Record<string, unknown>; modelo_snapshot?: { chegada?: string }; can_manage: number; can_delete: number;
};
export type Team = { id: number; nome: string; descricao: string; cor: string; ordem: number; total_membros: number; membros: { equipe_id: number; voluntario_id: number; usuario_id: number; nome: string; funcao: string }[] };
export type Check = { id: number; escala_id: number; designacao_id: number | null; tarefa: string; status: "PENDENTE" | "FEITO" | "NAO_FEITO"; observacao: string; is_mine: number };
export type LibraryItem = { id: number; ministerio_id: number; titulo: string; links: (Link & { id: number })[] };

export const CATEGORIES: Record<string, string> = { LOUVOR: "Louvor", RECEPCAO: "Recepção", CRIANCAS: "Crianças", MIDIA: "Mídia", ACAO_SOCIAL: "Ação social", INTERCESSAO: "Intercessão", DIACONIA: "Diaconia", ESTACIONAMENTO: "Estacionamento", OUTRO: "Outro" };
export const DAYS = [["DOM", "Dom"], ["SEG", "Seg"], ["TER", "Ter"], ["QUA", "Qua"], ["QUI", "Qui"], ["SEX", "Sex"], ["SAB", "Sáb"]] as const;
export const PERIODS = [["MANHA", "Manhã"], ["TARDE", "Tarde"], ["NOITE", "Noite"], ["FLEXIVEL", "Flexível"]] as const;
export const LINK_NAMES: Record<LinkType, string> = { YOUTUBE: "YouTube", SPOTIFY: "Spotify", CIFRA_CLUB: "Cifra Club", GOOGLE_DRIVE: "Google Drive", PERSONALIZADO: "Outro link" };
export const STATUS: Record<Schedule["status"], [string, string]> = { PUBLICADA: ["ok", "Publicada"], AGENDADA: ["v", "Agendada"], RASCUNHO: ["", "Rascunho"], AGUARDANDO_CHECKLIST: ["ok", "Publicada"], ENCERRADA: ["", "Encerrada"], CANCELADA: ["bad", "Cancelada"] };
export const ANSWER: Record<AnswerStatus, [string, string]> = { CONFIRMADA: ["ok", "Confirmado"], PENDENTE: ["warn", "Aguardando"], INDISPONIVEL: ["bad", "Não pode"], SUBSTITUICAO_SOLICITADA: ["bad", "Pediu troca"], AUSENTE: ["bad", "Faltou"] };
/** Modelo do Fio por categoria: ponto de partida que cada escala recebe. */
export const suggestedSteps = (category: string) => ({
  LOUVOR: ["Repertório fechado", "Tons e cifras enviados", "Ensaio confirmado", "Som e retornos testados", "Slides prontos"],
  MIDIA: ["Roteiro definido", "Câmeras e transmissão testadas", "Slides prontos"], RECEPCAO: ["Escala de portas definida", "Materiais separados", "Equipe orientada"],
} as Record<string, string[]>)[category] || ["Equipe avisada", "Materiais separados", "Tudo testado no local"];

export const plural = (total: number, one: string, many: string) => `${total} ${total === 1 ? one : many}`;
/** "09:00" vira "9h"; "18:30" vira "18h30". */
export const hourText = (value: string) => { const [hours, minutes] = value.split(":"); return `${Number(hours)}h${minutes && minutes !== "00" ? minutes : ""}`; };
export const month = (date: Date) => date.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "").toUpperCase();
/** "Domingo, 9h" */
export const nextText = (value: string) => { const date = moment(value); return `${cap(date.toLocaleDateString("pt-BR", { weekday: "long" }).split("-")[0])}, ${hour(date)}`; };
export const dayText = (value: string) => longDay(moment(value));
export const over = (schedule: Schedule, now: number) => ["ENCERRADA", "CANCELADA"].includes(schedule.status) || (now > 0 && moment(schedule.termina_em).getTime() < now);
/** Quem não pode ir e já tem alguém no lugar não conta mais na equipe. */
export const covered = (schedule: Schedule, item: Assignment) => !["PENDENTE", "CONFIRMADA"].includes(item.status) && schedule.designacoes.some((other) => other.id > item.id && other.funcao === item.funcao && other.equipe_id === item.equipe_id && ["PENDENTE", "CONFIRMADA"].includes(other.status));
export const crew = (schedule: Schedule) => schedule.designacoes.filter((item) => !covered(schedule, item));
export const confirmed = (schedule: Schedule) => crew(schedule).filter((item) => item.status === "CONFIRMADA").length;
export const arrival = (schedule: Schedule) => schedule.equipes.map((team) => team.horario_encontro).find(Boolean) || schedule.modelo_snapshot?.chegada || "";
const shortDay = (value: string) => { const date = moment(value); return `${date.getDate()} ${month(date).toLowerCase()}, ${hour(date)}`; };
export const localInput = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export type Node = { id: string; t: string; s: string; done: boolean; step?: Step };
/** O caminho da escala, da publicação até a equipe chegar. */
export function thread(schedule: Schedule, now: number): Node[] {
  const total = crew(schedule).length, ok = confirmed(schedule), live = ["PUBLICADA", "AGUARDANDO_CHECKLIST", "ENCERRADA"].includes(schedule.status), start = moment(schedule.inicia_em), meet = arrival(schedule);
  return [
    { id: "criada", t: live ? "Escala publicada" : schedule.status === "AGENDADA" ? "Publicação agendada" : schedule.status === "CANCELADA" ? "Escala cancelada" : "Rascunho criado", s: schedule.status === "AGENDADA" && schedule.publicar_em ? `Sai em ${shortDay(schedule.publicar_em)}` : shortDay(schedule.criado_em), done: live },
    { id: "equipe", t: "Equipe confirmada", s: total ? `${ok} de ${total} confirmados` : "Ninguém escalado ainda", done: total > 0 && ok === total },
    ...schedule.fio_etapas.map((step) => ({ id: step.id, t: step.titulo, s: step.feito ? "Feito" : "Falta fazer", done: step.feito, step })),
    { id: "chegada", t: meet ? "Chegada da equipe" : "Dia do encontro", s: meet ? hourText(meet) : nextText(schedule.inicia_em), done: now > 0 && start.getTime() < now },
  ];
}
/** O servidor grava o ministério inteiro: cada ajuste manda o resto como está. */
export const fields = (ministry: Ministry) => ({ acao: "ATUALIZAR", nome: ministry.nome, descricao: ministry.descricao, categoria: ministry.categoria, status: ministry.status, responsavelUsuarioId: ministry.responsavel_usuario_id, youtubeUrl: ministry.youtube_url, spotifyUrl: ministry.spotify_url, bannerUrl: ministry.banner_url, fioHabilitado: Boolean(ministry.fio_habilitado), fioEtapas: ministry.fio_etapas });
