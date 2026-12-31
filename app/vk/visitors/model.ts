import { visitorBirthdayInYear } from "../../lib/visitor-birthday";
import type { VisitorCustomField } from "../../lib/visitor-spreadsheet";
import { today, whatsapp, type Categoria, type Named, type Pessoa, type Raw, type Status } from "./data";

export type Contact = { id: number; tipo: string; resultado: string; descricao: string; proximo_contato: string; criado_em: string; responsavel_email: string };
export type Change = "arquivar" | "excluir" | "reativar" | "concluir";
export type Can = { create: boolean; edit: boolean; archive: boolean; remove: boolean; contact: boolean; history: boolean; categories: boolean; notes: boolean };
/** A lista da comunidade e a lista pessoal falam a mesma língua com as telas. */
export type Store = {
  kind: "shared" | "personal"; name: string; can: Can; ready: boolean; error: string; reload: () => Promise<void>;
  people: Pessoa[]; categories: Categoria[]; cells: Named[]; responsibles: Named[]; ministries: Named[]; fields: VisitorCustomField[];
  save: (person: Pessoa | null, body: Record<string, unknown>) => Promise<string>;
  contact: (person: Pessoa, body: Record<string, unknown>) => Promise<void>;
  /** Devolve como desfazer, quando dá para voltar atrás. */
  change: (people: Pessoa[], action: Change) => Promise<(() => void) | null>;
  history: (person: Pessoa, cursor?: number) => Promise<{ list: Contact[]; next: number | null }>;
  exportFile: (format: "xlsx" | "csv", ids?: string[]) => Promise<number>;
  removeNote: string;
};

export const STATUS: Status[] = ["Novo", "Em contato", "Em acompanhamento", "Integrado"];
export const STATUS_KEY: Record<Status, string> = { Novo: "NOVO", "Em contato": "EM_CONTATO", "Em acompanhamento": "EM_ACOMPANHAMENTO", Integrado: "INTEGRADO" };
export const STATUS_TONE: Record<Status, string> = { Novo: "v", "Em contato": "warn", "Em acompanhamento": "", Integrado: "ok" };
export const CHANNELS = [["WHATSAPP", "WhatsApp", "chat"], ["TELEFONE", "Telefone", "phone"], ["PRESENCIAL", "Presencial", "people"], ["VISITA", "Visita", "walk"], ["EMAIL", "E-mail", "send"], ["OUTRO", "Outro", "more"]] as const;
export const channelName = (type: string) => CHANNELS.find((item) => item[0] === type)?.[1] || type;
export const TRI = [["SIM", "Sim"], ["NAO", "Não"], ["NAO_INFORMADO", "Não sei"]] as const;

