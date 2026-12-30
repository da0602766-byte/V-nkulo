import { loadFeedPrayers } from "../../../lib/feed-prayers";
import { getD1 } from "../../../../db";
import { notifyUser } from "../../../lib/pilot-notifications";
import { recordTenantAudit } from "../../../lib/tenant-audit";
import { requireTenantPermission } from "../../../lib/tenant";
import { accessHolderSql } from "../../../lib/community-hierarchy.mjs";
import { getCommunityHierarchy } from "../../../lib/community-hierarchy-storage";
import { canManageRequests, canReadPastoral } from "../../../lib/request-access";
import { GENERAL_REPOSITORY, ensureGeneralRequestItem, eventsFor, loadItemEvents, routeRequestToRepository } from "../../../lib/request-repositories";
import { loadRequestReaders } from "../../../lib/request-readers";
import { rateLimit } from "../../../lib/access-security";

const TYPES = new Set([
  "ORACAO",
  "VISITA",
  "ACONSELHAMENTO",
  "APOIO",
  "MINISTERIO",
  "OUTRO",
  "INFORMACAO",
]);
const VISIBILITIES = new Set(["PASTORAL", "GESTORES", "PRIVADA"]);
const STATUSES = new Set(["ABERTA", "EM_ANALISE", "CONCLUIDA"]);
const AUDIENCE_TYPES = new Set(["USUARIO", "MINISTERIO", "PAPEL", "TODOS_MEMBROS"]);
const ROLES = new Set(["MEMBRO", "LIDER", "PASTOR", "ADMIN_COMUNIDADE"]);

// Lote da lista de solicitações. Antes o teto era 150 sem forma de pedir as
// seguintes: passado esse número, as mais antigas não apareciam mais.
const REQUEST_PAGE_SIZE = 150;
const REQUEST_MAX_PAGE_SIZE = 200;

// A ordenação agrupa por status (aberta, em análise, resto) e depois desce por
// id, então o cursor precisa carregar o par (grupo, id).
type RequestCursor = { grupo: number; id: number };

function encodeRequestCursor(cursor: RequestCursor) {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

function decodeRequestCursor(value: string | null): RequestCursor | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(value, "base64url").toString("utf8"),
    ) as Partial<RequestCursor>;
    const grupo = Number(parsed.grupo);
    const id = Number(parsed.id);
    if (
      !Number.isInteger(grupo) || grupo < 0 || grupo > 2 ||
      !Number.isInteger(id) || id <= 0
    ) {
      return null;
    }
    return { grupo, id };
  } catch {
    return null;
  }
}

const REQUEST_GROUP_SQL =
  "CASE s.status WHEN 'ABERTA' THEN 0 WHEN 'EM_ANALISE' THEN 1 ELSE 2 END";

// A busca e as abas rápidas do painel de Atendimento (Orações, Urgentes,
// Aguardando retorno…) filtravam só o que já tinha sido carregado no
// navegador: um pedido procurado que estivesse além do primeiro lote
// simplesmente não aparecia. Este tipo/mapa espelha o mesmo desenho de
// app/api/pilot/solicitacoes/central/route.ts para os pedidos gerais (oração
// e visita têm sua própria fila e ficam de fora daqui, ver ?operacional=1).
type OperationalFilters = {
  search: string; category: string; status: string;
  responsavelId: number; since: string; unassignedOnly: boolean;
};
const OPERATIONAL_CATEGORIES = new Set([
  "TODOS", "ORACAO", "VISITA", "URGENTES", "PENDENTES", "ACOMPANHAMENTO", "RETORNO", "CONCLUIDOS",
]);
function parseOperationalFilters(address: URL): OperationalFilters {
  const categoryRaw = (address.searchParams.get("categoria") || "TODOS").toUpperCase();
  const responsavelId = Number(address.searchParams.get("responsavelId") || 0);
  return {
    search: (address.searchParams.get("busca") || "").trim().slice(0, 80),
    category: OPERATIONAL_CATEGORIES.has(categoryRaw) ? categoryRaw : "TODOS",
    status: (address.searchParams.get("status") || "").trim().slice(0, 30).toUpperCase(),
    responsavelId: Number.isInteger(responsavelId) && responsavelId > 0 ? responsavelId : 0,
    since: (address.searchParams.get("desde") || "").trim().slice(0, 10),
    unassignedOnly: address.searchParams.get("semResponsavel") === "1",
  };
}
// Pedido geral ganha ficha de atendimento quando alguém o assume, prioriza ou
// marca retorno (ver ensureGeneralRequestItem); sem ficha, é normal e em dia.
const GENERAL_OVERDUE_SQL = "((ri.proximo_retorno_em IS NOT NULL AND ri.proximo_retorno_em < CURRENT_TIMESTAMP AND ri.finalizado_em IS NULL) OR ri.status = 'AGUARDANDO_RETORNO')";
const GENERAL_CATEGORY_SQL: Record<string, string> = {
  TODOS: "1 = 1",
  ORACAO: "0 = 1",
  VISITA: "0 = 1",
  URGENTES: "s.status != 'CONCLUIDA' AND ri.prioridade = 'URGENTE'",
  PENDENTES: "s.status != 'CONCLUIDA'",
  ACOMPANHAMENTO: "s.status = 'EM_ANALISE'",
  RETORNO: GENERAL_OVERDUE_SQL,
  CONCLUIDOS: "s.status = 'CONCLUIDA'",
};

type TenantAccess = Exclude<Awaited<ReturnType<typeof requireTenantPermission>>, { error: Response }>;

