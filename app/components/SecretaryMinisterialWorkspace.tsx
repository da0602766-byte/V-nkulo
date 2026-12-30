"use client";
import useFeedDialog from "./feed/useFeedDialog";
import { ALL_MINISTRY_DATA, ministryRefreshTargets, type MinistryDataset } from "../lib/ministry-refresh";
import dynamic from "next/dynamic";
import TransientFeedback from "./TransientFeedback";
import "./ministry-management.css";
import "./ministry-quick.css";
import {compareLoad, weeklyDates, movePeriod, wallClock} from "../lib/ministry-recurrence";
import {useBrowserStorage} from "./useBrowserStorage";
import "./directory-controls.css";
import "./ministry-catalog.css";
import { matchesDirectorySearch } from "../lib/directory-search";
import SafeImage from "./SafeImage";
import FileSaveActions from "./FileSaveActions";
import AppIcon from "./AppIcon";
import MinistryPicker from "./MinistryPicker";
import { ministryLook } from "../lib/ministry-look";
import NextScheduleCard from "./NextScheduleCard";


import {
  type CSSProperties,
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import NativeImageUpload from "./NativeImageUpload";
import VerifiedOwnerName from "./VerifiedOwnerName";
import {
  groupScheduleResources,
  mergeScheduleResourceLinks,
} from "../lib/schedule-resources";
import {
  addCalendarEventForDevice,
  downloadFileForDevice,
  shareToWhatsAppApp,
} from "../lib/androidNativeBridge";

const detailLoading = () => <p role="status">Carregando esta seção…</p>;
const PersonalRepertoire = dynamic(() => import("./PersonalRepertoire"), { loading: detailLoading });
const ChecklistTemplates = dynamic(() => import("./ChecklistTemplates"), { loading: detailLoading });
const MinistryScheduleWizard = dynamic(() => import("./MinistryScheduleWizard"), { loading: detailLoading });

type Volunteer = {
  id: number;
  ministerio_id: number;
  usuario_id: number;
  nome: string;
  funcao: string;
  papel: "VOLUNTARIO" | "LIDER";
  dias_disponiveis: string[];
  periodo_preferido: string;
  limite_escalas: number;
  escalas_ativas: number;
  is_mine: number;
  foto_perfil?: string | null;
  titulo_oficial?: string | null;
};
type Ministry = {
  id: number;
  nome: string;
  descricao: string;
  categoria: string;
  status: "ATIVO" | "INATIVO";
  youtube_url: string;
  spotify_url: string;
  banner_url: string;
  total_integrantes: number;
  confirmacoes_pendentes: number;
  responsavel_titulo_oficial?: string | null;
  responsavel_usuario_id: number | null;
  responsavel_nome: string | null;
  criado_em: string;
  can_manage: number;
  can_schedule: number;
  can_remove_members?: number;
  can_remove_leaders?: number;
  can_archive?: number;
  can_delete: number;
  fio_habilitado: number;
  fio_etapas: string[];
  voluntarios: Volunteer[];
  categorias_visitantes: Array<{
    id: number;
    nome: string;
    icone: string;
    cor: string;
    total_visitantes: number;
  }>;
};
type AvailableUser = { id: number; nome: string; papel: string };
type Assignment = {
  id: number;
  voluntario_id: number;
  usuario_id: number;
  equipe_id: number | null;
  equipe_nome: string | null;
  equipe_cor: string | null;
  nome: string;
  funcao: string;
  status: "PENDENTE" | "CONFIRMADA" | "INDISPONIVEL" | "SUBSTITUICAO_SOLICITADA" | "AUSENTE";
  is_mine: number;
  telefone?: string;
  foto_perfil?: string | null;
  owner_verified?: number;
  titulo_oficial?: string | null;
};
type ScheduleTeam = {
  equipe_id: number;
  equipe_nome: string;
  equipe_cor: string;
  funcao: string;
  ponto_encontro: string;
  horario_encontro: string;
};
type SelectedScheduleTeam = {
  equipeId: number;
  funcao: string;
  pontoEncontro: string;
  horarioEncontro: string;
};
type SelectedScheduleAssignment = {
  voluntarioId: number;
  equipeId: number | null;
};
type ReplacementCandidate = {
  voluntarioId: number;
  usuarioId: number;
  nome: string;
  funcao: string;
  fotoPerfil: string | null;
};
type SecretaryLink = {
  id: string;
  tipo: "YOUTUBE" | "SPOTIFY" | "CIFRA_CLUB" | "GOOGLE_DRIVE" | "PERSONALIZADO";
  titulo: string;
  url: string;
};
type ReusableSecretaryLink = Omit<SecretaryLink, "id"> & {
  id: number;
  ministerio_id: number;
  item_id?: number | null;
};
type SecretaryLibraryItem = {
  id: number;
  ministerio_id: number;
  titulo: string;
  links: ReusableSecretaryLink[];
};
function blankSecretaryLink(): SecretaryLink {
  return {
    id: "draft-resource-1",
    tipo: "YOUTUBE",
    titulo: "",
    url: "",
  };
}
/** Etapa do Fio do Ministério dentro de uma escala (ver ministry-validation.ts). */
type FioStep = {
  id: string;
  titulo: string;
  feito: boolean;
  feitoEm: string | null;
  feitoPor: number | null;
};
type Schedule = {
  id: number;
  ministerio_id: number;
  ministerio_nome: string;
  ministerio_categoria: string;
  equipe_id: number | null;
  equipe_nome: string | null;
  equipes: ScheduleTeam[];
  titulo: string;
  inicia_em: string;
  termina_em: string;
  local: string;
  status: "RASCUNHO" | "AGENDADA" | "PUBLICADA" | "AGUARDANDO_CHECKLIST" | "ENCERRADA" | "CANCELADA";
  publicar_em: string | null;
  observacoes: string;
  responsavel_usuario_id: number | null;
  responsavel_nome: string | null;
  repertorio: string[];
  links_recursos: SecretaryLink[];
  fio_etapas: FioStep[];
  criado_em: string;
  campos_respostas?: Record<string, unknown>;
  can_manage: number;
  can_delete: number;
  designacoes: Assignment[];
  substitution_candidates: ReplacementCandidate[];
};
type TemporaryAccessSummary = {
  id: number;
  designacaoId: number;
  beneficiarioUsuarioId: number;
  beneficiarioNome: string;
  beneficiarioFoto: string | null;
  funcao: string;
  recurso: "ESCALA_LEITURA" | "ESTACIONAMENTO";
  recursoLabel: string;
  iniciaEm: string;
  terminaEm: string;
  status: "PENDENTE" | "AGUARDANDO_HORARIO" | "ATIVO" | "EXPIRADO" | "CANCELADO" | "NEGADO";
};
type MinistryTeamMember = {
  equipe_id: number;
  voluntario_id: number;
  usuario_id: number;
  nome: string;
  funcao: string;
};
type MinistryTeam = {
  id: number;
  nome: string;
  descricao: string;
  cor: string;
  ordem: number;
  total_membros: number;
  membros: MinistryTeamMember[];
};
type ChecklistItem = {
  id: number;
  escala_id: number;
  designacao_id: number | null;
  tarefa: string;
  status: "PENDENTE" | "FEITO" | "NAO_FEITO";
  observacao: string;
  is_mine: number;
};
type ChecklistDraft = { id: string; tarefa: string; voluntarioId: string };
type Tab =
  | "disponibilidade"
  | "repertorio"
  | "painel"
  | "integrantes"
  | "equipes"
  | "escalas"
  | "checklist"
  | "relatorios"
  | "historico"
  | "configuracoes";

const CATEGORY_LABELS: Record<string, string> = {
  LOUVOR: "Louvor",
  RECEPCAO: "Recepção",
  CRIANCAS: "Crianças",
  MIDIA: "Mídia",
  ACAO_SOCIAL: "Ação social",
  INTERCESSAO: "Intercessão",
  DIACONIA: "Diaconia",
  ESTACIONAMENTO: "Estacionamento",
  OUTRO: "Outro",
};
const DAYS = [
  ["DOM", "Dom"],
  ["SEG", "Seg"],
  ["TER", "Ter"],
  ["QUA", "Qua"],
  ["QUI", "Qui"],
  ["SEX", "Sex"],
  ["SAB", "Sáb"],
];

function parseFavorites(raw:string|null):number[]{try{const saved=JSON.parse(raw||'[]');return Array.isArray(saved)?saved.filter(n=>Number.isSafeInteger(n)&&n>0):[];}catch{return [];}}

export default function SecretaryMinisterialWorkspace({
  permissions,
  communityName,
  preferenceKey,
}: {
  preferenceKey: string;
  permissions: string[];
  communityName: string;
}) {
  const [ministries, setMinistries] = useState<Ministry[]>([]);
  const [favorites,setFavorites]=useBrowserStorage(`ministry-favorites:${preferenceKey}`,parseFavorites);
  function toggleFavorite(id:number){setFavorites(current=>current.includes(id)?current.filter(n=>n!==id):[...current,id]);}

  const [availableUsers, setAvailableUsers] = useState<AvailableUser[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [expandedChecklistSchedules, setExpandedChecklistSchedules] = useState<number[]>([]);
  const [teams, setTeams] = useState<MinistryTeam[]>([]);
  const [canCreate, setCanCreate] = useState(false);
  const [canScheduleAll, setCanScheduleAll] = useState(false);
  const [selectedMinistryId, setSelectedMinistryId] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>("painel");
  const [memberOptionsId, setMemberOptionsId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [resourcesLoaded, setResourcesLoaded] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [catalogCategory, setCatalogCategory] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [selectedAssignments, setSelectedAssignments] = useState<
    SelectedScheduleAssignment[]
  >([]);
  const [selectedTeams, setSelectedTeams] = useState<SelectedScheduleTeam[]>([]);
  const [expandedTeamId, setExpandedTeamId] = useState<number | null>(null);
  const [links, setLinks] = useState<SecretaryLink[]>([blankSecretaryLink()]);
  const [libraryItems, setLibraryItems] = useState<SecretaryLibraryItem[]>([]);
  const [selectedLibraryItemIds, setSelectedLibraryItemIds] = useState<number[]>([]);
  const [scheduleStartsAt, setScheduleStartsAt] = useState("");
  const [scheduleEndsAt, setScheduleEndsAt] = useState("");
  const [scheduleCreatorOpen, setScheduleCreatorOpen] = useState(false);
  const [pickingMinistry, setPickingMinistry] = useState(false);
  const [desktopMinistry, setDesktopMinistry] = useState(false);
  const [desktopScheduleId, setDesktopScheduleId] = useState<number | null>(null);
  const [optionsFor, setOptionsFor] = useState<number | null>(null);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 1100px)");
    const sync = () => setDesktopMinistry(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  const [checklistDraft, setChecklistDraft] = useState<ChecklistDraft[]>([]);
  // O relógio vem de estado: lê-lo na renderização daria valores diferentes no
  // servidor e no cliente e quebraria a hidratação.
  const [agora, setAgora] = useState(0);
  const [escalasExpandidas, setEscalasExpandidas] = useState<number[]>([]);
  const [editandoFioId, setEditandoFioId] = useState<number | null>(null);
  const [fioActionError, setFioActionError] = useState<{
    scheduleId: number;
    stepId: string;
    message: string;
  } | null>(null);
  const [shareSchedule, setShareSchedule] = useState<Schedule | null>(null);
  const [editingSchedule, setEditingSchedule] = useState<Schedule | null>(null);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [refreshingLeaders, setRefreshingLeaders] = useState(false);
  const [teamColor, setTeamColor] = useState("#7157e8");
  const [replacementScheduleId, setReplacementScheduleId] = useState<number | null>(null);
  const [replacementVolunteerId, setReplacementVolunteerId] = useState(0);
  const [renderedAt] = useState(() => Date.now());
  const tabStrip = useRef<HTMLElement>(null);
  // Numa faixa que rola, a seção aberta precisa estar à vista.
  useEffect(() => {
    const strip = tabStrip.current;
    const active = strip?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (strip && active) strip.scrollTo({ left: active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2 });
  }, [tab, selectedMinistryId]);
  const ministryHeader = useRef<HTMLElement>(null);
  const [source, setSource] = useState<Schedule | null>(null);
  const [weeks, setWeeks] = useState(1);
  const [personQuery,setPersonQuery]=useState("");
  const [personFilter,setPersonFilter]=useState("all");
  const [scheduleFilter,setScheduleFilter]=useState("all");
  const [scheduleQuery,setScheduleQuery]=useState("");
  const [needed,setNeeded]=useState(4);
  const [draftLead,setDraftLead]=useState("");
  const [batchMessage,setBatchMessage]=useState("");
  const loadRequest = useRef<AbortController | null>(null);
  const teamsRequest = useRef<AbortController | null>(null);
  const loadData = useCallback(async (quiet = false, targets: MinistryDataset[] = ALL_MINISTRY_DATA) => {
    loadRequest.current?.abort();
    const controller = new AbortController();
    loadRequest.current = controller;
    if (!quiet) setLoading(true);
    setError("");
    try {
      const [ministriesResponse, schedulesResponse, resourcesResponse] =
        await Promise.all([
          targets.includes("ministries") ? fetch("/api/pilot/ministerios", { cache: "no-store", signal: controller.signal }) : null,
          targets.includes("schedules") ? fetch("/api/pilot/escalas", { cache: "no-store", signal: controller.signal }) : null,
          targets.includes("resources") ? fetch("/api/pilot/ministerios/recursos", { cache: "no-store", signal: controller.signal }) : null,
        ]);
      const ministriesPayload = ministriesResponse ? await readJson<{
        ministerios?: Ministry[];
        availableUsers?: AvailableUser[];
        canCreate?: boolean;
        canScheduleAll?: boolean;
        error?: string;
      }>(ministriesResponse) : null;
      const schedulesPayload = schedulesResponse ? await readJson<{
        escalas?: Schedule[];
        error?: string;
      }>(schedulesResponse) : null;
      const resourcesPayload = resourcesResponse ? await readJson<{
        checklist?: ChecklistItem[];
        bibliotecaItens?: SecretaryLibraryItem[];
        error?: string;
      }>(resourcesResponse) : null;
      if (controller.signal.aborted) return;
      if (ministriesResponse && !ministriesResponse.ok) throw new Error(ministriesPayload?.error || "Não foi possível carregar os ministérios.");
      if (schedulesResponse && !schedulesResponse.ok) throw new Error(schedulesPayload?.error || "Não foi possível carregar as escalas.");
      if (resourcesResponse && !resourcesResponse.ok) throw new Error(resourcesPayload?.error || "Não foi possível carregar os checklists.");
      if (ministriesPayload) {
        const nextMinistries = ministriesPayload.ministerios || [];
        setMinistries(nextMinistries);
        setAvailableUsers(ministriesPayload.availableUsers || []);
        setCanCreate(Boolean(ministriesPayload.canCreate));
        setCanScheduleAll(Boolean(ministriesPayload.canScheduleAll));
        setSelectedMinistryId((current) =>
          current && nextMinistries.some((item) => item.id === current)
            ? current
            : null,
        );
      }
      if (schedulesPayload) setSchedules(schedulesPayload.escalas || []);
      if (resourcesPayload) {
        setChecklist(resourcesPayload.checklist || []);
        setLibraryItems(resourcesPayload.bibliotecaItens || []);
        setResourcesLoaded(true);
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError((cause as Error).message);
    } finally {
      if (loadRequest.current === controller) {
        loadRequest.current = null;
        setLoading(false);
      }
    }
  }, []);

  const loadTeams = useCallback(async (ministryId: number) => {
    teamsRequest.current?.abort();
    const controller = new AbortController();
    teamsRequest.current = controller;
    try {
      const response = await fetch(
        `/api/pilot/ministerios/equipes?ministerioId=${ministryId}`,
        { cache: "no-store", signal: controller.signal },
      );
      const payload = await readJson<{ equipes?: MinistryTeam[]; error?: string }>(response);
      if (controller.signal.aborted) return;
      if (!response.ok) {
        throw new Error(payload.error || "Não foi possível carregar as equipes.");
      }
      setTeams(payload.equipes || []);
    } catch (cause) {
      if (!controller.signal.aborted) throw cause;
    } finally {
      if (teamsRequest.current === controller) teamsRequest.current = null;
    }
  }, []);

  useEffect(() => {
    // Initial synchronization with the tenant-scoped APIs.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadData(false, ["ministries", "schedules"]);
    return () => { loadRequest.current?.abort(); loadRequest.current = null; };
  }, [loadData]);

  useEffect(() => {
    if (!selectedMinistryId || resourcesLoaded) return;
    const timer = window.setTimeout(() => void loadData(true, ["resources"]), 0);
    return () => window.clearTimeout(timer);
  }, [selectedMinistryId, resourcesLoaded, loadData]);

  useEffect(() => {
    if (!selectedMinistryId) return;
    // Synchronize the selected ministry with its tenant-scoped teams endpoint.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadTeams(selectedMinistryId).catch((cause) =>
      setError((cause as Error).message),
    );
    return () => { teamsRequest.current?.abort(); teamsRequest.current = null; };
  }, [loadTeams, selectedMinistryId]);

  useEffect(() => {
    const syncMinistryFromUrl = () => {
      const rawId = new URL(window.location.href).searchParams.get("ministry");
      const ministryId = rawId ? Number(rawId) : null;
      const validMinistryId =
        ministryId && ministries.some((item) => item.id === ministryId)
          ? ministryId
          : null;
      setSelectedMinistryId(validMinistryId);
      if (rawId && !validMinistryId && ministries.length) {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete("ministry");
        window.history.replaceState(
          { ...window.history.state, ministryId: null },
          "",
          cleanUrl,
        );
      }
    };
    syncMinistryFromUrl();
    const navigate=()=>{clearCreation();syncMinistryFromUrl()};
    window.addEventListener("popstate", navigate);
    return () => window.removeEventListener("popstate", navigate);
  }, [ministries]);

  // Só os ministérios que esta pessoa pode escalar: o servidor manda essa marca
  // em cada um e confere de novo ao salvar.
  const schedulable = useMemo(() => ministries.filter((item) => item.can_schedule && item.status !== "INATIVO"), [ministries]);
  const startSchedule = useCallback((id: number) => {
    const url = new URL(window.location.href);
    const already = url.searchParams.get("ministry") === String(id);
    url.searchParams.set("ministry", String(id));
    window.history[already ? "replaceState" : "pushState"]({ ...window.history.state, ministryId: id }, "", url);
    clearCreation();
    setPickingMinistry(false);
    setSelectedMinistryId(id);
    setError("");
    setTab("escalas");
    setScheduleCreatorOpen(true);
  }, []);
  // Dentro de um ministério, a escala já nasce nele. Fora, a pessoa escolhe.
  const beginSchedule = useCallback(() => {
    const here = schedulable.find((item) => item.id === selectedMinistryId);
    if (here || schedulable.length === 1) startSchedule((here || schedulable[0]).id);
    else if (schedulable.length) setPickingMinistry(true);
    else setError("Só quem responde por um ministério cria escalas.");
  }, [schedulable, selectedMinistryId, startSchedule]);
  useEffect(() => {
    const openSchedule = (event: Event) => {
      if (loading) return;
      event.preventDefault();
      if (!scheduleCreatorOpen) beginSchedule();
    };
    window.addEventListener("vinkulo:new-schedule", openSchedule);
    return () => window.removeEventListener("vinkulo:new-schedule", openSchedule);
  }, [beginSchedule, loading, scheduleCreatorOpen]);

  useEffect(() => {
    if (loading) return;
    const url = new URL(window.location.href);
    const scheduleId = Number(url.searchParams.get("schedule"));
    const selected = schedules.find((item) => item.id === scheduleId);
    let scrollFrame = 0;
    const frame = window.requestAnimationFrame(() => {
      if (selected) {
        setSelectedMinistryId(selected.ministerio_id);
        setDesktopScheduleId(selected.id);
        setTab("escalas");
        scrollFrame = window.requestAnimationFrame(() => document.getElementById(`person-schedule-${selected.id}`)?.scrollIntoView({ block: "start" }));
      } else if (url.searchParams.get("tab") === "escalas") setTab("escalas");
    });
    return () => { window.cancelAnimationFrame(frame); window.cancelAnimationFrame(scrollFrame); };
  }, [loading, schedules]);

  useEffect(() => {
    const acertar = () => setAgora(Date.now());
    const primeiro = window.setTimeout(acertar, 0);
    const relogio = window.setInterval(acertar, 600000);
    return () => {
      window.clearTimeout(primeiro);
      window.clearInterval(relogio);
    };
  }, []);

  const selectedMinistry = useMemo(
    () => ministries.find((item) => item.id === selectedMinistryId) || null,
    [ministries, selectedMinistryId],
  );
  const ministrySchedules = useMemo(
    () => schedules.filter((item) => item.ministerio_id === selectedMinistryId),
    [schedules, selectedMinistryId],
  );
  const ministryScheduleIds = useMemo(
    () => new Set(ministrySchedules.map((item) => item.id)),
    [ministrySchedules],
  );
  // Escala encerrada não precisa ocupar a tela inteira para sempre: o que já
  // passou (ou foi encerrado/cancelado) vira uma linha recolhida, e a lista
  // para de crescer sem necessidade. Antes do relógio acertar, nada é dado
  // como passado — senão a primeira renderização recolheria escalas de hoje.
  const groupedSchedules = useMemo(() => {
    const proximas: Schedule[] = [];
    const encerradas: Schedule[] = [];
    for (const schedule of ministrySchedules) {
      const passou =
        agora > 0 &&
        (["ENCERRADA", "CANCELADA", "ARQUIVADA"].includes(schedule.status) ||
          Date.parse(schedule.termina_em) < agora);
      if (passou) encerradas.push(schedule);
      else proximas.push(schedule);
    }
    return { proximas, encerradas };
  }, [ministrySchedules, agora]);
  const escalasSeparadas = useMemo(() => {
    const visible=(schedule:Schedule)=>{
      if(scheduleFilter==="pending" && !schedule.designacoes.some(a=>a.status==="PENDENTE" && (selectedMinistry?.can_schedule || a.is_mine))) return false;
      if(!["pending","all"].includes(scheduleFilter) && schedule.status!==scheduleFilter) return false;
      return !scheduleQuery || matchesDirectorySearch(scheduleQuery,schedule.titulo,schedule.local,...schedule.equipes.map(t=>t.equipe_nome));
    };
    return {proximas:groupedSchedules.proximas.filter(visible),encerradas:groupedSchedules.encerradas.filter(visible)};
  },[groupedSchedules,scheduleQuery,scheduleFilter,selectedMinistry]);
  // O Fio só aparece nas escalas de ministérios que o ligaram — e continua
  // aparecendo numa escala que já tem etapas, para o ministério não perder de
  // vista o que ficou marcado se alguém desligar a opção depois.
  const ministeriosComFio = useMemo(
    () => new Set(ministries.filter((item) => Boolean(item.fio_habilitado)).map((item) => item.id)),
    [ministries],
  );
  const canManage = Boolean(selectedMinistry?.can_manage);
  const canSchedule = Boolean(selectedMinistry?.can_schedule);
  const ministryChecklist = useMemo(
    () => checklist.filter((item) => ministryScheduleIds.has(item.escala_id) && (canManage || item.is_mine)),
    [checklist, ministryScheduleIds, canManage],
  );
  const ownVolunteer = selectedMinistry?.voluntarios.find((item) => Boolean(item.is_mine));
  const selectedTeamEntries = useMemo(
    () => selectedTeams.flatMap((selection) => {
      const team = teams.find((item) => item.id === selection.equipeId);
      return team ? [{ team, funcao: selection.funcao }] : [];
    }),
    [selectedTeams, teams],
  );
  const scheduleCandidates = useMemo(
    () => selectedTeamEntries.length
      ? selectedMinistry?.voluntarios.filter((volunteer) =>
          selectedTeamEntries.some(({ team }) =>
            team.membros.some((member) => member.voluntario_id === volunteer.id),
          ),
        ) || []
      : selectedMinistry?.voluntarios || [],
    [selectedMinistry, selectedTeamEntries],
  );
  const windows = useMemo(()=>scheduleStartsAt && scheduleEndsAt ? weeklyDates(scheduleStartsAt,scheduleEndsAt,weeks) : [],[scheduleStartsAt,scheduleEndsAt,weeks]);
  const candidateAvailability = useMemo(() => {
    const hasValidWindow = windows.length > 0;
    const overlaps = new Set<number>();
    for (const other of schedules) {
      if(other.status==="CANCELADA" || !windows.some(period=>Date.parse(other.inicia_em)<Date.parse(period.terminaEm)
        && Date.parse(other.termina_em)>Date.parse(period.iniciaEm))) continue;
      for(const a of other.designacoes) if(!["AUSENTE","INDISPONIVEL","SUBSTITUICAO_SOLICITADA"].includes(a.status)) overlaps.add(a.usuario_id);
    }
    const selectedDate = hasValidWindow ? new Date(scheduleStartsAt) : null;
    const dayCode = selectedDate ? DAYS[selectedDate.getDay()]?.[0] : "";
    const hour = selectedDate?.getHours() ?? -1;
    const period = hour < 0 ? "" : hour < 12 ? "MANHA" : hour < 18 ? "TARDE" : "NOITE";
    return scheduleCandidates
      .map((volunteer) => {
        const capacityReached = volunteer.escalas_ativas >= volunteer.limite_escalas;
        const conflict = overlaps.has(volunteer.usuario_id);
        const informed = volunteer.dias_disponiveis.length > 0;
        const dayMatches = informed && volunteer.dias_disponiveis.includes(dayCode);
        const periodMatches = volunteer.periodo_preferido === "FLEXIVEL" || volunteer.periodo_preferido === period;
        const fitsBatch = volunteer.escalas_ativas + windows.length <= volunteer.limite_escalas;
        const suggested = fitsBatch && hasValidWindow && dayMatches && periodMatches && !capacityReached && !conflict;
        const status = !hasValidWindow
          ? "Informe início e término"
          : capacityReached
            ? "Limite de escalas atingido"
            : conflict
              ? "Conflito de horário"
              : !fitsBatch
                ? "Sem vagas para o lote completo"
              : !informed
                ? "Disponibilidade não informada"
                : !dayMatches
                  ? "Outro dia informado"
                  : !periodMatches
                    ? "Período diferente"
                    : "Sugerido para esta data";
        return { volunteer, capacityReached, conflict, suggested, fitsBatch, status };
      })
      .sort((left, right) => Number(right.suggested) - Number(left.suggested) || compareLoad(left.volunteer,right.volunteer));
  }, [schedules, scheduleCandidates, windows, scheduleStartsAt]);
  const ministryLibrary = useMemo(
    () => libraryItems.filter((item) => item.ministerio_id === selectedMinistryId),
    [libraryItems, selectedMinistryId],
  );
  const selectedLibraryItems = useMemo(
    () => ministryLibrary.filter((item) => selectedLibraryItemIds.includes(item.id)),
    [ministryLibrary, selectedLibraryItemIds],
  );
  const previousChecklistTemplate = useMemo(() => {
    const schedulesByDate = [...ministrySchedules].sort(
      (left, right) => Date.parse(right.inicia_em) - Date.parse(left.inicia_em),
    );
    for (const schedule of schedulesByDate) {
      const items = ministryChecklist.filter((item) => item.escala_id === schedule.id);
      if (!items.length) continue;
      return items.map((item) => {
        const assignment = schedule.designacoes.find(
          (candidate) => candidate.id === item.designacao_id,
        );
        return {
          tarefa: item.tarefa,
          voluntarioId: assignment ? String(assignment.voluntario_id) : "",
        };
      });
    }
    return [];
  }, [ministryChecklist, ministrySchedules]);
  const upcoming = ministrySchedules.filter(
    (item) => item.status !== "CANCELADA" && Date.parse(item.termina_em) >= renderedAt,
  );
  const pendingChecklist = ministryChecklist.filter((item) => item.status === "PENDENTE");
  const ownUpcomingSchedules = schedules
    .filter(
      (item) =>
        item.status === "PUBLICADA" &&
        Date.parse(item.termina_em) >= renderedAt &&
        item.designacoes.some((assignment) => Boolean(assignment.is_mine)),
    )
    .slice(0, 5);

  function openMinistry(ministry: Ministry) {
    const url = new URL(window.location.href);
    url.searchParams.set("ministry", String(ministry.id));
    window.history.pushState(
      { ...window.history.state, ministryId: ministry.id },
      "",
      url,
    );
    clearCreation();setScheduleQuery("");setScheduleFilter("all");
    setSelectedMinistryId(ministry.id);
    if (window.matchMedia("(max-width: 760px)").matches) {
      window.requestAnimationFrame(() => {
        ministryHeader.current?.focus({ preventScroll: true });
        ministryHeader.current?.scrollIntoView({ block: "start", behavior: "instant" });
      });
    }
    setExpandedTeamId(null);
    setLinks([blankSecretaryLink()]);
    setSelectedLibraryItemIds([]);
    setScheduleCreatorOpen(false);
    setTab(ministry.can_manage ? "painel" : "escalas");
    setError("");
    setFeedback("");
  }

  function closeMinistry() {
    const url = new URL(window.location.href);
    url.searchParams.delete("ministry");
    window.history.replaceState(
      { ...window.history.state, ministryId: null },
      "",
      url,
    );
    clearCreation();
    setSelectedMinistryId(null);
    setLinks([blankSecretaryLink()]);
    setSelectedLibraryItemIds([]);
    setTeams([]);
    setExpandedTeamId(null);
    setScheduleCreatorOpen(false);
    setTab("painel");
    setError("");
    setFeedback("");
  }

  async function createMinistry(
    event: FormEvent<HTMLFormElement>,
    fio: FioTemplateValue,
  ) {
    event.preventDefault();
    const created = await submit(
      "creating-ministry",
      "/api/pilot/ministerios",
      "POST",
      {
        ...formBody(event.currentTarget),
        fioHabilitado: fio.habilitado,
        fioEtapas: fio.habilitado ? fio.etapas : [],
      },
      "Ministério criado e pronto para receber integrantes.",
      event.currentTarget,
    );
    if (created) setCreateDialogOpen(false);
  }

  async function openCreateMinistryDialog() {
    setCreateDialogOpen(true);
    setRefreshingLeaders(true);
    try {
      await loadData(true, ["ministries"]);
    } finally {
      setRefreshingLeaders(false);
    }
  }

  async function addVolunteer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedMinistry) return;
    await submit(
      "adding-volunteer",
      `/api/pilot/ministerios/${selectedMinistry.id}`,
      "PATCH",
      {
        acao: "ADICIONAR_VOLUNTARIO",
        ...formBody(event.currentTarget),
        diasDisponiveis: [],
        periodoPreferido: "FLEXIVEL",
      },
      "Integrante incluído no ministério.",
      event.currentTarget,
    );
  }

  async function updateAvailability(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedMinistry) return;
    const data = new FormData(event.currentTarget);
    await submit(
      "availability",
      `/api/pilot/ministerios/${selectedMinistry.id}`,
      "PATCH",
      {
        acao: "ATUALIZAR_MINHA_DISPONIBILIDADE",
        diasDisponiveis: data.getAll("diasDisponiveis"),
        periodoPreferido: data.get("periodoPreferido"),
      },
      "Sua disponibilidade foi atualizada.",
    );
  }

  async function removeVolunteer(volunteer: Volunteer) {
    if (!selectedMinistry?.can_remove_members || busy) return;
    if (!window.confirm(`Remover ${volunteer.nome} do ministério “${selectedMinistry.nome}”?\n\nA pessoa continuará cadastrada na comunidade e o histórico de escalas será preservado.`)) return;
    await submit(
      `remove-volunteer-${volunteer.id}`,
      `/api/pilot/ministerios/${selectedMinistry.id}`,
      "PATCH",
      { acao: "REMOVER_VOLUNTARIO", voluntarioId: volunteer.id },
      `${volunteer.nome} foi removido(a) do ministério.`,
    );
  }

  async function updateScheduleLimit(
    volunteer: Volunteer,
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    if (!selectedMinistry) return;
    const data = new FormData(event.currentTarget);
    await submit(
      `capacity-${volunteer.id}`,
      `/api/pilot/ministerios/${selectedMinistry.id}`,
      "PATCH",
      {
        acao: "ATUALIZAR_LIMITE_ESCALAS",
        voluntarioId: volunteer.id,
        limiteEscalas: Number(data.get("limiteEscalas")),
      },
      `Limite de ${volunteer.nome} atualizado.`,
    );
  }

  function clearCreation() {
    setSource(null);setWeeks(1);setPersonQuery("");setPersonFilter("all");setDraftLead("");setBatchMessage("");
    setSelectedTeams([]);setSelectedAssignments([]);setNeeded(4);setScheduleStartsAt("");setScheduleEndsAt("");
    setChecklistDraft([]);setLinks([blankSecretaryLink()]);setSelectedLibraryItemIds([]);setScheduleCreatorOpen(false);
  }

  function repeatSchedule(previous:Schedule){
    if(!canSchedule || !previous.can_manage || previous.ministerio_id!==selectedMinistryId)return;
    const from=new Date(previous.inicia_em), to=new Date(previous.termina_em);
    if(!(from<to)){setError("Confira o período da escala original.");return}
    clearCreation();setError("");setFeedback("");setSource(previous);
    do {from.setDate(from.getDate()+7);to.setDate(to.getDate()+7)} while(+from<Date.now());
    setScheduleStartsAt(wallClock(from));setScheduleEndsAt(wallClock(to));
    const validTeams=previous.equipes.filter(t=>teams.some(g=>g.id===t.equipe_id && g.membros.length));
    setSelectedTeams(validTeams.map(t=>({equipeId:t.equipe_id,funcao:t.funcao,pontoEncontro:t.ponto_encontro,horarioEncontro:t.horario_encontro})));
    const people=previous.designacoes.filter(a=>selectedMinistry?.voluntarios.some(v=>v.id===a.voluntario_id)
      && (a.equipe_id ? validTeams.some(t=>t.equipe_id===a.equipe_id) && teams.some(t=>t.id===a.equipe_id && t.membros.some(m=>m.voluntario_id===a.voluntario_id)) : !previous.equipes.length));
    setSelectedAssignments(people.map(a=>({voluntarioId:a.voluntario_id,equipeId:a.equipe_id})));
    setNeeded(Math.max(1,people.length));
    if(selectedMinistry?.voluntarios.some(v=>v.usuario_id===previous.responsavel_usuario_id))setDraftLead(String(previous.responsavel_usuario_id));
    setLinks(previous.links_recursos.length ? previous.links_recursos.map(l=>({...l,id:crypto.randomUUID()})) : [blankSecretaryLink()]);
    setChecklistDraft(ministryChecklist.filter(c=>c.escala_id===previous.id).map(c=>({
      id:crypto.randomUUID(),tarefa:c.tarefa,voluntarioId:String(people.find(a=>a.id===c.designacao_id)?.voluntario_id||"")
    })));
    setBatchMessage("Cópia para a semana seguinte. Confira pessoas, tarefas e horários. "+(previous.designacoes.length-people.length)+" designação(ões) sem vínculo atual.");
    setTab("escalas");setScheduleCreatorOpen(true);
  }

  const selectedIds = new Set(selectedAssignments.map(a=>a.voluntarioId));
  const participants = candidateAvailability.filter(c=>selectedIds.has(c.volunteer.id));
  const blocked = participants.filter(c=>c.conflict||c.capacityReached);
  const selectionIssue = blocked.length ? "Revise os conflitos ou limites de "+blocked.map(c=>c.volunteer.nome).join(", ")+"."
    : participants.length!==selectedAssignments.length || selectedAssignments.some(a=>selectedTeams.length && !selectedTeamEntries.some(({team})=>team.id===a.equipeId && team.membros.some(m=>m.voluntario_id===a.voluntarioId)))
    ? "Revise os vínculos de equipe ou volte à seleção livre." : "";
  const fioTitles = source?.fio_etapas.length ? source.fio_etapas.map(f=>f.titulo) : selectedMinistry?.fio_habilitado ? selectedMinistry.fio_etapas : [];
  function fillPeople(teamId?:number) {
    const next=[...selectedAssignments];
    for(const item of candidateAvailability) {
      if(!teamId && next.length>=needed)break;
      if(next.length>=100 || selectedIds.has(item.volunteer.id) || !item.fitsBatch || item.conflict || (!teamId && !item.suggested)) continue;
      const entry=selectedTeamEntries.find(({team})=>(!teamId || team.id===teamId)&&team.membros.some(m=>m.voluntario_id===item.volunteer.id));
      if(selectedTeamEntries.length && !entry)continue;
      next.push({voluntarioId:item.volunteer.id,equipeId:entry?.team.id||null});
    }
    setSelectedAssignments(next);setPersonFilter("all");setPersonQuery("");
    if(!draftLead){
      const leader=scheduleCandidates.find(p=>p.papel==="LIDER"&&next.some(a=>a.voluntarioId===p.id));
      if(leader)setDraftLead(String(leader.usuario_id));
    }
  }

  async function createSchedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedMinistry) return;
    const body = formBody(event.currentTarget);
    if (((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === "RASCUNHO") body.status = "RASCUNHO";
    const assignments = selectedAssignments.flatMap((selection) => {
      const volunteer = scheduleCandidates.find(
        (item) => item.id === selection.voluntarioId,
      );
      return volunteer
        ? [{
            voluntarioId: volunteer.id,
            funcao: volunteer.funcao,
            equipeId: selection.equipeId,
          }]
        : [];
    });
    const title = String(body.titulo || "").trim();
    const startsAt = String(body.iniciaEm || "");
    const endsAt = String(body.terminaEm || "");
    const publishing = body.status === "PUBLICADA" || body.status === "AGENDADA";
    if (!title) {
      setError("Etapa 1 — informe o título da escala.");
      return;
    }
    if (!startsAt || !endsAt) {
      setError("Etapa 1 — informe o início e o término da escala.");
      return;
    }
    if (
      !Number.isFinite(Date.parse(startsAt)) ||
      !Number.isFinite(Date.parse(endsAt)) ||
      Date.parse(endsAt) <= Date.parse(startsAt)
    ) {
      setError("Etapa 1 — o término precisa ser posterior ao início.");
      return;
    }
    if (selectedTeamEntries.some(({ team }) => !team.membros.length)) {
      setError(selectedTeamEntries.length === 1
        ? "Etapa 2 — a equipe selecionada ainda não possui integrantes."
        : "Etapa 2 — uma das equipes selecionadas ainda não possui integrantes.");
      return;
    }
    if (publishing && !assignments.length) {
      setError("Etapa 2 — selecione pelo menos um integrante antes de publicar.");
      return;
    }
    if (publishing && !Number(body.responsavelUsuarioId)) {
      setError("Etapa 2 — escolha um responsável antes de publicar.");
      return;
    }
    const submittedAt = performance.timeOrigin + event.timeStamp;
    if (body.status === "AGENDADA" && (!body.publicarEm || Date.parse(String(body.publicarEm)) <= submittedAt)) {
      setError("Etapa 3 — escolha um horário futuro para publicar a escala.");
      return;
    }
    const typedRepertoire = String(body.repertorio || "")
      .split("\n")
      .map((item) => item.trim())
      .filter(Boolean);
    const repertorio = [...new Set([
      ...typedRepertoire,
      ...selectedLibraryItems.map((item) => item.titulo.trim()),
    ])];
    const selectedLinks = selectedLibraryItems.flatMap((item) =>
      item.links.map((link) => ({
        id: String(link.id),
        tipo: link.tipo,
        titulo: item.titulo,
        url: link.url,
      })),
    );
    const scheduleLinks = mergeScheduleResourceLinks(
      selectedLinks,
      links.filter((item) => item.titulo.trim() && item.url.trim()),
    ) as SecretaryLink[];
    if (!windows.length || selectionIssue || busy) {setError(selectionIssue || "Revise o período.");return}
    if(checklistDraft.some(t=>t.tarefa.trim() && t.voluntarioId && !selectedIds.has(Number(t.voluntarioId)))){
      setError("Revise as tarefas atribuídas a quem saiu da escala.");return;
    }
    if(publishing && participants.some(x=>x.volunteer.escalas_ativas+weeks>x.volunteer.limite_escalas)){
      setError("O lote ultrapassa o limite de participação. Reduza as semanas ou ajuste a equipe.");return;
    }
    const payload = {
        modo:"RAPIDA",
        fioEtapas:fioTitles.map(titulo=>({titulo})),
        ...body,
        ministerioId: selectedMinistry.id,
        equipes: selectedTeams,
        designacoes: assignments,
        repertorio,
        links: scheduleLinks,
        checklist: checklistDraft
          .filter((item) => item.tarefa.trim())
          .map((item) => ({
            tarefa: item.tarefa,
            voluntarioId: item.voluntarioId ? Number(item.voluntarioId) : null,
          })),
        publicarEm: body.status==="AGENDADA" && body.publicarEm ? new Date(String(body.publicarEm)).toISOString() : null,
    };
    setBusy("creating-schedule");setError("");setFeedback("");
    let done=0, warnings=0, failure="";
    try {
      for(const period of windows){
        const response=await fetch("/api/pilot/escalas",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...payload,...period})});
        const result=await readJson<{id?:number;error?:string;avisoPendente?:boolean}>(response);
        if(!response.ok || !result.id)throw new Error(result.error || "Confira a lista antes de tentar de novo.");
        if(result.avisoPendente)warnings++;
        done++;
      }
      clearCreation();setScheduleFilter("all");setScheduleQuery("");
      setFeedback((publishing ? body.status==="PUBLICADA" ? "Publicação concluída" : "Publicação agendada" : "Rascunhos salvos")+" · "+done+(warnings?" · Há avisos pendentes.":""));
    }catch(cause){
      const remaining=windows.slice(done);
      if(done && remaining.length){
        setWeeks(remaining.length);setScheduleStartsAt(wallClock(new Date(remaining[0].iniciaEm)));setScheduleEndsAt(wallClock(new Date(remaining[0].terminaEm)));
        setBatchMessage("Salvas: "+windows.slice(0,done).map(d=>formatDate(d.iniciaEm)).join(", ")+". A revisão agora mostra apenas as datas restantes.");
      }
      failure=done+" de "+windows.length+" confirmadas. "+(cause instanceof Error?cause.message:"Verifique a conexão.")+" Confira a lista antes de repetir."+(warnings?" Há avisos pendentes.":"");
    }finally{
      try {await loadData(true, ALL_MINISTRY_DATA)}finally{if(failure)setError(previous=>[failure,previous].filter(Boolean).join(" "));setBusy("")}
    }
  }

  // Marcar uma etapa do fio. Vale para quem lidera e para quem está escalado —
  // a rota decide; aqui só mandamos a intenção. A marca aparece de imediato;
  // assim, no celular, o toque sempre produz uma resposta visível mesmo antes
  // de a recarga silenciosa terminar.
  async function toggleFioStep(schedule: Schedule, step: FioStep) {
    if (busy || !schedule.fio_etapas.some((item) => item.id === step.id)) return;
    const feito = !step.feito;
    const applyStepState = (nextFeito: boolean) => {
      setSchedules((current) => current.map((item) => item.id !== schedule.id
        ? item
        : {
            ...item,
            fio_etapas: item.fio_etapas.map((itemStep) => itemStep.id !== step.id
              ? itemStep
              : {
                  ...itemStep,
                  feito: nextFeito,
                  feitoEm: nextFeito ? new Date().toISOString() : null,
                  feitoPor: nextFeito ? itemStep.feitoPor || -1 : null,
                }),
          }));
    };

    applyStepState(feito);
    setBusy(`fio-${schedule.id}-${step.id}`);
    setFioActionError(null);
    setError("");
    setFeedback("");
    try {
      const response = await fetch(`/api/pilot/escalas/${schedule.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "FIO_ETAPA", etapaId: step.id, feito }),
      });
      const result = await readJson<{ error?: string; fioEtapas?: FioStep[] }>(response);
      if (response.status === 404) {
        setSchedules((current) => current.map((item) => item.id === schedule.id ? { ...item, fio_etapas: item.fio_etapas.filter((candidate) => candidate.id !== step.id) } : item));
        await loadData(true);
        setFeedback("As etapas desta escala mudaram. A lista foi atualizada.");
        return;
      }
      if (!response.ok) throw new Error(result.error || "Não foi possível atualizar esta etapa.");
      if (result.fioEtapas) setSchedules(current => current.map(item => item.id === schedule.id ? { ...item, fio_etapas: result.fioEtapas! } : item));
    } catch (cause) {
      applyStepState(step.feito);
      const message = (cause as Error).message;
      setError(message);
      setFioActionError({ scheduleId: schedule.id, stepId: step.id, message });
    } finally {
      setBusy("");
    }
  }

  // Cada escala pode variar as próprias etapas: o modelo do ministério é só o
  // ponto de partida. O que já estava marcado continua marcado.
  async function saveFioSteps(schedule: Schedule, titulos: string[]) {
    const anteriores = new Map(schedule.fio_etapas.map((step) => [step.titulo, step]));
    const etapas = titulos.map((titulo, index) => {
      const anterior = anteriores.get(titulo);
      return {
        id: anterior?.id || `etapa-${index + 1}-${Date.now().toString(36)}`,
        titulo,
        feito: anterior?.feito ?? false,
        feitoEm: anterior?.feitoEm ?? null,
        feitoPor: anterior?.feitoPor ?? null,
      };
    });
    const salvo = await submit(
      `fio-etapas-${schedule.id}`,
      `/api/pilot/escalas/${schedule.id}`,
      "PATCH",
      { acao: "FIO_ETAPAS_DEFINIR", fioEtapas: etapas },
      "Etapas do fio atualizadas nesta escala.",
    );
    if (salvo) setEditandoFioId(null);
  }

  async function updateSchedule(
    schedule: Schedule,
    event: FormEvent<HTMLFormElement>,
    selectedScheduleTeams: SelectedScheduleTeam[],
  ) {
    event.preventDefault();
    const publish = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "publish";
    const body = formBody(event.currentTarget);
    const repertorio = String(body.repertorio || "")
      .split("\n")
      .map((item) => item.trim())
      .filter(Boolean);
    const updated = await submit(
      `editing-schedule-${schedule.id}`,
      `/api/pilot/escalas/${schedule.id}`,
      "PATCH",
      {
        acao: "ATUALIZAR",
        ministerioId: schedule.ministerio_id,
        equipes: selectedScheduleTeams,
        titulo: body.titulo,
        iniciaEm: new Date(String(body.iniciaEm)).toISOString(),
        terminaEm: new Date(String(body.terminaEm)).toISOString(),
        local: body.local,
        status: schedule.status,
        publicarEm: schedule.publicar_em,
        observacoes: body.observacoes,
        responsavelUsuarioId: Number(body.responsavelUsuarioId) || null,
        repertorio,
        links: schedule.links_recursos,
        designacoes: [],
        checklist: [],
        camposRespostas: schedule.campos_respostas || {},
      },
      "Escala atualizada com segurança.",
    );
    if (!updated) return;
    if (publish) {
      const published = await submit(`editing-schedule-${schedule.id}`, `/api/pilot/escalas/${schedule.id}`, "PATCH", { acao: "PUBLICAR" }, "Escala publicada. Consulte as confirmações.");
      if (!published) return;
    }
    setEditingSchedule(null);
  }

  async function createTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedMinistry) return;
    const form = event.currentTarget;
    const created = await submit(
      "creating-team",
      "/api/pilot/ministerios/equipes",
      "POST",
      { ...formBody(form), cor: teamColor, ministerioId: selectedMinistry.id },
      "Equipe criada dentro deste ministério.",
      form,
    );
    if (created) {
      setTeamColor("#7157e8");
      await loadTeams(selectedMinistry.id);
    }
  }

  async function saveTeamMembers(team: MinistryTeam, volunteerIds: number[]) {
    if (!selectedMinistry) return;
    const saved = await submit(
      `team-members-${team.id}`,
      `/api/pilot/ministerios/equipes/${team.id}`,
      "PATCH",
      { acao: "DEFINIR_MEMBROS", voluntarioIds: volunteerIds },
      `Integrantes da equipe “${team.nome}” atualizados.`,
    );
    if (saved) await loadTeams(selectedMinistry.id);
  }

  async function deleteTeam(team: MinistryTeam) {
    if (!selectedMinistry) return;
    if (!window.confirm(`Excluir a equipe “${team.nome}”?`)) return;
    setBusy(`delete-team-${team.id}`);
    setError("");
    try {
      const response = await fetch(`/api/pilot/ministerios/equipes/${team.id}`, {
        method: "DELETE",
      });
      const payload = await readJson<{ error?: string }>(response);
      if (!response.ok) throw new Error(payload.error || "Não foi possível excluir a equipe.");
      setFeedback("Equipe removida com segurança.");
      setSelectedTeams((current) =>
        current.filter((selection) => selection.equipeId !== team.id),
      );
      setSelectedAssignments((current) =>
        current.filter((assignment) => assignment.equipeId !== team.id),
      );
      await loadTeams(selectedMinistry.id);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function updateChecklist(item: ChecklistItem, status: "FEITO" | "NAO_FEITO" | "PENDENTE") {
    const previous = item.status;
    setChecklist((current) => current.map((entry) => entry.id === item.id ? { ...entry, status } : entry));
    setBusy(`checklist-${item.id}`);
    setError("");
    try {
      const response = await fetch("/api/pilot/ministerios/recursos", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "ATUALIZAR_CHECKLIST", itemId: item.id, status, observacao: item.observacao || "" }),
      });
      const result = await readJson<{ error?: string }>(response);
      if (!response.ok) throw new Error(result.error || "Não foi possível atualizar o checklist.");
      setFeedback(status === "FEITO" ? "Responsabilidade concluída." : "Status do checklist atualizado.");
    } catch (cause) {
      setChecklist((current) => current.map((entry) => entry.id === item.id ? { ...entry, status: previous } : entry));
      setError((cause as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function respondToSchedule(
    schedule: Schedule,
    status: "CONFIRMADA" | "INDISPONIVEL",
    substitutoVoluntarioId?: number,
  ) {
    const saved = await submit(
      `response-${schedule.id}`,
      `/api/pilot/escalas/${schedule.id}`,
      "PATCH",
      { acao: "RESPONDER", status, substitutoVoluntarioId },
      status === "CONFIRMADA"
        ? "Participação confirmada."
        : "Indisponibilidade registrada; a pessoa indicada recebeu a escala.",
    );
    if (saved) {
      setReplacementScheduleId(null);
      setReplacementVolunteerId(0);
    }
  }

  async function setAssignmentStatus(
    schedule: Schedule,
    assignment: Assignment,
    status: Assignment["status"],
  ) {
    await submit(
      `assignment-${assignment.id}`,
      `/api/pilot/escalas/${schedule.id}`,
      "PATCH",
      {
        acao: "DEFINIR_STATUS_DESIGNACAO",
        designacaoId: assignment.id,
        status,
      },
      `Situação de ${assignment.nome} atualizada para ${assignmentStatusLabel(status)}.`,
    );
  }

  async function addReplacement(
    schedule: Schedule,
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = formBody(form);
    await submit(
      `replacement-${schedule.id}`,
      `/api/pilot/escalas/${schedule.id}`,
      "PATCH",
      {
        acao: "ADICIONAR_DESIGNACAO",
        voluntarioId: Number(body.voluntarioId),
        funcao: body.funcao,
      },
      "Substituto adicionado com confirmação pendente.",
      form,
    );
  }

  async function deleteSchedule(schedule: Schedule) {
    if (
      !window.confirm(
        `Arquivar a escala “${schedule.titulo}”? Ela sairá das telas, mas o histórico será preservado.`,
      )
    ) return;
    await submit(
      `delete-${schedule.id}`,
      `/api/pilot/escalas/${schedule.id}`,
      "PATCH",
      { acao: "EXCLUIR" },
      "Escala arquivada com histórico preservado.",
    );
  }

  async function publishSchedule(schedule: Schedule) {
    if (
      !window.confirm(
        `Publicar a escala “${schedule.titulo}” e notificar os integrantes agora?`,
      )
    ) return;
    await submit(
      `publish-${schedule.id}`,
      `/api/pilot/escalas/${schedule.id}`,
      "PATCH",
      { acao: "PUBLICAR" },
      "Escala publicada. Consulte as confirmações.",
    );
  }

  async function downloadSchedulePdf(schedule: Schedule) {
    setBusy(`pdf-${schedule.id}`);
    setError("");
    try {
      await downloadFileForDevice(
        `/api/pilot/escalas/${schedule.id}/pdf?download=1`,
        `escala-${schedule.titulo}.pdf`,
      );
      setFeedback("Download do PDF iniciado.");
    } catch (cause) {
      setError((cause as Error).message || "Não foi possível abrir o PDF.");
    } finally {
      setBusy("");
    }
  }

  function addScheduleToCalendar(schedule: Schedule) {
    setError("");
    try {
      addCalendarEventForDevice({
        title: schedule.titulo,
        startsAt: schedule.inicia_em,
        endsAt: schedule.termina_em,
        location: schedule.local,
        description: [
          `Ministério: ${schedule.ministerio_nome}`,
          `Responsável: ${schedule.responsavel_nome || "Não definido"}`,
          schedule.observacoes,
        ].filter(Boolean).join("\n"),
      });
      setFeedback("Escolha o seu calendário e confirme o evento para concluir a sincronização.");
    } catch (cause) {
      setError((cause as Error).message || "Não foi possível abrir o calendário.");
    }
  }

  async function archiveDiaconia() {
    if (!selectedMinistry) return;
    if (
      !window.confirm(
        `Arquivar a Diaconia “${selectedMinistry.nome}”? Escalas e vínculos sairão das telas, com históricos preservados.`,
      )
    ) return;
    const completed = await submit(
      `archive-ministry-${selectedMinistry.id}`,
      `/api/pilot/ministerios/${selectedMinistry.id}`,
      "PATCH",
      { acao: "ARQUIVAR_DIACONIA" },
      "Diaconia arquivada com históricos preservados.",
    );
    if (completed) {
      closeMinistry();
    }
  }

  async function deleteMinistry(ministry: Ministry) {
    if (
      !window.confirm(
        `Excluir definitivamente o ministério “${ministry.nome}” e seus dados vinculados? Esta ação será auditada.`,
      )
    ) return;
    setBusy(`delete-ministry-${ministry.id}`);
    setError("");
    setFeedback("");
    try {
      const response = await fetch(`/api/pilot/ministerios/${ministry.id}`, {
        method: "DELETE",
      });
      const result = await readJson<{ error?: string }>(response);
      if (!response.ok) throw new Error(result.error || "Não foi possível excluir.");
      closeMinistry();
      setFeedback("Ministério e dados vinculados excluídos com auditoria.");
      await loadData(true);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function updateMinistrySettings(
    event: FormEvent<HTMLFormElement>,
    bannerUrl: string,
    fio: FioTemplateValue,
  ) {
    event.preventDefault();
    if (!selectedMinistry) return;
    await submit(
      `settings-${selectedMinistry.id}`,
      `/api/pilot/ministerios/${selectedMinistry.id}`,
      "PATCH",
      {
        acao: "ATUALIZAR",
        ...formBody(event.currentTarget),
        bannerUrl,
        fioHabilitado: fio.habilitado,
        fioEtapas: fio.habilitado ? fio.etapas : [],
        status: selectedMinistry.status,
      },
      "Configurações do ministério atualizadas.",
    );
  }

  async function saveReusableLinks(itemTitle: string) {
    if (!selectedMinistry) return;
    const completeLinks = links.filter((item) => item.titulo.trim() && item.url.trim());
    if (!completeLinks.length) {
      setError("Inclua ao menos um título e um link HTTPS antes de salvar na biblioteca.");
      return;
    }
    const item = itemTitle.trim() || completeLinks[0].titulo.trim();
    if (!item) {
      setError("Dê um nome ao item da biblioteca (ex.: o nome da música).");
      return;
    }
    await submit(
      "saving-reusable-links",
      "/api/pilot/ministerios/recursos",
      "POST",
      {
        acao: "SALVAR_LINKS_REUTILIZAVEIS",
        ministerioId: selectedMinistry.id,
        item,
        links: completeLinks,
      },
      `“${item}” salvo na biblioteca deste ministério.`,
    );
  }

  async function renameLibraryItem(item: SecretaryLibraryItem, titulo: string) {
    const nextTitle = titulo.trim();
    if (!nextTitle || nextTitle === item.titulo) return;
    await submit(
      `renaming-library-item-${item.id}`,
      "/api/pilot/ministerios/recursos",
      "POST",
      { acao: "RENOMEAR_ITEM_BIBLIOTECA", id: item.id, titulo: nextTitle },
      "Nome do item atualizado.",
    );
  }

  async function removeLibraryItem(item: SecretaryLibraryItem) {
    if (!window.confirm(`Remover “${item.titulo}” e todos os seus links da biblioteca?`)) return;
    await submit(
      `removing-library-item-${item.id}`,
      "/api/pilot/ministerios/recursos",
      "POST",
      { acao: "EXCLUIR_ITEM_BIBLIOTECA", id: item.id },
      "Item removido da biblioteca.",
    );
  }

  async function removeReusableLink(link: ReusableSecretaryLink) {
    if (!window.confirm(`Remover “${link.titulo}” da biblioteca deste ministério?`)) return;
    await submit(
      `removing-reusable-link-${link.id}`,
      "/api/pilot/ministerios/recursos",
      "POST",
      { acao: "EXCLUIR_LINK_REUTILIZAVEL", id: link.id },
      "Link removido da biblioteca.",
    );
  }

  function useReusableLink(link: ReusableSecretaryLink) {
    setLinks((current) => current.some((item) => item.url === link.url)
      ? current
      : [...current, { id: crypto.randomUUID(), tipo: link.tipo, titulo: link.titulo, url: link.url }]);
  }

  function toggleLibraryItem(item: SecretaryLibraryItem) {
    const selected = selectedLibraryItemIds.includes(item.id);
    setSelectedLibraryItemIds((current) => selected
      ? current.filter((id) => id !== item.id)
      : [...current, item.id]);
    setError("");
    setFeedback(selected
      ? `“${item.titulo}” removida do repertório.`
      : `✓ “${item.titulo}” selecionada para o repertório com ${item.links.length} link(s).`);
  }

  async function submit(
    busyKey: string,
    url: string,
    method: "POST" | "PATCH",
    body: Record<string, unknown>,
    success: string,
    form?: HTMLFormElement,
  ) {
    setBusy(busyKey);
    setError("");
    setFeedback("");
    try {
      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await readJson<{ error?: string }>(response);
      if (!response.ok) throw new Error(result.error || "Não foi possível concluir.");
      form?.reset();
      setFeedback("avisosRegistrados" in result && result.avisosRegistrados===true
        ? "Escala publicada e integrantes notificados no Vínkulo." : "avisosRegistrados" in result ? "Escala publicada com avisos pendentes." : success);
      await loadData(true, ministryRefreshTargets(url, body.acao));
      return true;
    } catch (cause) {
      setError((cause as Error).message);
      return false;
    } finally {
      setBusy("");
    }
  }

  const picker = pickingMinistry && <MinistryPicker options={schedulable} current={selectedMinistryId} everyMinistry={canScheduleAll}
    losesDraft={scheduleCreatorOpen} onClose={() => setPickingMinistry(false)}
    onPick={(id) => (scheduleCreatorOpen && id === selectedMinistryId ? setPickingMinistry(false) : startSchedule(id))} />;
  const nextSchedule = ownUpcomingSchedules[0];
  const nextAssignment = nextSchedule?.designacoes.find((item) => Boolean(item.is_mine));
  const openOwnSchedule = (schedule: Schedule, declining = false) => {
    const ministry = ministries.find((item) => item.id === schedule.ministerio_id);
    if (!ministry) return;
    openMinistry(ministry);
    setTab("escalas");
    setDesktopScheduleId(schedule.id);
    if (declining) { setReplacementScheduleId(schedule.id); setReplacementVolunteerId(0); }
  };
  const nextByMinistry = new Map<number, string>();
  for (const item of schedules) {
    if (item.status !== "PUBLICADA" || Date.parse(item.termina_em) < renderedAt) continue;
    const known = nextByMinistry.get(item.ministerio_id);
    if (!known || Date.parse(item.inicia_em) < Date.parse(known)) nextByMinistry.set(item.ministerio_id, item.inicia_em);
  }
  const catalogCategories = [...new Set(ministries.map((item) => item.categoria))];
  const visibleMinistries = ministries.filter((item) => (!catalogCategory || item.categoria === catalogCategory) && matchesDirectorySearch(catalogSearch, item.nome, item.descricao, item.responsavel_nome, CATEGORY_LABELS[item.categoria] || item.categoria));

  if (selectedMinistry && !resourcesLoaded) {
    return <section className="secretary-workspace ministry-project" aria-busy={!error}>
      <button type="button" className="secretary-secondary-action" onClick={closeMinistry}>Voltar aos ministérios</button>
      {error ? <div className="secretary-message error" role="alert">{error} <button type="button" onClick={() => void loadData(true, ["resources"])}>Tentar novamente</button></div> : detailLoading()}
    </section>;
  }

  if (loading) {
    return (
      <section className="secretary-workspace ministry-project" aria-busy="true">
        <div className="secretary-skeleton secretary-skeleton-hero" />
        <div className="secretary-summary-grid">
          {[1, 2, 3, 4].map((item) => <div className="secretary-skeleton" key={item} />)}
        </div>
      </section>
    );
  }

  if (!selectedMinistry) {
    return (
      <section
        key="ministerios-catalogo"
        className="secretary-workspace secretary-catalog ministry-project"
        data-editor-key="ministerios-catalogo"
      >
        <header
          className="secretary-catalog-header"
          data-editor-key="ministerios-catalogo-cabecalho"
        >
          <div>
            <h1 data-editor-key="ministerios-catalogo-titulo">Ministérios</h1>
            <p>{nextSchedule ? `Sua próxima escala e as equipes de ${communityName}.` : "Você não tem escala marcada. Quando for escalado, ela aparece aqui."}</p>
          </div>
          {schedulable.length > 0 && <button type="button" className="min-new-schedule" onClick={beginSchedule}><AppIcon name="plus" size={20} />Nova escala</button>}
          {canCreate && (
            <button
              type="button"
              className="secretary-primary-action"
              onClick={() => void openCreateMinistryDialog()}
            >
              <AppIcon name="plus" size={18} />Novo ministério
            </button>
          )}
        </header>

        {error && <div className="secretary-message error" role="alert">{error} <button type="button" onClick={() => void loadData()}>Tentar novamente</button></div>}
        {feedback && <TransientFeedback tone="success">{feedback}</TransientFeedback>}

        {nextSchedule && nextAssignment && <div className="min-mine"><NextScheduleCard schedule={nextSchedule} status={nextAssignment.status} category={nextSchedule.ministerio_categoria || ""} now={renderedAt}
          meeting={nextSchedule.equipes?.find((item) => item.equipe_id === nextAssignment.equipe_id)?.horario_encontro}
          busy={busy === `response-${nextSchedule.id}`} onConfirm={() => void respondToSchedule(nextSchedule, "CONFIRMADA")}
          onDecline={() => openOwnSchedule(nextSchedule, true)} onOpen={() => openOwnSchedule(nextSchedule)} />
          {ownUpcomingSchedules.length > 1 && <section className="min-later" aria-label="Minhas próximas escalas"><h2>Depois desta</h2>
            {ownUpcomingSchedules.slice(1).map((schedule) => {
              const pending = schedule.designacoes.some((item) => Boolean(item.is_mine) && item.status === "PENDENTE");
              return <button type="button" key={schedule.id} onClick={() => openOwnSchedule(schedule)}>
                <time dateTime={schedule.inicia_em}><b>{formatDay(schedule.inicia_em)}</b><small>{formatMonth(schedule.inicia_em)}</small></time>
                <span><b>{schedule.titulo}</b><small>{schedule.ministerio_nome} · {formatNext(schedule.inicia_em)}</small></span>
                {pending && <i>Confirmar</i>}<AppIcon name="next" size={18} />
              </button>;
            })}</section>}</div>}
        {picker}

        <section className="secretary-directory-controls" aria-label="Encontrar um ministério">
          <div className="secretary-directory-fields">
            <label><span className="min-hidden">Buscar ministério ou liderança</span><input type="search" value={catalogSearch} onChange={(event) => setCatalogSearch(event.target.value)} placeholder="Buscar ministério ou líder" /></label>
            <label><span className="min-hidden">Categoria</span><select value={catalogCategory} onChange={(event) => setCatalogCategory(event.target.value)}><option value="">Categorias</option>{catalogCategories.map((category) => <option value={category} key={category}>{CATEGORY_LABELS[category] || category}</option>)}</select></label>
          </div>
          <div className="secretary-directory-results" data-filtered={Boolean(catalogSearch.trim() || catalogCategory)}><p role="status">{visibleMinistries.length} de {ministries.length} ministérios</p>{(catalogSearch.trim() || catalogCategory) && <button type="button" onClick={() => { setCatalogSearch(""); setCatalogCategory(""); }}>Limpar filtros</button>}</div>
        </section>
        <div className="secretary-catalog-layout">
          <main className="secretary-ministry-catalog" aria-label="Ministérios disponíveis">
            {visibleMinistries.map((ministry) => (
              <article
                className="secretary-ministry-tile-wrap min-tone"
                data-tone={ministryLook(ministry.categoria).tone}
                data-photo={Boolean(ministry.banner_url)}
                data-editor-key={`ministerios-catalogo-item-${ministry.id}`}
                key={ministry.id}
              >
                <div className="ministry-design-cover">
                  {ministry.banner_url ? <SafeImage src={ministry.banner_url} alt="" loading="lazy" /> : <div className="ministry-design-placeholder" aria-hidden="true"><AppIcon name={ministryLook(ministry.categoria).icon} size={104} /></div>}
                  <span className="ministry-design-category">{CATEGORY_LABELS[ministry.categoria] || ministry.categoria}</span>
                  <button type="button" className="ministry-design-favorite" aria-pressed={favorites.includes(ministry.id)} aria-label={`${favorites.includes(ministry.id)?'Remover dos favoritos':'Favoritar'}: ${ministry.nome}`} title="Favoritos neste navegador" onClick={()=>toggleFavorite(ministry.id)}>
                    <AppIcon name="star" size={20} fill={favorites.includes(ministry.id)?'currentColor':'none'} />
                  </button>
                </div>
                <div className="ministry-design-body">
                  <div className="ministry-design-title"><h2>{ministry.nome}</h2>{ministry.status==='INATIVO'&&<span>Inativo</span>}{ministry.confirmacoes_pendentes>0&&<span title={ministry.can_manage?'Confirmações pendentes nas próximas escalas':'Suas confirmações pendentes nas próximas escalas'}>{ministry.confirmacoes_pendentes} {ministry.confirmacoes_pendentes===1?'confirmação pendente':'confirmações pendentes'}</span>}</div>
                  <p>{ministry.descricao || 'Conheça a equipe e acompanhe as atividades deste ministério.'}</p>
                  <small className="min-tile-next">{nextByMinistry.has(ministry.id) ? `Próxima: ${formatNext(nextByMinistry.get(ministry.id)!)}` : 'Sem escala marcada'}</small>
                  <div className="ministry-design-meta">
                    <div className="ministry-design-members"><div className="ministry-design-avatars" aria-hidden="true">{ministry.voluntarios.slice(0,2).map(v=><span key={v.id}>{v.foto_perfil?<SafeImage src={v.foto_perfil} alt="" loading="lazy"/>:v.nome.trim().split(/\s+/).slice(0,2).map(n=>n[0]).join('')}</span>)}</div><span>{ministry.total_integrantes} {ministry.total_integrantes===1?'integrante':'integrantes'}</span></div>
                    <div className="ministry-design-leader"><small>Liderança</small>{ministry.responsavel_nome?<VerifiedOwnerName name={ministry.responsavel_nome} officialTitle={ministry.responsavel_titulo_oficial}/>:<span>A definir</span>}</div>
                  </div>
                  <button type="button" className="ministry-design-open" aria-label={`Abrir ministério ${ministry.nome}`} onClick={()=>openMinistry(ministry)} />
                </div>
              </article>
            ))}
            {!visibleMinistries.length && ministries.length > 0 && <div className="secretary-empty secretary-catalog-empty"><h2>Nenhum ministério encontrado</h2><p>Ajuste sua busca ou use Limpar filtros para ver os ministérios disponíveis.</p></div>}
            {!ministries.length && !error && (
              <div className="secretary-empty secretary-catalog-empty">
                <span aria-hidden="true">✣</span>
                <h2>Nenhum ministério disponível</h2>
                <p>
                  {canCreate
                    ? "Crie o primeiro ministério e defina seu líder responsável."
                    : "Você verá aqui os ministérios em que participa ou possui uma escala publicada."}
                </p>
              </div>
            )}
          </main>

        </div>

        {createDialogOpen && (
          <div
            className="secretary-dialog-backdrop"
            role="presentation"
            onMouseDown={() => setCreateDialogOpen(false)}
          >
            <section
              className="secretary-share-dialog secretary-create-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="create-ministry-title"
              onMouseDown={(event) => event.stopPropagation()}
            >
              <header>
                <div>
                  <p className="pilot-kicker">NOVO MINISTÉRIO</p>
                  <h2 id="create-ministry-title">Criar ministério</h2>
                </div>
                <button
                  type="button"
                  aria-label="Fechar"
                  onClick={() => setCreateDialogOpen(false)}
                >
                  ×
                </button>
              </header>
              <p>Defina o líder responsável. Ele administrará somente este ministério.</p>
              <MinistryForm
                users={availableUsers}
                loadingUsers={refreshingLeaders}
                busy={busy === "creating-ministry"}
                onSubmit={createMinistry}
              />
            </section>
          </div>
        )}
      </section>
    );
  }

  // O cartão da escala vive numa função para poder ser reaproveitado nas duas
  // listas: as próximas, sempre abertas, e uma encerrada que a pessoa expandiu.
  function renderScheduleCard(schedule: Schedule) {
    const knownTeamIds = new Set(schedule.equipes.map((team) => team.equipe_id));
    const assignmentGroups = [
      ...schedule.equipes.map((team) => ({
        key: String(team.equipe_id),
        team,
        assignments: schedule.designacoes.filter(
          (assignment) => assignment.equipe_id === team.equipe_id,
        ),
      })),
      {
        key: "livres",
        team: null,
        assignments: schedule.designacoes.filter(
          (assignment) => !assignment.equipe_id || !knownTeamIds.has(assignment.equipe_id),
        ),
      },
    ].filter((group) => group.team || group.assignments.length > 0);
    const card = (
      <article className="secretary-schedule-card" id={`person-schedule-${schedule.id}`} key={schedule.id}>
        <header>
          <time dateTime={schedule.inicia_em}><strong>{formatDay(schedule.inicia_em)}</strong><span>{formatMonth(schedule.inicia_em)}</span></time>
          <div><span className={`secretary-status ${schedule.status.toLowerCase()}`}>{schedule.status.replaceAll("_", " ")}</span><h2>{schedule.titulo}</h2><p>{formatDate(schedule.inicia_em)} · {schedule.local || "Local não informado"}</p>{schedule.status === "AGENDADA" && schedule.publicar_em && <SchedulePublicationCountdown opensAt={schedule.publicar_em} />}</div>
        </header>
        <ScheduleAnswers assignments={schedule.designacoes} />
        <div className="secretary-schedule-body">
          <div><small>Responsável</small><strong>{schedule.responsavel_nome || "Não definido"}</strong></div>
          <div><small>{schedule.equipes.length === 1 ? "Equipe" : "Equipes"}</small><strong>{schedule.equipes.length ? schedule.equipes.map((team) => team.equipe_nome).join(" · ") : "Seleção livre"}</strong><div className="secretary-avatar-stack">{schedule.designacoes.slice(0, 5).map((item) => <span key={item.id} title={`${item.equipe_nome ? `${item.equipe_nome} · ` : ""}${item.nome} · ${item.funcao}`}>{initials(item.nome)}</span>)}{schedule.designacoes.length > 5 && <b>+{schedule.designacoes.length - 5}</b>}</div></div>
          <div><small>Repertório</small><strong>{schedule.repertorio.length} itens</strong></div>
          <div><small>Checklist</small><strong>{checklist.filter((item) => item.escala_id === schedule.id).length} tarefas</strong></div>
        </div>
        <ScheduleRepertoire schedule={schedule} />
        {(schedule.fio_etapas.length > 0 ||
          (ministeriosComFio.has(schedule.ministerio_id) && Boolean(schedule.can_manage))) && (
          <FioThread
            schedule={schedule}
            agora={agora}
            busy={busy}
            editando={editandoFioId === schedule.id}
            canToggleSteps={
              Boolean(schedule.can_manage) ||
              schedule.designacoes.some((assignment) => Boolean(assignment.is_mine))
            }
            actionError={
              fioActionError?.scheduleId === schedule.id
                ? fioActionError.message
                : null
            }
            onAbrirEdicao={() => setEditandoFioId(schedule.id)}
            onFecharEdicao={() => setEditandoFioId(null)}
            onAlternarEtapa={(step) => void toggleFioStep(schedule, step)}
            onSalvarEtapas={(titulos) => void saveFioSteps(schedule, titulos)}
          />
        )}
        <div className="secretary-assignment-status-list">
          {assignmentGroups.map((group) => (
            <section className="secretary-assignment-team" key={group.key}>
              {group.team && (
                <header>
                  <div>
                    <strong>{group.team.equipe_nome}</strong>
                    <small>{teamMeetingSummary(group.team, schedule.local)}</small>
                  </div>
                  <div className="secretary-team-readiness" data-tone={teamReadiness(group.assignments).tone}>
                    <em>{teamReadiness(group.assignments).label}</em>
                    <span>{group.assignments.length}</span>
                  </div>
                </header>
              )}
              {group.team && !group.assignments.length && <p className="secretary-team-empty">Inclua integrantes para deixar esta equipe pronta.</p>}
              {group.assignments.map((assignment) => (
            <article key={assignment.id} data-status={assignment.status.toLowerCase()}>
              <span className="secretary-avatar">{initials(assignment.nome)}</span>
              <div>
                <VerifiedOwnerName name={assignment.nome} verified={Boolean(assignment.owner_verified)} officialTitle={assignment.titulo_oficial} />
                <small>{assignment.funcao} · {assignmentStatusLabel(assignment.status)}</small>
              </div>
              {Boolean(assignment.is_mine) && assignment.status === "PENDENTE" && schedule.status === "PUBLICADA" && (
                <div className="secretary-response-actions">
                  <button
                    type="button"
                    disabled={busy === `response-${schedule.id}`}
                    onClick={() => void respondToSchedule(schedule, "CONFIRMADA")}
                  >
                    Confirmar
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy === `response-${schedule.id}`}
                    onClick={() => {
                      setReplacementScheduleId(schedule.id);
                      setReplacementVolunteerId(0);
                    }}
                  >
                    Não posso
                  </button>
                </div>
              )}
              {Boolean(assignment.is_mine) && assignment.status === "PENDENTE" && replacementScheduleId === schedule.id && (
                <div className="secretary-self-substitute-picker">
                  <strong>Quem pode ficar no seu lugar?</strong>
                  <p>Escolha uma pessoa ativa deste ministério.</p>
                  {schedule.substitution_candidates?.length ? (
                    <select value={replacementVolunteerId || ""} onChange={(event) => setReplacementVolunteerId(Number(event.target.value))}>
                      <option value="" disabled>Selecione uma pessoa</option>
                      {schedule.substitution_candidates.map((candidate) => (
                        <option key={candidate.voluntarioId} value={candidate.voluntarioId}>{candidate.nome} · {candidate.funcao}</option>
                      ))}
                    </select>
                  ) : <small>Não há outra pessoa disponível. Fale com a liderança.</small>}
                  <div>
                    <button type="button" disabled={!replacementVolunteerId || busy === `response-${schedule.id}`} onClick={() => void respondToSchedule(schedule, "INDISPONIVEL", replacementVolunteerId)}>Confirmar substituição</button>
                    <button type="button" className="secondary" onClick={() => setReplacementScheduleId(null)}>Cancelar</button>
                  </div>
                </div>
              )}
              {Boolean(schedule.can_manage) && <button type="button" className="min-options" aria-label={`Opções de ${assignment.nome}`} aria-expanded={optionsFor === assignment.id} aria-controls={`opcoes-${assignment.id}`} onClick={() => setOptionsFor((current) => current === assignment.id ? null : assignment.id)}>Opções</button>}
              {Boolean(schedule.can_manage) && optionsFor === assignment.id && (
                <div className="secretary-manager-assignment-actions" id={`opcoes-${assignment.id}`}>
                  <button
                    type="button"
                    disabled={busy === `assignment-${assignment.id}`}
                    onClick={() => void setAssignmentStatus(schedule, assignment, "AUSENTE")}
                  >
                    Marcar ausente
                  </button>
                  {assignment.status !== "PENDENTE" && (
                    <button
                      type="button"
                      disabled={busy === `assignment-${assignment.id}`}
                      onClick={() => void setAssignmentStatus(schedule, assignment, "PENDENTE")}
                    >
                      Reabrir
                    </button>
                  )}
                </div>
              )}
            </article>
              ))}
            </section>
          ))}
        </div>
        {Boolean(schedule.can_manage) && (
          <details className="min-fold"><summary><AppIcon name="plus" size={20} />{schedule.status==="RASCUNHO"?"Adicionar integrante":"Adicionar substituto"}</summary><form
            className="secretary-replacement-form"
            onSubmit={(event) => void addReplacement(schedule, event)}
          >
            <label>Integrante<select name="voluntarioId" required defaultValue="">
              <option value="" disabled>Selecione um integrante</option>
              {scheduleCandidates
                .filter((candidate) =>
                  !schedule.designacoes.some(
                    (assignment) => assignment.voluntario_id === candidate.id,
                  ),
                )
                .map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.nome} · {candidate.funcao}
                  </option>
                ))}
            </select></label>
            {schedule.equipes.length > 0 && (
              <label>Equipe de origem<select name="equipeId" required defaultValue="">
                <option value="" disabled>Equipe de origem</option>
                {schedule.equipes.map((team) => (
                  <option key={team.equipe_id} value={team.equipe_id}>
                    {team.equipe_nome}{team.funcao ? ` · ${team.funcao}` : ""}
                  </option>
                ))}
              </select></label>
            )}
            <label>Função na escala<input name="funcao" required maxLength={100} placeholder="Ex.: Vocal" /></label>
            <button disabled={busy === `replacement-${schedule.id}`}>Adicionar</button>
          </form></details>
        )}
        <div className="secretary-schedule-actions">
          {Boolean(schedule.can_manage) && schedule.status === "RASCUNHO" && (
            <button type="button" className="publish" onClick={() => void publishSchedule(schedule)} disabled={busy === `publish-${schedule.id}`}>
              {busy === `publish-${schedule.id}` ? "Publicando…" : "Publicar"}
            </button>
          )}
          {Boolean(schedule.can_manage) && ["RASCUNHO", "AGENDADA", "PUBLICADA"].includes(schedule.status) && (
            <button type="button" className="edit" onClick={() => {setError("");setFeedback("");setEditingSchedule(schedule);}}>
              Editar escala
            </button>
          )}
          <button type="button" className="share" onClick={() => setShareSchedule(schedule)} disabled={!schedule.can_manage || schedule.status !== "PUBLICADA" || busy === `share-${schedule.id}`}>Compartilhar</button>
          <details className="min-fold min-more"><summary><AppIcon name="more" size={20} />Mais opções</summary><div>
          <button type="button" onClick={() => void downloadSchedulePdf(schedule)} disabled={busy === `pdf-${schedule.id}`}>{busy === `pdf-${schedule.id}` ? "Preparando…" : "PDF"}</button>
          <button type="button" onClick={() => addScheduleToCalendar(schedule)}>Adicionar ao calendário</button>
          {canSchedule && Boolean(schedule.can_manage) && <button type="button" onClick={()=>repeatSchedule(schedule)}>Duplicar</button>}
          {canSchedule && Boolean(schedule.can_manage) && ["RASCUNHO","PUBLICADA","AGENDADA"].includes(schedule.status) && <button type="button" disabled={!!busy} onClick={()=>{
            if(window.confirm("Cancelar “"+schedule.titulo+"” e encerrar os acessos temporários?"))void submit("cancel-"+schedule.id,"/api/pilot/escalas/"+schedule.id,"PATCH",{acao:"CANCELAR"},"Escala cancelada.");
          }}>Cancelar escala</button>}
          {Boolean(schedule.can_delete) && (
            <button
              type="button"
              className="danger"
              onClick={() => void deleteSchedule(schedule)}
              disabled={busy === `delete-${schedule.id}`}
            >
              Excluir
            </button>
          )}
          </div></details>
        </div>
      </article>
    );
    return (
      <details className="ministry-schedule-row" key={schedule.id} open={desktopScheduleId === schedule.id} onToggle={(event) => { if (event.currentTarget.open) setDesktopScheduleId(schedule.id); else setDesktopScheduleId(current => current === schedule.id ? null : current); }}>
        <summary><time dateTime={schedule.inicia_em}><strong>{formatDay(schedule.inicia_em)}</strong><span>{formatMonth(schedule.inicia_em)}</span></time><div><strong>{schedule.titulo}</strong><small>{schedule.equipes?.map(team => team.equipe_nome).join(" · ") || schedule.equipe_nome || selectedMinistry?.nome} · {schedule.designacoes.length} integrantes</small></div><span className="ministry-row-date">{formatDate(schedule.inicia_em)}</span><span className={"ministry-row-status is-" + schedule.status.toLowerCase()}>{({ RASCUNHO: "Rascunho", PUBLICADA: "Publicada", AGENDADA: "Agendada", ENCERRADA: "Encerrada", CANCELADA: "Cancelada", AGUARDANDO_CHECKLIST: "Aguardando checklist" }[schedule.status])}</span><b aria-hidden="true"><AppIcon name="down" size={20} /></b></summary>
        {card}
      </details>
    );
  }

  return (
    <section
      key={`ministerio-detalhe-${selectedMinistry.id}`}
      className="secretary-workspace ministry-project"
      data-editor-key={`ministerio-detalhe-${selectedMinistry.id}`}
    >
      <header
        ref={ministryHeader}
        tabIndex={-1}
        className={`secretary-hero min-tone ${selectedMinistry.banner_url ? "has-banner" : ""}`}
        data-tone={ministryLook(selectedMinistry.categoria).tone}
        data-editor-key={`ministerio-detalhe-cabecalho-${selectedMinistry.id}`}
      >
        {!selectedMinistry.banner_url && <AppIcon name={ministryLook(selectedMinistry.categoria).icon} size={168} className="min-big" />}
        {selectedMinistry.banner_url && (
          <div className="secretary-hero-media">
            <SafeImage
              src={selectedMinistry.banner_url}
              alt={`Capa do ministério ${selectedMinistry.nome}`}
              loading="eager"
            />
          </div>
        )}
        <div className="secretary-hero-copy">
          <p className="pilot-kicker">
            <AppIcon name={ministryLook(selectedMinistry.categoria).icon} size={18} />{CATEGORY_LABELS[selectedMinistry.categoria] || selectedMinistry.categoria}
          </p>
          <h1>{selectedMinistry.nome}</h1>
          <p>
            {selectedMinistry.descricao ||
              "Escalas, integrantes, funções e recursos isolados deste ministério."}
          </p>
        </div>
        <div className="secretary-community">
          <span>Líder responsável</span>
          <strong><VerifiedOwnerName name={selectedMinistry.responsavel_nome || "Não definido"} officialTitle={selectedMinistry.responsavel_titulo_oficial}/></strong>
          <small>{communityName} · acesso controlado</small>
          {selectedMinistry.categorias_visitantes?.length > 0 && (
            <small className="secretary-visitor-care">
              Visitantes: {selectedMinistry.categorias_visitantes.map((item) => item.nome).join(", ")}
            </small>
          )}
        </div>
      </header>

      <div className="secretary-toolbar">
        <button
          type="button"
          className="secretary-back-button"
          onClick={closeMinistry}
        >
          <AppIcon name="back" size={18} />Todos os ministérios
        </button>
        {canSchedule && tab !== "escalas" && (
          <div className="secretary-toolbar-actions">
            {canManage && <button
              type="button"
              className="secretary-toolbar-secondary"
              onClick={() => setTab("checklist")}
            >
              <AppIcon name="check" size={18} />Checklist
            </button>}
            <button type="button" onClick={() => startSchedule(selectedMinistry.id)}>
              <AppIcon name="plus" size={18} />Criar escala
            </button>
          </div>
        )}
        {picker}
      </div>

      <nav className="secretary-tabs" aria-label="Seções do Ministério" ref={tabStrip}>
        {(canManage
          ? ([
              ["painel", "Visão geral"],
              ["integrantes", "Integrantes"],
              ["equipes", "Equipes"],
              ["escalas", "Escalas"],
              ["checklist", "Checklists"],
              ["relatorios", "Relatórios"],
              ["historico", "Histórico"],
              ["configuracoes", "Configurações"],
            ] as [Tab, string][])
          : ([["escalas", "Minhas escalas"]] as [Tab, string][]))
          .concat(!canManage && ministryChecklist.length ? [["checklist", "Meu checklist"] as [Tab, string]] : [])
          .concat(ownVolunteer ? [["disponibilidade", "Disponibilidade"] as [Tab, string]] : [])
          .concat(selectedMinistry?.categoria === "LOUVOR" ? [["repertorio", "Repertórios"] as [Tab, string]] : [])
          .filter(([id]) => id !== "relatorios" || permissions.includes("reports.view"))
          .map(([id, label]) => (
          <button type="button" aria-pressed={tab === id} className={tab === id ? "active" : ""} onClick={() => setTab(id)} key={id}>{label}</button>
        ))}
      </nav>

      {error && !editingSchedule && !fioActionError && <TransientFeedback role="alert">{error}</TransientFeedback>}
      {feedback && <TransientFeedback tone="success">{feedback}</TransientFeedback>}

      {(
        <>
          {tab === "repertorio" && selectedMinistry?.categoria === "LOUVOR" && <PersonalRepertoire ministryId={selectedMinistry.id} canManage={canManage} onLibraryChanged={() => loadData(true)} />}
          {tab === "painel" && selectedMinistry && (
            <div className="secretary-panel">
              <div className="secretary-summary-grid">
                <SummaryCard label="Escalas publicadas" value={ministrySchedules.filter((item) => item.status === "PUBLICADA").length} detail={selectedMinistry.nome} icon="▣" tone="purple" />
                <SummaryCard label="Integrantes" value={selectedMinistry.voluntarios.length} detail={selectedMinistry.nome} icon="♙" tone="blue" />
                <SummaryCard label="Próximas escalas" value={upcoming.length} detail="Em preparação ou publicadas" icon="▣" tone="green" />
                <SummaryCard label="Pendências" value={pendingChecklist.length} detail="Itens de checklist" icon="✓" tone="amber" />
              </div>
              {desktopMinistry && <section className="ministry-recent-schedules"><header><h2>Escalas recentes</h2><button type="button" onClick={() => setTab("escalas")}>Ver todas</button></header>{ministrySchedules.slice(0,5).map(schedule => <button className="ministry-recent-row" type="button" key={schedule.id} onClick={() => { setDesktopScheduleId(schedule.id); setTab("escalas"); }}><time dateTime={schedule.inicia_em}><strong>{formatDay(schedule.inicia_em)}</strong><span>{formatMonth(schedule.inicia_em)}</span></time><span><strong>{schedule.titulo}</strong><small>{schedule.designacoes.length} integrantes · {schedule.equipes?.length || (schedule.equipe_id ? 1 : 0)} equipe(s)</small></span><small>{formatDate(schedule.inicia_em)}</small><em className={"ministry-row-status is-" + schedule.status.toLowerCase()}>{({ RASCUNHO: "Rascunho", PUBLICADA: "Publicada", AGENDADA: "Agendada", ENCERRADA: "Encerrada", CANCELADA: "Cancelada", AGUARDANDO_CHECKLIST: "Aguardando checklist" }[schedule.status])}</em></button>)}{!ministrySchedules.length && <p className="secretary-card-empty">Nenhuma escala cadastrada neste ministério.</p>}</section>}
              <div className="secretary-dashboard-grid">
                <article className="secretary-card secretary-ministry-card">
                  <header><div><p className="pilot-kicker">MINISTÉRIO SELECIONADO</p><h2>{selectedMinistry.nome}</h2></div><span>{CATEGORY_LABELS[selectedMinistry.categoria] || selectedMinistry.categoria}</span></header>
                  <p>{selectedMinistry.descricao || "Adicione uma descrição nas configurações do ministério."}</p>
                  <dl>
                    <div><dt>Responsável</dt><dd><VerifiedOwnerName name={selectedMinistry.responsavel_nome || "Não definido"} officialTitle={selectedMinistry.responsavel_titulo_oficial}/></dd></div>
                    <div><dt>Categorias de visitantes</dt><dd>{selectedMinistry.categorias_visitantes?.length ? selectedMinistry.categorias_visitantes.map((item) => item.nome).join(", ") : "Nenhuma associada"}</dd></div>
                    <div><dt>Status</dt><dd>{selectedMinistry.status === "ATIVO" ? "Ativo" : "Inativo"}</dd></div>
                    <div><dt>Criado em</dt><dd>{formatDate(selectedMinistry.criado_em, false)}</dd></div>
                  </dl>
                  <div className="secretary-card-actions">
                    <button type="button" onClick={() => setTab("integrantes")}>Gerenciar equipe</button>
                    <button type="button" onClick={() => setTab("escalas")}>Ver escalas</button>
                  </div>
                </article>
                <article className="secretary-card">
                  <header><div><p className="pilot-kicker">PRÓXIMA ESCALA</p><h2>Agenda da equipe</h2></div></header>
                  {upcoming[0] ? <ScheduleCompact schedule={upcoming[0]} onShare={setShareSchedule} onPdf={downloadSchedulePdf} onCalendar={addScheduleToCalendar} busy={busy} /> : <div className="secretary-card-empty"><strong>Nenhuma escala futura</strong><p>Crie uma escala e selecione os integrantes deste ministério.</p></div>}
                </article>
                <article className="secretary-card">
                  <header><div><p className="pilot-kicker">RESPONSABILIDADES</p><h2>Checklist em andamento</h2></div><span>{pendingChecklist.length}</span></header>
                  <div className="secretary-checklist-preview">
                    {pendingChecklist.slice(0, 5).map((item) => (
                      <button key={item.id} type="button" onClick={() => void updateChecklist(item, "FEITO")} disabled={Boolean(busy)}>
                        <span>○</span><strong>{item.tarefa}</strong><small>Marcar feito</small>
                      </button>
                    ))}
                    {!pendingChecklist.length && <div className="secretary-card-empty"><strong>Tudo organizado</strong><p>Não há responsabilidades pendentes.</p></div>}
                  </div>
                </article>
              </div>
            </div>
          )}

          {(tab === "integrantes" || tab === "equipes") && selectedMinistry && (
            <div className="secretary-section-grid">
              {tab === "integrantes" && <section className="secretary-card secretary-wide-card">
                <header><div><p className="pilot-kicker">EQUIPE DO MINISTÉRIO</p><h2>{selectedMinistry.voluntarios.length} integrantes</h2></div><span>Carregamento automático nas escalas</span></header>
                <div className="ministry-member-list">
                  {selectedMinistry.voluntarios.map((volunteer) => (
                    <article key={volunteer.id}>
                      <span className="secretary-avatar">{initials(volunteer.nome)}</span>
                      <div className="ministry-member-copy"><strong><VerifiedOwnerName name={volunteer.nome} officialTitle={volunteer.titulo_oficial}/></strong><small>{volunteer.funcao || "Função não informada"} · {volunteer.papel === "LIDER" ? "Líder" : "Integrante"}</small>
                        <small>{volunteer.escalas_ativas} escala(s) futura(s) · Limite {volunteer.limite_escalas} · {Math.max(0, volunteer.limite_escalas - volunteer.escalas_ativas)} restante(s)</small>
                      </div>
                      {canManage && (
                        <button type="button" className="ministry-member-options" aria-label={`Opções de ${volunteer.nome}`} aria-expanded={memberOptionsId === volunteer.id} aria-controls={`member-options-${volunteer.id}`} onClick={() => setMemberOptionsId(memberOptionsId === volunteer.id ? null : volunteer.id)}><span aria-hidden="true">…</span></button>
                      )}
                      {canManage && memberOptionsId === volunteer.id && (
                        <form
                          id={`member-options-${volunteer.id}`}
                          className="ministry-member-editor"
                          onSubmit={(event) => void updateScheduleLimit(volunteer, event)}
                        >
                          <label>
                            Limite
                            <input
                              name="limiteEscalas"
                              type="number"
                              min={1}
                              max={52}
                              defaultValue={volunteer.limite_escalas}
                            />
                          </label>
                          <button disabled={busy === `capacity-${volunteer.id}`}>Salvar</button>
                          {Boolean(selectedMinistry.can_remove_members) && (volunteer.papel !== "LIDER" || Boolean(selectedMinistry.can_remove_leaders)) && (
                            <button type="button" className="secretary-remove-member" disabled={Boolean(busy)} aria-label={`Remover ${volunteer.nome} do ministério`} onClick={() => void removeVolunteer(volunteer)}>
                              {busy === `remove-volunteer-${volunteer.id}` ? "Removendo…" : "Remover do ministério"}
                            </button>
                          )}
                        </form>
                      )}
                    </article>
                  ))}
                  {!selectedMinistry.voluntarios.length && <div className="secretary-card-empty"><strong>Nenhum integrante</strong><p>Inclua pessoas ativas da comunidade.</p></div>}
                </div>
              </section>}
              {tab === "equipes" && <section className="secretary-card secretary-wide-card ministry-team-section">
                <header>
                  <div>
                    <p className="pilot-kicker">EQUIPES DO MINISTÉRIO</p>
                    <h2>Grupos para organizar as escalas</h2>
                  </div>
                  <span>Máximo de 3 equipes por integrante</span>
                </header>
                <div className="ministry-team-grid">
                  {teams.map((team) => (
                    <form
                      className={`ministry-team-card${expandedTeamId === team.id ? " expanded" : " collapsed"}`}
                      key={`${team.id}-${team.membros.map((member) => member.voluntario_id).join("-")}`}
                      style={{ "--team-color": team.cor } as CSSProperties}
                      onSubmit={(event) => {
                        event.preventDefault();
                        const volunteerIds = new FormData(event.currentTarget)
                          .getAll("voluntarioIds")
                          .map(Number)
                          .filter((id) => Number.isInteger(id) && id > 0);
                        void saveTeamMembers(team, volunteerIds);
                      }}
                    >
                      <button
                        type="button"
                        className="ministry-team-collapse-trigger"
                        aria-expanded={expandedTeamId === team.id}
                        onClick={() => setExpandedTeamId((current) => current === team.id ? null : team.id)}
                      >
                        <span aria-hidden="true" />
                        <strong>{team.nome}</strong>
                        <i aria-hidden="true">⌄</i>
                      </button>
                      {expandedTeamId === team.id && <>
                      <div className="ministry-team-members">
                        {selectedMinistry.voluntarios.map((volunteer) => (
                          <label key={volunteer.id}>
                            <input
                              type="checkbox"
                              name="voluntarioIds"
                              value={volunteer.id}
                              defaultChecked={team.membros.some(
                                (member) => member.voluntario_id === volunteer.id,
                              )}
                              disabled={!canManage}
                            />
                            <span>{initials(volunteer.nome)}</span>
                            <small><VerifiedOwnerName name={volunteer.nome} officialTitle={volunteer.titulo_oficial}/></small>
                          </label>
                        ))}
                      </div>
                      {canManage && (
                        <footer>
                          <button disabled={busy === `team-members-${team.id}`}>
                            {busy === `team-members-${team.id}` ? "Salvando…" : "Salvar integrantes"}
                          </button>
                          <button
                            type="button"
                            className="danger"
                            onClick={() => void deleteTeam(team)}
                            disabled={busy === `delete-team-${team.id}`}
                          >
                            Excluir equipe
                          </button>
                        </footer>
                      )}
                      </>}
                    </form>
                  ))}
                  {!teams.length && (
                    <div className="secretary-card-empty">
                      <strong>Nenhuma equipe criada</strong>
                      <p>Crie grupos opcionais para filtrar os integrantes de cada escala.</p>
                    </div>
                  )}
                </div>
              </section>}
              {tab === "integrantes" && canManage && (
                <form className="secretary-card secretary-form" onSubmit={addVolunteer}>
                  <header><div><p className="pilot-kicker">NOVO INTEGRANTE</p><h2>Adicionar à equipe</h2></div></header>
                  <label>Pessoa<select name="usuarioId" required defaultValue=""><option value="" disabled>Selecione</option>{availableUsers.map((user) => {
                    const existing = selectedMinistry.voluntarios.find((item) => item.usuario_id === user.id);
                    return <option key={user.id} value={user.id}>{user.nome} · {user.papel}{existing ? ` · já integra (${existing.escalas_ativas} escala(s))` : ""}</option>;
                  })}</select></label>
                  <label>Função<input name="funcao" required maxLength={100} placeholder="Ex.: Vocal, recepção, mídia" /></label>
                  <label>Papel<select name="papel" defaultValue="VOLUNTARIO"><option value="VOLUNTARIO">Integrante</option><option value="LIDER">Líder</option></select></label>
                  <p className="secretary-form-help">Líderes do ministério, pastores e proprietários podem nomear outro líder neste mesmo ministério.</p>
                  <button disabled={busy === "adding-volunteer"}>{busy === "adding-volunteer" ? "Salvando…" : "Adicionar integrante"}</button>
                </form>
              )}
              {tab === "equipes" && canManage && (
                <form className="secretary-card secretary-form" onSubmit={createTeam}>
                  <header><div><p className="pilot-kicker">NOVA EQUIPE</p><h2>Criar grupo de escala</h2></div></header>
                  <label>Nome<input name="nome" required maxLength={80} placeholder="Ex.: Equipe A, Vocal, Recepção" /></label>
                  <label>Descrição<textarea name="descricao" rows={3} maxLength={300} /></label>
                  <fieldset className="secretary-team-color-field">
                    <legend>Identidade da equipe</legend>
                    <p>Escolha um tom harmonizado com os temas claro e escuro.</p>
                    <div className="secretary-team-color-options" role="radiogroup" aria-label="Cor da equipe">
                      {["#7157e8", "#2563eb", "#0891b2", "#059669", "#d97706", "#db2777"].map((color) => (
                        <button
                          type="button"
                          key={color}
                          className={teamColor === color ? "active" : ""}
                          style={{ "--team-choice": color } as CSSProperties}
                          onClick={() => setTeamColor(color)}
                          aria-label={`Selecionar cor ${color}`}
                          aria-pressed={teamColor === color}
                        />
                      ))}
                      <label className="secretary-team-custom-color">
                        Personalizar
                        <input
                          name="corPersonalizada"
                          type="color"
                          value={teamColor}
                          onChange={(event) => setTeamColor(event.target.value)}
                        />
                      </label>
                    </div>
                  </fieldset>
                  <label>Ordem<input name="ordem" type="number" min={0} max={999} defaultValue={teams.length} /></label>
                  <button disabled={busy === "creating-team"}>{busy === "creating-team" ? "Criando…" : "Criar equipe"}</button>
                </form>
              )}
            </div>
          )}

          {tab === "disponibilidade" && ownVolunteer && (
            <form className="secretary-card secretary-form secretary-availability" onSubmit={updateAvailability}>
              <header><div><p className="pilot-kicker">MINHA DISPONIBILIDADE</p><h2>Quando posso servir</h2></div></header>
              <div className="secretary-day-picker">
                {DAYS.map(([value, label]) => <label key={value}><input type="checkbox" name="diasDisponiveis" value={value} defaultChecked={ownVolunteer.dias_disponiveis.includes(value)} /><span>{label}</span></label>)}
              </div>
              <label>Período preferido<select name="periodoPreferido" defaultValue={ownVolunteer.periodo_preferido}><option value="MANHA">Manhã</option><option value="TARDE">Tarde</option><option value="NOITE">Noite</option><option value="FLEXIVEL">Flexível</option></select></label>
              <button disabled={busy === "availability"}>{busy === "availability" ? "Salvando…" : "Salvar disponibilidade"}</button>
            </form>
          )}

          {tab === "escalas" && selectedMinistry && (
            <div className="secretary-schedules">
              <div className="mq-tools">
                <input type="search" aria-label="Buscar escala" placeholder="Buscar título, local ou equipe" value={scheduleQuery} onChange={e=>setScheduleQuery(e.target.value)} />
                <select aria-label="Filtrar escalas" value={scheduleFilter} onChange={e=>setScheduleFilter(e.target.value)}>
                  <option value="all">Todas as escalas</option><option value="pending">A confirmar</option>
                  {canSchedule && <><option value="RASCUNHO">Rascunhos</option><option value="AGENDADA">Agendadas</option></>}
                  <option value="PUBLICADA">Publicadas</option><option value="ENCERRADA">Encerradas</option>
                </select>
              </div>
              {canSchedule && <>
                <div className="mq-launch">
                  <button type="button" className="mq-main" onClick={()=>{clearCreation();setError("");setScheduleCreatorOpen(true)}}>＋ Criar escala</button>
                  {ministrySchedules.some(s=>s.can_manage && s.status==="PUBLICADA") && <button type="button" onClick={()=>{
                    const last=ministrySchedules.filter(s=>s.can_manage && s.status==="PUBLICADA").sort((a,b)=>b.id-a.id)[0];
                    if(last)repeatSchedule(last);
                  }}>Repetir última publicada</button>}
                  {ministrySchedules.some(s=>s.can_manage && s.status==="RASCUNHO") && <button type="button" onClick={()=>{setScheduleFilter("RASCUNHO");setScheduleQuery("")}}>Ver rascunhos</button>}
                </div>
                {scheduleCreatorOpen && <MinistryScheduleWizard
                    open={scheduleCreatorOpen}
                    key={selectedMinistry.id}
                    start={scheduleStartsAt} end={scheduleEndsAt} count={weeks}
                    problem={selectionIssue}
                    participants={participants.map(({ volunteer }) => ({ id: volunteer.id, name: volunteer.nome, role: volunteer.funcao }))}
                    fio={fioTitles}
                    teams={selectedTeamEntries.map(({ team, funcao }) => ({ nome: team.nome, total: team.membros.length, funcao, encontro: selectedTeams.filter(t => t.equipeId === team.id).map(t => [t.pontoEncontro, t.horarioEncontro].filter(Boolean).join(" · ")).join("") }))}
                    people={selectedAssignments.length}
                    tasks={checklistDraft.filter(item => item.tarefa.trim()).length}
                    materials={selectedLibraryItems.length + links.filter(item => item.url.trim()).length}
                    busy={busy === "creating-schedule"}
                    error={error}
                    onClose={()=>{clearCreation();setError("")}}
                    onSubmit={createSchedule}
                    sections={[
                      <div className="mq-stack" key="info">
                        <div className="min-chosen min-tone" data-tone={ministryLook(selectedMinistry.categoria).tone}><AppIcon name={ministryLook(selectedMinistry.categoria).icon} size={20} /><span><small>Ministério</small><b>{selectedMinistry.nome}</b></span>
                          {schedulable.length > 1 && <button type="button" onClick={() => setPickingMinistry(true)}>Trocar</button>}</div>
                        {batchMessage && <p role="status">{batchMessage}</p>}
                        <label>Título<input name="titulo" defaultValue={source?.titulo} required maxLength={140} placeholder="Nome do encontro" /></label>
                        <div className="mq-chips">{["Hoje","Amanhã","Domingo"].map((label,i)=><button key={label} type="button" onClick={()=>{
                          const [a,b]=movePeriod(scheduleStartsAt,scheduleEndsAt,i===2?7-new Date().getDay():i);
                          setScheduleStartsAt(a);setScheduleEndsAt(b);
                        }}>{label}</button>)}</div>
                        <div className="mq-pair">
                          <label>Início<input name="iniciaEm" type="datetime-local" required value={scheduleStartsAt} onChange={e=>setScheduleStartsAt(e.target.value)} /></label>
                          <label>Término<input name="terminaEm" type="datetime-local" required value={scheduleEndsAt} onChange={e=>setScheduleEndsAt(e.target.value)} /></label>
                        </div>
                        <label>Repetição<select value={weeks} onChange={e=>setWeeks(Number(e.target.value))}>{Array.from({length:8},(_,i)=><option key={i} value={i+1}>{i?(i+1)+" encontros semanais":"Uma vez"}</option>)}</select></label>
                        {weeks>1 && <small>A mesma equipe e os mesmos materiais serão usados em cada data. Confira todas na revisão.</small>}
                        <label>Local<input name="local" defaultValue={source?.local} maxLength={180} placeholder="Opcional" /></label>
                        <details data-keep-open-on-outside><summary>Observações</summary><textarea aria-label="Observações" name="observacoes" defaultValue={source?.observacoes} rows={3} maxLength={1200}/></details>
                      <div className="ministry-wizard-fields" key="equipes"><fieldset className="span-2 secretary-schedule-teams">
                          <legend>Equipes na escala</legend>
                          <p>Selecione quantas equipes forem necessárias. Em cada uma, informe a função ou o local de atuação.</p>
                          <div>
                            {teams.map((team) => {
                              const selection = selectedTeams.find((item) => item.equipeId === team.id);
                              return (
                                <section key={team.id} data-selected={Boolean(selection)}>
                                  <label>
                                    <input
                                      type="checkbox"
                                      disabled={!team.membros.length && !selection} checked={Boolean(selection)}
                                      onChange={() => {
                                        setSelectedTeams((current) =>
                                          selection
                                            ? current.filter((item) => item.equipeId !== team.id)
                                            : [...current, { equipeId: team.id, funcao: "", pontoEncontro: "", horarioEncontro: "" }],
                                        );
                                        if (!selection && !selectedTeams.length && selectedAssignments.length) {
                                      setSelectedAssignments(current=>current.map(a=>team.membros.some(m=>m.voluntario_id===a.voluntarioId)?{...a,equipeId:team.id}:a));
                                    }
                                    if (selection) {
                                          setSelectedAssignments(current=>current.filter(a=>a.equipeId!==team.id));
                                    }
                                      }}
                                    />
                                    <span>{team.nome}</span>
                                    <small>{team.membros.length} integrantes</small>
                                  </label>
                                  {selection && (
                                    <div className="secretary-team-duty">
                                      <label><span>Função/local desta equipe</span><input value={selection.funcao} onChange={(event) => setSelectedTeams((current) => current.map((item) => item.equipeId === team.id ? { ...item, funcao: event.target.value } : item))} maxLength={180} placeholder="Ex.: Velha, Centro ou Recepção" /></label>
                                      <label><span>Ponto de encontro</span><input value={selection.pontoEncontro} onChange={(event) => setSelectedTeams((current) => current.map((item) => item.equipeId === team.id ? { ...item, pontoEncontro: event.target.value } : item))} maxLength={180} placeholder="Ex.: Portão principal" /></label>
                                      <label><span>Horário de encontro</span><input type="time" value={selection.horarioEncontro} onChange={(event) => setSelectedTeams((current) => current.map((item) => item.equipeId === team.id ? { ...item, horarioEncontro: event.target.value } : item))} /></label>
                                    </div>
                                  )}
                                </section>
                              );
                            })}
                            {!teams.length && <p className="secretary-inline-empty">Nenhuma equipe criada. Você ainda pode montar uma escala com integrantes livres.</p>}
                          </div>
                        </fieldset></div></div>,
                      <div className="ministry-wizard-fields" key="responsabilidades"><label>Responsável<select name="responsavelUsuarioId" value={draftLead} onChange={e=>setDraftLead(e.target.value)}><option value="">Definir depois</option>{selectedMinistry.voluntarios.map((item) => <option key={item.id} value={item.usuario_id}>{item.nome}</option>)}</select><small>Opcional no rascunho; escolha um integrante antes de publicar.</small></label><h3>Integrantes escalados</h3>
                      <div className="secretary-fold-content">
                        <div className="mq-suggest">
                          <label>Vagas<input type="number" min={1} max={100} value={needed} onChange={e=>setNeeded(Math.min(100,Math.max(1,Number(e.target.value))))}/></label>
                          <button type="button" className="mq-main" title="Selecionar sugestões disponíveis" onClick={()=>fillPeople()} disabled={!candidateAvailability.some(c=>c.suggested) || needed<=selectedAssignments.length}>Completar equipe</button>
                          <small>Prioriza a disponibilidade informada e quem tem menos escalas ativas. Mantém as escolhas manuais.</small>
                        </div>
                        {selectionIssue && <p role="alert">{selectionIssue} <button type="button" onClick={()=>setSelectedAssignments([])}>Limpar seleção</button></p>}
                        <input type="search" aria-label="Buscar integrante" placeholder="Nome ou função" value={personQuery} onChange={e=>setPersonQuery(e.target.value)}/>
                        <div className="mq-chips">{[["all","Todos"],["ok","Sugeridos"],["mine","Selecionados"]].map(([id,label])=><button key={id} type="button" aria-pressed={personFilter===id} onClick={()=>setPersonFilter(id)}>{label}</button>)}</div>
                        <div className="secretary-team-assignment-groups">
                          {(selectedTeamEntries.length
                            ? selectedTeamEntries
                            : [{ team: null, funcao: "" }]
                          ).map(({ team, funcao }) => {
                            const candidates = candidateAvailability.filter(({ volunteer,suggested }) =>
                              (!team || team.membros.some((member) => member.voluntario_id === volunteer.id)) &&
                              (personFilter==="all" || (personFilter==="mine"?selectedIds.has(volunteer.id):suggested)) &&
                              matchesDirectorySearch(personQuery,volunteer.nome,volunteer.funcao),
                            );
                            return (
                              <section key={team?.id || "livre"}>
                                <header>
                                  <div>
                                    <strong>{team?.nome || "Integrantes livres"}</strong>
                                    <small>{team ? (funcao ? `Função/local: ${funcao}` : "Função/local não informado") : "Sem equipe definida"}</small>
                                  </div>
                                  {team && <button type="button" onClick={()=>fillPeople(team.id)}>Incluir equipe sem conflitos</button>}
                                </header>
                                <div className="secretary-team-picker">
                                  {candidates.map(({ volunteer: item, capacityReached, conflict, suggested, status }) => {
                                    const selectedHere = selectedAssignments.some((assignment) =>
                                      assignment.voluntarioId === item.id && assignment.equipeId === (team?.id || null),
                                    );
                                    const selectedElsewhere = selectedAssignments.some((assignment) =>
                                      assignment.voluntarioId === item.id && assignment.equipeId !== (team?.id || null),
                                    );
                                    const unavailable = capacityReached || conflict || selectedElsewhere;
                                    const memberId = `mq-member-${team?.id ?? "livre"}-${item.id}`;
                                    const remaining = Math.max(0, item.limite_escalas - item.escalas_ativas);
                                    return (
                                      <label key={item.id} className="mq-member" data-availability={unavailable ? "unavailable" : suggested ? "suggested" : "neutral"}>
                                        <span className="secretary-avatar" aria-hidden="true">{initials(item.nome)}</span>
                                        <span className="mq-member-content">
                                          <strong id={memberId}>{item.nome}</strong>
                                          {item.funcao && <span className="mq-member-role">{item.funcao}</span>}
                                          <small>{item.escalas_ativas} {item.escalas_ativas === 1 ? "escala ativa" : "escalas ativas"} · {remaining} {remaining === 1 ? "vaga restante" : "vagas restantes"}</small>
                                          <span id={`${memberId}-status`} className="mq-member-status">{selectedElsewhere ? "Selecionado em outra equipe" : status}</span>
                                        </span>
                                        <input type="checkbox" aria-labelledby={memberId} aria-describedby={`${memberId}-status`}
                                          disabled={!selectedHere && unavailable} checked={selectedHere}
                                          onChange={() => setSelectedAssignments((current) => selectedHere
                                            ? current.filter((assignment) => assignment.voluntarioId !== item.id)
                                            : [...current, { voluntarioId: item.id, equipeId: team?.id || null }])} />
                                      </label>
                                    );
                                  })}
                                  {!candidates.length && <p className="secretary-inline-empty">Nenhum integrante neste filtro.</p>}
                                </div>
                              </section>
                            );
                          })}
                        </div>
                      </div></div>,
                      <div className="mq-stack" key="revisao">
                      <details className="secretary-fold-section" open data-keep-open-on-outside><summary><span>✓</span><div>Checklist · {checklistDraft.length}</div><i aria-hidden="true">⌄</i></summary>
                      <div className="secretary-fold-content mq-checklist">
                        <ChecklistTemplates ministryId={selectedMinistry.id} draft={checklistDraft} onApply={items => {setChecklistDraft(items.map(item => ({...item,voluntarioId:scheduleCandidates.some(person => String(person.id) === item.voluntarioId) ? item.voluntarioId : ""})));}} />
                        <div className="secretary-checklist-tools">
                          <p>Comece do zero ou reaproveite as tarefas da escala mais recente.</p>
                          <button
                            type="button"
                            disabled={!previousChecklistTemplate.length}
                            onClick={() => {
                              setChecklistDraft(previousChecklistTemplate.map((item) => ({
                                id: crypto.randomUUID(),
                                tarefa: item.tarefa,
                                voluntarioId: scheduleCandidates.some((candidate) => String(candidate.id) === item.voluntarioId)
                                  ? item.voluntarioId
                                  : "",
                              })));
                              setFeedback("Checklist anterior aplicado. Revise os responsáveis antes de salvar.");
                            }}
                          >Usar checklist anterior</button>
                        </div>
                        {checklistDraft.map((item, index) => (
                          <div className="mq-responsibility" key={item.id}>
                            <input id={`mq-task-${item.id}`} aria-label={`Tarefa ${index + 1}`} value={item.tarefa} onChange={(event) => setChecklistDraft((current) => current.map((draft) => draft.id === item.id ? { ...draft, tarefa: event.target.value } : draft))} placeholder="Ex.: Testar microfones" maxLength={180} />
                            <select aria-label={`Responsável pela tarefa ${index + 1}`} value={item.voluntarioId} onChange={(event) => setChecklistDraft((current) => current.map((draft) => draft.id === item.id ? { ...draft, voluntarioId: event.target.value } : draft))}>
                              <option value="">Equipe</option>
                              {item.voluntarioId && !selectedIds.has(Number(item.voluntarioId)) && <option value={item.voluntarioId}>Reatribuir tarefa</option>}
                              {scheduleCandidates.filter(p=>selectedIds.has(p.id))
                                .filter((volunteer) =>
                                  String(volunteer.id) === item.voluntarioId ||
                                  !checklistDraft.some(
                                    (draft) => draft.id !== item.id && draft.voluntarioId === String(volunteer.id),
                                  ),
                                )
                                .map((volunteer) => <option key={volunteer.id} value={volunteer.id}>{volunteer.nome}</option>)}
                            </select>
                            <button
                              type="button"
                              className="mq-remove-responsibility"
                              aria-label={`Remover responsabilidade ${index + 1}`}
                              onClick={() => {
                                const adjacent = checklistDraft[index + 1] ?? checklistDraft[index - 1];
                                document.getElementById(adjacent ? `mq-task-${adjacent.id}` : "mq-add-responsibility")?.focus();
                                setChecklistDraft((current) => current.filter((draft) => draft.id !== item.id));
                              }}
                            >
                              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M4 7h16m-2 0-1 13H7L6 7m3 0V4h6v3m-5 4v5m4-5v5" />
                              </svg>
                            </button>
                          </div>
                        ))}
                        <button
                          id="mq-add-responsibility"
                          type="button"
                          className="mq-add-responsibility"
                          onClick={() => {
                            const id = crypto.randomUUID();
                            setChecklistDraft((current) => [...current, { id, tarefa: "", voluntarioId: "" }]);
                            requestAnimationFrame(() => document.getElementById(`mq-task-${id}`)?.focus());
                          }}
                        ><span aria-hidden="true">+</span> Adicionar responsabilidade</button>
                      </div></details>
                      <details data-keep-open-on-outside><summary>Repertório e materiais</summary>
                      <div className="secretary-fold-content">
                        <label>Repertório<textarea name="repertorio" defaultValue={source?.repertorio.join("\n")} rows={4} maxLength={8000} placeholder="Um título por linha" /></label>
                        <LinkBuilder
                          links={links}
                          setLinks={setLinks}
                          libraryItems={ministryLibrary}
                          selectedItemIds={selectedLibraryItemIds}
                          onToggleItem={toggleLibraryItem}
                          onUseSaved={useReusableLink}
                          onRemoveSaved={(link) => void removeReusableLink(link)}
                          onRenameItem={(item, titulo) => void renameLibraryItem(item, titulo)}
                          onRemoveItem={(item) => void removeLibraryItem(item)}
                          onSaveCurrent={(titulo) => void saveReusableLinks(titulo)}
                          busy={busy}
                        />
                      </div></details>
                      <label>Publicação<select name="status" defaultValue="PUBLICADA"><option value="PUBLICADA">Publicar agora</option><option value="AGENDADA">Agendar publicação</option></select></label>
                      <label className="mq-release">Liberar em<input name="publicarEm" type="datetime-local" /><small>Uma liberação para todas as datas, antes do primeiro encontro.</small></label>
                      {batchMessage && <p role="status">{batchMessage}</p>}
                      </div>,
                    ]}
                  />}
                </>}
              {ministrySchedules.length>0 && !escalasSeparadas.proximas.length && !escalasSeparadas.encerradas.length && <p role="status">Nenhuma escala neste filtro.</p>}
              <div className="secretary-schedule-list">
                {escalasSeparadas.proximas.map((schedule) => renderScheduleCard(schedule))}
                {escalasSeparadas.encerradas.length > 0 && (
                  <section className="fio-encerradas">
                    <header>
                      <p>
                        {escalasSeparadas.encerradas.length}
                        {escalasSeparadas.encerradas.length === 1
                          ? " escala encerrada recolhida automaticamente"
                          : " escalas encerradas recolhidas automaticamente"}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setEscalasExpandidas((atual) =>
                            atual.length
                              ? []
                              : escalasSeparadas.encerradas.map((item) => item.id),
                          )
                        }
                      >
                        {escalasExpandidas.length ? "Recolher tudo" : "Expandir tudo"}
                      </button>
                    </header>
                    {escalasSeparadas.encerradas.map((schedule) =>
                      escalasExpandidas.includes(schedule.id) ? (
                        <div key={schedule.id}>{renderScheduleCard(schedule)}</div>
                      ) : (
                        <button
                          type="button"
                          className="fio-encerrada-linha"
                          key={schedule.id}
                          onClick={() => setEscalasExpandidas((atual) => [...atual, schedule.id])}
                        >
                          <time dateTime={schedule.inicia_em}>
                            <strong>{formatDay(schedule.inicia_em)}</strong>
                            <span>{formatMonth(schedule.inicia_em)}</span>
                          </time>
                          <span className="fio-encerrada-copy">
                            <strong>{schedule.titulo}</strong>
                            <small>{formatDate(schedule.inicia_em)} · {schedule.local || "Local não informado"}</small>
                          </span>
                          <FioVerdict schedule={schedule} agora={agora} />
                        </button>
                      ),
                    )}
                  </section>
                )}
                {!ministrySchedules.length && <div className="secretary-empty compact"><span>▣</span><h2>Nenhuma escala cadastrada</h2><p>Crie a primeira escala deste ministério.</p></div>}
              </div>
            </div>
          )}

          {tab === "checklist" && (
            <section className="secretary-card secretary-wide-card">
              <header><div><p className="pilot-kicker">CHECKLISTS POR ESCALA</p><h2>Responsabilidades sincronizadas</h2></div><span>{pendingChecklist.length} pendentes</span></header>
              <div className="secretary-checklist-table">
                {ministrySchedules.map((schedule) => {
                  const items = ministryChecklist.filter((item) => item.escala_id === schedule.id);
                  if (!items.length) return null;
                  const done = items.filter((item) => item.status === "FEITO").length;
                  const isOpen = expandedChecklistSchedules.includes(schedule.id);
                  const isPast = agora > 0 && new Date(schedule.inicia_em.replace(" ", "T")).getTime() < agora;
                  const state = done === items.length ? "done" : isPast ? "overdue" : "pending";
                  return (
                    <section key={schedule.id} className={`secretary-checklist-group is-${state}`}>
                      <header><button type="button" className="secretary-checklist-collapse" aria-expanded={isOpen} onClick={() => setExpandedChecklistSchedules((current) => current.includes(schedule.id) ? current.filter((id) => id !== schedule.id) : [...current, schedule.id])}><div><strong>{schedule.titulo}</strong><small>{formatDate(schedule.inicia_em)}</small></div><span><b>{done}/{items.length}</b><i aria-hidden="true">⌄</i></span></button><em>{state === "done" ? "Concluído" : state === "overdue" ? "Atenção: pendente" : "Pendente"}</em></header>
                      {isOpen && items.map((item) => (
                        <div key={item.id}>
                          <button type="button" onClick={() => void updateChecklist(item, item.status === "FEITO" ? "PENDENTE" : "FEITO")} disabled={busy === `checklist-${item.id}`} aria-label={item.status === "FEITO" ? "Reabrir item" : "Concluir item"}>{item.status === "FEITO" ? "✓" : "○"}</button>
                          <strong>{item.tarefa}</strong>
                          <span>{item.status.replaceAll("_", " ")}</span>
                        </div>
                      ))}
                    </section>
                  );
                })}
                {!ministryChecklist.length && <div className="secretary-card-empty"><strong>Nenhum checklist disponível</strong><p>As responsabilidades surgem automaticamente quando uma escala é criada.</p></div>}
              </div>
            </section>
          )}

          {editingSchedule && (
            <EditScheduleDialog
              error={error}
              schedule={editingSchedule}
              ministry={selectedMinistry}
              teams={teams}
              busy={busy === `editing-schedule-${editingSchedule.id}`}
              onClose={() => {setEditingSchedule(null);setError("");}}
              onSubmit={updateSchedule}
            />
          )}

          {tab === "relatorios" && permissions.includes("reports.view") && (
            <div className="secretary-reports">
              <div className="secretary-summary-grid">
                <SummaryCard label="Escalas publicadas" value={ministrySchedules.filter((item) => item.status === "PUBLICADA").length} detail="Visíveis à equipe" icon="▣" tone="purple" />
                <SummaryCard label="Confirmações" value={ministrySchedules.flatMap((item) => item.designacoes).filter((item) => item.status === "CONFIRMADA").length} detail="Integrantes confirmados" icon="✓" tone="green" />
                <SummaryCard label="Indisponibilidades" value={ministrySchedules.flatMap((item) => item.designacoes).filter((item) => item.status === "INDISPONIVEL").length} detail="Respostas registradas" icon="!" tone="amber" />
                <SummaryCard label="Itens concluídos" value={ministryChecklist.filter((item) => item.status === "FEITO").length} detail={`${ministryChecklist.length} responsabilidades`} icon="↗" tone="blue" />
              </div>
              <section className="secretary-card secretary-wide-card">
                <header><div><p className="pilot-kicker">EXPORTAÇÃO</p><h2>Documentos das escalas</h2></div><span>PDF · imagem · calendário</span></header>
                <div className="secretary-report-list">
                  {ministrySchedules.map((schedule) => (
                    <article key={schedule.id}>
                      <div><strong>{schedule.titulo}</strong><span>{formatDate(schedule.inicia_em)} · {schedule.status}</span></div>
                      <FileSaveActions source={`/api/pilot/escalas/${schedule.id}/pdf?download=1`} name={`escala-${schedule.titulo}.pdf`} />
                      <button type="button" onClick={() => downloadScheduleImage(schedule)}>Baixar imagem</button>
                      <button type="button" onClick={() => addScheduleToCalendar(schedule)}>Adicionar ao calendário</button>
                    </article>
                  ))}
                </div>
              </section>
            </div>
          )}

          {tab === "historico" && (
            <MinistryAccessHistory schedules={ministrySchedules} />
          )}

          {tab === "configuracoes" && (
            <div className="secretary-settings">
              <MinistrySettingsForm
                key={`${selectedMinistry.id}:${selectedMinistry.banner_url || ""}`}
                ministry={selectedMinistry}
                users={availableUsers}
                busy={busy === `settings-${selectedMinistry.id}`}
                onSubmit={updateMinistrySettings}
              />
              {(Boolean(selectedMinistry.can_delete) ||
                (selectedMinistry.categoria === "DIACONIA" && Boolean(selectedMinistry.can_archive))) && (
                <section className="secretary-settings-danger-zone">
                  <div><p className="pilot-kicker">ÁREA DE RISCO</p><h2>Arquivamento e exclusão</h2><p>Estas ações ficam somente nas configurações para evitar acionamentos acidentais.</p></div>
                  <div>
                    {selectedMinistry.categoria === "DIACONIA" && Boolean(selectedMinistry.can_archive) && (
                      <button type="button" onClick={() => void archiveDiaconia()} disabled={busy === `archive-ministry-${selectedMinistry.id}`}>Arquivar Diaconia</button>
                    )}
                    {Boolean(selectedMinistry.can_delete) && (
                      <button type="button" className="danger" onClick={() => void deleteMinistry(selectedMinistry)} disabled={busy === `delete-ministry-${selectedMinistry.id}`}>Excluir ministério</button>
                    )}
                  </div>
                </section>
              )}

            </div>
          )}
        </>
      )}

      {shareSchedule && (
        <ShareDialogV2
          schedule={shareSchedule}
          onClose={() => setShareSchedule(null)}
        />
      )}
    </section>
  );
}

function MinistrySettingsForm({
  ministry,
  users,
  busy,
  onSubmit,
}: {
  ministry: Ministry;
  users: AvailableUser[];
  busy: boolean;
  onSubmit: (
    event: FormEvent<HTMLFormElement>,
    bannerUrl: string,
    fio: FioTemplateValue,
  ) => Promise<void>;
}) {
  const [bannerUrl, setBannerUrl] = useState(ministry.banner_url || "");
  const [categoria, setCategoria] = useState(ministry.categoria);
  const [fio, setFio] = useState<FioTemplateValue>({
    habilitado: Boolean(ministry.fio_habilitado),
    etapas: ministry.fio_etapas,
  });
  return (
    <form
      className="secretary-ministry-settings"
      onSubmit={(event) => void onSubmit(event, bannerUrl, fio)}
    >
      <header className="secretary-settings-hero">
        <span className="secretary-settings-icon" aria-hidden="true">
          {ministrySymbol(ministry.categoria)}
        </span>
        <div>
          <p className="pilot-kicker">IDENTIDADE DO MINISTÉRIO</p>
          <h2>Configurações de {ministry.nome}</h2>
          <p>
            Nome, liderança, descrição, categoria, links e banner ficam
            isolados neste ministério.
          </p>
        </div>
        <span className="secretary-settings-status">
          <i /> {ministry.status === "ATIVO" ? "Ministério ativo" : "Ministério inativo"}
        </span>
      </header>
      <div className="secretary-settings-grid">
        <section className="secretary-settings-section">
          <header><span>1</span><div><strong>Informações principais</strong><small>Nome e apresentação dentro da comunidade</small></div></header>
          <label>
            Nome do ministério
            <input name="nome" required maxLength={120} defaultValue={ministry.nome} />
          </label>
          <label>
            Descrição
            <textarea
              name="descricao"
              rows={5}
              maxLength={1200}
              defaultValue={ministry.descricao}
              placeholder="Explique o propósito e as atividades deste ministério."
            />
            <small>Até 1.200 caracteres. Esta descrição aparece somente onde a permissão permitir.</small>
          </label>
        </section>

        <section className="secretary-settings-section">
          <header><span>2</span><div><strong>Liderança e categoria</strong><small>Responsabilidade isolada por ministério</small></div></header>
          <label>
            Categoria
            <select
              name="categoria"
              value={categoria}
              onChange={(event) => setCategoria(event.target.value)}
            >
              {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                <option value={value} key={value}>{label}</option>
              ))}
            </select>
          </label>
          <label>
            Líder responsável
            <select
              name="responsavelUsuarioId"
              defaultValue={String(ministry.responsavel_usuario_id || "")}
            >
              <option value="">Não definido</option>
              {users.map((user) => (
                <option key={user.id} value={user.id}>{user.nome}</option>
              ))}
            </select>
            <small>O líder gerencia somente este ministério; Pastores mantêm acesso global.</small>
          </label>
        </section>

        <section className="secretary-settings-section secretary-settings-links">
          <header><span>3</span><div><strong>Canais oficiais</strong><small>Links opcionais e conferíveis</small></div></header>
          <label>
            YouTube oficial
            <input name="youtubeUrl" type="url" inputMode="url" placeholder="https://youtube.com/..." defaultValue={ministry.youtube_url} />
          </label>
          <label>
            Spotify oficial
            <input name="spotifyUrl" type="url" inputMode="url" placeholder="https://open.spotify.com/..." defaultValue={ministry.spotify_url} />
          </label>
        </section>

        <section className="secretary-settings-section secretary-settings-fio">
          <header><span>4</span><div><strong>Fio do Ministério</strong><small>O modelo de checkpoints que cada escala nova recebe</small></div></header>
          <FioTemplateFields categoria={categoria} value={fio} onChange={setFio} />
        </section>

        <section className="secretary-settings-section secretary-settings-banner">
          <header><span>5</span><div><strong>Imagem de capa</strong><small>Banner responsivo para celular e computador</small></div></header>
          <NativeImageUpload
            label="Banner do ministério"
            value={bannerUrl}
            purpose="ministry-banner"
            resourceId={ministry.id}
            previewMode="banner"
            onChange={setBannerUrl}
            help="A imagem será otimizada automaticamente para desktop e celular."
          />
        </section>
      </div>
      <footer className="secretary-settings-footer">
        <div><strong>Alterações isoladas</strong><span>Não afetam outros ministérios ou comunidades.</span></div>
        <button disabled={busy}>{busy ? "Salvando…" : "Salvar configurações"}</button>
      </footer>
    </form>
  );
}

function MinistryForm({
  users,
  loadingUsers,
  busy,
  onSubmit,
}: {
  users: AvailableUser[];
  loadingUsers: boolean;
  busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>, fio: FioTemplateValue) => void;
}) {
  const [categoria, setCategoria] = useState("OUTRO");
  const [fio, setFio] = useState<FioTemplateValue>({ habilitado: false, etapas: [] });
  return (
    <form
      className="secretary-form secretary-ministry-form"
      onSubmit={(event) => onSubmit(event, fio)}
    >
      <label>Nome do ministério<input name="nome" required maxLength={120} /></label>
      <label>Categoria<select name="categoria" value={categoria} onChange={(event) => setCategoria(event.target.value)}>{Object.entries(CATEGORY_LABELS).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
      <label>
        Líder responsável
        <select name="responsavelUsuarioId" required defaultValue="">
          <option value="" disabled>
            {loadingUsers
              ? "Atualizando líderes…"
              : users.length
                ? "Selecione o líder"
                : "Nenhuma pessoa ativa encontrada"}
          </option>
          {users.map((user) => (
            <option key={user.id} value={user.id}>
              {user.nome} · {communityRoleLabel(user.papel)}
            </option>
          ))}
        </select>
        {!loadingUsers && !users.length && (
          <small>Promova ou vincule uma pessoa ativa nesta comunidade e abra novamente este formulário.</small>
        )}
      </label>
      <label className="span-2">Descrição<textarea name="descricao" rows={4} maxLength={1200} /></label>
      <div className="span-2">
        <FioTemplateFields categoria={categoria} value={fio} onChange={setFio} />
      </div>
      <input type="hidden" name="status" value="ATIVO" />
      <button disabled={busy || loadingUsers || !users.length}>{busy ? "Criando…" : "Criar ministério"}</button>
    </form>
  );
}

function communityRoleLabel(role: string) {
  return ({
    LIDER: "Líder",
    PASTOR: "Pastor",
    ADMIN_COMUNIDADE: "Administrador",
    SUPERADMIN: "Proprietário",
    MEMBRO: "Membro",
  } as Record<string, string>)[role] || "Pessoa ativa";
}

function SummaryCard({
  label,
  value,
  detail,
  icon,
  tone,
}: {
  label: string;
  value: number;
  detail: string;
  icon: string;
  tone: string;
}) {
  return (
    <article className={`secretary-summary ${tone}`}>
      <span>{icon}</span><div><small>{label}</small><strong>{value}</strong><p>{detail}</p></div>
    </article>
  );
}

function ScheduleCompact({
  schedule,
  onShare,
  onPdf,
  onCalendar,
  busy,
}: {
  schedule: Schedule;
  onShare: (schedule: Schedule) => void;
  onPdf: (schedule: Schedule) => Promise<void>;
  onCalendar: (schedule: Schedule) => void;
  busy: string;
}) {
  return (
    <div className="secretary-next-schedule">
      <time><strong>{formatDay(schedule.inicia_em)}</strong><span>{formatMonth(schedule.inicia_em)}</span></time>
      <div className="secretary-next-schedule-detail">
        <strong>{schedule.titulo}</strong>
        <span>{formatDate(schedule.inicia_em)}</span>
        <span>{schedule.local || "Local a confirmar"}</span>
        <small>{schedule.designacoes.length} integrantes{schedule.repertorio.length > 0 ? ` · ${schedule.repertorio.length} itens no repertório` : ""}</small>
        {schedule.status === "AGENDADA" && schedule.publicar_em && <SchedulePublicationCountdown opensAt={schedule.publicar_em} />}
      </div>
      <div className="secretary-card-actions"><button type="button" onClick={() => void onPdf(schedule)} disabled={busy === `pdf-${schedule.id}`}>{busy === `pdf-${schedule.id}` ? "Preparando…" : "PDF"}</button><button type="button" onClick={() => onCalendar(schedule)}>Calendário</button>{schedule.can_manage && schedule.status === "PUBLICADA" && <button type="button" onClick={() => onShare(schedule)} disabled={busy === `share-${schedule.id}`}>Compartilhar</button>}</div>
    </div>
  );
}

const LINK_ICONS: Record<SecretaryLink["tipo"], { classe: string; caminho: React.ReactNode }> = {
  YOUTUBE: { classe: "yt", caminho: <path d="M23 7.5a3 3 0 0 0-2.1-2.1C19 4.9 12 4.9 12 4.9s-7 0-8.9.5A3 3 0 0 0 1 7.5 31 31 0 0 0 .5 12 31 31 0 0 0 1 16.5a3 3 0 0 0 2.1 2.1c1.9.5 8.9.5 8.9.5s7 0 8.9-.5a3 3 0 0 0 2.1-2.1 31 31 0 0 0 .5-4.5 31 31 0 0 0-.5-4.5zM9.8 15.3V8.7l6 3.3z" /> },
  SPOTIFY: { classe: "sp", caminho: <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm4.6 14.4a.8.8 0 0 1-1.1.3c-3-1.8-6.7-2.2-11.1-1.2a.8.8 0 1 1-.3-1.5c4.8-1.1 8.9-.6 12.2 1.4.4.2.5.7.3 1zm1.2-2.8a1 1 0 0 1-1.3.3c-3.4-2.1-8.6-2.7-12.6-1.5a1 1 0 1 1-.6-1.9c4.6-1.4 10.3-.7 14.2 1.7.5.3.6.9.3 1.4zm.1-2.9C14.8 8.3 8.5 8.1 4.9 9.2a1.2 1.2 0 1 1-.7-2.3C8.4 5.6 15.3 5.8 19.6 8.4a1.2 1.2 0 0 1-1.2 2z" /> },
  CIFRA_CLUB: { classe: "cc", caminho: <><path d="M9 18V5l11-2v13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /><circle cx="6" cy="18" r="3" fill="none" stroke="currentColor" strokeWidth="2" /><circle cx="17" cy="16" r="3" fill="none" stroke="currentColor" strokeWidth="2" /></> },
  GOOGLE_DRIVE: { classe: "gd", caminho: <path d="M8.4 2.6h7.2l6.4 11-3.6 6.2-6.4-11zM7 5.1l7.2 12.4H3.6L2 14.7zM10.5 21.4l3.6-6.2h7.2l-3.6 6.2z" /> },
  PERSONALIZADO: { classe: "lk", caminho: <><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7L12.2 19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></> },
};

function PlatformIcon({ tipo }: { tipo: SecretaryLink["tipo"] }) {
  const icon = LINK_ICONS[tipo] || LINK_ICONS.PERSONALIZADO;
  return <svg viewBox="0 0 24 24" fill="currentColor" focusable="false" aria-hidden="true">{icon.caminho}</svg>;
}

function LibraryActionIcon({ name }: { name: "add" | "check" | "edit" | "remove" }) {
  if (name === "add") {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;
  }
  if (name === "check") {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 7" /></svg>;
  }
  if (name === "edit") {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 4.2-1 10.6-10.6a2.1 2.1 0 0 0-3-3L5.2 16 4 20Z" /><path d="m14.5 6.7 2.8 2.8" /></svg>;
  }
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>;
}

function ScheduleRepertoire({ schedule }: { schedule: Schedule }) {
  const resources = groupScheduleResources(schedule.repertorio, schedule.links_recursos);
  if (!resources.groups.length && !resources.unmatched.length) return null;
  return (
    <section className="secretary-schedule-repertoire" aria-label="Repertório e links da escala">
      <header><strong>Repertório</strong><span>{schedule.repertorio.length} música(s)</span></header>
      <div>
        {resources.groups.map((group) => (
          <article key={`repertoire:${group.title}`}>
            <strong>{group.title}</strong>
            <div className="secretary-resource-links">
              {group.links.map((link) => (
                <a key={`${group.title}:${link.id ?? "resource"}:${link.url}`} href={link.url} target="_blank" rel="noreferrer" title={`${linkTypeLabel(link.tipo as SecretaryLink["tipo"])} · ${group.title}`}>
                  <span className={`platform-icon ${LINK_ICONS[link.tipo as SecretaryLink["tipo"]]?.classe || "lk"} static`}><PlatformIcon tipo={link.tipo as SecretaryLink["tipo"]} /></span>
                  <span>{linkTypeLabel(link.tipo as SecretaryLink["tipo"])}</span>
                </a>
              ))}
              {!group.links.length && <small>Sem link anexado</small>}
            </div>
          </article>
        ))}
        {resources.unmatched.length > 0 && (
          <article key="repertoire:unmatched">
            <strong>Outros materiais</strong>
            <div className="secretary-resource-links">
              {resources.unmatched.map((link) => (
                <a key={`unmatched:${link.id ?? "resource"}:${link.url}`} href={link.url} target="_blank" rel="noreferrer">
                  <span className={`platform-icon ${LINK_ICONS[link.tipo as SecretaryLink["tipo"]]?.classe || "lk"} static`}><PlatformIcon tipo={link.tipo as SecretaryLink["tipo"]} /></span>
                  <span>{link.titulo || linkTypeLabel(link.tipo as SecretaryLink["tipo"])}</span>
                </a>
              ))}
            </div>
          </article>
        )}
      </div>
    </section>
  );
}

function EditScheduleDialog({
  error,
  schedule,
  ministry,
  teams,
  busy,
  onClose,
  onSubmit,
}: {
  error: string;
  schedule: Schedule;
  ministry: Ministry;
  teams: MinistryTeam[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (
    schedule: Schedule,
    event: FormEvent<HTMLFormElement>,
    teams: SelectedScheduleTeam[],
  ) => void;
}) {
  const [repertoireValue, setRepertoireValue] = useState(
    schedule.repertorio.join("\n"),
  );
  const repertoirePreview = useMemo(
    () => repertoireValue
      .split("\n")
      .map((item) => item.trim())
      .filter(Boolean),
    [repertoireValue],
  );
  const [selectedScheduleTeams, setSelectedScheduleTeams] = useState<
    SelectedScheduleTeam[]
  >(() =>
    schedule.equipes.length
      ? schedule.equipes.map((team) => ({
          equipeId: team.equipe_id,
          funcao: team.funcao,
          pontoEncontro: team.ponto_encontro || "",
          horarioEncontro: team.horario_encontro || "",
        }))
      : schedule.equipe_id
        ? [{ equipeId: schedule.equipe_id, funcao: "", pontoEncontro: "", horarioEncontro: "" }]
        : [],
  );

  const closeEditorRef = useRef({busy,onClose});
  useEffect(() => { closeEditorRef.current = {busy,onClose}; }, [busy,onClose]);
  const closeEditor = useCallback(() => { if (!closeEditorRef.current.busy) closeEditorRef.current.onClose(); }, []);
  useFeedDialog(String(schedule.id), closeEditor, ".secretary-edit-schedule-dialog");

  return (
    <div className="secretary-dialog-backdrop" role="presentation" onMouseDown={closeEditor}>
      <section
        className="secretary-share-dialog secretary-edit-schedule-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-schedule-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header>
          <div>
            <p className="pilot-kicker">GERENCIAR ESCALA</p>
            <h2 id="edit-schedule-title">{schedule.titulo}</h2><small>{schedule.status === "RASCUNHO" ? "Rascunho · pronto para revisar" : "Editar escala"}</small>
          </div>
          <button type="button" aria-label="Fechar editor" disabled={busy} onClick={closeEditor}>×</button>
        </header>
        <p>Atualize as informações principais e revise o repertório sem alterar as confirmações dos integrantes.</p>
        <form className="secretary-form secretary-edit-schedule-form" onSubmit={(event) => onSubmit(schedule, event, selectedScheduleTeams)}>
          <div className="secretary-form-grid">
            <label className="span-2">Título<input name="titulo" required maxLength={140} defaultValue={schedule.titulo} /></label>
            <fieldset className="span-2 secretary-schedule-teams">
              <legend>Equipes na escala</legend>
              <p>As equipes escolhidas aparecem separadas na escala. Remova primeiro as designações da equipe antes de retirá-la daqui.</p>
              <div>
                {teams.map((team) => {
                  const selection = selectedScheduleTeams.find((item) => item.equipeId === team.id);
                  return (
                    <section key={team.id} data-selected={Boolean(selection)}>
                      <label>
                        <input
                          type="checkbox"
                          checked={Boolean(selection)}
                          onChange={() => setSelectedScheduleTeams((current) =>
                            selection
                              ? current.filter((item) => item.equipeId !== team.id)
                              : [...current, { equipeId: team.id, funcao: "", pontoEncontro: "", horarioEncontro: "" }],
                          )}
                        />
                        <span>{team.nome}</span>
                        <small>{team.membros.length} integrantes</small>
                      </label>
                      {selection && (
                        <div className="secretary-team-duty">
                          <label><span>Função/local desta equipe</span><input value={selection.funcao} onChange={(event) => setSelectedScheduleTeams((current) => current.map((item) => item.equipeId === team.id ? { ...item, funcao: event.target.value } : item))} maxLength={180} placeholder="Ex.: Velha, Centro ou Recepção" /></label>
                          <label><span>Ponto de encontro</span><input value={selection.pontoEncontro} onChange={(event) => setSelectedScheduleTeams((current) => current.map((item) => item.equipeId === team.id ? { ...item, pontoEncontro: event.target.value } : item))} maxLength={180} placeholder="Ex.: Portão principal" /></label>
                          <label><span>Horário de encontro</span><input type="time" value={selection.horarioEncontro} onChange={(event) => setSelectedScheduleTeams((current) => current.map((item) => item.equipeId === team.id ? { ...item, horarioEncontro: event.target.value } : item))} /></label>
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            </fieldset>
            <label>Responsável<select name="responsavelUsuarioId" defaultValue={schedule.responsavel_usuario_id || ""}><option value="">Não definido</option>{ministry.voluntarios.map((volunteer) => <option key={volunteer.id} value={volunteer.usuario_id}>{volunteer.nome}</option>)}</select></label>
            <label>Início<input name="iniciaEm" type="datetime-local" required defaultValue={toLocalDateTimeInput(schedule.inicia_em)} /></label>
            <label>Término<input name="terminaEm" type="datetime-local" required defaultValue={toLocalDateTimeInput(schedule.termina_em)} /></label>
            <label className="span-2">Local<input name="local" maxLength={180} defaultValue={schedule.local} /></label>
            <label className="span-2">Ajustar repertório<textarea name="repertorio" rows={5} maxLength={8000} value={repertoireValue} onChange={(event) => setRepertoireValue(event.target.value)} placeholder={"Uma música ou conteúdo por linha"} /></label>
            <label className="span-2">Observações<textarea name="observacoes" rows={4} maxLength={1200} defaultValue={schedule.observacoes} /></label>
          </div>
          <details className="secretary-edit-repertoire-preview"><summary>Conferir repertório</summary>
            <div>
              <strong>Repertório atual</strong>
              <small>A prévia muda enquanto você ajusta os itens abaixo.</small>
            </div>
            <ScheduleRepertoire schedule={{ ...schedule, repertorio: repertoirePreview }} />
            {!repertoirePreview.length && <p>Nenhum item no repertório.</p>}
          </details>
          {error && <p className="secretary-message error" role="alert">{error}</p>}
          <footer className="secretary-edit-schedule-footer">
            <button type="button" className="secondary" onClick={onClose}>Cancelar</button>
            <button type="submit" name="intent" value="save" disabled={busy}>{busy ? "Salvando…" : "Salvar alterações"}</button>
            {schedule.status === "RASCUNHO" && <button type="submit" name="intent" value="publish" disabled={busy}>Salvar e publicar</button>}
          </footer>
        </form>
      </section>
    </div>
  );
}

function LinkBuilder({ links, setLinks, libraryItems, selectedItemIds, onToggleItem, onUseSaved, onRemoveSaved, onRenameItem, onRemoveItem, onSaveCurrent, busy }: {
  links: SecretaryLink[];
  setLinks: React.Dispatch<React.SetStateAction<SecretaryLink[]>>;
  libraryItems: SecretaryLibraryItem[];
  selectedItemIds: number[];
  onToggleItem: (item: SecretaryLibraryItem) => void;
  onUseSaved: (link: ReusableSecretaryLink) => void;
  onRemoveSaved: (link: ReusableSecretaryLink) => void;
  onRenameItem: (item: SecretaryLibraryItem, titulo: string) => void;
  onRemoveItem: (item: SecretaryLibraryItem) => void;
  onSaveCurrent: (titulo: string) => void;
  busy: string;
}) {
  const [search, setSearch] = useState("");
  const [openItemId, setOpenItemId] = useState<number | null>(null);
  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [itemTitle, setItemTitle] = useState("");
  const filteredItems = useMemo(() => {
    const term = search.trim().toLowerCase();
    return term ? libraryItems.filter((item) => item.titulo.toLowerCase().includes(term) || item.links.some((link) => link.url.toLowerCase().includes(term))) : libraryItems;
  }, [libraryItems, search]);
  const selectedItems = useMemo(
    () => libraryItems.filter((item) => selectedItemIds.includes(item.id)),
    [libraryItems, selectedItemIds],
  );

  function updateLink(id: string, changes: Partial<Pick<SecretaryLink, "tipo" | "titulo" | "url">>) {
    setLinks((current) => current.map((link) => link.id === id ? { ...link, ...changes } : link));
  }

  return (
    <div className="secretary-link-builder">
      <section className="ministry-library" aria-label="Biblioteca do ministério">
        <header><div><strong>Biblioteca do ministério</strong><small>Cada item reúne todos os links da mesma música ou material.</small></div><span>{libraryItems.length}</span></header>
        {libraryItems.length > 0 && <div className="ministry-library-search"><span aria-hidden="true">⌕</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar música ou material…" aria-label="Buscar na biblioteca do ministério" /></div>}
        <div className="ministry-library-list">
          {filteredItems.map((item) => {
            const selected = selectedItemIds.includes(item.id);
            return (
            <div className={`ministry-library-entry${selected ? " is-selected" : ""}`} key={item.id}>
              <div className={`ministry-library-row${openItemId === item.id ? " is-open" : ""}${selected ? " is-selected" : ""}`}>
                {renamingId === item.id ? <input className="ministry-library-rename" autoFocus defaultValue={item.titulo} maxLength={120} aria-label="Novo nome do item" onBlur={(event) => { onRenameItem(item, event.target.value); setRenamingId(null); }} onKeyDown={(event) => { if (event.key === "Enter") { onRenameItem(item, event.currentTarget.value); setRenamingId(null); } if (event.key === "Escape") setRenamingId(null); }} /> : <button type="button" className="ministry-library-name" onClick={() => setOpenItemId((current) => current === item.id ? null : item.id)} aria-expanded={openItemId === item.id}>{item.titulo}</button>}
                <div className="ministry-library-actions">
                  <div className="ministry-library-icons">
                    {item.links.map((link) => <button key={link.id} type="button" className={`platform-icon ${LINK_ICONS[link.tipo]?.classe || "lk"}`} title={`Usar ${linkTypeLabel(link.tipo)}`} onClick={() => onUseSaved(link)}><PlatformIcon tipo={link.tipo} /><span className="sr-only">{linkTypeLabel(link.tipo)}</span></button>)}
                    <button type="button" className="platform-icon add" title="Adicionar outro link a este item" onClick={() => { setItemTitle(item.titulo); setLinks((current) => [...current, { id: crypto.randomUUID(), tipo: "YOUTUBE", titulo: item.titulo, url: "" }]); }}><LibraryActionIcon name="add" /></button>
                  </div>
                  <button type="button" className={`ministry-library-select${selected ? " selected" : ""}`} aria-pressed={selected} title={selected ? "Remover do repertório" : "Adicionar ao repertório"} onClick={() => onToggleItem(item)}><LibraryActionIcon name="check" /><span>{selected ? "Selecionada" : "Selecionar"}</span></button>
                  <button type="button" className="ministry-library-rename-action" title="Renomear item" aria-label={`Renomear ${item.titulo}`} onClick={() => setRenamingId(item.id)}><LibraryActionIcon name="edit" /></button>
                  <button type="button" className="ministry-library-delete" title="Excluir item" aria-label={`Excluir ${item.titulo}`} disabled={busy === `removing-library-item-${item.id}`} onClick={() => onRemoveItem(item)}><LibraryActionIcon name="remove" /></button>
                </div>
              </div>
              {openItemId === item.id && <div className="ministry-library-detail">{item.links.map((link) => <div key={link.id}><span className={`platform-icon ${LINK_ICONS[link.tipo]?.classe || "lk"} static`}><PlatformIcon tipo={link.tipo} /></span><small>{link.url}</small><button type="button" onClick={() => onUseSaved(link)}>Usar</button><button type="button" className="danger" disabled={busy === `removing-reusable-link-${link.id}`} onClick={() => onRemoveSaved(link)}>Remover</button></div>)}{!item.links.length && <p>Este item ainda não tem links salvos.</p>}<div className="ministry-library-item-management"><button type="button" onClick={() => setRenamingId(item.id)}>Renomear item</button><button type="button" className="danger" disabled={busy === `removing-library-item-${item.id}`} onClick={() => onRemoveItem(item)}>Excluir item</button></div></div>}
            </div>
          );})}
          {!libraryItems.length && <p className="ministry-library-empty">Nenhum item salvo neste ministério.</p>}
          {Boolean(libraryItems.length) && !filteredItems.length && <p className="ministry-library-empty">Nenhum item encontrado para “{search}”.</p>}
        </div>
      </section>
      {selectedItemIds.length > 0 && (
        <section className="secretary-selected-repertoire" aria-live="polite">
          <header>
            <strong>{selectedItemIds.length} música(s) selecionada(s)</strong>
            <span>Links incluídos na escala</span>
          </header>
          <ul aria-label="Músicas selecionadas para a escala">
            {selectedItems.map((item) => (
              <li key={item.id}>
                <div>
                  <strong>{item.titulo}</strong>
                  <span className="secretary-selected-repertoire-links" aria-label={`Links de ${item.titulo}`}>
                    {item.links.map((link) => (
                      <span key={link.id} className={`platform-icon ${LINK_ICONS[link.tipo]?.classe || "lk"} static`} title={linkTypeLabel(link.tipo)}>
                        <PlatformIcon tipo={link.tipo} />
                        <span className="sr-only">{linkTypeLabel(link.tipo)}</span>
                      </span>
                    ))}
                    {!item.links.length && <small>Sem link</small>}
                  </span>
                </div>
                <button type="button" onClick={() => onToggleItem(item)} aria-label={`Remover ${item.titulo} da seleção`} title="Remover da seleção">
                  <LibraryActionIcon name="remove" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {links.map((item) => (
        <div className="secretary-link-draft" key={item.id}>
          <div className="secretary-link-draft-fields">
            <label>Plataforma
              <select value={item.tipo} onChange={(event) => updateLink(item.id, { tipo: event.target.value as SecretaryLink["tipo"] })}>
                <option value="YOUTUBE">YouTube</option>
                <option value="SPOTIFY">Spotify</option>
                <option value="CIFRA_CLUB">Cifra Club</option>
                <option value="GOOGLE_DRIVE">Google Drive</option>
                <option value="PERSONALIZADO">Personalizado</option>
              </select>
            </label>
            <label>Título do recurso
              <input value={item.titulo} onChange={(event) => updateLink(item.id, { titulo: event.target.value })} placeholder="Ex.: Letra e cifra" maxLength={100} />
            </label>
            <label>Endereço do link
              <input value={item.url} onChange={(event) => updateLink(item.id, { url: event.target.value })} placeholder="https://…" type="url" />
            </label>
          </div>
          <div className="secretary-link-draft-actions">
            <button type="button" aria-label={`Adicionar outro link para ${item.titulo || "este recurso"}`}
              onClick={() => setLinks((current) => [...current, { id: crypto.randomUUID(), tipo: "YOUTUBE", titulo: item.titulo, url: "" }])}>
              <LibraryActionIcon name="add" /> Adicionar link
            </button>
            <button type="button" aria-label={`Remover link de ${item.titulo || "recurso sem título"}`}
              onClick={() => setLinks((current) => current.filter((link) => link.id !== item.id))}>
              <LibraryActionIcon name="remove" /> Remover
            </button>
          </div>
        </div>
      ))}
      <div className="secretary-link-actions"><button type="button" onClick={() => setLinks((current) => [...current, { id: crypto.randomUUID(), tipo: "YOUTUBE", titulo: "", url: "" }])}>+ Nova música ou recurso</button><div className="secretary-library-save"><input value={itemTitle} onChange={(event) => setItemTitle(event.target.value)} placeholder="Nome do item na biblioteca (ex.: Mil Graus)" maxLength={120} aria-label="Nome do item na biblioteca" /><button type="button" disabled={busy === "saving-reusable-links" || !links.some((item) => item.titulo.trim() && item.url.trim())} onClick={() => { onSaveCurrent(itemTitle); setItemTitle(""); }}>{busy === "saving-reusable-links" ? "Salvando…" : "Salvar na biblioteca"}</button></div></div>
    </div>
  );
}

function linkTypeLabel(type: SecretaryLink["tipo"]) {
  return ({
    YOUTUBE: "YouTube",
    SPOTIFY: "Spotify",
    CIFRA_CLUB: "Cifra Club",
    GOOGLE_DRIVE: "Google Drive",
    PERSONALIZADO: "Personalizado",
  } as const)[type];
}

function MinistryAccessHistory({ schedules }: { schedules: Schedule[] }) {
  const manageableSchedules = useMemo(
    () => schedules.filter((schedule) => Boolean(schedule.can_manage)),
    [schedules],
  );
  const [entries, setEntries] = useState<Array<TemporaryAccessSummary & {
    scheduleId: number;
    scheduleTitle: string;
  }>>([]);
  const [loading, setLoading] = useState(true);
  const [workingEntryId, setWorkingEntryId] = useState<number | null>(null);
  const [retentionDays, setRetentionDays] = useState(30);
  const [savingRetention, setSavingRetention] = useState(false);
  const [retentionFeedback, setRetentionFeedback] = useState("");
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const results = await Promise.all(
        manageableSchedules.map(async (schedule) => {
          const response = await fetch(`/api/pilot/escalas/${schedule.id}/acessos`, {
            cache: "no-store",
          });
          const payload = await readJson<{ acessos?: TemporaryAccessSummary[]; retencaoDias?: number; error?: string }>(response);
          if (!response.ok) throw new Error(payload.error || "Não foi possível carregar o histórico.");
          return {
            retentionDays: payload.retencaoDias || 30,
            entries: (payload.acessos || []).map((entry) => ({
              ...entry,
              scheduleId: schedule.id,
              scheduleTitle: schedule.titulo,
            })),
          };
        }),
      );
      setRetentionDays(results[0]?.retentionDays || 30);
      setEntries(results.flatMap((result) => result.entries).sort((left, right) => right.id - left.id));
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setLoading(false);
    }
  }, [manageableSchedules]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function saveRetention(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const schedule = manageableSchedules[0];
    if (!schedule) return;
    setSavingRetention(true);
    setRetentionFeedback("");
    setError("");
    try {
      const response = await fetch(`/api/pilot/escalas/${schedule.id}/acessos`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ retencaoDias: retentionDays }),
      });
      const payload = await readJson<{ retencaoDias?: number; excluidos?: number; error?: string }>(response);
      if (!response.ok) throw new Error(payload.error || "Não foi possível salvar o prazo de retenção.");
      setRetentionDays(payload.retencaoDias || retentionDays);
      setRetentionFeedback(
        payload.excluidos
          ? `${payload.excluidos} registro(s) antigo(s) foram excluídos.`
          : "Prazo salvo. A limpeza será aplicada automaticamente.",
      );
      await load();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSavingRetention(false);
    }
  }

  async function cancel(entry: (typeof entries)[number]) {
    if (!window.confirm(`Cancelar o acesso de ${entry.beneficiarioNome}?`)) return;
    setWorkingEntryId(entry.id);
    setError("");
    const previous = entries;
    setEntries((current) => current.map((item) => item.id === entry.id ? { ...item, status: "CANCELADO" } : item));
    try {
      const response = await fetch(
        `/api/pilot/escalas/${entry.scheduleId}/acessos/${entry.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ acao: "CANCELAR" }),
        },
      );
      const payload = await readJson<{ error?: string }>(response);
      if (!response.ok) throw new Error(payload.error || "Não foi possível cancelar o acesso.");
    } catch (cause) {
      setEntries(previous);
      setError((cause as Error).message);
    } finally {
      setWorkingEntryId(null);
    }
  }

  async function removeHistory(entry: (typeof entries)[number]) {
    const active = ["PENDENTE", "AGUARDANDO_HORARIO", "ATIVO"].includes(entry.status);
    const warning = active
      ? "Este acesso ainda está ativo e será revogado imediatamente."
      : "O registro deixará de aparecer no histórico do ministério.";
    if (!window.confirm(`Excluir o histórico de ${entry.beneficiarioNome}?\n\n${warning}`)) return;
    setWorkingEntryId(entry.id);
    setError("");
    const previous = entries;
    setEntries((current) => current.filter((item) => item.id !== entry.id));
    try {
      const response = await fetch(
        `/api/pilot/escalas/${entry.scheduleId}/acessos/${entry.id}`,
        { method: "DELETE" },
      );
      const payload = await readJson<{ error?: string }>(response);
      if (!response.ok) throw new Error(payload.error || "Não foi possível excluir o histórico.");
    } catch (cause) {
      setEntries(previous);
      setError((cause as Error).message);
    } finally {
      setWorkingEntryId(null);
    }
  }

  return (
    <section className="secretary-card secretary-access-history-page">
      <header>
        <div><p className="pilot-kicker">HISTÓRICO DO MINISTÉRIO</p><h2>Acessos temporários</h2><p>Registros em texto, separados do fluxo de compartilhamento.</p></div>
        <div className="secretary-history-controls">
          <form className="secretary-history-retention" onSubmit={saveRetention}>
            <label>Excluir registros encerrados após<input type="number" min="1" max="30" step="1" value={retentionDays} onChange={(event) => setRetentionDays(Math.min(30, Math.max(1, Number(event.target.value) || 1)))} aria-label="Dias para exclusão automática do histórico" /><span>dias</span></label>
            <button disabled={savingRetention || !manageableSchedules.length}>{savingRetention ? "Salvando…" : "Salvar prazo"}</button>
          </form>
          <button type="button" onClick={() => void load()} disabled={loading}>{loading ? "Atualizando…" : "Atualizar histórico"}</button>
        </div>
      </header>
      <p className="secretary-history-retention-note">O prazo pode ser de 1 a 30 dias. Acessos ativos nunca entram na exclusão automática.</p>
      {retentionFeedback && <p className="secretary-share-status" role="status">{retentionFeedback}</p>}
      {error && <p className="secretary-share-error" role="alert">{error}</p>}
      <div className="secretary-access-history-text">
        {entries.map((entry) => (
          <article key={entry.id}>
            <span className="secretary-whatsapp-avatar">{entry.beneficiarioFoto ? <SafeImage src={entry.beneficiarioFoto} alt="" loading="lazy" /> : initials(entry.beneficiarioNome)}</span>
            <p><strong>{entry.beneficiarioNome}</strong> recebeu acesso a <b>{entry.recursoLabel}</b> na escala “{entry.scheduleTitle}”, de {formatDate(entry.iniciaEm)} até {formatDate(entry.terminaEm)}.</p>
            <small data-status={entry.status.toLowerCase()}>{entry.status.replaceAll("_", " ")}</small>
            <div className="secretary-access-history-actions">
              {["PENDENTE", "AGUARDANDO_HORARIO", "ATIVO"].includes(entry.status) && <button type="button" disabled={workingEntryId === entry.id} onClick={() => void cancel(entry)}>Cancelar acesso</button>}
              <button type="button" className="danger" disabled={workingEntryId === entry.id} onClick={() => void removeHistory(entry)}>{workingEntryId === entry.id ? "Processando…" : "Excluir histórico"}</button>
            </div>
          </article>
        ))}
        {!loading && !entries.length && <p>Nenhum acesso temporário foi criado para este ministério.</p>}
      </div>
    </section>
  );
}