export const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
export const days = (from: string, to: string) => Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / 86400000);
/** Data simples: "3 de janeiro", com o ano só quando não é o atual. */
export const dateText = (value?: string) => { const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || ""); if (!match) return ""; return new Date(Date.UTC(+match[1], +match[2] - 1, +match[3])).toLocaleDateString("pt-BR", { timeZone: "UTC", day: "numeric", month: "long", ...(match[1] === today().slice(0, 4) ? {} : { year: "numeric" }) }); };
export const addDays = (count: number, from = today()) => new Date(Date.parse(`${from}T00:00:00Z`) + count * 86400000).toISOString().slice(0, 10);
export const whenText = (value: string, date = today()) => { const far = days(date, value); return far === 0 ? "hoje" : far === 1 ? "amanhã" : far === -1 ? "ontem" : far < 0 ? `há ${-far} dias` : far < 7 ? `em ${far} dias` : dateText(value); };
/** O dia de um contato, que o servidor guarda em UTC. */
export const localDay = (value: string) => { const time = new Date(/(Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : `${value.replace(" ", "T")}Z`); return Number.isNaN(time.getTime()) ? value.slice(0, 10) : new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(time); };
export const people = (count: number) => `${count} ${count === 1 ? "pessoa" : "pessoas"}`;
export const waLink = (phone?: string, text = "") => { const number = whatsapp(phone); return number.length >= 12 ? `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ""}` : ""; };

export const caretaker = (person: Pessoa, categories: Categoria[]) => person.responsavel || categories.find((item) => item.nome === person.categoria)?.responsavel || "";
export const lateReturn = (person: Pessoa, date = today()) => [person.prazo, person.retorno].some((value) => Boolean(value) && value!.slice(0, 10) <= date);
export const quiet = (person: Pessoa, date = today()) => days(person.ultimo ? localDay(person.ultimo) : person.entrada, date) >= 15;
export const newThisWeek = (person: Pessoa, date = today()) => { const far = days(person.entrada, date); return far >= 0 && far <= 7; };

export type Cut = "ativos" | Status | "semana" | "pendencias" | "primeiro" | "sem15" | "arquivados" | "semCelula" | "discipulado" | "semMinisterio" | "certificado" | "apoio";
export const CUTS: { id: Cut; t: string }[] = [
  { id: "ativos", t: "Todos" }, { id: "Novo", t: "Novos" }, { id: "Em contato", t: "Em contato" }, { id: "Em acompanhamento", t: "Em acompanhamento" }, { id: "Integrado", t: "Integrados" },
  { id: "pendencias", t: "Retorno pendente" }, { id: "primeiro", t: "Sem 1º contato" }, { id: "sem15", t: "Sem contato há 15 dias" }, { id: "semCelula", t: "Sem célula" }, { id: "discipulado", t: "Discipulado a confirmar" },
  { id: "semMinisterio", t: "Sem ministério" }, { id: "certificado", t: "Certificado de batismo" }, { id: "apoio", t: "Apoio social" }, { id: "arquivados", t: "Arquivados" },
];
export function inCut(person: Pessoa, cut: Cut, date = today()) {
  if (cut === "arquivados") return person.arquivado;
  if (person.arquivado) return false;
  switch (cut) {
    case "ativos": return true;
    case "semana": return newThisWeek(person, date);
    case "pendencias": return lateReturn(person, date);
    case "primeiro": return !person.ultimo;
    case "sem15": return quiet(person, date);
    case "semCelula": return !person.celula;
    case "discipulado": return person.discipulado !== "Sim";
    case "semMinisterio": return !person.ministerio;
    case "certificado": return person.batizado === "Sim" && person.certificado !== "Sim";
    case "apoio": return person.apoio === "Sim";
    default: return person.status === cut;
  }
}
export type Order = "az" | "za" | "recente" | "acao" | "chegada";
export const ORDERS: [Order, string][] = [["az", "Nome, de A a Z"], ["za", "Nome, de Z a A"], ["chegada", "Quem chegou por último"], ["recente", "Contato mais recente"], ["acao", "Próxima ação mais perto"]];
export type Filters = { tipo: string; celula: string; responsavel: string; ministerio: string; apoio: string; discipulado: string; contato: string; entrada: string };
export const NO_FILTERS: Filters = { tipo: "", celula: "", responsavel: "", ministerio: "", apoio: "", discipulado: "", contato: "", entrada: "" };
const picked = (wanted: string, value?: string) => !wanted || (wanted === "__sem" ? !value : value === wanted);
export function select(list: Pessoa[], categories: Categoria[], { term, cut, category, filters, order }: { term: string; cut: Cut; category: string; filters: Filters; order: Order }, date = today()) {
  const query = plain(term.trim()), digits = term.replace(/\D/g, "");
  return list.filter((person) => {
    if (!inCut(person, cut, date) || !picked(category, person.categoria)) return false;
    if (query && ![person.nome, person.telefone, person.email, person.responsavel, person.recebeu].some((value) => value && plain(value).includes(query)) && !(digits.length > 3 && (person.telefone || "").replace(/\D/g, "").includes(digits))) return false;
    if ((filters.tipo && person.tipo !== filters.tipo) || !picked(filters.celula, person.celula) || !picked(filters.responsavel, caretaker(person, categories)) || !picked(filters.ministerio, person.ministerio)) return false;
    if ((filters.apoio && person.apoio !== filters.apoio) || (filters.discipulado && person.discipulado !== filters.discipulado)) return false;
    const last = person.ultimo && days(localDay(person.ultimo), date);
    if ((filters.contato === "nunca" && person.ultimo) || (filters.contato === "7d" && (last === undefined || last === "" || Number(last) > 7)) || (filters.contato === "15d" && (last === undefined || last === "" || Number(last) <= 15))) return false;
    return !filters.entrada || days(person.entrada, date) <= Number.parseInt(filters.entrada, 10);
  }).sort((a, b) => order === "az" ? a.nome.localeCompare(b.nome, "pt-BR") : order === "za" ? b.nome.localeCompare(a.nome, "pt-BR") : order === "chegada" ? b.entrada.localeCompare(a.entrada) : order === "recente" ? (b.ultimo || "").localeCompare(a.ultimo || "") : (a.prazo || "9").localeCompare(b.prazo || "9"));
}
/** Uma linha que conta em que pé está o cuidado. */
export function lineOf(person: Pessoa, date = today()) {
  if (person.arquivado) return "Arquivada";
  const first = lateReturn(person, date) ? `Retorno ${whenText([person.prazo, person.retorno].filter(Boolean).sort()[0]!, date)}` : !person.ultimo ? `Chegou ${whenText(person.entrada, date)}` : `Contato ${whenText(localDay(person.ultimo), date)}`;
  return [first, person.categoria].filter(Boolean).join(" · ");
}
export const birthdaysIn = (list: Pessoa[], month: number, date = today()) => list.filter((person) => !person.arquivado && person.nascimento && Number(person.nascimento.slice(5, 7)) === month && visitorBirthdayInYear(person.nascimento, date)).sort((a, b) => a.nascimento!.slice(8).localeCompare(b.nascimento!.slice(8)));
export function birthdaysSoon(list: Pessoa[], date = today(), within = 7) {
  return list.flatMap((person) => {
    if (person.arquivado || !person.nascimento) return [];
    const now = visitorBirthdayInYear(person.nascimento, date);
    // Em dezembro, os primeiros dias de janeiro também contam.
    const next = now && now.days < 0 ? visitorBirthdayInYear(person.nascimento, `${Number(date.slice(0, 4)) + 1}-01-01`) : null;
    const far = !now ? -1 : now.days >= 0 ? now.days : next ? days(date, `${Number(date.slice(0, 4)) + 1}-01-01`) + next.days : -1;
    return far >= 0 && far <= within ? [{ person, far }] : [];
  }).sort((a, b) => a.far - b.far);
}
export const WISHES = [
  "Graça e paz, {nome}! Que alegria celebrar mais um ano da sua vida. Oramos para que o Senhor derrame ricas bênçãos e renove suas forças neste novo ciclo! Parabéns!",
  "Parabéns pelo seu aniversário, {nome}! Nossa comunidade louva a Deus pela sua vida e deseja um ano repleto de paz, saúde e realizações. Conte sempre conosco!",
  "Querido(a) {nome}, hoje celebramos com você! Que o novo ano seja cheio do favor e da presença do Senhor em tudo o que fizer. Feliz aniversário!",
];
export const wish = (text: string, name: string) => text.split("{nome}").join(name.trim().split(/\s+/)[0]);
export const rawText = (raw: Raw, column: string) => String(raw[column] ?? "");

/** Quem não responde pela lista da comunidade começa pela própria lista. Um
 * link que pede uma lista específica nunca abre a outra no lugar dela. */
export function chooseList(area: { shared: boolean; personal: boolean; manager: boolean }, list: string | null, section: string | null) {
  const wantsShared = list === "compartilhada" || section === "compartilhar", wantsMine = !wantsShared && list === "pessoal";
  const kind: "personal" | "shared" = !wantsShared && (wantsMine || (area.personal && (!area.manager || !area.shared))) ? "personal" : "shared";
  return { kind, denied: kind === "personal" ? !area.personal : !area.shared, wantsMine };
}

/** O que o acesso atual permite fazer com fichas já abertas. */
export const allows = (can: Can, action: Change) => (action === "excluir" ? can.remove : action === "concluir" ? can.edit : can.archive && (action === "arquivar" || can.edit));
