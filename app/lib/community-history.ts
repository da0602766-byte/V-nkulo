import type { getD1 } from "../../db";
import { HIERARCHY_LEVELS } from "./community-hierarchy.mjs";
import { COMMUNITY_PALETTES } from "./community-theme";
import { inviteLevelName } from "./invite-level";
import { findSystemOwnerAccount } from "./local-auth";
import { formatOfficialTitle } from "./official-badge";

type Meta = Record<string, unknown>;
type Say = (who: string, other: string, meta: Meta) => string;
const count = (value: unknown) => value && typeof value === "object" ? Object.keys(value).length : 0;
const quoted = (value: unknown) => String(value || "").trim().slice(0, 80);
const level = (value: unknown) => HIERARCHY_LEVELS[Number(value)]?.label.toLowerCase() || "membro";

/**
 * Só decisões de gestão entram no histórico. Pedidos, conversas, visitantes e
 * acompanhamentos têm registro próprio e nunca aparecem aqui.
 */
const EVENTS: Record<string, Say> = {
  SOLICITACAO_ENTRADA_V45_APROVADA: (who, other) => `${who} aprovou ${other || "uma entrada"}`,
  SOLICITACAO_ENTRADA_V45_RECUSADA: (who) => `${who} recusou uma entrada`,
  CONVITE_MEMBRO_CRIADO: (who, _, meta) => `${who} criou um convite de ${meta.papel === "ADMIN_COMUNIDADE" ? "administrador" : meta.papel === "LIDER" ? "líder" : inviteLevelName(Number(meta.nivel) || 0).toLowerCase()}`,
  CONVITE_MEMBRO_ACEITO: (who) => `${who} entrou por convite`,
  CONVITE_REVOGADO: (who) => `${who} revogou um convite`,
  LINK_CADASTRO_MEMBROS_CRIADO: (who) => `${who} abriu um link de cadastro`,
  LINK_CADASTRO_MEMBROS_ATUALIZADO: (who) => `${who} ajustou um link de cadastro`,
  LINK_CADASTRO_MEMBROS_CANCELADO: (who) => `${who} fechou um link de cadastro`,
  LINK_CADASTRO_MEMBROS_EXCLUIDO: (who) => `${who} excluiu um link de cadastro`,
  HIERARQUIA_ATUALIZADA: (who, _, meta) => { const total = count(meta.alterados); return `${who} mudou ${total > 1 ? `${total} permissões` : total ? "uma permissão" : "as permissões"} da hierarquia`; },
  HIERARQUIA_PERMISSOES_INDIVIDUAIS_RETIRADAS: (who, _, meta) => `${who} trocou permissões antigas de ${Number(meta.total) || 0} ${Number(meta.total) === 1 ? "pessoa" : "pessoas"} pela hierarquia`,
  OFICIAL_COMUNIDADE_ATUALIZADO: (who, other, meta) => {
    const person = other || "uma pessoa";
    if (meta.nivelNovo !== undefined && meta.nivelNovo !== meta.nivelAnterior) return `${who} mudou ${person} de ${level(meta.nivelAnterior)} para ${level(meta.nivelNovo)}`;
    if (meta.papelNovo === "ADMIN_COMUNIDADE" && meta.papelAnterior !== "ADMIN_COMUNIDADE") return `${who} tornou ${person} administrador`;
    if (meta.papelAnterior === "ADMIN_COMUNIDADE" && meta.papelNovo !== "ADMIN_COMUNIDADE") return `${who} retirou a administração de ${person}`;
    const title = formatOfficialTitle(String(meta.titulo || ""));
    return `${who} ajustou a função de ${person}${title ? `: ${title}` : ""}`;
  },
  PROPRIETARIO_REMOVEU_MEMBRO_DA_COMUNIDADE: (who, other) => `${who} removeu ${other || "uma pessoa"} da comunidade`,
  PASTOR_REMOVEU_MEMBRO_DA_COMUNIDADE: (who, other) => `${who} removeu ${other || "uma pessoa"} da comunidade`,
  ACESSO_PAINEL_PASTORAL_ATUALIZADO: (_, other, meta) => `${other || "Uma pessoa"} ${meta.enabled ? "recebeu" : "perdeu"} acesso aos indicadores pastorais`,
  TEMA_DA_COMUNIDADE_ATUALIZADO: (who, _, meta) => { const name = COMMUNITY_PALETTES.find((item) => item.id === meta.paleta)?.name; return name ? `${who} alterou a paleta para ${name}` : `${who} mudou a aparência`; },
  DESTAQUE_LATERAL_ATUALIZADO: (who) => `${who} atualizou mensagens e imagens`,
  PERFIL_DA_COMUNIDADE_ATUALIZADO: (who) => `${who} atualizou a apresentação da comunidade`,
  HISTORIA_PUBLICA_ATUALIZADA: (who, _, meta) => `${who} ${meta.published ? "publicou" : "guardou"} a história da comunidade`,
  PAGINA_PUBLICA_ATUALIZADA: (who) => `${who} mudou o que a página pública mostra`,
  ESTACIONAMENTO_MODULO_ATIVADO: (who) => `${who} ligou o Estacionamento`,
  ESTACIONAMENTO_MODULO_DESATIVADO: (who) => `${who} pausou o Estacionamento`,
  MINISTERIO_V45_CRIADO: (who) => `${who} criou um ministério`,
  MINISTERIO_V472_EXCLUIDO: (who, _, meta) => `${who} excluiu o ministério ${quoted(meta.nome)}`.trim(),
  CELULA_V45_CRIADA: (who) => `${who} criou uma célula`,
  CELULA_ARQUIVADA: (who) => `${who} arquivou uma célula`,
  EVENTO_EXCLUIDO_DEFINITIVAMENTE: (who, _, meta) => `${who} excluiu o evento ${quoted(meta.titulo)}`.trim(),
  ASSINATURA_ALTERADA: () => "O Vínkulo atualizou a assinatura",
  MUDANCA_PLANO_SOLICITADA: (who, _, meta) => `${who} pediu mudança para o plano ${quoted(meta.plano)}`,
  MUDANCA_PLANO_CANCELADA: (who) => `${who} cancelou o pedido de mudança de plano`,
  PROJETO_PASSAGEM_SOLICITADA: (who, other) => `${who} pediu para passar o projeto para ${other || "outra pessoa"}`,
  PROJETO_PASSAGEM_CANCELADA: (who) => `${who} cancelou a passagem do projeto`,
  PROJETO_PASSAGEM_RECUSADA: (who) => `${who} não aceitou o projeto`,
  PROJETO_PASSAGEM_ACEITA: (who) => `${who} passou a responder pelo projeto`,
  CONTINUIDADE_SOLICITADA: (who, _, meta) => `${who} pediu para ${meta.type === "CANCELAMENTO" ? "encerrar" : meta.type === "REATIVACAO" ? "reativar" : "pausar"} a comunidade`,
  CONTINUIDADE_CANCELADA: (who) => `${who} cancelou a solicitação de continuidade`,
  CONTINUIDADE_ANALISE_INICIADA: () => "O Vínkulo começou a analisar a solicitação de continuidade",
  CONTINUIDADE_SOLICITACAO_RECUSADA: () => "O Vínkulo recusou a solicitação de continuidade",
};
const NAMES = Object.keys(EVENTS);

