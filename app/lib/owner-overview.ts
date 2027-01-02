import type { getD1 } from "../../db";
import { isEmailConfigured } from "./email";
import { EXTERNAL_EMAIL } from "./external-account";
import { getOperationalDashboard } from "./operational-dashboard";
import type { Check, Expiring, MonthPoint, OwnerOverview, PlanUse, Warning, WeekPoint } from "./owner-overview-types";
import { getPlatformOptimizerStatus } from "./platform-optimizer";

type D1 = ReturnType<typeof getD1>;
const DAY = 86400000, number = (value: unknown) => Number(value) || 0;
const many = (total: number, one: string, more: string) => `${total} ${total === 1 ? one : more}`;
const stamp = (value: string) => Date.parse(/T/.test(value) ? value : `${value.replace(" ", "T")}Z`);
const real = (alias: string) => `${alias}.email<>'${EXTERNAL_EMAIL}'`;
/** Horário de Brasília: o mês e a semana viram à meia-noite daqui. */
const local = (column: string) => `datetime(${column},'-3 hours')`;
/** Tudo que conta como uso. Só a quantidade: o conteúdo continua dentro de cada igreja. */
const USES: [string, string, string][] = [
  ["Publicações", "publicacoes_piloto", "comunidade_id"], ["Escalas", "escalas_ministerio", "comunidade_id"],
  ["Eventos", "eventos_comunidade", "comunidade_id"], ["Pedidos", "solicitacoes_comunidade", "comunidade_id"], ["Visitantes", "visitantes", "comunidade_id"],
];

/** Valor do contrato por mês. Anual é dividido por 12; isenção e valor único não entram na conta mensal. */
export function monthlyCents(contract: string, basis: string) {
  try {
    const plan = JSON.parse(contract) as { valor_centavos?: number | null; periodicidade?: string };
    if (basis === "ISENCAO") return 0;
    return plan.periodicidade === "MENSAL" ? number(plan.valor_centavos) : plan.periodicidade === "ANUAL" ? Math.round(number(plan.valor_centavos) / 12) : 0;
  } catch { return 0; }
}
/** Doze meses seguidos, com zero onde não houve cadastro e o total acumulado. */
export function fillMonths(now: number, before: { pessoas: number; comunidades: number }, people: { mes: string; n: number }[], communities: { mes: string; n: number }[]): MonthPoint[] {
  const today = new Date(now - 3 * 3600000);
  let totalPessoas = before.pessoas, totalComunidades = before.comunidades;
  return Array.from({ length: 12 }, (_, index) => {
    const mes = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11 + index, 1)).toISOString().slice(0, 7);
    const pessoas = number(people.find((row) => row.mes === mes)?.n), comunidades = number(communities.find((row) => row.mes === mes)?.n);
    return { mes, pessoas, comunidades, totalPessoas: totalPessoas += pessoas, totalComunidades: totalComunidades += comunidades };
  });
}

