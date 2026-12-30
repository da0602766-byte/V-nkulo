"use client";

import { useEffect, useState, type ReactNode } from "react";
import AppIcon from "./AppIcon";
import HierarchyTag from "./HierarchyTag";
import PersonAvatar from "./PersonAvatar";
import Sheet from "./Sheet";
import { whatsappHref } from "./cells/format";
import { HIERARCHY_ACCESS, HIERARCHY_KEYS, accessForLevel, parseAccessExceptions } from "../lib/community-hierarchy.mjs";
import { PERMISSION_LABELS, personLevel, roleLabel, type Person } from "../lib/people-look";
import { requestTime } from "../lib/request-look";

type Ministry = { id: number; ministerio_id: number; nome: string; funcao: string; papel: string; dias_disponiveis: string; periodo_preferido: string; limite_escalas: number; equipes: string | null };
type Schedule = { id: number; escala_id: number; ministerio_id: number; titulo: string; inicia_em: string; termina_em: string; local: string; escala_status: string; status: string; funcao: string; ministerio: string; futura: number };
type RecordData = {
  person: { nome: string; email: string; telefone: string | null; foto_perfil: string | null; data_nascimento: string | null; endereco: string | null; papel: string; status: string; vinculado_em: string; titulo_oficial: string; permissoes: string };
  ministries: Ministry[]; cells: { id: number; nome: string }[]; schedules: Schedule[];
  participation: { total: number; confirmadas: number; pendentes: number; indisponiveis: number; ausencias: number; passadas_confirmadas: number; proximas: number } | null;
  unavailable: { id: number; data_inicio: string; data_fim: string; todo_dia: number; hora_inicio: string | null; hora_fim: string | null }[];
  checklist: { id: number; origem: string; tarefa: string; status: string; escala: string; escala_id: number }[];
  canViewSchedules: boolean; canViewAvailability: boolean; canViewChecklist: boolean; canViewMinistries: boolean; canViewCells: boolean;
  error?: string;
};
const DAYS = [["DOM", "D", "Domingo"], ["SEG", "S", "Segunda"], ["TER", "T", "Terça"], ["QUA", "Q", "Quarta"], ["QUI", "Q", "Quinta"], ["SEX", "S", "Sexta"], ["SAB", "S", "Sábado"]] as const;
const LABELS: Record<string, string> = { PENDENTE: "Pendente", CONFIRMADA: "Confirmada", INDISPONIVEL: "Indisponível", AUSENTE: "Ausência registrada", FEITO: "Concluído", NAO_FEITO: "Não concluído", ATIVO: "Ativo", MEMBRO: "Membro", VOLUNTARIO: "Voluntário", COORDENADOR: "Coordenação", LIDER: "Líder", PASTOR: "Pastor", ADMIN_COMUNIDADE: "Administrador", SUPERADMIN: "Proprietário", RASCUNHO: "Rascunho", AGENDADA: "Agendada", PUBLICADA: "Publicada", AGUARDANDO_CHECKLIST: "Aguardando checklist", ENCERRADA: "Encerrada", MANHA: "Manhã", TARDE: "Tarde", NOITE: "Noite", FLEXIVEL: "Flexível" };
const TABS = [["perfil", "Perfil"], ["disponibilidade", "Quando pode"], ["escalas", "Escalas"], ["checklist", "Tarefas"]] as const;
type Tab = typeof TABS[number][0];

function date(value: string | null | undefined, withTime = false) {
  if (!value) return "Não informado";
  const parsed = value.length === 10 ? new Date(`${value}T12:00:00`) : requestTime(value);
  if (Number.isNaN(parsed.getTime())) return "Não informado";
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", ...(withTime ? { timeStyle: "short" as const } : {}) }).format(parsed);
}
function availableDays(value: string) {
  try { const parsed: unknown = JSON.parse(value); return Array.isArray(parsed) ? parsed.map(String) : []; }
  catch { return []; }
}
const access = HIERARCHY_ACCESS as Record<string, { label: string } | undefined>;

/** O que a pessoa consegue fazer hoje, pela mesma conta que o servidor faz. */
function abilities(person: Pick<Person, "titulo_oficial" | "papel" | "permissoes">, owner: boolean, levels: Record<string, number> | null) {
  if (!levels) return person.permissoes.split(",").filter((item) => item && !item.startsWith("hq:")).map((item) => PERMISSION_LABELS[item] || item);
  const exceptions = parseAccessExceptions(person.permissoes);
  const keys = owner ? [...HIERARCHY_KEYS]
    : ["ADMIN_COMUNIDADE", "SUPERADMIN"].includes(person.papel) ? HIERARCHY_KEYS.filter((key) => key !== "pas" || exceptions.includes(key))
    : accessForLevel(levels, personLevel(person), exceptions);
  return keys.map((key: string) => access[key]?.label || key);
}

