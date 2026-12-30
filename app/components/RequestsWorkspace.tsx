"use client";
import AppIcon from "./AppIcon";
import PrayerWelcomeArt from "./PrayerWelcomeArt";
import RequestCareSheet, { type CareUpdate } from "./RequestCareSheet";
import RequestComposer, { newRequestDraft, type AudienceOptions, type RequestDraft } from "./RequestComposer";
import WhoReadsRequests, { RequestAvatar } from "./RequestReaders";
import RequestTrack from "./RequestTrack";
import RequestTracker from "./RequestTracker";
import Sheet from "./Sheet";
import TransientFeedback from "./TransientFeedback";
import { REQUEST_KINDS, REQUEST_LOOK, defaultReach, firstName, requestAgo, type RequestKind, type RequestType } from "../lib/request-look";
import "./request-care.css";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type RequestStatus = "ABERTA" | "EM_ANALISE" | "CONCLUIDA";
type RepositoryStatus = "ABERTO" | "EM_ORACAO" | "EM_ACOMPANHAMENTO" | "AGUARDANDO_CONTATO" | "AGUARDANDO_RETORNO" | "EM_PROCESSO" | "VISITA_AGENDADA" | "VISITA_REALIZADA" | "FINALIZADO" | "ORACAO_ATENDIDA" | "VISITA_CONCLUIDA" | "NOVA_VISITA";

type CommunityRequest = {
  id: number; tipo: RequestType; titulo: string; descricao: string;
  visibilidade: "PASTORAL" | "GESTORES" | "PRIVADA"; status: RequestStatus;
  criado_em: string; atualizado_em: string; solicitante_nome: string; solicitante_foto: string;
  solicitante_papel: string; publico_resumo: string; is_mine: number;
  repositorio_item_id: number | null; operacional_status: RepositoryStatus | null;
  prioridade: "NORMAL" | "URGENTE"; responsavel_nome: string; responsavel_usuario_id: number | null;
  responsavel_atribuido_em: string | null; primeiro_contato_em: string | null;
  proximo_retorno_em: string | null; visita_agendada_em: string | null; finalizado_em: string | null;
  mensagem_atendimento: string; ultima_atualizacao: string; resultado: string;
  preferencia_contato: string; disponibilidade: string; data_preferencial: string | null; contato_autorizado: number;
};
type RequestEvent = {
  id: number; tipo: string; mensagem: string; visivel_membro: number;
  criado_em: string; autor_nome: string;
};
type RepositoryItem = {
  id: number; solicitacao_id: number; repositorio_id: number; tipo: "ORACAO" | "VISITA";
  item_status: RepositoryStatus; titulo: string; descricao: string;
  solicitante_nome: string; solicitante_foto: string; solicitante_papel: string;
  solicitante_telefone: string; criado_em: string; atualizado_em: string;
  responsavel_usuario_id: number | null; responsavel_nome: string; responsavel_funcao: string;
  responsavel_atribuido_em: string | null; primeiro_contato_em: string | null;
  proximo_retorno_em: string | null; visita_agendada_em: string | null;
  prioridade: "NORMAL" | "URGENTE"; resultado: string; retorno_atrasado: number;
  mensagem_atendimento: string; testemunho: string; testemunho_compartilhavel: number;
  testemunho_publicado_em: string | null; finalizado_em: string | null;
  preferencia_contato: string; disponibilidade: string; data_preferencial: string | null; contato_autorizado: number;
  eventos: RequestEvent[];
};
type Repository = {
  id: number; tipo: "ORACAO" | "VISITA"; nome: string; status: "SUGERIDO" | "ATIVO";
  ministerio_id: number | null; ministerio_nome: string; items: RepositoryItem[];
};
type PastorContact = { id: number; nome: string; foto: string; whatsappUrl: string };
type Assignee = { id: number; nome: string; funcao: string };
type RepositoryMetrics = {
  open: number; urgent: number; visits: number; today: number;
  unassigned: number; total: number; prayerTotal: number; visitTotal: number; inProgress: number; overdue: number; completed: number;
};
type CentralData = {
  canManageRepositories: boolean; canOperate: boolean;
  currentActor: { id: number; nome: string };
  whatsappPreference: { canConfigure: boolean; enabled: boolean; hasPhone: boolean };
  pastoresContato: PastorContact[]; ministries: Array<{ id: number; nome: string }>;
  assignees: Assignee[]; repositories: Repository[]; itemsMetrics: RepositoryMetrics;
};
type OperationalRow = {
  key: string; source: "repository" | "general"; requestId: number; category: RequestType;
  title: string; description: string; person: string; photo: string; role: string;
  owner: string; date: string; status: string; priority: string; note: string;
  overdue: boolean; final: boolean; repositoryItem?: RepositoryItem; generalItem?: CommunityRequest;
};

const EMPTY_CENTRAL: CentralData = {
  canManageRepositories: false, canOperate: false, currentActor: { id: 0, nome: "" },
  whatsappPreference: { canConfigure: false, enabled: false, hasPhone: false },
  pastoresContato: [], ministries: [], assignees: [], repositories: [],
  itemsMetrics: { open: 0, urgent: 0, unassigned: 0, visits: 0, today: 0, total: 0, prayerTotal: 0, visitTotal: 0, inProgress: 0, overdue: 0, completed: 0 },
};
const EMPTY_REQUESTS_METRICS = { open: 0, today: 0, total: 0, inProgress: 0, completed: 0 };
// Uma pessoa procurada além do primeiro lote de pedidos gerais/atendimentos
// não aparecia: busca, abas e filtros avançados agora entram no SQL dos dois
// endpoints (ver ?operacional=1 em solicitacoes e central), então este
// helper monta o mesmo conjunto de parâmetros para os dois. As abas e o
// endereço já vêm de app/api/pilot/solicitacoes(/central)/route.ts.
function buildOperationalAddress(path: string, filters: Record<string, string>, cursor?: string | null) {
  const address = new URL(path, window.location.origin);
  address.searchParams.set("operacional", "1");
  for (const [key, value] of Object.entries(filters)) address.searchParams.set(key, value);
  if (cursor) address.searchParams.set("cursor", cursor);
  return address;
}

