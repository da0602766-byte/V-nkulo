import type { AppIconName } from "../../components/AppIcon";
import { firstName, type RequestType } from "../../lib/request-look";
import { face, type Face } from "../face";

export type RequestStatus = "ABERTA" | "EM_ANALISE" | "CONCLUIDA";
export type CommunityRequest = {
  id: number; tipo: RequestType; titulo: string; descricao: string;
  visibilidade: "PASTORAL" | "GESTORES" | "PRIVADA"; status: RequestStatus;
  criado_em: string; atualizado_em: string; solicitante_id: number; externo?: number; solicitante_nome: string; solicitante_foto: string;
  solicitante_papel: string; solicitante_titulo: string; solicitante_telefone?: string; publico_resumo: string; is_mine: number;
  repositorio_item_id: number | null; operacional_status: string | null;
  prioridade: "NORMAL" | "URGENTE"; responsavel_nome: string; responsavel_foto: string; responsavel_titulo: string; responsavel_usuario_id: number | null;
  proximo_retorno_em: string | null; visita_agendada_em: string | null; finalizado_em: string | null; retorno_atrasado?: number;
  mensagem_atendimento: string; ultima_atualizacao: string; resultado: string;
  testemunho?: string; testemunho_compartilhavel?: number; testemunho_publicado_em?: string | null;
  preferencia_contato: string; disponibilidade: string; data_preferencial: string | null; contato_autorizado: number; eventos?: CareEvent[];
};
export type CareEvent = { id: number; tipo: string; mensagem: string; visivel_membro: number; criado_em: string; autor_nome: string };
export type RepositoryItem = {
  id: number; solicitacao_id: number; repositorio_id: number; tipo: "ORACAO" | "VISITA";
  item_status: string; titulo: string; descricao: string;
  solicitante_id: number; externo?: number; solicitante_nome: string; solicitante_foto: string; solicitante_papel: string; solicitante_titulo: string;
  solicitante_telefone: string; criado_em: string; atualizado_em: string;
  responsavel_usuario_id: number | null; responsavel_nome: string; responsavel_funcao: string; responsavel_foto: string;
  proximo_retorno_em: string | null; visita_agendada_em: string | null;
  prioridade: "NORMAL" | "URGENTE"; resultado: string; retorno_atrasado: number;
  mensagem_atendimento: string; testemunho: string; testemunho_compartilhavel: number;
  testemunho_publicado_em: string | null; finalizado_em: string | null;
  preferencia_contato: string; disponibilidade: string; data_preferencial: string | null; contato_autorizado: number;
  eventos: CareEvent[];
};
export type Repository = {
  id: number; tipo: "ORACAO" | "VISITA"; nome: string; status: "SUGERIDO" | "ATIVO";
  ministerio_id: number | null; ministerio_nome: string; items: RepositoryItem[];
};
export type Pastor = { id: number; nome: string; foto: string; papel: string; titulo: string; whatsappUrl: string };
/** geral: atende pedidos gerais. pastoral: lê aconselhamento e o que é só dos pastores. */
export type Assignee = { id: number; nome: string; funcao: string; papel: string; foto: string; geral: number; pastoral: number };
export type Audience = {
  usuarios: Array<{ id: number; nome: string; papel: string }>;
  ministerios: Array<{ id: number; nome: string }>;
  papeis: string[]; allowAllMembers: boolean;
};

/** Um pedido na fila de quem cuida, venha de oração, visita ou dos demais assuntos. */
export type Row = {
  key: string; requestId: number; itemId: number | null; category: RequestType; pastoral: boolean; mine: boolean;
  title: string; text: string; person: Face; date: string; status: string; urgent: boolean; overdue: boolean; final: boolean;
  /** Pedido de quem não tem conta: a resposta vai pelo telefone. */ outside: boolean;
  owner: Face | null; next: string | null; visit: string | null; phone: string; phoneAllowed: boolean;
  contact: string; availability: string; preferred: string | null; audience: string;
  testimony: string; shareable: boolean; published: boolean; events: CareEvent[];
};
type Shared = Pick<RepositoryItem, "titulo" | "descricao" | "criado_em" | "prioridade" | "responsavel_usuario_id" | "responsavel_nome" | "responsavel_foto" | "proximo_retorno_em" | "visita_agendada_em" | "preferencia_contato" | "disponibilidade" | "data_preferencial" | "contato_autorizado" | "solicitante_id" | "externo" | "solicitante_nome" | "solicitante_foto" | "solicitante_papel" | "solicitante_titulo">;
const common = (item: Shared, ownerTitle: string) => ({
  outside: item.externo === 1, title: item.titulo, text: item.descricao, date: item.criado_em, urgent: item.prioridade === "URGENTE",
  person: face({ nome: item.solicitante_nome, foto: item.solicitante_foto, papel: item.solicitante_papel, titulo: item.solicitante_titulo, id: item.solicitante_id }),
  owner: item.responsavel_usuario_id ? face({ nome: item.responsavel_nome, foto: item.responsavel_foto, titulo: ownerTitle, papel: ownerTitle, id: item.responsavel_usuario_id }) : null,
  next: item.proximo_retorno_em, visit: item.visita_agendada_em, phoneAllowed: Boolean(item.contato_autorizado),
  contact: item.preferencia_contato, availability: item.disponibilidade, preferred: item.data_preferencial,
});
export const careRow = (item: RepositoryItem, category: RequestType, actor: number): Row => ({
  ...common(item, item.responsavel_funcao), key: `repository-${item.id}`, requestId: item.solicitacao_id, itemId: item.id, category, pastoral: false, mine: item.solicitante_id === actor,
  status: item.item_status, overdue: Boolean(item.retorno_atrasado), final: Boolean(item.finalizado_em), phone: item.contato_autorizado ? item.solicitante_telefone : "", audience: "",
  testimony: item.testemunho || "", shareable: item.testemunho_compartilhavel === 1, published: Boolean(item.testemunho_publicado_em), events: item.eventos || [],
});
export const generalRow = (item: CommunityRequest): Row => ({
  ...common(item, item.responsavel_titulo), key: `general-${item.id}`, requestId: item.id, itemId: item.repositorio_item_id, category: item.tipo, pastoral: item.tipo === "ACONSELHAMENTO" || item.visibilidade === "PASTORAL", mine: Boolean(item.is_mine),
  status: item.status === "CONCLUIDA" ? "FINALIZADO" : item.operacional_status || item.status, overdue: Boolean(item.retorno_atrasado), final: item.status === "CONCLUIDA", phone: item.solicitante_telefone || "", audience: item.publico_resumo || "",
  testimony: item.testemunho || "", shareable: item.testemunho_compartilhavel === 1, published: Boolean(item.testemunho_publicado_em), events: item.eventos || [],
});
/** Endereço de um atendimento para o servidor: a ficha ou, sem ela, o pedido. */
export const target = (row: Pick<Row, "itemId" | "requestId">) => (row.itemId ? { itemId: row.itemId } : { solicitacaoId: row.requestId });
export const byUrgency = (a: Row, b: Row) => {
  if (a.final !== b.final) return a.final ? 1 : -1;
  if (a.urgent !== b.urgent) return a.urgent ? -1 : 1;
  return new Date(b.date).getTime() - new Date(a.date).getTime();
};

