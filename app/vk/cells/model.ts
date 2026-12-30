import type { AppIconName } from "../../components/AppIcon";
import type { Face } from "../face";
import { face } from "../face";
import { cap, daysBetween, moment } from "../time";

export type Member = { id: string; kind: "COMMUNITY" | "EXTERNAL"; userId?: number; name: string; note?: string; role?: "LEADER" | "VICE_LEADER" | "MEMBER"; titulo?: string; email?: string; telefone?: string | null; fotoPerfil?: string | null; papelComunidade?: string };
export type Meeting = { id: number; titulo: string; inicia_em: string; termina_em: string; lembrete: string; visibilidade: "PUBLICO" | "PRIVADO" };
export type Report = { id: number; versao: number; data_reuniao: string; aconteceu: number; presentes: number; visitantes: number; observacoes: string; enviado_por_nome: string | null };
export type JoinRequest = { id: number; nome: string; contato: string; mensagem: string; criado_em: string; usuario_id?: number | null; foto_perfil?: string | null; titulo?: string | null; papel?: string | null };
export type Cell = {
  id: number; nome: string; responsavel: string; observacoes: string | null; visitantes_ativos: number; dias_reuniao: string[]; endereco_publico: string; descricao_publica: string; rede: string; horario_texto: string; temas: string[]; foto_capa: string | null;
  lider_usuario_id: number | null; lider_nome: string | null; lider_titulo?: string; lider_papel?: string; lider_foto?: string | null; vice_lider_usuario_id: number | null; vice_lider_nome: string | null; ultimo_relatorio_em: string | null; arquivada_em: string | null; ativo: number;
  can_operate: boolean; minha_participacao: "LEADER" | "VICE_LEADER" | "MEMBER" | null; membros_total: number; membros: Member[]; agenda: Meeting[]; relatorios: Report[]; solicitacoes: JoinRequest[];
  solicitacao_id?: number | null; solicitacao_status?: string | null; solicitacao_criada_em?: string | null;
};
export type User = { id: number; nome: string; papel: string; titulo?: string; foto_perfil?: string | null };
export type Highlight = { titulo: string; mensagem: string; podeEditar: boolean };

export const DAYS = [["DOM", "Dom"], ["SEG", "Seg"], ["TER", "Ter"], ["QUA", "Qua"], ["QUI", "Qui"], ["SEX", "Sex"], ["SAB", "Sáb"]] as const;
export const plural = (total: number, one: string, many: string) => `${total} ${total === 1 ? one : many}`;
export const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");

/** Dia e hora como a liderança escreveu; se ela já citou os dias, não repete. */
export function whenText(cell: Pick<Cell, "dias_reuniao" | "horario_texto">) {
  const time = cell.horario_texto.trim(), names = DAYS.filter(([id]) => cell.dias_reuniao.includes(id)).map(([, name]) => name).join(", ");
  if (time && /\b(dom|seg|ter|qua|qui|sex|s[áa]b)/i.test(time)) return time;
  return [names, time].filter(Boolean).join(", ") || "Dia a combinar";
}
const COLORS = [["#35127F", "#5B2BC4", "#C9A7FF"], ["#0A3E73", "#1569B8", "#8CD3FF"], ["#7A1745", "#B52C6C", "#FFC2DA"], ["#0A4C34", "#137A55", "#A5E9C6"], ["#123C49", "#1C6476", "#8FD3DF"], ["#6B3A00", "#A85E10", "#FFD28A"]] as const;
/** Cada célula mantém sempre a mesma capa quando não tem foto. */
export const artOf = (cell: Pick<Cell, "id">) => ({ c: COLORS[(cell.id - 1) % COLORS.length] as readonly [string, string, string], k: [0, 2, 1][(cell.id - 1) % 3] });
export const leaderFace = (cell: Cell): Face => face({ nome: cell.lider_nome || cell.responsavel || "Liderança", foto_perfil: cell.lider_foto, titulo: cell.lider_titulo, papel: cell.lider_papel, usuario_id: cell.lider_usuario_id });
export const memberFace = (member: Member): Face => face({ nome: member.name, foto_perfil: member.fotoPerfil, titulo: member.titulo, papel: member.papelComunidade, usuario_id: member.userId ?? null });
export const memberRole = (member: Member) => member.role === "LEADER" ? "Lidera a célula" : member.role === "VICE_LEADER" ? "Vice-líder" : member.kind === "EXTERNAL" ? `De fora da comunidade${member.note ? ` · ${member.note}` : ""}` : "Participante";
export const requestFace = (item: JoinRequest): Face => face({ nome: item.nome, foto_perfil: item.foto_perfil, titulo: item.titulo, papel: item.papel, usuario_id: item.usuario_id ?? null });

/** Encontros guardam o fuso quando são novos; os antigos já estão na hora local. */
export const meetingDate = (value: string) => new Date(value);
export const dayKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
export const longDay = (key: string) => cap(moment(key).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }));