export async function loadOwnerOverview(db: D1, now = Date.now()): Promise<OwnerOverview> {
  const monthStart = "datetime(date('now','-3 hours','start of month','-11 months'),'+3 hours')";
  const count = (table: string, where: string) => `(SELECT COUNT(*) FROM ${table} WHERE ${where})`;
  const fresh = (column = "criado_em") => `datetime(${column})>=datetime('now','-30 days')`, earlier = (column = "criado_em") => `datetime(${column})>=datetime('now','-60 days') AND datetime(${column})<datetime('now','-30 days')`;
  const [totals, peopleMonths, communityMonths, weeks, busy, subscriptions, pending, operation, optimizer, drives] = await Promise.all([
    db.prepare(`SELECT ${count("comunidades", "status='ATIVA'")} AS comunidades, ${count("comunidades", fresh())} AS comunidadesNovas, ${count("comunidades", earlier())} AS comunidadesAntes,
      ${count("comunidades", "status='SUSPENSA'")} AS suspensas, ${count("usuarios u", `u.ativo=1 AND ${real("u")}`)} AS pessoas, ${count("usuarios u", `${real("u")} AND ${fresh()}`)} AS pessoasNovas, ${count("usuarios u", `${real("u")} AND ${earlier()}`)} AS pessoasAntes,
      (SELECT COUNT(DISTINCT usuario_id) FROM sessoes WHERE datetime(criado_em)>=datetime('now','-7 days')) AS entraram,
      ${count("comunidades c", "c.status='ATIVA' AND NOT EXISTS(SELECT 1 FROM assinaturas_comunidade a WHERE a.comunidade_id=c.id AND a.status='ATIVA')")} AS semPlano,
      ${count("usuarios u", `${real("u")} AND datetime(criado_em)<${monthStart}`)} AS pessoasBase, ${count("comunidades", `datetime(criado_em)<${monthStart}`)} AS comunidadesBase,
      ${count("auditoria_piloto", "resultado IN ('ERRO','FALHA') AND datetime(criado_em)>=datetime('now','-1 day')")} AS erros,
      ${count("usuarios", "datetime(bloqueado_ate)>CURRENT_TIMESTAMP")} AS bloqueadas`).first<Record<string, number>>(),
    db.prepare(`SELECT substr(${local("criado_em")},1,7) AS mes, COUNT(*) AS n FROM usuarios u WHERE ${real("u")} AND datetime(criado_em)>=${monthStart} GROUP BY mes`).all<{ mes: string; n: number }>(),
    db.prepare(`SELECT substr(${local("criado_em")},1,7) AS mes, COUNT(*) AS n FROM comunidades WHERE datetime(criado_em)>=${monthStart} GROUP BY mes`).all<{ mes: string; n: number }>(),
    db.prepare(USES.map(([, table], index) => `SELECT ${index} AS uso, CAST((julianday('now')-julianday(criado_em))/7 AS INTEGER) AS semana, COUNT(*) AS n FROM ${table} WHERE datetime(criado_em)>=datetime('now','-84 days') GROUP BY semana`).join(" UNION ALL ")).all<{ uso: number; semana: number; n: number }>(),
    db.prepare(`SELECT c.id, c.nome, (SELECT COUNT(*) FROM usuario_comunidades m WHERE m.comunidade_id=c.id AND m.status='ATIVO') AS membros,
      ${USES.map(([, table, key]) => `(SELECT COUNT(*) FROM ${table} x WHERE x.${key}=c.id AND ${fresh("x.criado_em")})`).join("+")} AS n FROM comunidades c WHERE c.status='ATIVA' ORDER BY n DESC, c.nome LIMIT 6`).all<{ id: number; nome: string; membros: number; n: number }>(),
    db.prepare(`SELECT a.comunidade_id AS id, c.nome, a.plano_id AS planoId, p.nome AS plano, a.contrato, a.fundamento, a.termina_em FROM assinaturas_comunidade a JOIN comunidades c ON c.id=a.comunidade_id AND c.status='ATIVA'
      JOIN planos_plataforma p ON p.id=a.plano_id WHERE a.status='ATIVA'`).all<{ id: number; nome: string; planoId: string; plano: string; contrato: string; fundamento: string; termina_em: string | null }>(),
    db.prepare(`SELECT ${count("solicitacoes_criacao_comunidade", "status IN ('PENDENTE','EM_ANALISE')")} AS comunidades, (SELECT MIN(criado_em) FROM solicitacoes_criacao_comunidade WHERE status IN ('PENDENTE','EM_ANALISE')) AS maisAntiga,
      ${count("solicitacoes_log1", "status IN ('NOVA','EM_ANALISE','CONTRATADA') AND datetime(retencao_ate)>CURRENT_TIMESTAMP")} AS contratacoes, ${count("solicitacoes_log1", "status='CONTRATADA'")} AS aguardandoAtivar,
      ${count("configuracoes", "chave LIKE 'plan\\_change:%' ESCAPE '\\'")} AS planos, ${count("solicitacoes_ciclo_comunidade", "status IN ('CANCELAMENTO_SOLICITADO','EM_ANALISE','DESATIVADA_SOLICITADA','REATIVACAO_SOLICITADA')")} AS continuidade,
      ${count("feedback_plataforma", "status IN ('PENDENTE','EM_ANALISE') AND tipo<>'DENUNCIA'")} AS mensagens, ${count("feedback_plataforma", "status IN ('PENDENTE','EM_ANALISE') AND tipo='DENUNCIA'")} AS denuncias`).first<Record<string, number | string | null>>(),
    getOperationalDashboard(db, "24h", "all").catch(() => null), getPlatformOptimizerStatus(db).catch(() => null),
    db.prepare("SELECT COUNT(*) AS n FROM google_connections WHERE drive_enabled=1 AND revoked_at IS NULL").first<{ n: number }>().catch(() => null),
  ]);

  const numbers = totals || {}, planUse = new Map<string, PlanUse>(), expiring: Expiring[] = [];
  let receita = 0, vencidas = 0, assinaturas = 0;
  for (const row of subscriptions.results) {
    const ends = row.termina_em ? stamp(row.termina_em) : 0;
    if (ends && ends <= now) { vencidas += 1; continue; }
    const cents = monthlyCents(row.contrato, row.fundamento), plan = planUse.get(row.planoId) || { id: row.planoId, nome: row.plano, n: 0, centavos: 0 };
    planUse.set(row.planoId, { ...plan, n: plan.n + 1, centavos: plan.centavos + cents });
    receita += cents; assinaturas += 1;
    if (ends && ends - now <= 30 * DAY) expiring.push({ id: row.id, nome: row.nome, plano: row.plano, em: new Date(ends).toISOString(), dias: Math.max(0, Math.ceil((ends - now) / DAY)) });
  }
  expiring.sort((left, right) => left.dias - right.dias);
  const semanas: WeekPoint[] = Array.from({ length: 12 }, (_, index) => {
    const week = 11 - index, partes = USES.map(([nome], uso) => ({ nome, n: number(weeks.results.find((row) => number(row.uso) === uso && number(row.semana) === week)?.n) }));
    return { inicio: new Date(now - (week + 1) * 7 * DAY + DAY).toISOString(), total: partes.reduce((sum, part) => sum + part.n, 0), partes };
  });
  const pendentes = { comunidades: number(pending?.comunidades), contratacoes: number(pending?.contratacoes), planos: number(pending?.planos), continuidade: number(pending?.continuidade), mensagens: number(pending?.mensagens), denuncias: number(pending?.denuncias), total: 0 };
  pendentes.total = pendentes.comunidades + pendentes.contratacoes + pendentes.planos + pendentes.continuidade + pendentes.mensagens + pendentes.denuncias;

  const failed = operation?.counts.FALHA || 0, accepted = operation?.counts.ACEITO || 0, firebase = operation?.connectors.find((item) => item.id === "firebase");
  const saude: Check[] = [
    { id: "tarefas", nome: "Tarefas automáticas", sub: "entregas", ...(operation?.schedulerHealthy ? { estado: "ok" as const, texto: "Lembretes e avisos agendados estão rodando" } : { estado: "atencao" as const, texto: operation?.lastScheduledAt ? "O relógio do servidor não responde há mais de 12 minutos" : "O relógio do servidor ainda não deu sinal" }) },
    { id: "avisos", nome: "Notificações", sub: "entregas", ...(failed && failed >= accepted ? { estado: "atencao" as const, texto: `${many(failed, "envio falhou", "envios falharam")} em 24 horas` } : { estado: "ok" as const, texto: accepted ? `${many(accepted, "entregue", "entregues")} em 24 horas` : "Nenhum envio nas últimas 24 horas" }) },
    { id: "android", nome: "Notificações no Android", sub: "integracoes", ...(firebase?.status === "connected" ? { estado: "ok" as const, texto: "Firebase conectado" } : firebase?.status === "attention" ? { estado: "atencao" as const, texto: "Confira a chave do Firebase" } : { estado: "desligado" as const, texto: "Firebase não conectado" }) },
    { id: "limpeza", nome: "Limpeza automática", sub: "limpeza", ...(!optimizer || optimizer.config.lastErrorAt ? { estado: "atencao" as const, texto: "A última limpeza não terminou" } : optimizer.config.enabled ? { estado: "ok" as const, texto: "Remove sessões e convites vencidos" } : { estado: "desligado" as const, texto: "Desligada por você" }) },
    { id: "email", nome: "E-mail", sub: "email", ...(isEmailConfigured() ? { estado: "ok" as const, texto: "Confirmações são enviadas" } : { estado: "desligado" as const, texto: "Sem serviço de e-mail configurado" }) },
    { id: "drive", nome: "Google Drive", sub: "integracoes", ...(number(drives?.n) ? { estado: "ok" as const, texto: many(number(drives?.n), "conta conectada", "contas conectadas") } : { estado: "desligado" as const, texto: "Nenhuma igreja conectou o Drive" }) },
  ];

  const avisos: Warning[] = [], add = (when: unknown, warning: Warning) => { if (when) avisos.push(warning); };
  const oldest = pending?.maisAntiga ? Math.floor((now - stamp(String(pending.maisAntiga))) / DAY) : 0, soon = expiring.filter((item) => item.dias <= 7);
  add(pendentes.denuncias, { id: "denuncias", nivel: "alto", titulo: many(pendentes.denuncias, "denúncia para analisar", "denúncias para analisar"), texto: "Alguém apontou um conteúdo impróprio", ir: "pedidos", sub: "denuncias" });
  add(vencidas, { id: "vencidas", nivel: "alto", titulo: many(vencidas, "assinatura vencida", "assinaturas vencidas"), texto: "A comunidade continua aberta, mas sem contrato valendo", ir: "planos" });
  add(pending?.aguardandoAtivar, { id: "ativar", nivel: "alto", titulo: many(number(pending?.aguardandoAtivar), "contratação pronta para ativar", "contratações prontas para ativar"), texto: "O responsável já aceitou o plano e espera você", ir: "pedidos", sub: "contratacoes" });
  add(pendentes.comunidades, { id: "comunidades", nivel: oldest >= 3 ? "alto" : "medio", titulo: many(pendentes.comunidades, "comunidade quer entrar", "comunidades querem entrar"), texto: oldest >= 1 ? `A mais antiga espera há ${many(oldest, "dia", "dias")}` : "Chegou hoje", ir: "pedidos", sub: "comunidades" });
  add(pendentes.planos, { id: "planos", nivel: "medio", titulo: many(pendentes.planos, "pedido de troca de plano", "pedidos de troca de plano"), texto: "Confira e atualize a assinatura", ir: "pedidos", sub: "planos" });
  add(pendentes.continuidade, { id: "continuidade", nivel: "medio", titulo: many(pendentes.continuidade, "pedido para encerrar ou reativar", "pedidos para encerrar ou reativar"), texto: "Uma comunidade espera a sua análise", ir: "ajustes", sub: "encerramentos" });
  add(soon.length, { id: "vencendo", nivel: "medio", titulo: soon.length === 1 ? `${soon[0]?.nome} vence ${soon[0]?.dias ? `em ${many(soon[0].dias, "dia", "dias")}` : "hoje"}` : `${soon.length} assinaturas vencem em 7 dias`, texto: "Combine a renovação com o responsável", ir: "planos" });
  for (const item of saude) add(item.estado === "atencao", { id: `saude-${item.id}`, nivel: "medio", titulo: `${item.nome}: precisa de atenção`, texto: item.texto, ir: "saude", sub: item.sub });
  add(number(numbers.erros), { id: "erros", nivel: "medio", titulo: many(number(numbers.erros), "erro registrado hoje", "erros registrados hoje"), texto: "Veja o que falhou no registro de ações", ir: "saude", sub: "registro" });
  add(number(numbers.bloqueadas), { id: "bloqueadas", nivel: "info", titulo: many(number(numbers.bloqueadas), "conta bloqueada por senha errada", "contas bloqueadas por senha errada"), texto: "O bloqueio termina sozinho em alguns minutos", ir: "pessoas" });
  add(number(numbers.suspensas), { id: "suspensas", nivel: "info", titulo: many(number(numbers.suspensas), "comunidade suspensa", "comunidades suspensas"), texto: "Ninguém entra até você reativar", ir: "comunidades" });

  return {
    em: new Date(now).toISOString(),
    numeros: { comunidades: number(numbers.comunidades), comunidadesNovas: number(numbers.comunidadesNovas), comunidadesAntes: number(numbers.comunidadesAntes), pessoas: number(numbers.pessoas), pessoasNovas: number(numbers.pessoasNovas), pessoasAntes: number(numbers.pessoasAntes),
      entraram: number(numbers.entraram), receita, assinaturas, semPlano: number(numbers.semPlano), suspensas: number(numbers.suspensas) },
    pendentes, avisos, semanas, saude, meses: fillMonths(now, { pessoas: number(numbers.pessoasBase), comunidades: number(numbers.comunidadesBase) }, peopleMonths.results, communityMonths.results),
    movimento: busy.results.map((row) => ({ id: number(row.id), nome: row.nome, membros: number(row.membros), n: number(row.n) })), planos: [...planUse.values()].sort((left, right) => right.n - left.n), vencendo: expiring,
  };
}