const NAMES: Record<string, string> = {
  ABERTA: "Aberto", ABERTO: "Aberto", EM_ANALISE: "Em análise", EM_ORACAO: "Em oração", EM_ACOMPANHAMENTO: "Em acompanhamento", AGUARDANDO_CONTATO: "Aguardando contato",
  AGUARDANDO_RETORNO: "Aguardando retorno", EM_PROCESSO: "Visita sendo organizada", VISITA_AGENDADA: "Visita marcada", VISITA_REALIZADA: "Visita realizada",
  CONCLUIDA: "Concluído", FINALIZADO: "Concluído", ORACAO_ATENDIDA: "Oração atendida", VISITA_CONCLUIDA: "Visita concluída", NOVA_VISITA: "Pede nova visita",
};
export const statusName = (status: string, owned = false) => (owned && (status === "ABERTO" || status === "ABERTA") ? "Em acompanhamento" : NAMES[status] || status);
const SHARED = ["ABERTO", "EM_ACOMPANHAMENTO", "AGUARDANDO_CONTATO", "AGUARDANDO_RETORNO", "FINALIZADO"];
export const statusesOf = (type: RequestType) => type === "ORACAO" ? ["ABERTO", "EM_ORACAO", "EM_ACOMPANHAMENTO", "AGUARDANDO_RETORNO", "FINALIZADO", "ORACAO_ATENDIDA"]
  : type === "VISITA" ? ["ABERTO", "AGUARDANDO_CONTATO", "EM_PROCESSO", "VISITA_AGENDADA", "AGUARDANDO_RETORNO", "VISITA_REALIZADA", "VISITA_CONCLUIDA", "NOVA_VISITA"] : SHARED;
export const ALL_STATUSES = ["ABERTO", "EM_ORACAO", "EM_ACOMPANHAMENTO", "AGUARDANDO_CONTATO", "AGUARDANDO_RETORNO", "EM_PROCESSO", "VISITA_AGENDADA", "VISITA_REALIZADA", "FINALIZADO", "ORACAO_ATENDIDA", "VISITA_CONCLUIDA", "NOVA_VISITA"];
export const finishStatus = (type: RequestType) => (type === "VISITA" ? "VISITA_CONCLUIDA" : "FINALIZADO");

/** Quem pode ficar com este pedido, pela mesma regra que o servidor confere. */
export const canCare = (row: Row, people: Assignee[]) => people.filter((person) => (row.category === "ORACAO" || row.category === "VISITA" || person.geral) && (!row.pastoral || person.pastoral));

export const EVENT_NAMES: Record<string, [string, AppIconName]> = {
  PEDIDO_RECEBIDO: ["Pedido recebido", "eye"], PEDIDO_ENCAMINHADO: ["Pedido encaminhado", "eye"], RESPONSAVEL_ATRIBUIDO: ["Alguém assumiu", "eye"], RESPONSAVEL_TRANSFERIDO: ["Atendimento transferido", "eye"],
  PARTICIPANTE_ADICIONADO: ["Participante adicionado", "lock"], STATUS_ATUALIZADO: ["Situação atualizada", "eye"], NOTA_INTERNA: ["Nota interna", "lock"], ATUALIZACAO_MEMBRO: ["Enviado ao membro", "eye"],
  TENTATIVA_CONTATO: ["Tentativa de contato", "lock"], REGISTRO_VISITA: ["Visita registrada", "lock"], ORACAO_ATENDIDA: ["Oração atendida", "eye"],
};
export const CONTACT_NAMES: Record<string, string> = { SISTEMA: "Prefere resposta pelo Vínkulo", WHATSAPP: "Prefere WhatsApp", TELEFONE: "Prefere ligação" };
export const told = (row: Pick<Row, "outside" | "person">) => row.outside ? `Avise ${firstName(row.person.nome)} pelo telefone` : `${firstName(row.person.nome)} foi avisado(a)`;

/** Valor de um campo de data e hora local, a partir do que o servidor guarda. */
export const localValue = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