/** "hoje", "amanhã", "em 3 dias": o próximo encontro marcado ou o próximo dia da semana. */
export function nextText(cell: Cell, now: number) {
  if (!now) return "";
  const today = new Date(now), meeting = cell.agenda.map((item) => meetingDate(item.inicia_em)).filter((date) => date.getTime() >= now).sort((a, b) => a.getTime() - b.getTime())[0];
  let days = meeting ? daysBetween(today, meeting) : -1;
  if (days < 0) for (let step = 0; step < 7; step += 1) if (cell.dias_reuniao.includes(DAYS[(today.getDay() + step) % 7][0])) { days = step; break; }
  return days < 0 ? "" : days === 0 ? "hoje" : days === 1 ? "amanhã" : `em ${days} dias`;
}
/** Dia que o relatório deve contar: o último encontro ainda sem relatório. */
export function reportDay(cell: Cell, now: number) {
  const done = (key: string) => cell.relatorios.some((report) => report.data_reuniao === key);
  const meeting = cell.agenda.map((item) => meetingDate(item.inicia_em)).filter((date) => date.getTime() <= now && date.getTime() >= now - 7 * 86400000).map(dayKey).filter((key) => !done(key)).pop();
  if (meeting) return meeting;
  for (let step = 0; step < 14; step += 1) {
    const date = new Date(now - step * 86400000), key = dayKey(date);
    if (cell.dias_reuniao.includes(DAYS[date.getDay()][0]) && !done(key)) return key;
  }
  return dayKey(new Date(now));
}

/** Presença por semana, da mais antiga para a atual; semana sem encontro vale zero. */
export function weekly(cell: Cell, now: number, weeks = 6) {
  const bars = Array<number>(weeks).fill(0);
  if (!now) return bars;
  for (const report of cell.relatorios) {
    const past = daysBetween(moment(report.data_reuniao), new Date(now)), week = Math.floor(past / 7);
    if (past >= 0 && week < weeks && report.aconteceu) bars[weeks - 1 - week] = Math.max(bars[weeks - 1 - week], Number(report.presentes) || 0);
  }
  return bars;
}

export type HealthId = "MULTIPLICAR" | "SAUDAVEL" | "ATENCAO" | "SEM_RELATORIO";
export const HEALTH: Record<HealthId, readonly [string, string, AppIconName]> = {
  MULTIPLICAR: ["v", "Pronta para multiplicar", "sprout"], SAUDAVEL: ["ok", "Saudável", "check"], ATENCAO: ["warn", "Precisa de atenção", "alert"], SEM_RELATORIO: ["bad", "Sem relatório", "note"],
};
export const REPORT_GRACE_DAYS = 21;
/**
 * Saúde da célula, pelos oito últimos relatórios: quem parou de reportar há mais
 * de três semanas, quem está encolhendo (as duas últimas abaixo de 70% das quatro
 * anteriores) e quem já tem gente para multiplicar (média de 15 em seis encontros).
 */
export function health(cell: Pick<Cell, "relatorios" | "ultimo_relatorio_em">, now: number): HealthId | null {
  if (!now) return null;
  const last = cell.ultimo_relatorio_em ? moment(cell.ultimo_relatorio_em).getTime() : Number.NaN;
  if (Number.isNaN(last) || Math.floor((now - last) / 86400000) > REPORT_GRACE_DAYS) return "SEM_RELATORIO";
  const recent = cell.relatorios.slice(0, 8), weeks = [...recent].reverse().map((item) => (item.aconteceu ? Number(item.presentes) || 0 : 0));
  const mean = (values: number[]) => { const filled = values.filter((value) => value > 0); return filled.length ? filled.reduce((sum, value) => sum + value, 0) / filled.length : 0; };
  const before = mean(weeks.slice(-6, -2));
  if (before > 0 && mean(weeks.slice(-2)) < before * 0.7) return "ATENCAO";
  return Math.round(mean(weeks)) >= 15 && recent.filter((item) => item.aconteceu).length >= 6 ? "MULTIPLICAR" : "SAUDAVEL";
}

/** Situação de quem está olhando, em relação à célula. */
export const standing = (cell: Cell): "mine" | "waiting" | "open" => cell.minha_participacao ? "mine" : cell.solicitacao_status === "PENDENTE" ? "waiting" : "open";
export const matches = (cell: Cell, term: string) => !term.trim() || plain([cell.nome, cell.descricao_publica, cell.rede, cell.endereco_publico, cell.lider_nome, cell.responsavel, ...cell.temas].filter(Boolean).join(" ")).includes(plain(term.trim()));
export function whatsapp(phone: string | null | undefined) {
  let digits = (phone || "").replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  return digits.length >= 10 && digits.length <= 15 ? `https://wa.me/${digits}` : null;
}
/** Texto do lembrete separado dos endereços seguros que ele traz. */
export function materials(text: string) {
  const links: { url: string; host: string }[] = [];
  const rest = text.replace(/https:\/\/[^\s<>"']+/gi, (part) => {
    if (!URL.canParse(part)) return part;
    const url = new URL(part);
    if (url.username || url.password) return part;
    links.push({ url: url.href, host: url.hostname.replace(/^www\./, "") });
    return "";
  }).replace(/[ \t]{2,}/g, " ").trim();
  return { rest, links };
}