export default function RequestsWorkspace({ communityId }: { communityName: string; communityId?: number }) {
  const [items, setItems] = useState<CommunityRequest[]>([]);
  // Alimenta só "Meus pedidos" (todos os tipos, sem filtro) — o painel de
  // Atendimento usa a fila à parte abaixo (opsGeneralItems), já filtrada
  // pelo servidor. Acima do tamanho do lote as solicitações seguintes não
  // chegavam, sem a tela ter como saber; o cursor traz o resto.
  const [requestsCursor, setRequestsCursor] = useState<string | null>(null);
  const [loadingMoreRequests, setLoadingMoreRequests] = useState(false);
  // Contagens da fila inteira de pedidos gerais (aberto/hoje/total/em
  // acompanhamento/concluídos), não só no lote carregado — junto de
  // central.itemsMetrics alimenta os cartões e as abas do painel (ver
  // useMemo "metrics"/"tabCounts" abaixo).
  const [requestsMetrics, setRequestsMetrics] = useState(EMPTY_REQUESTS_METRICS);
  // Os itens de oração/visita do painel de atendimento vinham só da Central,
  // que tinha um teto fixo sem cursor: pedidos além do lote sumiam da tela
  // sem aviso. Agora ela também pagina, e este cursor busca o resto.
  const [centralItemsCursor, setCentralItemsCursor] = useState<string | null>(null);
  const [loadingMoreCentral, setLoadingMoreCentral] = useState(false);
  // Pedidos gerais do painel de Atendimento (?operacional=1): uma lista à
  // parte de "items"/"myRequests", porque busca e abas filtram só esta fila
  // — a lista "Meus pedidos" do membro precisa continuar sempre completa.
  const [opsGeneralItems, setOpsGeneralItems] = useState<CommunityRequest[]>([]);
  const [opsGeneralCursor, setOpsGeneralCursor] = useState<string | null>(null);
  const [loadingMoreOpsGeneral, setLoadingMoreOpsGeneral] = useState(false);
  const [loadingOperationalRows, setLoadingOperationalRows] = useState(false);
  const [lastOperationalRefresh, setLastOperationalRefresh] = useState<Date | null>(null);
  const [central, setCentral] = useState<CentralData>(EMPTY_CENTRAL);
  const [centralLoaded, setCentralLoaded] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [feedback, setFeedback] = useState("");
  const [entryNotice, setEntryNotice] = useState(0);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"member" | "operations">("member");
  // O rascunho mora aqui: fechar a folha sem querer não apaga o que foi escrito.
  const [draft, setDraft] = useState<RequestDraft>(newRequestDraft);
  const [compose, setCompose] = useState({ open: false, key: 0 });
  const [trackId, setTrackId] = useState(0);
  const [readersOpen, setReadersOpen] = useState(false);
  const [audienceOptions, setAudienceOptions] = useState<AudienceOptions>({ usuarios: [], ministerios: [], papeis: [], allowAllMembers: false });
  const [memberDetail, setMemberDetail] = useState<CommunityRequest | null>(null);
  const [pendingPastor, setPendingPastor] = useState<PastorContact | null>(null);
  const [selectedRow, setSelectedRow] = useState<OperationalRow | null>(null);
  const [search, setSearch] = useState("");
  // A busca só dispara uma consulta ao servidor 300ms depois de a pessoa
  // parar de digitar — sem isso, cada tecla pediria um novo lote filtrado.
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [quickFilter, setQuickFilter] = useState("TODOS");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [advancedStatus, setAdvancedStatus] = useState("");
  const [advancedOwner, setAdvancedOwner] = useState("");
  const [advancedPeriod, setAdvancedPeriod] = useState("");
  const [onlyUnassigned, setOnlyUnassigned] = useState(false);
  const [repositoryMinistries, setRepositoryMinistries] = useState<Record<number, string>>({});
  const operationalRequestRef = useRef<AbortController | null>(null);
  const operationalGeneration = useRef(0);
  const operationalPagesInFlight = useRef(0);
  const [loadedFilterKey, setLoadedFilterKey] = useState<string | null>(null);
  const [operationalError, setOperationalError] = useState("");

  useEffect(() => {
    const showEntryNotice = () => setEntryNotice((count) => count + 1);
    window.addEventListener("vinkulo:requests-opened", showEntryNotice);
    return () => window.removeEventListener("vinkulo:requests-opened", showEntryNotice);
  }, []);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError("");
    // As duas leituras continuam paralelas, mas o espaço do membro não precisa
    // esperar a Central operacional (fila, métricas e responsáveis) para abrir.
    // Cada tarefa trata a própria falha; Promise.all ainda mantém a semântica
    // de aguardar ambas nos recarregamentos após uma alteração.
    const requestsTask = (async () => {
      try {
        const requestsResponse = await fetch("/api/pilot/solicitacoes", { cache: "no-store" });
        const requestsPayload = await requestsResponse.json() as { solicitacoes?: CommunityRequest[]; nextCursor?: string | null; canManage?: boolean; audienceOptions?: AudienceOptions; metrics?: typeof EMPTY_REQUESTS_METRICS; error?: string };
        if (!requestsResponse.ok) throw new Error(requestsPayload.error || "Não foi possível carregar os pedidos. Tente novamente.");
        setItems(requestsPayload.solicitacoes || []);
        setRequestsCursor(requestsPayload.nextCursor || null);
        setCanManage(Boolean(requestsPayload.canManage));
        setAudienceOptions(requestsPayload.audienceOptions || { usuarios: [], ministerios: [], papeis: [], allowAllMembers: false });
        setRequestsMetrics(requestsPayload.metrics || EMPTY_REQUESTS_METRICS);
      } catch (caught) { setError((caught as Error).message); }
      finally { if (!quiet) setLoading(false); }
    })();
    const centralTask = (async () => {
      try {
        const centralResponse = await fetch("/api/pilot/solicitacoes/central", { cache: "no-store" });
        const centralPayload = await centralResponse.json() as CentralData & { itemsNextCursor?: string | null; error?: string };
        if (!centralResponse.ok) throw new Error(centralPayload.error || "Não foi possível carregar a Central de atendimento. Tente novamente.");
        setCentral(centralPayload);
        setCentralItemsCursor(centralPayload.itemsNextCursor || null);
        setRepositoryMinistries((current) => {
          const next = { ...current };
          for (const repository of centralPayload.repositories || []) if (repository.ministerio_id && !next[repository.id]) next[repository.id] = String(repository.ministerio_id);
          return next;
        });
      } catch (caught) { setError((caught as Error).message); }
      finally { setCentralLoaded(true); }
    })();
    await Promise.all([requestsTask, centralTask]);
  }, []);

  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);

  const loadMoreRequests = useCallback(async () => {
    if (!requestsCursor) return;
    setLoadingMoreRequests(true);
    try {
      const address = new URL("/api/pilot/solicitacoes", window.location.origin);
      address.searchParams.set("cursor", requestsCursor);
      const response = await fetch(address, { cache: "no-store" });
      const payload = await response.json() as { solicitacoes?: CommunityRequest[]; nextCursor?: string | null; error?: string };
      if (!response.ok) throw new Error(payload.error || "Não foi possível carregar mais pedidos.");
      setItems((current) => [...current, ...(payload.solicitacoes || [])]);
      setRequestsCursor(payload.nextCursor || null);
    } catch (caught) { setError((caught as Error).message); }
    finally { setLoadingMoreRequests(false); }
  }, [requestsCursor]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  // Parâmetros que a busca e as abas rápidas do painel de Atendimento mandam
  // para os dois endpoints (?operacional=1 em central e em solicitacoes).
  // Só entram no objeto os filtros ativos, então filtro nenhum = objeto
  // vazio = mesmo resultado de não filtrar nada.
  const operationalFilters = useMemo(() => {
    const params: Record<string, string> = {};
    if (debouncedSearch) params.busca = debouncedSearch;
    if (quickFilter !== "TODOS") params.categoria = quickFilter;
    if (advancedStatus) params.status = advancedStatus;
    if (advancedOwner) params.responsavelId = advancedOwner;
    if (advancedPeriod) params.desde = advancedPeriod;
    if (onlyUnassigned) params.semResponsavel = "1";
    return params;
  }, [advancedOwner, advancedPeriod, advancedStatus, debouncedSearch, onlyUnassigned, quickFilter]);
  const operationalFilterKey = JSON.stringify(operationalFilters);
  const searchPending = search.trim() !== debouncedSearch;
  const resultsReady = loadedFilterKey === operationalFilterKey && !searchPending;
  const advancedFilterCount = [advancedStatus, advancedOwner, advancedPeriod, onlyUnassigned].filter(Boolean).length;
  const hasActiveFilters = Boolean(search.trim()) || quickFilter !== "TODOS" || advancedFilterCount > 0;
  function clearOperationalFilters() {
    setSearch(""); setDebouncedSearch(""); setQuickFilter("TODOS");
    setAdvancedStatus(""); setAdvancedOwner(""); setAdvancedPeriod(""); setOnlyUnassigned(false);
  }

  // Busca todo o primeiro lote (Central + pedidos gerais) sob os filtros
  // atuais e substitui o que estava carregado — chamado ao entrar no painel
  // de Atendimento e sempre que busca/aba/filtro avançado mudar.
  const applyOperationalFilters = useCallback(async (quiet = false) => {
    if (quiet && (operationalRequestRef.current || operationalPagesInFlight.current > 0)) return;
    operationalRequestRef.current?.abort();
    const request = new AbortController();
    operationalRequestRef.current = request;
    operationalGeneration.current += 1;
    if (!quiet) setLoadingOperationalRows(true);
    setOperationalError("");
    try {
      const [centralResponse, generalResponse] = await Promise.all([
        fetch(buildOperationalAddress("/api/pilot/solicitacoes/central", operationalFilters), { cache: "no-store", signal: request.signal }),
        fetch(buildOperationalAddress("/api/pilot/solicitacoes", operationalFilters), { cache: "no-store", signal: request.signal }),
      ]);
      const centralPayload = await centralResponse.json() as { items?: RepositoryItem[]; nextCursor?: string | null; error?: string };
      const generalPayload = await generalResponse.json() as { solicitacoes?: CommunityRequest[]; nextCursor?: string | null; error?: string };
      if (request.signal.aborted) return;
      if ([centralResponse.status, generalResponse.status].some((status) => status === 401 || status === 403)) {
        setLoadedFilterKey(null);
        setCentral((current) => ({ ...current, repositories: current.repositories.map((repository) => ({ ...repository, items: [] })) }));
        setOpsGeneralItems([]);
        // Quem perdeu o acesso não continua lendo o pedido que estava aberto.
        setSelectedRow(null);
        setCentralItemsCursor(null); setOpsGeneralCursor(null);
      }
      if (!centralResponse.ok) throw new Error(centralPayload.error || "Não foi possível carregar os atendimentos.");
      if (!generalResponse.ok) throw new Error(generalPayload.error || "Não foi possível carregar os pedidos.");
      const centralItems = centralPayload.items || [];
      setCentral((current) => ({
        ...current,
        repositories: current.repositories.map((repository) => ({
          ...repository, items: centralItems.filter((item) => item.repositorio_id === repository.id),
        })),
      }));
      setCentralItemsCursor(centralPayload.nextCursor || null);
      setOpsGeneralItems(generalPayload.solicitacoes || []);
      setOpsGeneralCursor(generalPayload.nextCursor || null);
      setLastOperationalRefresh(new Date());
      setLoadedFilterKey(operationalFilterKey);
    } catch (caught) {
      if (!request.signal.aborted) setOperationalError((caught as Error).message);
    } finally {
      if (operationalRequestRef.current === request) {
        operationalRequestRef.current = null;
        setLoadingOperationalRows(false);
      }
    }
  }, [operationalFilters, operationalFilterKey]);
  useEffect(() => {
    if (mode !== "operations") return;
    const timer = window.setTimeout(() => void applyOperationalFilters(), 0);
    return () => {
      window.clearTimeout(timer);
      operationalRequestRef.current?.abort();
      operationalRequestRef.current = null;
      operationalGeneration.current += 1;
    };
  }, [mode, applyOperationalFilters]);

  // A fila pode mudar porque outro oficial assumiu, concluiu ou registrou um
  // retorno. Enquanto o painel está aberto, refazemos a consulta em segundo
  // plano e também assim que a pessoa volta à aba, preservando os filtros.
  useEffect(() => {
    if (mode !== "operations") return;
    const refresh = () => {
      if (document.visibilityState === "visible") void applyOperationalFilters(true);
    };
    const interval = window.setInterval(refresh, 5_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [mode, applyOperationalFilters]);

  const loadMoreCentral = useCallback(async () => {
    if (!centralItemsCursor) return;
    const generation = operationalGeneration.current;
    operationalPagesInFlight.current += 1;
    setLoadingMoreCentral(true);
    try {
      const address = buildOperationalAddress("/api/pilot/solicitacoes/central", operationalFilters, centralItemsCursor);
      const response = await fetch(address, { cache: "no-store" });
      const payload = await response.json() as { items?: RepositoryItem[]; nextCursor?: string | null; error?: string };
      if (generation !== operationalGeneration.current) return;
      if (!response.ok) throw new Error(payload.error || "Não foi possível carregar mais atendimentos.");
      const newItems = payload.items || [];
      setCentral((current) => ({
        ...current,
        repositories: current.repositories.map((repository) => {
          const additions = newItems.filter((item) => item.repositorio_id === repository.id);
          return additions.length ? { ...repository, items: [...repository.items, ...additions] } : repository;
        }),
      }));
      setCentralItemsCursor(payload.nextCursor || null);
    } catch (caught) { if (generation === operationalGeneration.current) setError((caught as Error).message); }
    finally { operationalPagesInFlight.current -= 1; setLoadingMoreCentral(false); }
  }, [centralItemsCursor, operationalFilters]);

  const loadMoreOpsGeneral = useCallback(async () => {
    if (!opsGeneralCursor) return;
    const generation = operationalGeneration.current;
    operationalPagesInFlight.current += 1;
    setLoadingMoreOpsGeneral(true);
    try {
      const address = buildOperationalAddress("/api/pilot/solicitacoes", operationalFilters, opsGeneralCursor);
      const response = await fetch(address, { cache: "no-store" });
      const payload = await response.json() as { solicitacoes?: CommunityRequest[]; nextCursor?: string | null; error?: string };
      if (generation !== operationalGeneration.current) return;
      if (!response.ok) throw new Error(payload.error || "Não foi possível carregar mais pedidos.");
      setOpsGeneralItems((current) => [...current, ...(payload.solicitacoes || [])]);
      setOpsGeneralCursor(payload.nextCursor || null);
    } catch (caught) { if (generation === operationalGeneration.current) setError((caught as Error).message); }
    finally { operationalPagesInFlight.current -= 1; setLoadingMoreOpsGeneral(false); }
  }, [opsGeneralCursor, operationalFilters]);
  const openCreate = useCallback((kind: RequestKind) => {
    setError(""); setFeedback("");
    // Trocar de assunto leva o texto junto: nada do que foi escrito se perde.
    setDraft((current) => (current.title.trim() || current.text.trim()
      ? current.kind === kind ? current : { ...current, kind, reach: defaultReach(kind), audience: [] } : newRequestDraft(kind)));
    setCompose((current) => ({ open: true, key: current.key + 1 }));
  }, []);
  const closeCompose = useCallback((sent: boolean) => {
    setCompose((current) => ({ ...current, open: false }));
    if (sent) setDraft(newRequestDraft());
  }, []);
  useEffect(() => {
    const open = (event: Event) => { event.preventDefault(); setMode("member"); openCreate("ORACAO"); };
    const openVisit = (event: Event) => { event.preventDefault(); setMode("member"); openCreate("VISITA"); };
    window.addEventListener("vinkulo:new-request", open);
    window.addEventListener("vinkulo:new-visit-request", openVisit);
    return () => { window.removeEventListener("vinkulo:new-request", open); window.removeEventListener("vinkulo:new-visit-request", openVisit); };
  }, [openCreate]);

  const myRequests = useMemo(() => items.filter((item) => Boolean(item.is_mine)), [items]);
  // Fonte dos itens do painel de Atendimento: os dois lados (Central e
  // pedidos gerais) já chegam filtrados pelo servidor sob busca/aba/filtro
  // avançado atuais (ver applyOperationalFilters/loadMoreCentral/
  // loadMoreOpsGeneral acima), então esta lista só combina e ordena — nada
  // aqui filtra de novo o que o servidor já filtrou.
  const operationalRows = useMemo<OperationalRow[]>(() => {
    const repositoryRows = central.repositories.flatMap((repository) => repository.items.map((item) => ({
      key: `repository-${item.id}`, source: "repository" as const, requestId: item.solicitacao_id,
      category: repository.tipo, title: item.titulo, description: item.descricao,
      person: item.solicitante_nome, photo: item.solicitante_foto, role: item.solicitante_papel,
      owner: item.responsavel_nome, date: item.criado_em, status: item.item_status,
      priority: item.prioridade, note: item.resultado || item.mensagem_atendimento,
      overdue: Boolean(item.retorno_atrasado), final: Boolean(item.finalizado_em), repositoryItem: item,
    })));
    const generalRows = opsGeneralItems.map((item) => ({
      key: `general-${item.id}`, source: "general" as const, requestId: item.id, category: item.tipo,
      title: item.titulo, description: item.descricao, person: item.solicitante_nome,
      photo: item.solicitante_foto, role: item.solicitante_papel, owner: item.responsavel_nome,
      date: item.criado_em, status: item.status, priority: item.prioridade || "NORMAL",
      note: item.ultima_atualizacao || item.descricao, overdue: false,
      final: item.status === "CONCLUIDA", generalItem: item,
    }));
    return [...repositoryRows, ...generalRows].sort((a, b) => {
      if (a.final !== b.final) return a.final ? 1 : -1;
      if ((a.priority === "URGENTE") !== (b.priority === "URGENTE")) return a.priority === "URGENTE" ? -1 : 1;
      return new Date(b.date).getTime() - new Date(a.date).getTime();
    });
  }, [central.repositories, opsGeneralItems]);
  // Os quatro cartões do painel e os números das abas usam contagens vindas
  // do servidor (fila inteira), não os itens já carregados na tela — senão,
  // com mais de um lote ou uma busca ativa, os números apareceriam menores
  // que o real. Pedido geral nunca é URGENTE nem "Visita" (isso é só de
  // repositório) nem "Aguardando retorno" (só visita atrasada usa esse
  // status), então essas três abas ficam inteiramente com a Central.
  const metrics = useMemo(() => ({
    open: central.itemsMetrics.open + requestsMetrics.open,
    urgent: central.itemsMetrics.urgent,
    // Pedido geral não tem responsável: conta como esperando alguém.
    unassigned: Number(central.itemsMetrics.unassigned || 0) + requestsMetrics.open,
    visits: central.itemsMetrics.visits,
    today: central.itemsMetrics.today + requestsMetrics.today,
  }), [central.itemsMetrics, requestsMetrics]);
  const tabCounts = useMemo(() => ({
    TODOS: central.itemsMetrics.total + requestsMetrics.total,
    ORACAO: central.itemsMetrics.prayerTotal,
    VISITA: central.itemsMetrics.visitTotal,
    URGENTES: metrics.urgent,
    PENDENTES: metrics.open,
    ACOMPANHAMENTO: central.itemsMetrics.inProgress + requestsMetrics.inProgress,
    RETORNO: central.itemsMetrics.overdue,
    CONCLUIDOS: central.itemsMetrics.completed + requestsMetrics.completed,
  }), [central.itemsMetrics, metrics.open, metrics.urgent, requestsMetrics]);

  function closeDetail() { setMemberDetail(null); setTrackId(0); }
  function clearMessages() { setFeedback(""); setError(""); }

  async function deleteRequest(id: number) {
    if (busy) return;
    setBusy("deleting-request"); setError("");
    try {
      const response = await fetch("/api/pilot/solicitacoes/excluir", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Não foi possível excluir.");
      setItems((current) => current.filter((item) => item.id !== id));
      closeDetail(); setSelectedRow(null);
      await load(true);
      if (mode === "operations") await applyOperationalFilters();
      setFeedback("Pedido excluído.");
    } catch (caught) { setError((caught as Error).message); }
    finally { setBusy(""); }
  }
  async function updateGeneral(item: CommunityRequest, status: RequestStatus) {
    const updated = await requestAction(`general-${item.id}`, "/api/pilot/solicitacoes", { id: item.id, status }, "Situação atualizada. Quem pediu foi avisado.");
    if (updated && status === "CONCLUIDA") setSelectedRow(null);
  }
  async function requestAction(key: string, endpoint: string, payload: Record<string, unknown>, successMessage: string) {
    setBusy(key); clearMessages();
    try {
      const response = await fetch(endpoint, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const responsePayload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(responsePayload.error || "Não foi possível concluir a ação.");
      setFeedback(successMessage);
      // Sequencial: load() reescreve central.repositories com o primeiro
      // lote sem filtro; se isso corresse junto com o refetch filtrado, o
      // resultado dependeria de qual dos dois terminasse por último. Rodar
      // depois garante que a fila filtrada do painel de Atendimento vence.
      await load(true);
      if (mode === "operations") await applyOperationalFilters();
      return true;
    } catch (caught) { setError((caught as Error).message); }
    finally { setBusy(""); }
    return false;
  }
  // A folha aberta acompanha a fila: mostra o pedido como está agora, e não
  // como estava quando foi tocado.
  const openRow = selectedRow && (operationalRows.find((row) => row.key === selectedRow.key) || selectedRow);
  const careItem = openRow?.repositoryItem;
  function openOperationalDetail(row: OperationalRow) { setError(""); setSelectedRow(row); }
  const centralAction = (key: string, payload: Record<string, unknown>, message: string) =>
    requestAction(key, "/api/pilot/solicitacoes/central", payload, message);
  const takeRequest = (item: RepositoryItem) => centralAction(`take-${item.id}`, { action: "ASSUMIR_ITEM", itemId: item.id }, `Pedido com você. ${firstName(item.solicitante_nome)} foi avisado(a).`);
  const updateRequest = (item: RepositoryItem, update: CareUpdate, message: string) => centralAction(`workflow-${item.id}`, {
    action: "ATUALIZAR_ITEM", itemId: item.id, mensagemAtendimento: "", testemunho: "", testemunhoPermissao: "NAO_INFORMADO", resultado: "", ...update,
  }, message);
  async function confirmAnsweredPrayer(item: CommunityRequest, testimony: string, permission: string) {
    const ok = await requestAction(`answered-${item.id}`, "/api/pilot/solicitacoes", { action: "CONFIRMAR_ORACAO_ATENDIDA", id: item.id, testemunho: testimony, testemunhoPermissao: permission }, "Que alegria! A equipe foi avisada.");
    if (ok) closeDetail();
  }
  function openChat(userId: number) {
    closeDetail();
    window.dispatchEvent(new CustomEvent("vinkulo:open-chat", { detail: { userId } }));
  }
  const showUnassigned = () => { setQuickFilter("PENDENTES"); setOnlyUnassigned(true); };
  const pickFilter = (value: string) => { setQuickFilter(value); setOnlyUnassigned(false); };
  const unassigned = quickFilter === "PENDENTES" && onlyUnassigned;
  const draftKept = !compose.open && Boolean(draft.title.trim() || draft.text.trim());
  const tracked = memberDetail ? items.find((item) => item.id === memberDetail.id) || memberDetail : items.find((item) => item.id === trackId);
  const closeTracker = () => { setError(""); closeDetail(); };

  if (loading) return <section className="requests-workspace rq" aria-busy="true"><div className="rq-skeleton" aria-label="Carregando pedidos"><span /><span /><span /></div></section>;

  const modal = compose.open || Boolean(tracked) || Boolean(selectedRow);
  return <section className="requests-workspace rq">
    <h1 className="rq-hidden">Pedidos</h1>
    {central.canOperate && <nav className="rq-switch" aria-label="Escolher visão" data-on={mode}>
      <button type="button" aria-pressed={mode === "member"} onClick={() => setMode("member")}>Meu espaço</button>
      <button type="button" aria-pressed={mode === "operations"} onClick={() => setMode("operations")}>Atendimento</button>
    </nav>}

    {(feedback || (error && !modal)) && <TransientFeedback className={`operations-feedback ${error ? "error" : ""}`} role="status">{error && !modal ? error : feedback}</TransientFeedback>}
    {entryNotice > 0 && centralLoaded && <TransientFeedback noticeKey={`requests-entry-${entryNotice}`} role="status" durationMs={8000}>
      {central.canOperate && metrics.open > 0
        ? <div className="app-toast-message"><strong>{metrics.open} {metrics.open === 1 ? "pedido para revisar" : "pedidos para revisar"}</strong><button type="button" onClick={() => setMode("operations")}>Ver atendimento</button></div>
        : <div className="app-toast-message"><strong>Precisa de oração ou acompanhamento?</strong><button type="button" onClick={() => { setMode("member"); openCreate("ORACAO"); }}>Fazer um pedido</button></div>}
    </TransientFeedback>}

    {mode === "member" ? <div className="rq-cols">
      <div className="rq-main">
        <section className="rq-care" aria-labelledby="request-welcome-title">
          <PrayerWelcomeArt communityId={communityId} />
          <h2 id="request-welcome-title">Como podemos cuidar de você hoje?</h2>
          <p>Você escolhe o que contar e sempre sabe quem vai ler.</p>
          <div className="rq-two">
            <button type="button" onClick={() => openCreate("ORACAO")}><AppIcon name="hands" size={30} /><span><b>Oração</b><small>Vamos orar com você</small></span></button>
            <button type="button" onClick={() => openCreate("VISITA")}><AppIcon name="walk" size={30} /><span><b>Visita</b><small>Receba alguém</small></span></button>
          </div>
          <button type="button" className="rq-trust" onClick={() => setReadersOpen(true)}><AppIcon name="shield" size={22} /><span>Veja quem pode ler seus pedidos</span><AppIcon name="next" size={16} /></button>
        </section>
        <div className="rq-chips" role="group" aria-label="Outros pedidos">{REQUEST_KINDS.slice(2).map((kind) => <button type="button" key={kind} onClick={() => openCreate(kind)}><AppIcon name={REQUEST_LOOK[kind].icon} size={18} />{REQUEST_LOOK[kind].label}</button>)}</div>
        {draftKept && <button type="button" className="rq-draft" onClick={() => setCompose((current) => ({ open: true, key: current.key + 1 }))}><AppIcon name="edit" size={20} /><span><b>Continuar o pedido que você começou</b><small>{draft.title.trim() || draft.text.trim().slice(0, 60)}</small></span><AppIcon name="next" size={18} /></button>}
        <section className="rq-block" aria-labelledby="my-requests-title">
          <h2 id="my-requests-title">Meus pedidos</h2>
          {myRequests.length ? <div className="rq-mine">{myRequests.map((item) => <button type="button" key={item.id} className="rq-card" onClick={() => { setError(""); setMemberDetail(item); }}>
            <span className="rq-row"><span className="rq-icon v"><AppIcon name={REQUEST_LOOK[item.tipo].icon} size={22} /></span><span><b>{item.titulo}</b><small>{REQUEST_LOOK[item.tipo].label} · {requestAgo(item.criado_em)}</small></span><AppIcon name="next" size={18} /></span>
            <RequestTrack item={item} />
            {(item.responsavel_nome || item.mensagem_atendimento) && <small className="rq-last">{item.mensagem_atendimento || `Com ${item.responsavel_nome}`}</small>}
          </button>)}</div> : <div className="rq-empty"><AppIcon name="hands" size={30} /><b>Você ainda não tem pedidos</b><p>Quando precisar, este espaço estará aqui.</p></div>}
          {requestsCursor && <button type="button" className="rq-more-btn" disabled={loadingMoreRequests} onClick={() => void loadMoreRequests()}>{loadingMoreRequests ? "Carregando pedidos…" : "Carregar mais pedidos"}</button>}
        </section>
      </div>
      {(central.pastoresContato.length > 0 || central.whatsappPreference.canConfigure) && <aside className="rq-block" aria-labelledby="request-pastors-title">
        <h2 id="request-pastors-title">Fale com um pastor</h2>
        {central.pastoresContato.map((pastor) => <button key={pastor.id} type="button" className="rq-option" onClick={() => setPendingPastor(pastor)}><RequestAvatar name={pastor.nome} photo={pastor.foto} /><span><b>{pastor.nome}</b><small>Escolha como falar</small></span><AppIcon name="chat" size={20} /></button>)}
        {central.whatsappPreference.canConfigure && <label className="rq-toggle"><span><b>Disponibilizar meu WhatsApp</b><small>{central.whatsappPreference.hasPhone ? "Os membros veem um botão para falar com você" : "Cadastre um telefone válido no perfil para ativar"}</small></span>
          <input type="checkbox" role="switch" checked={central.whatsappPreference.enabled} disabled={busy === "whatsapp" || !central.whatsappPreference.hasPhone} onChange={(event) => void centralAction("whatsapp", { action: "TOGGLE_WHATSAPP", enabled: event.target.checked }, event.target.checked ? "Seu WhatsApp agora está disponível aos membros ativos." : "Seu WhatsApp deixou de aparecer aos membros.")} /></label>}
      </aside>}
    </div> : <div className="rq-ops">
      <div className="rq-met" role="group" aria-label="Resumo do atendimento">{([
        ["Urgentes", metrics.urgent, quickFilter === "URGENTES", () => pickFilter("URGENTES")],
        ["Sem responsável", metrics.unassigned, unassigned, showUnassigned],
        ["Aguardando retorno", tabCounts.RETORNO, quickFilter === "RETORNO", () => pickFilter("RETORNO")],
        ["Em aberto", metrics.open, quickFilter === "PENDENTES" && !unassigned, () => pickFilter("PENDENTES")],
      ] as Array<[string, number, boolean, () => void]>).map(([label, count, on, choose]) => <button key={label} type="button" aria-pressed={on} onClick={on ? () => pickFilter("TODOS") : choose}><b>{count}</b><span>{label}</span></button>)}</div>
      <div className="rq-tools">
        <label className="rq-search"><span className="rq-hidden">Buscar pedidos</span><AppIcon name="search" size={20} /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nome, pedido ou observação" /></label>
        <button type="button" className="rq-filter" aria-label={advancedFilterCount ? `Filtros, ${advancedFilterCount} em uso` : "Filtros"} onClick={() => setAdvancedOpen(true)}><AppIcon name="filter" size={21} />{advancedFilterCount > 0 && <i>{advancedFilterCount}</i>}</button>
      </div>
      <nav className="rq-chips" aria-label="Filtros rápidos">{[
        ["TODOS", "Todos", tabCounts.TODOS], ["ORACAO", "Orações", tabCounts.ORACAO], ["VISITA", "Visitas", tabCounts.VISITA],
        ["ACOMPANHAMENTO", "Em acompanhamento", tabCounts.ACOMPANHAMENTO], ["CONCLUIDOS", "Já atendidos", tabCounts.CONCLUIDOS],
      ].map(([value, label, count]) => <button key={String(value)} type="button" aria-pressed={quickFilter === value} onClick={() => pickFilter(String(value))}>{label} <span>{count}</span></button>)}</nav>

      {operationalError && <div className="v-note bad rq-fail" role="alert"><AppIcon name="alert" size={20} /><span><b>Não foi possível atualizar os pedidos.</b> {operationalError}{resultsReady && " Esta é a última lista que carregou."}</span><button type="button" onClick={() => void applyOperationalFilters()}>Tentar novamente</button></div>}
      <p className="rq-live" role="status">{searchPending || loadingOperationalRows || (!resultsReady && !operationalError) ? "Buscando pedidos…" : operationalError ? "Atualização indisponível"
        : `${operationalRows.length} ${operationalRows.length === 1 ? "pedido" : "pedidos"}${centralItemsCursor || opsGeneralCursor ? ", e há mais" : ""}${lastOperationalRefresh ? ` · atualizado às ${lastOperationalRefresh.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : ""}`}</p>
      {resultsReady && (operationalRows.length ? <ul className="rq-queue">{operationalRows.map((row) => {
        const waiting = row.repositoryItem && !row.owner && !row.final;
        return <li key={row.key} className={row.final ? "final" : ""}>
          <button type="button" className="rq-line" onClick={() => openOperationalDetail(row)}><RequestAvatar name={row.person} photo={row.photo} size={48} />
            <span><b>{row.title}{row.priority === "URGENTE" && !row.final && <i>Urgente</i>}</b><small>{row.person} · {REQUEST_LOOK[row.category].label} · {requestAgo(row.date)}</small>
              <em className={row.overdue ? "late" : waiting ? "wait" : ""}>{row.final ? statusLabel(row) : `${row.overdue ? "Retorno atrasado · " : ""}${row.owner ? `Com ${firstName(row.owner)}` : waiting ? "Sem responsável" : statusLabel(row)}`}</em></span></button>
          {waiting && <button type="button" className="rq-take" disabled={Boolean(busy)} aria-label={`Assumir ${row.title}, de ${row.person}`} onClick={() => void takeRequest(row.repositoryItem!)}>{busy === `take-${row.repositoryItem!.id}` ? "…" : "Assumir"}</button>}
        </li>; })}</ul>
        : !operationalError && <div className="rq-empty"><AppIcon name="check" size={30} /><b>{hasActiveFilters ? "Nenhum pedido encontrado com esses filtros." : "Nenhum pedido para atendimento no momento."}</b>
          {hasActiveFilters && <button type="button" className="rq-more-btn" onClick={clearOperationalFilters}>Ver toda a fila</button>}</div>)}
      {resultsReady && !loadingOperationalRows && !operationalError && (centralItemsCursor || opsGeneralCursor) && <div className="rq-pages">
        {centralItemsCursor && <button type="button" className="rq-more-btn" disabled={loadingMoreCentral} onClick={() => void loadMoreCentral()}>{loadingMoreCentral ? "Carregando atendimentos…" : "Carregar mais orações e visitas"}</button>}
        {opsGeneralCursor && <button type="button" className="rq-more-btn" disabled={loadingMoreOpsGeneral} onClick={() => void loadMoreOpsGeneral()}>{loadingMoreOpsGeneral ? "Carregando pedidos…" : "Carregar mais pedidos"}</button>}
      </div>}

      {central.canManageRepositories && central.repositories.some((repository) => repository.status === "SUGERIDO") && <details className="rq-setup"><summary>Escolher o ministério de oração e visita<AppIcon name="down" size={18} /></summary>
        {central.repositories.filter((repository) => repository.status === "SUGERIDO").map((repository) => <div key={repository.id}>
          <label className="v-field">{repository.tipo === "ORACAO" ? "Pedidos de oração" : "Pedidos de visita"}<select value={repositoryMinistries[repository.id] || ""} onChange={(event) => setRepositoryMinistries((current) => ({ ...current, [repository.id]: event.target.value }))}><option value="">Sem ministério definido</option>{central.ministries.map((ministry) => <option key={ministry.id} value={ministry.id}>{ministry.nome}</option>)}</select></label>
          <button type="button" className="rq-more-btn" disabled={busy === `repository-${repository.id}`} onClick={() => void centralAction(`repository-${repository.id}`, { action: "CONFIRMAR_REPOSITORIO", repositoryId: repository.id, ministryId: Number(repositoryMinistries[repository.id]) || null }, "Pronto. Quem lidera este ministério passa a receber os pedidos.")}>Confirmar</button>
        </div>)}</details>}
      {canManage && <p className="rq-under">Pedidos concluídos saem sozinhos depois de 30 dias.</p>}
    </div>}

    {compose.open && <RequestComposer key={compose.key} draft={draft} onDraft={setDraft} audienceOptions={audienceOptions} hasPhone={central.whatsappPreference.hasPhone}
      onClose={closeCompose} onSent={() => void load(true)} onTrack={(id) => { closeCompose(true); setMode("member"); setTrackId(id); }} />}
    {readersOpen && <WhoReadsRequests onClose={() => setReadersOpen(false)} />}
    {tracked && <RequestTracker key={tracked.id} item={tracked} busy={Boolean(busy)} error={error} onClose={closeTracker} onChat={openChat}
      onConfirm={(testimony, permission) => void confirmAnsweredPrayer(tracked, testimony, permission)} onDelete={() => void deleteRequest(tracked.id)} />}
    {openRow && <RequestCareSheet key={openRow.key} row={openRow} item={careItem} actorId={central.currentActor.id} busy={Boolean(busy)} error={error} statusLabel={statusLabel({ ...openRow, overdue: false })} audience={openRow.generalItem?.publico_resumo || ""}
      canDelete={canManage || central.canManageRepositories || Boolean(central.canOperate && careItem)} people={central.assignees}
      onClose={() => { setError(""); setSelectedRow(null); }}
      onTake={() => takeRequest(careItem!)} onUpdate={(update, message) => updateRequest(careItem!, update, message)}
      onRecord={(type, message) => centralAction(`event-${careItem!.id}`, { action: "ADICIONAR_EVENTO", itemId: careItem!.id, tipo: type, mensagem: message }, type === "NOTA_INTERNA" ? "Nota interna guardada." : type === "ATUALIZACAO_MEMBRO" ? "Mensagem enviada." : "Registro guardado.")}
      onAssign={(userId, transfer) => centralAction(`assign-${careItem!.id}`, { action: transfer ? "TRANSFERIR_ITEM" : "ADICIONAR_PARTICIPANTE", itemId: careItem!.id, userId }, transfer ? "Atendimento transferido." : "Participante adicionado.")}
      onPublish={() => centralAction(`testimony-${careItem!.id}`, { action: "PUBLICAR_TESTEMUNHO", itemId: careItem!.id }, "Testemunho compartilhado no mural.")}
      onDelete={() => void deleteRequest(openRow.requestId)} onGeneral={(status) => void updateGeneral(openRow.generalItem!, status)} />}
    {advancedOpen && <Sheet title="Filtros" onClose={() => setAdvancedOpen(false)}>
      <div className="v-sheet-body rq-body">
        <label className="v-field">Situação<select value={advancedStatus} onChange={(event) => setAdvancedStatus(event.target.value)}><option value="">Todas</option>{allOperationalStatuses.map((status) => <option key={status} value={status}>{statusLabel({ status } as OperationalRow)}</option>)}</select></label>
        <label className="v-field">Responsável<select value={advancedOwner} onChange={(event) => setAdvancedOwner(event.target.value)}><option value="">Todos</option>{central.assignees.map((person) => <option key={person.id} value={person.id}>{person.nome}</option>)}</select></label>
        <label className="v-field">Recebidos desde<input type="date" value={advancedPeriod} onChange={(event) => setAdvancedPeriod(event.target.value)} /></label>
        <label className="rq-toggle"><span><b>Só os sem responsável</b></span><input type="checkbox" role="switch" checked={onlyUnassigned} onChange={(event) => setOnlyUnassigned(event.target.checked)} /></label>
      </div>
      <footer className="v-sheet-foot"><button type="button" className="v-btn" onClick={clearOperationalFilters}>Limpar</button><button type="button" className="v-btn act" onClick={() => setAdvancedOpen(false)}>Ver pedidos</button></footer>
    </Sheet>}
    {pendingPastor && <Sheet title={`Falar com ${firstName(pendingPastor.nome)}`} onClose={() => setPendingPastor(null)}>
      <div className="v-sheet-body rq-body">
        <div className="rq-person"><RequestAvatar name={pendingPastor.nome} photo={pendingPastor.foto} size={84} /><b>{pendingPastor.nome}</b></div>
        <div className="rq-options">
          <button type="button" className="rq-option" onClick={() => { const { id } = pendingPastor; setPendingPastor(null); openChat(id); }}><span className="rq-icon v"><AppIcon name="chat" size={22} /></span><span><b>Mensagem no Vínkulo</b><small>Seu número não é mostrado</small></span><AppIcon name="next" size={18} /></button>
          <button type="button" className="rq-option" onClick={() => { window.open(pendingPastor.whatsappUrl, "_blank", "noopener,noreferrer"); setPendingPastor(null); }}><span className="rq-icon ok"><AppIcon name="phone" size={22} /></span><span><b>WhatsApp</b><small>Abre outro aplicativo e mostra seu número</small></span><AppIcon name="next" size={18} /></button>
        </div>
      </div>
    </Sheet>}
  </section>;
}

function statusLabel(row: Pick<OperationalRow, "status" | "category" | "overdue">) { if (row.overdue) return "Aguardando retorno"; return ({ ABERTA: "Novo pedido", ABERTO: "Aguardando responsável", EM_ANALISE: "Em análise", EM_ORACAO: "Em oração", EM_ACOMPANHAMENTO: "Em acompanhamento", AGUARDANDO_CONTATO: "Aguardando contato", AGUARDANDO_RETORNO: "Aguardando retorno", EM_PROCESSO: "Visita sendo organizada", VISITA_AGENDADA: "Visita agendada", VISITA_REALIZADA: "Visita realizada", CONCLUIDA: "Já atendido", FINALIZADO: "Finalizado", ORACAO_ATENDIDA: "Oração atendida", VISITA_CONCLUIDA: "Visita concluída", NOVA_VISITA: "Solicita nova visita" } as Record<string, string>)[row.status] || row.status; }
const allOperationalStatuses = ["ABERTO", "EM_ORACAO", "EM_ACOMPANHAMENTO", "AGUARDANDO_CONTATO", "AGUARDANDO_RETORNO", "EM_PROCESSO", "VISITA_AGENDADA", "VISITA_REALIZADA", "FINALIZADO", "ORACAO_ATENDIDA", "VISITA_CONCLUIDA", "NOVA_VISITA"];