const Facts = ({ items }: { items: Array<[string, ReactNode]> }) => <dl className="pp-facts">{items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
const Empty = ({ children }: { children: ReactNode }) => <p className="pp-mute">{children}</p>;

export default function PersonRecord({ person: row, levels, self, editLabel, onClose, onMessage, onEdit, onRemove }: {
  person: Person; levels: Record<string, number> | null; self: boolean; editLabel: string;
  onClose: () => void; onMessage: () => void; onEdit: () => void; onRemove: () => void;
}) {
  const [data, setData] = useState<RecordData | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [tab, setTab] = useState<Tab>("perfil");
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/pilot/pessoas/${row.membership_id}/ficha`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => { const result = await response.json() as RecordData; if (!response.ok) throw new Error(result.error || "Não foi possível carregar a ficha."); return result; })
      .then((result) => { if (!controller.signal.aborted) setData(result); }).catch((issue: Error) => { if (!controller.signal.aborted) setError(issue.message); });
    return () => controller.abort();
  }, [row.membership_id, revision]);
  const person = data?.person;
  const stats = data?.participation;
  const rate = stats?.total ? Math.round(Number(stats.confirmadas) / Number(stats.total) * 100) : null;
  const upcoming = data?.schedules.filter((item) => item.futura && ["PENDENTE", "CONFIRMADA"].includes(item.status) && ["PUBLICADA", "AGUARDANDO_CHECKLIST"].includes(item.escala_status)) || [];
  const can = person ? abilities({ titulo_oficial: person.titulo_oficial, papel: person.papel, permissoes: person.permissoes }, Boolean(row.communityOwner), levels) : [];
  const phone = person?.telefone || row.telefone || "";
  const whatsapp = whatsappHref(phone);

  return <Sheet title="Ficha" wide onClose={onClose}>
    <div className="v-sheet-body rq-body pp-record" aria-busy={!data && !error}>
      <header className="pp-hero">
        <PersonAvatar person={{ ...row, foto_perfil: person?.foto_perfil ?? row.foto_perfil }} size={92} />
        <h3>{row.nome}</h3>
        <p>{row.titulo_oficial ? <HierarchyTag title={row.titulo_oficial} /> : <span>{roleLabel(row.papel)}</span>}{row.titulo_oficial && row.papel !== "MEMBRO" && <span>{roleLabel(row.papel)}</span>}</p>
      </header>
      <div className="pp-actions">
        {!self && <button type="button" onClick={onMessage}><AppIcon name="chat" size={22} />Mensagem</button>}
        {!self && whatsapp && <a href={whatsapp} target="_blank" rel="noopener noreferrer" title="Abre outro aplicativo e mostra seu número"><AppIcon name="send" size={22} />WhatsApp</a>}
        {!self && phone && <a href={`tel:${phone.replace(/[^\d+]/g, "")}`}><AppIcon name="phone" size={22} />Ligar</a>}
        {row.canEditHierarchy && <button type="button" onClick={onEdit}><AppIcon name="star" size={22} />{editLabel}</button>}
      </div>
      <nav className="rq-chips pp-tabs" aria-label="Seções da ficha">{TABS.map(([key, label]) => <button type="button" key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>)}</nav>

      {error ? <div className="v-note bad rq-fail" role="alert"><AppIcon name="alert" size={20} /><span>{error}</span><button type="button" onClick={() => { setData(null); setError(""); setRevision((value) => value + 1); }}>Tentar novamente</button></div>
        : !data || !person ? <div className="rq-readers" role="status" aria-label="Carregando ficha">{[0, 1, 2].map((item) => <span key={item} className="rq-ghost" />)}</div> : <div key={tab} className="pp-pane">
        {tab === "perfil" && <>
          <section><Facts items={[["E-mail", person.email], ["Telefone", person.telefone || "Não informado"], ["Data de nascimento", date(person.data_nascimento)], ["Endereço", person.endereco || "Não informado"], ["Na comunidade desde", date(person.vinculado_em)], ["Situação", LABELS[person.status] || person.status]]} /></section>
          <section><h3>Ministérios e equipes</h3>{!data.canViewMinistries ? <Empty>Seu perfil não permite consultar ministérios.</Empty> : !data.ministries.length ? <Empty>Ainda não serve em um ministério.</Empty>
            : <ul className="pp-items">{data.ministries.map((item) => <li key={item.id}><a href={`/painel?view=ministerios&ministry=${item.ministerio_id}`}><span><b>{item.nome}</b><small>{item.funcao} · {LABELS[item.papel] || item.papel}{item.equipes ? ` · ${item.equipes}` : ""}</small></span><AppIcon name="next" size={18} /></a></li>)}</ul>}</section>
          <section><h3>Células</h3>{!data.canViewCells ? <Empty>Seu perfil não permite consultar células.</Empty> : data.cells.length ? <p className="rq-tags">{data.cells.map((item) => <span key={item.id}>{item.nome}</span>)}</p> : <Empty>Ainda não participa de uma célula.</Empty>}</section>
          <section><h3>{levels ? "O que pode fazer" : "Permissões adicionais"}</h3>{can.length ? <p className="rq-tags">{can.map((label) => <span key={label}>{label}</span>)}</p> : <Empty>{levels ? "Só o que todo membro faz." : "Nenhuma. O acesso segue a função na comunidade."}</Empty>}</section>
          {row.canRemove && <button type="button" className="v-btn rq-trash" onClick={onRemove}><AppIcon name="trash" size={19} />Remover da comunidade</button>}
        </>}
        {tab === "disponibilidade" && <>
          <section><h3>Dias para servir</h3>{!data.canViewMinistries ? <Empty>Seu perfil não permite consultar ministérios.</Empty> : !data.ministries.length ? <Empty>A pessoa ainda não informou os dias em um ministério.</Empty> : data.ministries.map((item) => { const days = availableDays(item.dias_disponiveis); return <div className="pp-avail" key={item.id}>
            <b>{item.nome}</b>
            <ul className="pp-week">{DAYS.map(([key, letter, name]) => <li key={key} className={days.includes(key) ? "on" : ""}><span aria-hidden="true">{letter}</span><span className="rq-hidden">{name}: {days.includes(key) ? "pode" : "não informado"}</span></li>)}</ul>
            <small>{LABELS[item.periodo_preferido] || item.periodo_preferido} · até {item.limite_escalas} {Number(item.limite_escalas) === 1 ? "escala" : "escalas"} por mês</small></div>; })}</section>
          <section><h3>Bloqueios</h3>{!data.canViewAvailability ? <Empty>Só a própria pessoa e quem monta escalas veem os bloqueios.</Empty> : !data.unavailable.length ? <Empty>Nenhum bloqueio futuro.</Empty>
            : <ul className="pp-items">{data.unavailable.map((item) => <li key={item.id}><span><b>{date(item.data_inicio)}{item.data_fim !== item.data_inicio && ` a ${date(item.data_fim)}`}</b><small>{item.todo_dia ? "Dia inteiro" : `${item.hora_inicio || "—"} às ${item.hora_fim || "—"}`}</small></span></li>)}</ul>}</section>
          <section><h3>Já reservado em escalas</h3>{!data.canViewSchedules ? <Empty>Seu perfil não permite consultar escalas.</Empty> : !upcoming.length ? <Empty>Nenhuma escala futura.</Empty>
            : <ul className="pp-items">{upcoming.map((item) => <li key={item.id}><span><b>{item.titulo}</b><small>{date(item.inicia_em, true)} · {item.ministerio} · {item.status === "PENDENTE" ? "Aguardando resposta" : "Confirmada"}</small></span></li>)}</ul>}</section>
        </>}
        {tab === "escalas" && (!data.canViewSchedules ? <Empty>Seu perfil não permite consultar escalas.</Empty> : <>
          <div className="pp-stats"><div><b>{stats?.proximas || 0}</b><span>Próximas</span></div><div><b>{stats?.confirmadas || 0}</b><span>Confirmadas</span></div><div><b>{stats?.pendentes || 0}</b><span>Sem resposta</span></div><div><b>{rate === null ? "—" : `${rate}%`}</b><span>Confirma</span></div></div>
          <p className="pp-mute">{stats?.total ? `${stats.total} designações, ${stats.indisponiveis || 0} indisponibilidades e ${stats.ausencias || 0} ausências. Confirmar não comprova presença.` : "Ainda não foi escalada."}</p>
          {data.schedules.length > 0 && <section><h3>Agenda e histórico</h3><ul className="pp-items">{data.schedules.map((item) => <li key={item.id}><a href={`/painel?view=ministerios&ministry=${item.ministerio_id}&schedule=${item.escala_id}`}><span><b>{item.titulo}</b><small>{date(item.inicia_em, true)} · {item.ministerio}, {item.funcao}{item.local ? ` · ${item.local}` : ""}{item.escala_status !== "PUBLICADA" ? ` · ${LABELS[item.escala_status] || item.escala_status}` : ""}</small></span><em className={`is-${item.status.toLowerCase()}`}>{LABELS[item.status] || item.status}</em></a></li>)}</ul></section>}
        </>)}
        {tab === "checklist" && (!data.canViewChecklist ? <Empty>Seu perfil não permite consultar as tarefas desta pessoa.</Empty> : <>
          <p className="pp-mute">{data.checklist.length ? `${data.checklist.filter((item) => item.status === "FEITO").length} de ${data.checklist.length} concluídas, entre as últimas 50.` : "Nenhuma tarefa individual."}</p>
          {data.checklist.length > 0 && <ul className="pp-items">{data.checklist.map((item) => <li key={`${item.origem}-${item.id}`}><i className={item.status === "FEITO" ? "done" : ""}><AppIcon name="check" size={16} /></i><span><b>{item.tarefa}</b><small>{item.escala} · {item.origem === "DIACONIA" ? "Diaconia" : "Ministério"}{item.status === "NAO_FEITO" ? " · Não concluído" : ""}</small></span></li>)}</ul>}
          <a className="v-btn" href="/painel?view=ministerios&tab=escalas">Abrir escalas e checklists</a>
        </>)}
      </div>}
    </div>
  </Sheet>;
}