// Só alimenta o painel de Atendimento (ver operationalRows em
// app/vk/requests/store.ts) — nunca a lista "Meus pedidos" do membro, que
// continua vindo do caminho normal abaixo, sem filtro nenhum. Por isso fica
// numa função à parte em vez de ramificar a consulta principal: um bug aqui
// não pode vazar para o que o membro vê da própria fila.
async function loadOperationalGeneralList(db: ReturnType<typeof getD1>, access: TenantAccess, canManage: boolean, address: URL) {
  const cursor = decodeRequestCursor(address.searchParams.get("cursor"));
  const requestedSize = Number(address.searchParams.get("limite") || 0);
  const pageSize = Number.isInteger(requestedSize) && requestedSize > 0
    ? Math.min(requestedSize, REQUEST_MAX_PAGE_SIZE)
    : REQUEST_PAGE_SIZE;
  const filters = parseOperationalFilters(address);
  const searchTerm = `%${filters.search.replaceAll("%", "").replaceAll("_", "")}%`;
  const result = await db.prepare(
    `SELECT s.id, s.tipo, s.titulo, s.descricao, s.visibilidade, s.status,
      s.criado_em, s.atualizado_em, s.solicitante_id,
      CASE WHEN s.solicitante_id = ? THEN 1 ELSE 0 END AS is_mine,
      s.preferencia_contato, s.disponibilidade, s.data_preferencial, s.contato_autorizado,
      u.nome AS solicitante_nome, COALESCE(u.foto_perfil, '') AS solicitante_foto,
      COALESCE(uc.papel, 'MEMBRO') AS solicitante_papel,
      COALESCE(responsavel.foto_perfil, '') AS responsavel_foto,
      COALESCE((SELECT COALESCE(rco.titulo, rcu.papel) FROM usuario_comunidades rcu LEFT JOIN oficiais_comunidade rco ON rco.usuario_comunidade_id = rcu.id
        WHERE rcu.usuario_id = ri.responsavel_usuario_id AND rcu.comunidade_id = s.comunidade_id AND rcu.status = 'ATIVO' LIMIT 1), '') AS responsavel_titulo,
      COALESCE((SELECT sol.titulo FROM oficiais_comunidade sol WHERE sol.usuario_comunidade_id = uc.id), '') AS solicitante_titulo,
      CASE WHEN s.contato_autorizado = 1 THEN COALESCE(u.telefone, '') ELSE '' END AS solicitante_telefone,
      COALESCE(ri.testemunho, '') AS testemunho, COALESCE(ri.testemunho_compartilhavel, 0) AS testemunho_compartilhavel, ri.testemunho_publicado_em,
      CASE WHEN ri.proximo_retorno_em IS NOT NULL AND ri.proximo_retorno_em < CURRENT_TIMESTAMP
        AND ri.finalizado_em IS NULL THEN 1 ELSE 0 END AS retorno_atrasado,
      ri.id AS repositorio_item_id, ri.status AS operacional_status,
      COALESCE(ri.prioridade, 'NORMAL') AS prioridade,
      ri.responsavel_usuario_id, COALESCE(responsavel.nome, '') AS responsavel_nome,
      ri.responsavel_atribuido_em, ri.primeiro_contato_em,
      ri.proximo_retorno_em, ri.visita_agendada_em, ri.finalizado_em,
      COALESCE(ri.mensagem_atendimento, '') AS mensagem_atendimento,
      COALESCE(ri.resultado, '') AS resultado,
      COALESCE((SELECT e.mensagem FROM solicitacao_eventos e
        WHERE e.solicitacao_id = s.id AND e.comunidade_id = s.comunidade_id
          AND e.visivel_membro = 1
        ORDER BY e.id DESC LIMIT 1), '') AS ultima_atualizacao,
      '' AS publico_resumo
     FROM solicitacoes_comunidade s
     JOIN usuarios u ON u.id = s.solicitante_id
     LEFT JOIN usuario_comunidades uc ON uc.usuario_id = s.solicitante_id
       AND uc.comunidade_id = s.comunidade_id AND uc.status = 'ATIVO'
     LEFT JOIN solicitacao_repositorio_itens ri
       ON ri.solicitacao_id = s.id AND ri.comunidade_id = s.comunidade_id
     LEFT JOIN usuarios responsavel ON responsavel.id = ri.responsavel_usuario_id
     WHERE s.comunidade_id = ? AND s.tipo NOT IN ('ORACAO', 'VISITA')
       AND (
         s.solicitante_id = ?
         OR EXISTS (
           SELECT 1 FROM solicitacao_destinatarios sd
           WHERE sd.solicitacao_id = s.id AND sd.comunidade_id = s.comunidade_id
             AND sd.usuario_id = ?
         )
         OR (? = 1 ${canReadPastoral(access.context) ? "" : "AND s.tipo <> 'ACONSELHAMENTO' AND s.visibilidade <> 'PASTORAL'"} AND NOT EXISTS (
           SELECT 1 FROM solicitacao_destinatarios legacy
           WHERE legacy.solicitacao_id = s.id
         ))
       )
       AND (${GENERAL_CATEGORY_SQL[filters.category]})
       AND (? = '' OR u.nome LIKE ? OR s.titulo LIKE ? OR s.descricao LIKE ?
         OR COALESCE(responsavel.nome, '') LIKE ? OR COALESCE(ri.mensagem_atendimento, '') LIKE ?
         OR COALESCE(ri.resultado, '') LIKE ?)
       AND (? = '' OR COALESCE(ri.status, s.status) = ?)
       AND (? = 0 OR ri.responsavel_usuario_id = ?)
       AND (? = '' OR datetime(s.criado_em) >= datetime(?))
       AND (? = 0 OR ri.responsavel_usuario_id IS NULL)
       AND (
         ? = 0
         OR ${REQUEST_GROUP_SQL} > ?
         OR (${REQUEST_GROUP_SQL} = ? AND s.id < ?)
       )
     ORDER BY ${REQUEST_GROUP_SQL}, s.id DESC
     LIMIT ?`,
  ).bind(
    access.user.id, access.context.comunidadeId,
    access.user.id, access.user.id, canManage ? 1 : 0,
    filters.search, searchTerm, searchTerm, searchTerm, searchTerm, searchTerm, searchTerm,
    filters.status, filters.status,
    filters.responsavelId, filters.responsavelId,
    filters.since, filters.since,
    filters.unassignedOnly ? 1 : 0,
    cursor ? 1 : 0, cursor?.grupo ?? 0, cursor?.grupo ?? 0, cursor?.id ?? 0,
    pageSize + 1,
  ).all<Record<string, unknown>>();

  const hasMore = result.results.length > pageSize;
  if (hasMore) result.results.length = pageSize;
  const last = result.results[result.results.length - 1];
  const nextCursor = hasMore && last
    ? encodeRequestCursor({
        grupo: last.status === "ABERTA" ? 0 : last.status === "EM_ANALISE" ? 1 : 2,
        id: Number(last.id),
      })
    : null;

  // Histórico, telefone e testemunho são de quem atende. Quem só recebeu o
  // pedido para ler não ganha esses campos.
  const events = canManage ? await loadItemEvents(db, access.context.comunidadeId, result.results.flatMap((item) => (item.repositorio_item_id ? [Number(item.repositorio_item_id)] : []))) : new Map<number, Record<string, unknown>[]>();
  return Response.json(
    { solicitacoes: result.results.map((item) => canManage
        ? { ...item, resultado: item.is_mine ? "" : item.resultado, eventos: eventsFor(events.get(Number(item.repositorio_item_id)), Boolean(item.is_mine)) }
        : { ...item, resultado: "", solicitante_telefone: "", testemunho: "", eventos: [] }), nextCursor },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function GET(request: Request) {
  const access = await requireTenantPermission("dashboard.view", "requests");
  if ("error" in access) return access.error;
  if (access.context.communityAccess === "FEED_ONLY") {
    return Response.json({ error: "Ação não permitida." }, { status: 403 });
  }
  const canManage = canManageRequests(access.context);
  const db = getD1();
  const requestAddress = new URL(request.url);
  if(requestAddress.searchParams.get("feedPrayer")==="1") {
    return Response.json(await loadFeedPrayers(db,access.context.comunidadeId,access.user.id),{headers:{"Cache-Control":"no-store"}});
  }

  // "Quem vai ver": antes de enviar, a pessoa confere a lista real de leitores.
  const readersOf = (requestAddress.searchParams.get("leitores") || "").toUpperCase();
  if (readersOf) {
    if (!TYPES.has(readersOf)) return Response.json({ error: "Tipo inválido." }, { status: 400 });
    return Response.json(await loadRequestReaders(db, {
      communityId: access.context.comunidadeId, requesterId: access.user.id, type: readersOf,
      pastoral: requestAddress.searchParams.get("alcance") === "PASTORAL",
    }), { headers: { "Cache-Control": "no-store" } });
  }

  // O painel de Atendimento usa este mesmo endpoint em modo operacional: só
  // pedidos gerais, com busca e abas aplicadas no SQL — ver
  // loadOperationalGeneralList acima. A lista "Meus pedidos" do membro nunca
  // passa por aqui e continua no caminho de baixo, sem esses filtros.
  if (requestAddress.searchParams.get("operacional") === "1") {
    return loadOperationalGeneralList(db, access, canManage, requestAddress);
  }

  await cleanupCompletedRequests(db, access.context.comunidadeId);
  const requestCursor = decodeRequestCursor(
    requestAddress.searchParams.get("cursor"),
  );
  const requestedRequestSize = Number(
    requestAddress.searchParams.get("limite") || 0,
  );
  const requestPageSize =
    Number.isInteger(requestedRequestSize) && requestedRequestSize > 0
      ? Math.min(requestedRequestSize, REQUEST_MAX_PAGE_SIZE)
      : REQUEST_PAGE_SIZE;
  const result = await db
    .prepare(
      `SELECT s.id, s.tipo, s.titulo, s.descricao, s.visibilidade, s.status,
        s.criado_em, s.atualizado_em, s.solicitante_id,
        CASE WHEN s.solicitante_id = ? THEN 1 ELSE 0 END AS is_mine,
        s.preferencia_contato, s.disponibilidade, s.data_preferencial, s.contato_autorizado,
        u.nome AS solicitante_nome, COALESCE(u.foto_perfil, '') AS solicitante_foto,
        COALESCE(uc.papel, 'MEMBRO') AS solicitante_papel,
        COALESCE(responsavel.foto_perfil, '') AS responsavel_foto,
        COALESCE((SELECT COALESCE(rco.titulo, rcu.papel) FROM usuario_comunidades rcu LEFT JOIN oficiais_comunidade rco ON rco.usuario_comunidade_id = rcu.id
          WHERE rcu.usuario_id = ri.responsavel_usuario_id AND rcu.comunidade_id = s.comunidade_id AND rcu.status = 'ATIVO' LIMIT 1), '') AS responsavel_titulo,
        COALESCE((SELECT sol.titulo FROM oficiais_comunidade sol WHERE sol.usuario_comunidade_id = uc.id), '') AS solicitante_titulo,
        ri.id AS repositorio_item_id, ri.status AS operacional_status,
        COALESCE(ri.prioridade, 'NORMAL') AS prioridade,
        ri.responsavel_usuario_id, COALESCE(responsavel.nome, '') AS responsavel_nome,
        ri.responsavel_atribuido_em, ri.primeiro_contato_em,
        ri.proximo_retorno_em, ri.visita_agendada_em, ri.finalizado_em,
        COALESCE(ri.mensagem_atendimento, '') AS mensagem_atendimento,
        COALESCE(ri.resultado, '') AS resultado,
        COALESCE((SELECT e.mensagem FROM solicitacao_eventos e
          WHERE e.solicitacao_id = s.id AND e.comunidade_id = s.comunidade_id
            AND e.visivel_membro = 1
          ORDER BY e.id DESC LIMIT 1), '') AS ultima_atualizacao,
        COALESCE((SELECT group_concat(
          CASE sp.tipo
            WHEN 'USUARIO' THEN 'Pessoa: ' || COALESCE(pessoa.nome, sp.referencia_texto)
            WHEN 'MINISTERIO' THEN 'Ministério: ' || COALESCE(ministerio.nome, sp.referencia_texto)
            WHEN 'PAPEL' THEN 'Função: ' || sp.referencia_texto
            ELSE 'Todos os membros'
          END, ' • ')
          FROM solicitacao_publicos sp
          LEFT JOIN usuarios pessoa ON pessoa.id = sp.referencia_id AND sp.tipo = 'USUARIO'
          LEFT JOIN ministerios_comunidade ministerio ON ministerio.id = sp.referencia_id AND sp.tipo = 'MINISTERIO'
          WHERE sp.solicitacao_id = s.id AND sp.comunidade_id = s.comunidade_id
        ), '') AS publico_resumo
       FROM solicitacoes_comunidade s
       JOIN usuarios u ON u.id = s.solicitante_id
       LEFT JOIN usuario_comunidades uc ON uc.usuario_id = s.solicitante_id
         AND uc.comunidade_id = s.comunidade_id AND uc.status = 'ATIVO'
       LEFT JOIN solicitacao_repositorio_itens ri
         ON ri.solicitacao_id = s.id AND ri.comunidade_id = s.comunidade_id
       LEFT JOIN usuarios responsavel ON responsavel.id = ri.responsavel_usuario_id
       WHERE s.comunidade_id = ?
         AND (
           s.solicitante_id = ?
           OR EXISTS (
             SELECT 1 FROM solicitacao_destinatarios sd
             WHERE sd.solicitacao_id = s.id AND sd.comunidade_id = s.comunidade_id
               AND sd.usuario_id = ?
           )
           OR (? = 1 ${canReadPastoral(access.context) ? "" : "AND s.tipo <> 'ACONSELHAMENTO' AND s.visibilidade <> 'PASTORAL'"} AND NOT EXISTS (
             SELECT 1 FROM solicitacao_destinatarios legacy
             WHERE legacy.solicitacao_id = s.id
           ))
         )
         AND (
           ? = 0
           OR ${REQUEST_GROUP_SQL} > ?
           OR (${REQUEST_GROUP_SQL} = ? AND s.id < ?)
         )
       ORDER BY ${REQUEST_GROUP_SQL}, s.id DESC
       LIMIT ?`,
    )
    .bind(
      access.user.id,
      access.context.comunidadeId,
      access.user.id,
      access.user.id,
      canManage ? 1 : 0,
      requestCursor ? 1 : 0,
      requestCursor?.grupo ?? 0,
      requestCursor?.grupo ?? 0,
      requestCursor?.id ?? 0,
      requestPageSize + 1,
    )
    .all<Record<string, unknown>>();

  const hasMoreRequests = result.results.length > requestPageSize;
  if (hasMoreRequests) result.results.length = requestPageSize;
  const lastRequest = result.results[result.results.length - 1];
  const nextRequestCursor =
    hasMoreRequests && lastRequest
      ? encodeRequestCursor({
          grupo:
            lastRequest.status === "ABERTA"
              ? 0
              : lastRequest.status === "EM_ANALISE"
                ? 1
                : 2,
          id: Number(lastRequest.id),
        })
      : null;
  // O cartão "Total em aberto" contava só o que já tinha carregado na tela,
  // então uma comunidade com mais de um lote via um número menor que o real.
  // Este COUNT ignora o LIMIT da paginação e cobre a fila inteira de pedidos
  // gerais (oração e visita entram pelo repositório e têm suas próprias
  // contagens na Central; um pedido geral nunca fica URGENTE hoje, pois só
  // itens de repositório recebem prioridade).
  const [users, ministries, generalMetrics] = await Promise.all([
    db.prepare(
      `SELECT u.id, u.nome, uc.papel
       FROM usuario_comunidades uc JOIN usuarios u ON u.id = uc.usuario_id
       WHERE uc.comunidade_id = ? AND uc.status = 'ATIVO' AND u.ativo = 1
       ORDER BY u.nome ASC LIMIT 250`,
    ).bind(access.context.comunidadeId).all<Record<string, unknown>>(),
    db.prepare(
      `SELECT m.id, m.nome
       FROM ministerios_comunidade m
       WHERE m.comunidade_id = ? AND m.status = 'ATIVO'
         AND (? = 1 OR m.responsavel_usuario_id = ? OR EXISTS (
           SELECT 1 FROM ministerio_voluntarios mv
           WHERE mv.ministerio_id = m.id AND mv.comunidade_id = m.comunidade_id
             AND mv.usuario_id = ? AND mv.ativo = 1
         ))
       ORDER BY m.nome ASC`,
    ).bind(access.context.comunidadeId, canManage ? 1 : 0, access.user.id, access.user.id).all<Record<string, unknown>>(),
    db.prepare(
      `SELECT
        COALESCE(SUM(CASE WHEN s.status != 'CONCLUIDA' THEN 1 ELSE 0 END), 0) AS aberto,
        COALESCE(SUM(CASE WHEN s.status = 'CONCLUIDA' AND date(s.atualizado_em) = date('now') THEN 1 ELSE 0 END), 0) AS hoje,
        COUNT(*) AS total,
        COALESCE(SUM(CASE WHEN s.status = 'EM_ANALISE' THEN 1 ELSE 0 END), 0) AS em_analise,
        COALESCE(SUM(CASE WHEN s.status = 'CONCLUIDA' THEN 1 ELSE 0 END), 0) AS concluidos,
        COALESCE(SUM(CASE WHEN s.status != 'CONCLUIDA' AND ri.prioridade = 'URGENTE' THEN 1 ELSE 0 END), 0) AS urgentes,
        COALESCE(SUM(CASE WHEN s.status != 'CONCLUIDA' AND ri.responsavel_usuario_id IS NULL THEN 1 ELSE 0 END), 0) AS sem_responsavel,
        COALESCE(SUM(CASE WHEN ${GENERAL_OVERDUE_SQL} THEN 1 ELSE 0 END), 0) AS atrasados
       FROM solicitacoes_comunidade s
       LEFT JOIN solicitacao_repositorio_itens ri ON ri.solicitacao_id = s.id AND ri.comunidade_id = s.comunidade_id
       WHERE s.comunidade_id = ? AND s.tipo NOT IN ('ORACAO', 'VISITA')
         AND (
           s.solicitante_id = ?
           OR EXISTS (
             SELECT 1 FROM solicitacao_destinatarios sd
             WHERE sd.solicitacao_id = s.id AND sd.comunidade_id = s.comunidade_id
               AND sd.usuario_id = ?
           )
           OR (? = 1 ${canReadPastoral(access.context) ? "" : "AND s.tipo <> 'ACONSELHAMENTO' AND s.visibilidade <> 'PASTORAL'"} AND NOT EXISTS (
             SELECT 1 FROM solicitacao_destinatarios legacy
             WHERE legacy.solicitacao_id = s.id
           ))
         )`,
    ).bind(access.context.comunidadeId, access.user.id, access.user.id, canManage ? 1 : 0)
      .first<{ aberto: number; hoje: number; total: number; em_analise: number; concluidos: number; urgentes: number; sem_responsavel: number; atrasados: number }>(),
  ]);
  await db
    .prepare(
      `UPDATE solicitacao_destinatarios SET visualizado_em = CURRENT_TIMESTAMP
       WHERE comunidade_id = ? AND usuario_id = ? AND visualizado_em IS NULL`,
    )
    .bind(access.context.comunidadeId, access.user.id)
    .run();
  return Response.json(
    {
      // "Resultado" é anotação da equipe: não vai para quem pediu nem para quem só lê.
      solicitacoes: result.results.map((item) => (canManage && !item.is_mine ? item : { ...item, resultado: "" })),
      // Nulo quando o lote alcançou a última solicitação visível.
      nextCursor: nextRequestCursor,
      canManage,
      // Contagens da fila inteira de pedidos gerais, não só do lote carregado.
      metrics: {
        open: Number(generalMetrics?.aberto || 0), today: Number(generalMetrics?.hoje || 0),
        total: Number(generalMetrics?.total || 0), inProgress: Number(generalMetrics?.em_analise || 0),
        completed: Number(generalMetrics?.concluidos || 0),
        urgent: Number(generalMetrics?.urgentes || 0), unassigned: Number(generalMetrics?.sem_responsavel || 0),
        overdue: Number(generalMetrics?.atrasados || 0),
      },
      audienceOptions: {
        usuarios: users.results,
        ministerios: ministries.results,
        papeis: canManage ? ["MEMBRO", "LIDER", "PASTOR", "ADMIN_COMUNIDADE"] : [],
        allowAllMembers: canManage,
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const access = await requireTenantPermission("dashboard.view", "requests");
  if ("error" in access) return access.error;
  if (access.context.communityAccess === "FEED_ONLY") {
    return Response.json({ error: "Ação não permitida." }, { status: 403 });
  }
  const body = await safeJson(request);
  if (!body) return Response.json({ error: "Dados inválidos." }, { status: 400 });
  if(body.feedPrayer===true && (body.communityId!==access.context.comunidadeId || body.tipo!=="ORACAO")) return Response.json({error:"A comunidade ativa mudou. Reabra o pedido."},{status:409});
  const tipo = clean(body.tipo, 30).toUpperCase();
  const titulo = clean(body.titulo, 120);
  const descricaoOriginal = clean(body.descricao, 2000);
  const localizacao = clean(body.localizacao, 400);
  const descricao = descricaoOriginal + (localizacao ? `\n\nLocalização informada: ${localizacao}` : "");
  const visibilidade = clean(body.visibilidade, 30).toUpperCase() || "PRIVADA";
  const contactPreference = clean(body.preferenciaContato, 30).toUpperCase();
  const availability = clean(body.disponibilidade, 240);
  const preferredDate = normalizeOptionalDateTime(body.dataPreferencial);
  const contactAuthorized = body.contatoAutorizado === true;
  const hasExplicitAudience = Array.isArray(body.audience) && body.audience.length > 0;
  const audience = hasExplicitAudience
    ? parseAudience(body.audience)
    : { value: [] as AudienceTarget[] };
  if (!TYPES.has(tipo) || !VISIBILITIES.has(visibilidade) || "error" in audience || preferredDate === undefined || (contactPreference && !["WHATSAPP", "TELEFONE", "SISTEMA"].includes(contactPreference))) {
    return Response.json(
      { error: "Tipo, visibilidade ou público autorizado inválido." },
      { status: 400 },
    );
  }
  if (titulo.length < 3 || descricaoOriginal.length < 10) {
    return Response.json(
      { error: "Informe um título e uma descrição clara." },
      { status: 400 },
    );
  }
  // Cada pedido avisa a equipe inteira: sem teto, uma conta encheria os celulares.
  if (!(await rateLimit(request, "pedido", String(access.user.id), 15))) {
    return Response.json({ error: "Você enviou muitos pedidos em pouco tempo. Aguarde alguns minutos." }, { status: 429 });
  }
  const db = getD1();
  const canBroadcast = canManageRequests(access.context);
  const resolved = hasExplicitAudience
    ? await resolveAudience({
        db,
        communityId: access.context.comunidadeId,
        requesterId: access.user.id,
        audience: audience.value,
        canBroadcast,
      })
    : await resolveLegacyAudience({
        db,
        communityId: access.context.comunidadeId,
        requesterId: access.user.id,
        visibility: visibilidade,
      });
  if ("error" in resolved) {
    return Response.json({ error: resolved.error }, { status: 403 });
  }
  if (resolved.userIds.size < 1) {
    return Response.json({ error: "Selecione pelo menos um destinatário autorizado." }, { status: 400 });
  }
  const result = await db
    .prepare(
      `INSERT INTO solicitacoes_comunidade
       (comunidade_id, solicitante_id, tipo, titulo, descricao, visibilidade,
        preferencia_contato, disponibilidade, data_preferencial, contato_autorizado)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      access.context.comunidadeId,
      access.user.id,
      tipo,
      titulo,
      descricao,
      visibilidade,
      contactPreference,
      availability,
      preferredDate,
      contactAuthorized ? 1 : 0,
    )
    .run();
  const id = Number(result.meta.last_row_id);
  let repositoryId = 0;
  if (tipo === "ORACAO" || tipo === "VISITA") {
    repositoryId = await routeRequestToRepository(db, {
      communityId: access.context.comunidadeId,
      requestId: id,
      requestType: tipo,
      forwardedBy: access.user.id,
    });
    const careRecipients = await resolveRepositoryRecipients(
      db,
      access.context.comunidadeId,
      repositoryId,
      visibilidade === "PASTORAL",
    );
    for (const recipient of careRecipients) resolved.userIds.add(recipient);
  }
  const audienceStatements = audience.value.map((target) =>
    db
      .prepare(
        `INSERT INTO solicitacao_publicos
         (solicitacao_id, comunidade_id, tipo, referencia_id, referencia_texto)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(id, access.context.comunidadeId, target.type, target.id, target.value),
  );
  const recipientStatements = [...resolved.userIds].map((userId) =>
    db
      .prepare(
        `INSERT OR IGNORE INTO solicitacao_destinatarios
         (solicitacao_id, comunidade_id, usuario_id)
         VALUES (?, ?, ?)`,
      )
      .bind(id, access.context.comunidadeId, userId),
  );
  const allInserts = [...audienceStatements, ...recipientStatements];
  for (let i = 0; i < allInserts.length; i += 50) {
    await db.batch(allInserts.slice(i, i + 50));
  }
  if (repositoryId) {
    const repositoryItem = await db.prepare(
      `SELECT id FROM solicitacao_repositorio_itens
       WHERE repositorio_id = ? AND comunidade_id = ? AND solicitacao_id = ? LIMIT 1`,
    ).bind(repositoryId, access.context.comunidadeId, id).first<{ id: number }>();
    if (repositoryItem) {
      await db.prepare(
        `INSERT INTO solicitacao_eventos
         (comunidade_id, item_id, solicitacao_id, tipo, mensagem, visivel_membro, criado_por)
         VALUES (?, ?, ?, 'PEDIDO_RECEBIDO', 'Pedido recebido pela comunidade.', 1, ?)`,
      ).bind(access.context.comunidadeId, repositoryItem.id, id, access.user.id).run();
    }
  }
  await Promise.all(
    [...resolved.userIds]
      .filter((userId) => userId !== access.user.id)
      .map((userId) =>
      notifyUser(db, {
        userId,
        // O aviso aparece na tela bloqueada: nem o título nem o autor de um
        // pedido saem da Central, onde a leitura exige sessão e permissão.
        title: tipo === "ORACAO" ? "Novo pedido de oração" : "Nova solicitação",
        message: "Abra o Vínkulo para ver os detalhes com privacidade.",
        entityId: id,
        area: "SOLICITACOES",
        destination: "/painel?view=solicitacoes",
        createdBy: access.user.email,
      }),
    ),
  );
  await db
    .prepare(
      `UPDATE solicitacao_destinatarios SET notificado_em = CURRENT_TIMESTAMP
       WHERE solicitacao_id = ? AND comunidade_id = ? AND usuario_id != ?`,
    )
    .bind(id, access.context.comunidadeId, access.user.id)
    .run();
  await recordTenantAudit(
    db,
    access.context,
    access.user.id,
    "SOLICITACAO_COMUNIDADE_CRIADA",
    "SUCESSO",
    { solicitacaoId: id, tipo, visibilidade, destinatarios: resolved.userIds.size },
  );
  return Response.json(
    { id, recipients: resolved.userIds.size, ...(body.feedPrayer===true ? {prayer:(await loadFeedPrayers(db,access.context.comunidadeId,access.user.id)).items.find(item=>Number(item.id)===id)} : {}) },
    { status: 201 },
  );
}

export async function PATCH(request: Request) {
  const access = await requireTenantPermission("dashboard.view", "requests");
  if ("error" in access) return access.error;
  const body = await safeJson(request);
  if (!body) return Response.json({ error: "Dados inválidos." }, { status: 400 });
  const action = clean(body.action, 40).toUpperCase();
  if (action === "CONFIRMAR_ORACAO_ATENDIDA" || action === "CONFIRMAR_RESOLVIDO") {
    if (access.context.communityAccess === "FEED_ONLY") {
      return Response.json({ error: "Ação não permitida." }, { status: 403 });
    }
    return confirmAnsweredPrayer(access, body);
  }
  const canManage = canManageRequests(access.context);
  if (!canManage || access.context.communityAccess === "FEED_ONLY") {
    return Response.json({ error: "Ação não permitida." }, { status: 403 });
  }
  const id = Number(body.id);
  const status = clean(body.status, 30).toUpperCase();
  if (!Number.isInteger(id) || id <= 0 || !STATUSES.has(status)) {
    return Response.json({ error: "Atualização inválida." }, { status: 400 });
  }
  const db = getD1();
  const row = await db
    .prepare(
      `SELECT s.id, s.solicitante_id FROM solicitacoes_comunidade s
       WHERE s.id = ? AND s.comunidade_id = ?
         AND (
           s.solicitante_id = ?
           OR EXISTS (
             SELECT 1 FROM solicitacao_destinatarios sd
             WHERE sd.solicitacao_id = s.id AND sd.comunidade_id = s.comunidade_id
               AND sd.usuario_id = ?
           )
           OR (1 = 1 ${canReadPastoral(access.context) ? "" : "AND s.tipo <> 'ACONSELHAMENTO' AND s.visibilidade <> 'PASTORAL'"} AND NOT EXISTS (
             SELECT 1 FROM solicitacao_destinatarios legacy
             WHERE legacy.solicitacao_id = s.id
           ))
         )`,
    )
    .bind(id, access.context.comunidadeId, access.user.id, access.user.id)
    .first<{ id: number; solicitante_id: number }>();
  if (!row) {
    return Response.json({ error: "Solicitação não encontrada." }, { status: 404 });
  }
  await db
    .prepare(
      `UPDATE solicitacoes_comunidade
       SET status = ?, atualizado_em = CURRENT_TIMESTAMP
       WHERE id = ? AND comunidade_id = ?`,
    )
    .bind(status, id, access.context.comunidadeId)
    .run();
  // A ficha de atendimento, quando existe, acompanha a situação.
  await db.prepare(
    `UPDATE solicitacao_repositorio_itens SET
       status = CASE WHEN ? = 'CONCLUIDA' THEN 'FINALIZADO' WHEN status = 'FINALIZADO' THEN 'EM_ACOMPANHAMENTO' ELSE status END,
       finalizado_em = CASE WHEN ? = 'CONCLUIDA' THEN COALESCE(finalizado_em, CURRENT_TIMESTAMP) END, atualizado_em = CURRENT_TIMESTAMP
     WHERE solicitacao_id = ? AND comunidade_id = ? AND repositorio_id IN (SELECT id FROM solicitacao_repositorios WHERE tipo = '${GENERAL_REPOSITORY}')`,
  ).bind(status, status, id, access.context.comunidadeId).run();
  await notifyUser(db, {
    userId: Number(row.solicitante_id),
    title: "Sua solicitação foi atualizada",
    message: `Novo status: ${status.replaceAll("_", " ").toLowerCase()}.`,
    entityId: id,
    area: "SOLICITACOES",
    createdBy: access.user.email,
  });
  await recordTenantAudit(
    db,
    access.context,
    access.user.id,
    "SOLICITACAO_COMUNIDADE_ATUALIZADA",
    "SUCESSO",
    { solicitacaoId: id, status },
  );
  return Response.json({ ok: true });
}

async function confirmAnsweredPrayer(
  access: Exclude<Awaited<ReturnType<typeof requireTenantPermission>>, { error: Response }>,
  body: Record<string, unknown>,
) {
  const requestId = Number(body.id);
  const testimony = clean(body.testemunho, 2000);
  const permission = clean(body.testemunhoPermissao, 30).toUpperCase();
  if (!Number.isInteger(requestId) || requestId <= 0 || (testimony && !["PERMITIR", "NAO_PERMITIR"].includes(permission))) {
    return Response.json({ error: "Confirmação inválida." }, { status: 400 });
  }
  const db = getD1();
  // Só quem pediu encerra por aqui; pedido geral pode ainda não ter ficha.
  const own = await db.prepare("SELECT tipo FROM solicitacoes_comunidade WHERE id = ? AND comunidade_id = ? AND solicitante_id = ? LIMIT 1")
    .bind(requestId, access.context.comunidadeId, access.user.id).first<{ tipo: string }>();
  const prayer = clean(body.action, 40).toUpperCase() === "CONFIRMAR_ORACAO_ATENDIDA";
  if (!own || prayer !== (own.tipo === "ORACAO")) return Response.json({ error: prayer ? "Pedido de oração não encontrado." : "Pedido não encontrado." }, { status: 404 });
  if (!prayer && own.tipo !== "VISITA") await ensureGeneralRequestItem(db, { communityId: access.context.comunidadeId, requestId, actorId: access.user.id });
  const item = await db.prepare(
    `SELECT ri.id, ri.responsavel_usuario_id, s.titulo
     FROM solicitacoes_comunidade s
     JOIN solicitacao_repositorio_itens ri
       ON ri.solicitacao_id = s.id AND ri.comunidade_id = s.comunidade_id
     JOIN solicitacao_repositorios r
       ON r.id = ri.repositorio_id AND r.comunidade_id = ri.comunidade_id
     WHERE s.id = ? AND s.comunidade_id = ? AND s.solicitante_id = ?
       AND r.tipo = CASE WHEN s.tipo IN ('ORACAO', 'VISITA') THEN s.tipo ELSE '${GENERAL_REPOSITORY}' END LIMIT 1`,
  ).bind(requestId, access.context.comunidadeId, access.user.id).first<{
    id: number; responsavel_usuario_id: number | null; titulo: string;
  }>();
  if (!item) return Response.json({ error: "Pedido não encontrado." }, { status: 404 });
  await db.prepare(
    `UPDATE solicitacao_repositorio_itens SET status = ?,
       testemunho = CASE WHEN ? = '' THEN testemunho ELSE ? END,
       testemunho_compartilhavel = CASE WHEN ? = '' THEN testemunho_compartilhavel ELSE ? END,
       finalizado_em = COALESCE(finalizado_em, CURRENT_TIMESTAMP), atualizado_em = CURRENT_TIMESTAMP
     WHERE id = ? AND comunidade_id = ?`,
  ).bind(prayer ? "ORACAO_ATENDIDA" : own.tipo === "VISITA" ? "VISITA_CONCLUIDA" : "FINALIZADO", testimony, testimony, testimony, permission === "PERMITIR" ? 1 : 0, item.id, access.context.comunidadeId).run();
  await db.prepare(
    `UPDATE solicitacoes_comunidade SET status = 'CONCLUIDA', atualizado_em = CURRENT_TIMESTAMP
     WHERE id = ? AND comunidade_id = ? AND solicitante_id = ?`,
  ).bind(requestId, access.context.comunidadeId, access.user.id).run();
  await db.prepare(
    `INSERT INTO solicitacao_eventos
     (comunidade_id, item_id, solicitacao_id, tipo, mensagem, visivel_membro, criado_por)
     VALUES (?, ?, ?, ?, ?, 1, ?)`,
  ).bind(access.context.comunidadeId, item.id, requestId, prayer ? "ORACAO_ATENDIDA" : "STATUS_ATUALIZADO",
    prayer ? "O membro confirmou que a oração foi atendida." : "Quem pediu confirmou que está tudo resolvido.", access.user.id).run();
  if (item.responsavel_usuario_id && Number(item.responsavel_usuario_id) !== Number(access.user.id)) {
    await notifyUser(db, {
      userId: Number(item.responsavel_usuario_id),
      title: prayer ? "Oração atendida" : "Pedido resolvido",
      message: prayer ? "A pessoa confirmou uma resposta em um pedido que você acompanha." : "A pessoa confirmou que está tudo resolvido em um pedido que você acompanha.",
      entityId: requestId,
      area: "SOLICITACOES",
      destination: "/painel?view=solicitacoes",
      createdBy: access.user.email,
    });
  }
  await recordTenantAudit(db, access.context, access.user.id, prayer ? "ORACAO_ATENDIDA_CONFIRMADA_PELO_MEMBRO" : "PEDIDO_RESOLVIDO_PELO_MEMBRO", "SUCESSO", { solicitacaoId: requestId });
  return Response.json({ ok: true });
}

function clean(value: unknown, length: number) {
  return String(value ?? "").trim().slice(0, length);
}

function normalizeOptionalDateTime(value: unknown) {
  const raw = clean(value, 40);
  if (!raw) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

async function cleanupCompletedRequests(db: ReturnType<typeof getD1>, communityId: number) {
  await db.prepare(
    `DELETE FROM solicitacoes_comunidade
     WHERE comunidade_id = ? AND status = 'CONCLUIDA'
       AND atualizado_em <= datetime('now', '-30 days')`,
  ).bind(communityId).run();
}

type AudienceTarget = {
  type: "USUARIO" | "MINISTERIO" | "PAPEL" | "TODOS_MEMBROS";
  id: number | null;
  value: string;
};

function parseAudience(value: unknown) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 40) {
    return { error: "Selecione de um a quarenta públicos." } as const;
  }
  const result: AudienceTarget[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    const source = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const type = clean(source.type, 30).toUpperCase();
    const id = Number(source.id || 0);
    const validId = Number.isInteger(id) && id > 0 ? id : null;
    const rawValue = clean(source.value, 40).toUpperCase();
    if (!AUDIENCE_TYPES.has(type)) return { error: "Público inválido." } as const;
    if (["USUARIO", "MINISTERIO"].includes(type) && !validId) {
      return { error: "Pessoa ou ministério inválido." } as const;
    }
    if (type === "PAPEL" && !ROLES.has(rawValue)) {
      return { error: "Função inválida." } as const;
    }
    const target: AudienceTarget = {
      type: type as AudienceTarget["type"],
      id: validId,
      value: type === "PAPEL" ? rawValue : type === "TODOS_MEMBROS" ? "TODOS" : "",
    };
    const key = `${target.type}:${target.id || target.value}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(target);
    }
  }
  return { value: result } as const;
}

async function resolveAudience({
  db,
  communityId,
  requesterId,
  audience,
  canBroadcast,
}: {
  db: ReturnType<typeof getD1>;
  communityId: number;
  requesterId: number;
  audience: AudienceTarget[];
  canBroadcast: boolean;
}) {
  const userIds = new Set<number>([requesterId]);
  for (const target of audience) {
    if (target.type === "USUARIO") {
      const user = await db
        .prepare(
          `SELECT u.id FROM usuario_comunidades uc JOIN usuarios u ON u.id = uc.usuario_id
           WHERE u.id = ? AND uc.comunidade_id = ? AND uc.status = 'ATIVO' AND u.ativo = 1`,
        )
        .bind(target.id, communityId)
        .first<{ id: number }>();
      if (!user) return { error: "Uma pessoa selecionada não pertence à comunidade." } as const;
      userIds.add(Number(user.id));
      continue;
    }
    if (target.type === "MINISTERIO") {
      const ministry = await db
        .prepare(
          `SELECT m.id FROM ministerios_comunidade m
           WHERE m.id = ? AND m.comunidade_id = ? AND m.status = 'ATIVO'
             AND (? = 1 OR m.responsavel_usuario_id = ? OR EXISTS (
               SELECT 1 FROM ministerio_voluntarios own
               WHERE own.ministerio_id = m.id AND own.comunidade_id = m.comunidade_id
                 AND own.usuario_id = ? AND own.ativo = 1
             ))`,
        )
        .bind(target.id, communityId, canBroadcast ? 1 : 0, requesterId, requesterId)
        .first<{ id: number }>();
      if (!ministry) return { error: "Você não pode selecionar este ministério." } as const;
      const members = await db
        .prepare(
          `SELECT DISTINCT mv.usuario_id AS id FROM ministerio_voluntarios mv
           JOIN usuario_comunidades uc ON uc.usuario_id = mv.usuario_id
             AND uc.comunidade_id = mv.comunidade_id AND uc.status = 'ATIVO'
           JOIN usuarios u ON u.id = mv.usuario_id AND u.ativo = 1
           WHERE mv.ministerio_id = ? AND mv.comunidade_id = ? AND mv.ativo = 1`,
        )
        .bind(target.id, communityId)
        .all<{ id: number }>();
      for (const member of members.results) userIds.add(Number(member.id));
      continue;
    }
    if (!canBroadcast) return { error: "Somente gestores podem selecionar funções ou todos os membros." } as const;
    const query = target.type === "TODOS_MEMBROS"
      ? `SELECT u.id FROM usuario_comunidades uc JOIN usuarios u ON u.id = uc.usuario_id
         WHERE uc.comunidade_id = ? AND uc.status = 'ATIVO' AND u.ativo = 1`
      : `SELECT u.id FROM usuario_comunidades uc JOIN usuarios u ON u.id = uc.usuario_id
         WHERE uc.comunidade_id = ? AND uc.status = 'ATIVO' AND u.ativo = 1 AND uc.papel = ?`;
    const members = target.type === "TODOS_MEMBROS"
      ? await db.prepare(query).bind(communityId).all<{ id: number }>()
      : await db.prepare(query).bind(communityId, target.value).all<{ id: number }>();
    for (const member of members.results) userIds.add(Number(member.id));
  }
  return { userIds } as const;
}

async function resolveLegacyAudience({
  db,
  communityId,
  requesterId,
  visibility,
}: {
  db: ReturnType<typeof getD1>;
  communityId: number;
  requesterId: number;
  visibility: string;
}) {
  const userIds = new Set<number>([requesterId]);
  if (visibility === "PRIVADA") return { userIds } as const;
  const roles = visibility === "PASTORAL"
    ? ["PASTOR", "ADMIN_COMUNIDADE"]
    : ["LIDER", "PASTOR", "ADMIN_COMUNIDADE"];
  const placeholders = roles.map(() => "?").join(", ");
  // Com hierarquia, "pastoral" vai só para quem lê assuntos pastorais, e
  // "gestores" para quem atende pedidos. Sem ela, valem os papéis de sempre.
  const hierarchy = await getCommunityHierarchy(communityId, db);
  const holders = accessHolderSql(hierarchy?.levels, visibility === "PASTORAL" ? "pas" : "ped", `uc.papel IN (${placeholders})`);
  const managers = await db
    .prepare(
      `SELECT u.id FROM usuario_comunidades uc
       JOIN usuarios u ON u.id = uc.usuario_id
       WHERE uc.comunidade_id = ? AND uc.status = 'ATIVO' AND u.ativo = 1
         AND ${holders}`,
    )
    .bind(communityId, ...(hierarchy ? [] : roles))
    .all<{ id: number }>();
  for (const manager of managers.results) userIds.add(Number(manager.id));
  return { userIds } as const;
}

async function resolveRepositoryRecipients(
  db: ReturnType<typeof getD1>,
  communityId: number,
  repositoryId: number,
  pastoral: boolean,
) {
  const hierarchy = await getCommunityHierarchy(communityId, db);
  const holders = accessHolderSql(hierarchy?.levels, pastoral ? "pas" : "ped", `uc.papel IN ('PASTOR', 'ADMIN_COMUNIDADE')`);
  // Um pedido só para os pastores não segue para o responsável do ministério.
  const ministryAndGrants = hierarchy && pastoral ? "" : `OR m.responsavel_usuario_id = u.id
       OR instr(',' || COALESCE(oc.permissoes, '') || ',', ',requests.manage,') > 0`;
  const recipients = await db.prepare(
    `SELECT DISTINCT u.id
     FROM usuarios u
     JOIN usuario_comunidades uc ON uc.usuario_id = u.id
       AND uc.comunidade_id = ? AND uc.status = 'ATIVO'
     LEFT JOIN oficiais_comunidade oc ON oc.usuario_comunidade_id = uc.id
     JOIN solicitacao_repositorios r ON r.id = ? AND r.comunidade_id = uc.comunidade_id
     LEFT JOIN ministerios_comunidade m ON m.id = r.ministerio_id
       AND m.comunidade_id = r.comunidade_id
     WHERE u.ativo = 1 AND (
       ${holders}
       ${ministryAndGrants}
     )`,
  ).bind(communityId, repositoryId).all<{ id: number }>();
  return recipients.results.map((recipient) => Number(recipient.id));
}

async function safeJson(request: Request) {
  try { return (await request.json()) as Record<string, unknown>; }
  catch { return null; }
}