function ShareDialogV2({
  schedule,
  onClose,
}: {
  schedule: Schedule;
  onClose: () => void;
}) {
  const parkingMinistry =
    schedule.ministerio_categoria === "ESTACIONAMENTO" ||
    schedule.ministerio_nome.toLocaleLowerCase("pt-BR").includes("estacionamento");
  const [multiPersonMode, setMultiPersonMode] = useState(false);
  const [selectedDesignationIds, setSelectedDesignationIds] = useState<number[]>(
    schedule.designacoes[0]?.id ? [schedule.designacoes[0].id] : [],
  );
  const [resource, setResource] = useState<"ESCALA_LEITURA" | "ESTACIONAMENTO">(
    parkingMinistry ? "ESTACIONAMENTO" : "ESCALA_LEITURA",
  );
  const [startsAt, setStartsAt] = useState(() => toLocalDateTimeInput(schedule.inicia_em));
  const [endsAt, setEndsAt] = useState(() => toLocalDateTimeInput(schedule.termina_em));
  const [created, setCreated] = useState<Array<{
    id: number;
    token: string;
    status: string;
    recursoLabel: string;
    beneficiarioNome: string;
    iniciaEm: string;
    terminaEm: string;
  }>>([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copyStatus, setCopyStatus] = useState("Copiar mensagem");
  const [shareStatus, setShareStatus] = useState("");
  const selectedAssignments = schedule.designacoes.filter((assignment) =>
    selectedDesignationIds.includes(assignment.id),
  );
  const directRecipient = selectedAssignments.length === 1 ? selectedAssignments[0] : null;
  const generatedAccesses =
    typeof window === "undefined"
      ? []
      : created.map((access) => ({
          ...access,
          url: `${window.location.origin}/acesso/${access.token}`,
        }));
  const safeMessage = message.trim().slice(0, 6000);
  const accessWindowError = temporaryAccessWindowError(startsAt, endsAt);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  async function createAccess() {
    if (!selectedDesignationIds.length || !selectedAssignments.length || !startsAt || !endsAt) {
      setError("Selecione uma ou mais pessoas, o recurso e o período.");
      return;
    }
    if (accessWindowError) {
      setError(accessWindowError);
      return;
    }
    setLoading(true);
    setError("");
    setCreated([]);
    try {
      const response = await fetch(`/api/pilot/escalas/${schedule.id}/acessos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          designacaoIds: selectedDesignationIds,
          recurso: resource,
          iniciaEm: new Date(startsAt).toISOString(),
          terminaEm: new Date(endsAt).toISOString(),
        }),
      });
      const result = (await response.json()) as {
        acessos?: Array<{
          id: number;
          token: string;
          status: string;
          recursoLabel: string;
          beneficiarioNome: string;
          iniciaEm: string;
          terminaEm: string;
        }>;
        error?: string;
      };
      if (!response.ok || !result.acessos?.length) {
        throw new Error(result.error || "Não foi possível criar os acessos temporários.");
      }
      const next = result.acessos;
      setCreated(next);
      setMessage(
        buildTemporaryAccessGroupMessage({
          schedule,
          accesses: next.map((item) => ({
            personName: item.beneficiarioNome,
            resourceLabel: item.recursoLabel,
            startsAt: item.iniciaEm,
            endsAt: item.terminaEm,
            url: `${window.location.origin}/acesso/${item.token}`,
          })),
        }),
      );
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function copyGeneratedMessage() {
    if (!safeMessage) return;
    try {
      await navigator.clipboard.writeText(safeMessage);
      setCopyStatus(created.length > 1 ? "Mensagem e links copiados" : "Mensagem copiada");
    } catch {
      setCopyStatus("Selecione e copie a mensagem");
    }
    window.setTimeout(() => setCopyStatus("Copiar mensagem"), 2_000);
  }

  async function shareGeneratedMessage(recipientName?: string) {
    if (!safeMessage) return;
    setShareStatus("");
    try {
      if (shareToWhatsAppApp(safeMessage)) {
        setShareStatus(
          recipientName
            ? `WhatsApp aberto para enviar a ${recipientName}.`
            : "WhatsApp aberto. Escolha a conversa ou o grupo.",
        );
        return;
      }
      if (navigator.share) {
        await navigator.share({
          title: `Acesso temporário — ${schedule.titulo}`,
          text: safeMessage,
        });
        setShareStatus(
          recipientName
            ? `Mensagem preparada para enviar a ${recipientName}.`
            : "Escolha o WhatsApp e depois a conversa ou grupo.",
        );
        return;
      }
      await navigator.clipboard.writeText(safeMessage);
      setShareStatus("Mensagem copiada. Abra o WhatsApp e cole na conversa desejada.");
    } catch (cause) {
      if ((cause as Error).name === "AbortError") return;
      setShareStatus("Não foi possível abrir o compartilhamento. Use Copiar mensagem.");
    }
  }

  function resetGeneratedAccess() {
    setCreated([]);
    setMessage("");
    setShareStatus("");
    setError("");
  }

  return (
    <div className="secretary-dialog-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="secretary-share-dialog secretary-share-dialog-v2" role="dialog" aria-modal="true" aria-labelledby="share-v2-title" onMouseDown={(event) => event.stopPropagation()}>
        <header>
          <div><p className="pilot-kicker">COMPARTILHAMENTO TEMPORÁRIO</p><h2 id="share-v2-title">{schedule.titulo}</h2></div>
          <button type="button" aria-label="Fechar" onClick={onClose}>×</button>
        </header>
        <p>Autorize uma pessoa escalada, em uma única comunidade, para um único recurso e período.</p>

        <fieldset className="secretary-share-section">
          <legend>1. Pessoa autorizada</legend>
          <label className="secretary-share-multiple-toggle">
            <input
              type="checkbox"
              checked={multiPersonMode}
              onChange={(event) => {
                const enabled = event.target.checked;
                setMultiPersonMode(enabled);
                setSelectedDesignationIds((current) =>
                  enabled ? current : current.slice(0, 1),
                );
                setCreated([]);
              }}
            />
            <span>
              <strong>Selecionar várias pessoas para enviar em um grupo</strong>
              <small>Cada pessoa recebe um link individual e só consegue abrir o próprio acesso.</small>
            </span>
          </label>
          {multiPersonMode && schedule.designacoes.length > 1 && (
            <button
              type="button"
              className="secretary-share-select-all"
              onClick={() => {
                setSelectedDesignationIds((current) =>
                  current.length === schedule.designacoes.length
                    ? []
                    : schedule.designacoes.map((assignment) => assignment.id),
                );
                setCreated([]);
              }}
            >
              {selectedDesignationIds.length === schedule.designacoes.length
                ? "Limpar seleção"
                : "Selecionar todas as pessoas"}
            </button>
          )}
          <div className="secretary-share-person-grid">
            {schedule.designacoes.map((assignment) => {
              const selected = selectedDesignationIds.includes(assignment.id);
              return (
              <button
                type="button"
                key={assignment.id}
                className={selected ? "active" : ""}
                onClick={() => {
                  setSelectedDesignationIds((current) => {
                    if (!multiPersonMode) return [assignment.id];
                    return current.includes(assignment.id)
                      ? current.filter((id) => id !== assignment.id)
                      : [...current, assignment.id];
                  });
                  setCreated([]);
                }}
                aria-pressed={selected}
              >
                <span className="secretary-whatsapp-avatar">
                  {assignment.foto_perfil
                    ? <SafeImage src={assignment.foto_perfil} alt="" loading="lazy" />
                    : initials(assignment.nome)}
                </span>
                <div>
                  <VerifiedOwnerName name={assignment.nome} verified={Boolean(assignment.owner_verified)} officialTitle={assignment.titulo_oficial} />
                  <small>{assignment.funcao}</small>
                </div>
                <i aria-hidden="true">{selected ? "✓" : ""}</i>
              </button>
              );
            })}
          </div>
          {!schedule.designacoes.length && <p>Nenhuma pessoa está designada nesta escala.</p>}
        </fieldset>

        <fieldset className="secretary-share-section">
          <legend>2. Aba ou recurso permitido</legend>
          <div className="secretary-share-resource-grid">
            <button type="button" className={resource === "ESCALA_LEITURA" ? "active" : ""} onClick={() => { setResource("ESCALA_LEITURA"); resetGeneratedAccess(); }} aria-pressed={resource === "ESCALA_LEITURA"}>
              <strong>Escala em leitura</strong><small>Somente os dados operacionais desta escala.</small>
            </button>
            {parkingMinistry && (
              <button type="button" className={resource === "ESTACIONAMENTO" ? "active" : ""} onClick={() => { setResource("ESTACIONAMENTO"); resetGeneratedAccess(); }} aria-pressed={resource === "ESTACIONAMENTO"}>
                <strong>Estacionamento</strong><small>Apenas a aba operacional protegida.</small>
              </button>
            )}
          </div>
        </fieldset>

        <fieldset className="secretary-share-window">
          <legend>3. Horário autorizado</legend>
          <label>Início<input type="datetime-local" value={startsAt} step={60} onChange={(event) => { setStartsAt(event.target.value); resetGeneratedAccess(); }} /></label>
          <label>Término<input type="datetime-local" value={endsAt} step={60} onChange={(event) => { setEndsAt(event.target.value); resetGeneratedAccess(); }} /></label>
          <button type="button" disabled={loading || !selectedDesignationIds.length || !startsAt || !endsAt || Boolean(accessWindowError)} onClick={() => void createAccess()}>{loading ? "Validando…" : selectedDesignationIds.length > 1 ? `Gerar ${selectedDesignationIds.length} acessos pessoais` : "Gerar acesso pessoal"}</button>
          <small>Escolha livremente o início e o término. Por segurança, cada liberação pode durar no máximo 31 dias.</small>
          {accessWindowError && <small className="secretary-share-window-error" role="alert">{accessWindowError}</small>}
        </fieldset>

        {error && <p className="secretary-share-error" role="alert">{error}</p>}

        {created.length > 0 && (
          <section className="secretary-generated-access" aria-live="polite">
            <header>
              <div>
                <small>{created.length > 1 ? "ACESSOS PESSOAIS CRIADOS" : created[0].status.replaceAll("_", " ")}</small>
                <strong>{created.length > 1 ? `${created.length} pessoas autorizadas` : `Acesso criado para ${created[0].beneficiarioNome}`}</strong>
              </div>
              <span>{created[0].recursoLabel}</span>
            </header>
            <div className="secretary-generated-links">
              {generatedAccesses.map((access) => (
                <article key={access.id}>
                  <div><strong>{access.beneficiarioNome}</strong><small>Link individual — exige a conta correta</small></div>
                  <input readOnly value={access.url} aria-label={`Link de ${access.beneficiarioNome}`} onFocus={(event) => event.currentTarget.select()} />
                  <button type="button" onClick={() => void navigator.clipboard.writeText(access.url)}>Copiar</button>
                </article>
              ))}
            </div>
            <label className="secretary-share-message">Mensagem para envio<textarea value={message} onChange={(event) => setMessage(event.target.value.slice(0, 6000))} rows={Math.min(12, 7 + created.length)} maxLength={6000} /></label>
            <div className="secretary-share-actions">
              <button type="button" onClick={() => void copyGeneratedMessage()}>{copyStatus}</button>
              <button type="button" onClick={() => void shareGeneratedMessage()}>Escolher conversa ou grupo</button>
              {directRecipient?.telefone && <button type="button" onClick={() => void shareGeneratedMessage(directRecipient.nome)}>Enviar para contato</button>}
              <a href={`https://t.me/share/url?url=${encodeURIComponent(generatedAccesses[0]?.url || "")}&text=${encodeURIComponent(safeMessage)}`} target="_blank" rel="noreferrer">Telegram</a>
              <a href={`mailto:?subject=${encodeURIComponent(`Acesso temporário — ${schedule.titulo}`)}&body=${encodeURIComponent(safeMessage)}`}>E-mail</a>
              <FileSaveActions source={`/api/pilot/escalas/${schedule.id}/pdf?download=1`} name={`escala-${schedule.titulo}.pdf`} />
              <button type="button" onClick={() => downloadScheduleImage(schedule)}>Baixar imagem</button>
            </div>
            {shareStatus && <p className="secretary-share-status" role="status">{shareStatus}</p>}
          </section>
        )}

      </section>
    </div>
  );
}

function buildTemporaryAccessGroupMessage({
  schedule,
  accesses,
}: {
  schedule: Schedule;
  accesses: Array<{
    personName: string;
    resourceLabel: string;
    startsAt: string;
    endsAt: string;
    url: string;
  }>;
}) {
  const first = accesses[0];
  if (!first) return "";
  if (accesses.length === 1) {
    return [
      `Olá, ${first.personName}.`,
      "",
      `Escala: ${schedule.titulo}`,
      `Ministério: ${schedule.ministerio_nome}`,
      `Acesso permitido: ${first.resourceLabel}`,
      `Início: ${formatDate(first.startsAt)}`,
      `Término: ${formatDate(first.endsAt)}`,
      "Entre com a conta vinculada à escala:",
      first.url,
    ].join("\n");
  }
  return [
    "Olá, equipe.",
    "",
    `Escala: ${schedule.titulo}`,
    `Ministério: ${schedule.ministerio_nome}`,
    `Acesso permitido: ${first.resourceLabel}`,
    `Início: ${formatDate(first.startsAt)}`,
    `Término: ${formatDate(first.endsAt)}`,
    "",
    "Cada pessoa deve abrir somente o link ao lado do próprio nome:",
    ...accesses.flatMap((access, index) => [
      "",
      `${index + 1}. ${access.personName}`,
      access.url,
    ]),
  ].join("\n");
}

function temporaryAccessWindowError(startsAt: string, endsAt: string) {
  if (!startsAt || !endsAt) return "";
  const start = Date.parse(startsAt);
  const end = Date.parse(endsAt);
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return "Informe datas e horários válidos.";
  }
  if (end <= start) return "O término precisa ser posterior ao início.";
  if (end <= Date.now()) return "O término da liberação precisa estar no futuro.";
  if (end - start > 31 * 24 * 60 * 60 * 1000) {
    return "A liberação pode durar no máximo 31 dias.";
  }
  return "";
}