export async function loadCommunityHistory(db: ReturnType<typeof getD1>, communityId: number, options: { before?: number; limit?: number } = {}) {
  const limit = Math.min(Math.max(options.limit || 30, 1), 60);
  const [rows, support] = await Promise.all([
    db.prepare(
      `SELECT a.id, a.usuario_id, a.evento, a.metadados, a.criado_em, u.nome AS autor
       FROM auditoria_piloto a LEFT JOIN usuarios u ON u.id = a.usuario_id
       WHERE a.comunidade_id = ? AND a.resultado = 'SUCESSO' AND a.evento IN (${NAMES.map(() => "?").join(",")})
         AND (? = 0 OR a.id < ?)
       ORDER BY a.id DESC LIMIT ?`,
    ).bind(communityId, ...NAMES, options.before || 0, options.before || 0, limit + 1)
      .all<{ id: number; usuario_id: number | null; evento: string; metadados: string; criado_em: string; autor: string | null }>(),
    findSystemOwnerAccount(db),
  ]);
  const entries = rows.results.slice(0, limit).map((row) => {
    let meta: Meta = {};
    try { const value = JSON.parse(row.metadados) as unknown; if (value && typeof value === "object" && !Array.isArray(value)) meta = value as Meta; } catch { /* registro antigo */ }
    return { ...row, meta, target: Number(meta.usuarioId ?? meta.pastorUsuarioId ?? meta.paraUsuarioId) || 0 };
  });
  const targets = [...new Set(entries.map((entry) => entry.target).filter(Boolean))];
  // Só dá nome a quem participa da comunidade; quem não entrou fica de fora.
  const people = targets.length ? await db.prepare(
    `SELECT u.id, u.nome FROM usuarios u JOIN usuario_comunidades uc ON uc.usuario_id = u.id AND uc.comunidade_id = ?
     WHERE u.id IN (${targets.map(() => "?").join(",")})`,
  ).bind(communityId, ...targets).all<{ id: number; nome: string }>() : { results: [] };
  const names = new Map(people.results.map((person) => [Number(person.id), person.nome]));
  return {
    itens: entries.map((entry) => ({
      id: Number(entry.id), em: entry.criado_em,
      texto: EVENTS[entry.evento](Number(entry.usuario_id) === Number(support?.id) ? "O Vínkulo" : entry.autor || "Alguém", names.get(entry.target) || "", entry.meta),
    })),
    proximo: rows.results.length > limit ? Number(rows.results[limit - 1].id) : null,
  };
}