function downloadScheduleImage(schedule: Schedule) {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 1200;
  const context = canvas.getContext("2d");
  if (!context) return;
  const gradient = context.createLinearGradient(0, 0, 1200, 1200);
  gradient.addColorStop(0, "#111827");
  gradient.addColorStop(1, "#312e81");
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#38d9d1";
  context.font = "700 28px sans-serif";
  context.fillText("VÍNKULO · SECRETARIA MINISTERIAL", 72, 90);
  context.fillStyle = "#ffffff";
  context.font = "700 60px sans-serif";
  drawWrappedText(context, schedule.titulo, 72, 190, 1040, 72);
  context.fillStyle = "#cbd5e1";
  context.font = "32px sans-serif";
  context.fillText(`${formatDate(schedule.inicia_em)} · ${schedule.local || "Local não informado"}`, 72, 360);
  context.fillStyle = "#ffffff";
  context.font = "700 30px sans-serif";
  context.fillText("EQUIPE", 72, 460);
  context.font = "27px sans-serif";
  drawWrappedText(context, schedule.designacoes.map((item) => `${item.nome} — ${item.funcao}`).join("  •  ") || "Equipe a definir", 72, 510, 1040, 42);
  context.font = "700 30px sans-serif";
  context.fillText("REPERTÓRIO", 72, 750);
  context.font = "27px sans-serif";
  drawWrappedText(context, schedule.repertorio.join("  •  ") || "Nenhum item informado", 72, 800, 1040, 42);
  context.fillStyle = "#38d9d1";
  context.font = "700 24px sans-serif";
  context.fillText("V4.7.3 · Escala gerada pela plataforma", 72, 1120);
  const link = document.createElement("a");
  link.download = `escala-${schedule.id}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

function drawWrappedText(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
) {
  let line = "";
  for (const word of text.split(" ")) {
    const test = line ? `${line} ${word}` : word;
    if (context.measureText(test).width > maxWidth && line) {
      context.fillText(line, x, y);
      y += lineHeight;
      line = word;
    } else {
      line = test;
    }
  }
  if (line) context.fillText(line, x, y);
}

function formBody(form: HTMLFormElement) {
  return Object.fromEntries(new FormData(form).entries());
}

async function readJson<T>(response: Response) {
  const raw = await response.text();
  if (!raw.trim()) return {} as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return {} as T;
  }
}

/**
 * Fio do Ministério: a linha de checkpoints de uma escala, da criação até o dia
 * do culto. Mistura o que o sistema já sabe sozinho (publicação agendada,
 * confirmações da equipe) com as etapas que o ministério definiu.
 */
type FioNode = {
  id: string;
  titulo: string;
  estado: "feito" | "pronto" | "aguardando" | "pendente";
  detalhe?: React.ReactNode;
  step?: FioStep;
};

function fioNodes(schedule: Schedule, agora: number): FioNode[] {
  const confirmados = schedule.designacoes.filter((item) => item.status === "CONFIRMADA").length;
  const total = schedule.designacoes.length;
  const publicada = ["PUBLICADA", "AGUARDANDO_CHECKLIST", "ENCERRADA"].includes(schedule.status);
  const passou = agora > 0 && Date.parse(schedule.termina_em) < agora;
  const nodes: FioNode[] = [
    { id: "criada", titulo: "Escala criada", estado: "feito", detalhe: formatDate(schedule.criado_em) },
  ];
  if (schedule.status === "AGENDADA" && schedule.publicar_em) {
    nodes.push({
      id: "publicacao",
      titulo: "Publicação para a equipe",
      estado: "aguardando",
      detalhe: <SchedulePublicationCountdown opensAt={schedule.publicar_em} />,
    });
  } else {
    nodes.push({
      id: "publicacao",
      titulo: "Publicação para a equipe",
      estado: publicada ? "feito" : "pendente",
      detalhe: publicada ? "Escala publicada" : "Ainda é rascunho",
    });
  }
  for (const step of schedule.fio_etapas) {
    nodes.push({
      id: step.id,
      titulo: step.titulo,
      estado: step.feito ? "feito" : "pendente",
      step,
    });
  }
  if (total > 0) {
    nodes.push({
      id: "equipe",
      titulo: "Equipe confirmada",
      estado: confirmados === total ? "feito" : "pendente",
      detalhe: `${confirmados}/${total} confirmaram presença`,
    });
  }
  const tudoPronto =
    schedule.fio_etapas.every((step) => step.feito) && (!total || confirmados === total);
  nodes.push({
    id: "dia",
    titulo: "Dia do culto",
    estado: passou ? "feito" : tudoPronto && publicada ? "pronto" : "pendente",
    detalhe: formatDate(schedule.inicia_em),
  });
  return nodes;
}

function fioVerdict(schedule: Schedule, agora: number) {
  const confirmados = schedule.designacoes.filter((item) => item.status === "CONFIRMADA").length;
  const total = schedule.designacoes.length;
  const pendentesEtapas = schedule.fio_etapas.filter((step) => !step.feito).length;
  const equipePendente = total > 0 && confirmados < total ? 1 : 0;
  const pendencias = pendentesEtapas + equipePendente;
  if (schedule.status === "RASCUNHO") return { tom: "muted", label: "Rascunho" };
  if (schedule.status === "CANCELADA") return { tom: "muted", label: "Cancelada" };
  if (schedule.status === "AGENDADA") return { tom: "info", label: "Aguardando liberação" };
  const passou = agora > 0 && Date.parse(schedule.termina_em) < agora;
  if (!pendencias) {
    return passou
      ? { tom: "muted", label: "Concluída sem pendências" }
      : { tom: "ok", label: "Tudo pronto" };
  }
  if (passou) return { tom: "bad", label: "Encerrada com pendências" };
  return {
    tom: "warn",
    label: pendencias === 1 ? "Falta 1 item" : `Faltam ${pendencias} itens`,
  };
}

function FioVerdict({ schedule, agora }: { schedule: Schedule; agora: number }) {
  const verdict = fioVerdict(schedule, agora);
  return <span className="fio-verdict" data-tom={verdict.tom}>{verdict.label}</span>;
}

function FioThread({
  schedule,
  agora,
  busy,
  editando,
  canToggleSteps,
  actionError,
  onAbrirEdicao,
  onFecharEdicao,
  onAlternarEtapa,
  onSalvarEtapas,
}: {
  schedule: Schedule;
  agora: number;
  busy: string;
  editando: boolean;
  canToggleSteps: boolean;
  actionError: string | null;
  onAbrirEdicao: () => void;
  onFecharEdicao: () => void;
  onAlternarEtapa: (step: FioStep) => void;
  onSalvarEtapas: (titulos: string[]) => void;
}) {
  const nodes = fioNodes(schedule, agora);
  const prontas = schedule.fio_etapas.filter((step) => step.feito).length;
  return (
    <section className="fio-thread-card" aria-label={`Fio da escala ${schedule.titulo}`}>
      <header>
        <div>
          <p className="pilot-kicker">FIO DO MINISTÉRIO</p>
          <strong>
            {schedule.fio_etapas.length
              ? `${prontas}/${schedule.fio_etapas.length} etapas prontas`
              : "Sem etapas definidas nesta escala"}
          </strong>
        </div>
        <FioVerdict schedule={schedule} agora={agora} />
      </header>
      {editando ? (
        <FioStepEditor
          titulosIniciais={schedule.fio_etapas.map((step) => step.titulo)}
          salvando={busy === `fio-etapas-${schedule.id}`}
          onCancelar={onFecharEdicao}
          onSalvar={onSalvarEtapas}
        />
      ) : (
        <>
          {!canToggleSteps && (
            <p className="fio-access-note" role="note">
              Você pode acompanhar o Fio, mas só a liderança ou quem está
              escalado nesta escala pode concluir ou reabrir etapas.
            </p>
          )}
          {actionError && (
            <p className="fio-action-error" role="alert">
              Não foi possível alterar esta etapa: {actionError}
            </p>
          )}
          <ol className="fio-thread">
            {nodes.map((node, index) => (
              <li className="fio-node" data-estado={node.estado} style={{ "--i": index } as CSSProperties} key={node.id}>
                {node.step ? (
                  <button
                    type="button"
                    className="fio-node-toggle"
                    disabled={!canToggleSteps || busy === `fio-${schedule.id}-${node.step.id}`}
                    onClick={() => onAlternarEtapa(node.step as FioStep)}
                    aria-pressed={node.estado === "feito"}
                    aria-label={`${node.estado === "feito" ? "Reabrir" : "Concluir"} etapa: ${node.titulo}`}
                    title={
                      !canToggleSteps
                        ? "Somente a liderança ou quem está escalado pode alterar esta etapa"
                        : node.estado === "feito"
                          ? "Toque para reabrir esta etapa"
                          : "Toque para concluir esta etapa"
                    }
                  >
                    <span className="fio-checkbox" aria-hidden="true">{node.estado === "feito" ? "✓" : ""}</span>
                    <span className="fio-node-title">{node.titulo}</span>
                    <span className="fio-node-action" aria-hidden="true">
                      {busy === `fio-${schedule.id}-${node.step.id}`
                        ? "Salvando…"
                        : node.estado === "feito" ? "Reabrir" : "Concluir"}
                    </span>
                  </button>
                ) : (
                  <p className="fio-node-title">{node.titulo}</p>
                )}
                {node.detalhe && <div className="fio-node-detail">{node.detalhe}</div>}
              </li>
            ))}
          </ol>
          {Boolean(schedule.can_manage) && (
            <button type="button" className="fio-edit-trigger" onClick={onAbrirEdicao}>
              {schedule.fio_etapas.length ? "Ajustar etapas desta escala" : "Definir etapas desta escala"}
            </button>
          )}
        </>
      )}
    </section>
  );
}

type FioTemplateValue = { habilitado: boolean; etapas: string[] };

/**
 * Modelo do Fio guardado no ministério. Ele não é a lista de uma escala: é o
 * ponto de partida que cada escala nova recebe e depois varia por conta
 * própria. As sugestões mudam com a categoria porque o caso que originou o Fio
 * é o louvor ("o som está testado?"), mas recepção e mídia têm a mesma rotina.
 */
const FIO_SUGESTOES: Record<string, string[]> = {
  LOUVOR: [
    "Repertório fechado",
    "Tons e cifras enviados",
    "Ensaio confirmado",
    "Som e retornos testados",
    "Slides prontos",
  ],
  MIDIA: ["Roteiro definido", "Câmeras e transmissão testadas", "Slides prontos"],
  RECEPCAO: ["Escala de portas definida", "Materiais separados", "Equipe orientada"],
};
const FIO_SUGESTAO_PADRAO = ["Equipe avisada", "Materiais separados", "Tudo testado no local"];

function FioTemplateFields({
  categoria,
  value,
  onChange,
}: {
  categoria: string;
  value: FioTemplateValue;
  onChange: (next: FioTemplateValue) => void;
}) {
  const sugestoes = FIO_SUGESTOES[categoria] || FIO_SUGESTAO_PADRAO;
  return (
    <div className="fio-template">
      <label className="fio-template-toggle">
        <input
          type="checkbox"
          checked={value.habilitado}
          onChange={(event) =>
            onChange({
              habilitado: event.target.checked,
              etapas:
                event.target.checked && !value.etapas.length ? sugestoes : value.etapas,
            })
          }
        />
        <span>
          <strong>Ativar o Fio do Ministério</strong>
          <small>
            Cada escala ganha um fio de checkpoints para responder, num olhar, se
            está tudo pronto para o dia.
          </small>
        </span>
      </label>
      {value.habilitado && (
        <>
          <FioStepEditor
            titulosIniciais={value.etapas}
            salvando={false}
            modo="embutido"
            onSalvar={(etapas) => onChange({ ...value, etapas })}
          />
          <small className="fio-template-help">
            Estas etapas são o ponto de partida. Cada escala pode acrescentar ou
            tirar as suas depois, sem mexer neste modelo.
          </small>
        </>
      )}
    </div>
  );
}

/** Editor de etapas — usado tanto na escala quanto no modelo do ministério. */
function FioStepEditor({
  titulosIniciais,
  salvando,
  modo = "escala",
  onCancelar,
  onSalvar,
}: {
  titulosIniciais: string[];
  salvando: boolean;
  /**
   * "escala" tem botões próprios e só grava quando o usuário confirma;
   * "embutido" vive dentro de outro formulário e devolve a lista a cada
   * digitada, porque quem grava é o formulário de fora.
   */
  modo?: "escala" | "embutido";
  onCancelar?: () => void;
  onSalvar: (titulos: string[]) => void;
}) {
  const [titulos, setTitulos] = useState<string[]>(
    titulosIniciais.length ? titulosIniciais : [""],
  );
  function aplicar(proximos: string[]) {
    setTitulos(proximos);
    if (modo === "embutido") onSalvar(limpar(proximos));
  }
  return (
    <div className="fio-editor" data-modo={modo}>
      {titulos.map((titulo, index) => (
        <div className="fio-editor-row" key={index}>
          <span className="fio-editor-bullet" aria-hidden="true" />
          <input
            value={titulo}
            maxLength={120}
            placeholder="Ex.: Som e slides testados"
            aria-label={`Etapa ${index + 1}`}
            onChange={(event) =>
              aplicar(titulos.map((item, position) => (position === index ? event.target.value : item)))
            }
          />
          <button
            type="button"
            className="fio-editor-remove"
            aria-label={`Remover etapa ${index + 1}`}
            onClick={() => aplicar(titulos.filter((_, position) => position !== index))}
          >
            ×
          </button>
        </div>
      ))}
      <div className="fio-editor-actions">
        <button
          type="button"
          className="fio-add"
          disabled={titulos.length >= 12}
          onClick={() => aplicar([...titulos, ""])}
        >
          + Adicionar etapa
        </button>
        <span className="fio-editor-spacer" />
        {modo === "escala" && onCancelar && (
          <button type="button" className="fio-cancel" onClick={onCancelar}>
            Cancelar
          </button>
        )}
        {modo === "escala" && (
          <button
            type="button"
            className="fio-save"
            disabled={salvando}
            onClick={() => onSalvar(limpar(titulos))}
          >
            {salvando ? "Salvando…" : "Salvar etapas"}
          </button>
        )}
      </div>
    </div>
  );
}

/** Tira espaços sobrando e linhas em branco antes de enviar as etapas. */
function limpar(titulos: string[]) {
  return titulos.map((item) => item.trim()).filter(Boolean);
}

function SchedulePublicationCountdown({ opensAt }: { opensAt: string }) {
  const [remaining, setRemaining] = useState(() => Math.max(0, Date.parse(opensAt) - Date.now()));
  useEffect(() => {
    const timer = window.setInterval(() => {
      const next = Math.max(0, Date.parse(opensAt) - Date.now());
      setRemaining(next);
      if (!next) window.location.reload();
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [opensAt]);
  const seconds = Math.ceil(remaining / 1_000);
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  const rest = seconds % 60;
  return <small className="secretary-publication-countdown" aria-live="polite" title={`Liberação programada para ${formatDate(opensAt)}`}>Liberação automática em {days ? `${days}d ` : ""}{hours}h {minutes}min {rest}s</small>;
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

function teamMeetingSummary(team: ScheduleTeam, scheduleLocal: string) {
  const destination = team.funcao || scheduleLocal || "Destino/local não informado";
  const meetingPoint = team.ponto_encontro ? ` · Encontro: ${team.ponto_encontro}` : "";
  const meetingTime = team.horario_encontro ? ` às ${team.horario_encontro}` : "";
  return `Destino/local: ${destination}${meetingPoint}${meetingTime}`;
}

function teamReadiness(assignments: Assignment[]) {
  const missing = assignments.filter((item) => ["INDISPONIVEL", "SUBSTITUICAO_SOLICITADA", "AUSENTE"].includes(item.status)).length;
  if (!assignments.length) return { tone: "muted", label: "Sem integrantes" };
  if (missing) return { tone: "danger", label: missing === 1 ? "Precisa de substituto" : `${missing} substituições` };
  const pending = assignments.filter((item) => item.status === "PENDENTE").length;
  if (pending) return { tone: "warning", label: pending === 1 ? "1 confirmação pendente" : `${pending} confirmações pendentes` };
  return { tone: "success", label: "Equipe confirmada" };
}

/** Quantos responderam, num relance, antes de abrir a lista de pessoas. */
function ScheduleAnswers({ assignments }: { assignments: Assignment[] }) {
  if (!assignments.length) return null;
  const yes = assignments.filter((item) => item.status === "CONFIRMADA").length;
  const out = assignments.filter((item) => item.status !== "CONFIRMADA" && item.status !== "PENDENTE").length;
  const waiting = assignments.length - yes - out;
  return <div className="min-answers">
    <p><b>{yes} de {assignments.length}</b> {yes === 1 ? "confirmou" : "confirmaram"}<small>{[waiting && `${waiting} sem resposta`, out && `${out} fora`].filter(Boolean).join(" · ") || "equipe completa"}</small></p>
    <div aria-hidden="true">{([["yes", yes], ["wait", waiting], ["out", out]] as const).map(([tone, amount]) => amount > 0 && <i key={tone} data-tone={tone} style={{ flex: amount }} />)}</div>
  </div>;
}

function assignmentStatusLabel(status: Assignment["status"]) {
  return {
    PENDENTE: "aguardando resposta",
    CONFIRMADA: "participação confirmada",
    INDISPONIVEL: "não poderá participar",
    SUBSTITUICAO_SOLICITADA: "solicitou substituição",
    AUSENTE: "ausência registrada",
  }[status];
}

function ministrySymbol(category: string) {
  return ({
    LOUVOR: "♫",
    RECEPCAO: "◎",
    CRIANCAS: "☆",
    MIDIA: "◫",
    ACAO_SOCIAL: "♥",
    INTERCESSAO: "◇",
    DIACONIA: "✣",
    ESTACIONAMENTO: "◆",
  } as Record<string, string>)[category] || "✦";
}

function formatNext(value: string) {
  const parts = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).formatToParts(new Date(value));
  const part = (type: string) => (parts.find((item) => item.type === type)?.value || "").replace(".", "");
  return `${part("weekday")}, ${part("day")} ${part("month")} · ${part("hour")}:${part("minute")}`;
}

function toLocalDateTimeInput(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function formatDate(value: string, withTime = true) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "medium",
    ...(withTime ? { timeStyle: "short" as const } : {}),
    timeZone: "America/Sao_Paulo",
  }).format(date);
}

function formatDay(value: string) {
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(value));
}

function formatMonth(value: string) {
  return new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "America/Sao_Paulo" }).format(new Date(value)).replace(".", "").toUpperCase();
}
