"use client";
import { useEffect, useState } from "react";
import { whatsappHref } from "../../components/cells/format";
import { PERMISSION_LABELS } from "../../lib/people-look";
import { ask } from "../api";
import { Av, HqT } from "../face";
import { AccessSheet, countAccess } from "../Hier";
import { k } from "../k";
import { DateBox } from "../ministry/parts";
import { buzz } from "../nav";
import { sayError } from "../say";
import Sheet from "../Sheet";
import { cap, clock, moment } from "../time";
import { Empty, Ic, Item, Note, Tabs, Tag, Wait } from "../ui";
import { abilities, extras, personFace, serviceLine, titleOf, type Person } from "./model";

type Ministry = { id: number; ministerio_id: number; nome: string; funcao: string; papel: string; dias_disponiveis: string; periodo_preferido: string; limite_escalas: number; equipes: string | null };
type Schedule = { id: number; escala_id: number; ministerio_id: number; titulo: string; inicia_em: string; local: string; escala_status: string; status: string; funcao: string; ministerio: string; futura: number };
type Task = { id: number; origem: string; tarefa: string; status: string; escala: string; escala_id: number };
type RecordData = {
  person: { email: string; telefone: string | null; foto_perfil: string | null; data_nascimento: string | null; endereco: string | null; vinculado_em: string };
  ministries: Ministry[]; cells: { id: number; nome: string }[]; schedules: Schedule[]; checklist: Task[];
  participation: { total: number; confirmadas: number; pendentes: number; indisponiveis: number; ausencias: number } | null;
  unavailable: { id: number; data_inicio: string; data_fim: string; todo_dia: number; hora_inicio: string | null; hora_fim: string | null }[];
  canViewSchedules: boolean; canViewAvailability: boolean; canViewChecklist: boolean; canViewMinistries: boolean; canViewCells: boolean;
};
const TABS = [["perfil", "Perfil"], ["disp", "Disponibilidade"], ["escalas", "Escalas"], ["check", "Checklist"]] as const;
const DAYS = [["DOM", "D", "Domingo"], ["SEG", "S", "Segunda"], ["TER", "T", "Terça"], ["QUA", "Q", "Quarta"], ["QUI", "Q", "Quinta"], ["SEX", "S", "Sexta"], ["SAB", "S", "Sábado"]];
const PERIODS: Record<string, string> = { MANHA: "Manhã", TARDE: "Tarde", NOITE: "Noite", FLEXIVEL: "Flexível" };
const ROLES: Record<string, string> = { LIDER: "Líder", COORDENADOR: "Coordenação" };
const ANSWERS: Record<string, [string, string]> = { CONFIRMADA: ["ok", "Confirmada"], PENDENTE: ["warn", "Pendente"], INDISPONIVEL: ["bad", "Não pode"], AUSENTE: ["bad", "Faltou"] };
const daysOf = (value: string) => { try { const list: unknown = JSON.parse(value); return Array.isArray(list) ? list.map(String) : []; } catch { return []; } };
const full = (value: string) => { const date = moment(value); return Number.isNaN(date.getTime()) ? "Não informado" : date.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" }); };
const short = (value: string) => moment(value).toLocaleDateString("pt-BR", { day: "numeric", month: "long" });

/** Ficha da pessoa: contatos, quando pode servir, escalas e tarefas. */
export default function RecordSheet({ person: row, levels, self, canPlan, canCheck, onClose, onMessage, onPlan, onLevel, onRemove }: {
  person: Person; levels: Record<string, number> | null; self: boolean; canPlan: boolean; canCheck: boolean;
  onClose: () => void; onMessage: () => void; onPlan: () => void; onLevel: () => void; onRemove: () => void;
}) {
  const [data, setData] = useState<RecordData | null>(null);
  const [error, setError] = useState("");
  const [turn, setTurn] = useState(0);
  const [tab, setTab] = useState<typeof TABS[number][0]>("perfil");
  const [access, setAccess] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    ask<RecordData>(`/api/pilot/pessoas/${row.membership_id}/ficha`, { signal: controller.signal, fallback: "Não foi possível carregar a ficha." })
      .then((result) => { if (!controller.signal.aborted) setData(result); }).catch((cause: Error) => { if (!controller.signal.aborted) setError(cause.message); });
    return () => controller.abort();
  }, [row.membership_id, turn]);
  const p = { ...personFace(row), foto: data?.person.foto_perfil ?? row.foto_perfil }, keys = abilities(row, levels), service = serviceLine(row);
  const phone = data?.person.telefone || row.telefone || "", whatsapp = whatsappHref(phone);
  const custom = levels ? [] : row.permissoes.split(",").map((item) => item.trim()).filter((item) => PERMISSION_LABELS[item]);
  if (access) return <AccessSheet p={p} keys={keys} note={service} only={extras(row, levels)} mine={self} onClose={onClose} onBack={() => setAccess(false)} />;
  async function mark(task: Task) {
    const status = task.status === "FEITO" ? "PENDENTE" : "FEITO";
    const put = (value: string) => setData((current) => current && { ...current, checklist: current.checklist.map((item) => item.id === task.id && item.origem === task.origem ? { ...item, status: value } : item) });
    buzz(8); put(status);
    try { await ask("/api/pilot/ministerios/recursos", { method: "PATCH", body: { acao: "ATUALIZAR_CHECKLIST", itemId: task.id, status, observacao: "" }, fallback: "Não foi possível marcar a tarefa." }); }
    catch (cause) { put(task.status); sayError(cause); }
  }
  const actions = [
    !self && <button key="chat" type="button" onClick={onMessage}><Ic n="chat" />Mensagem</button>,
    !self && whatsapp && <a key="zap" href={whatsapp} target="_blank" rel="noopener noreferrer" title="Abre outro aplicativo e mostra seu número"><Ic n="phone" />WhatsApp</a>,
    canPlan && <button key="plan" type="button" onClick={onPlan}><Ic n="cal" />Escalar</button>,
    row.canEditHierarchy ? <button key="hq" type="button" onClick={onLevel}><Ic n="medalha" />Hierarquia</button> : <button key="hq" type="button" onClick={() => setAccess(true)}><Ic n="medalha" />Acessos</button>,
  ].filter(Boolean);
  const stats = data?.participation, coming = data?.schedules.filter((item) => item.futura) || [], past = data?.schedules.filter((item) => !item.futura) || [];
  const line = (item: Schedule) => { const [tone, label] = ANSWERS[item.status] || ["", cap(item.status.toLowerCase())]; return <a key={item.id} className={k("item")} href={`/painel?view=ministerios&ministry=${item.ministerio_id}&schedule=${item.escala_id}`}><DateBox at={item.inicia_em} /><span className={k("g")}><b className={k("b")}>{item.titulo}</b><span className={k("mute sm")}>{[clock(item.inicia_em), item.ministerio, item.funcao].filter(Boolean).join(" · ")}</span></span><Tag c={item.escala_status === "RASCUNHO" ? "" : tone}>{item.escala_status === "RASCUNHO" ? "Rascunho" : label}</Tag></a>; };

  return <Sheet full t="Ficha" onClose={onClose}>
    <div className={k("hero-p")}><Av p={p} z={92} on /><h2>{row.nome}</h2><button type="button" className={k("hqtb")} aria-label={`Ver os acessos de ${row.nome}`} onClick={() => setAccess(true)}>{p.h ? <HqT p={p} /> : <Tag>Membro</Tag>}</button>
      <p className={k("mute")}>{[service, row.ministerios].filter(Boolean).join(" · ")}</p></div>
    <div className={k("qa")} style={{ gridTemplateColumns: `repeat(${actions.length},1fr)` }}>{actions}</div>
    <Tabs items={TABS} at={tab} go={setTab} label="Partes da ficha" />
    {error ? <Empty i="alert" t="Não deu para abrir" s={error}><button type="button" className={k("btn s")} onClick={() => { setError(""); setTurn(turn + 1); }}>Tentar de novo</button></Empty>
      : !data ? <Wait label="Carregando ficha" rows={3} /> : <div key={tab} className={k("rise")} style={{ paddingTop: 8 }}>
        {tab === "perfil" && <><dl className={k("kv")}>
          <div><dt>E-mail</dt><dd>{data.person.email}</dd></div>
          <div><dt>Telefone</dt><dd>{phone ? <a href={`tel:${phone.replace(/[^\d+]/g, "")}`}>{phone}</a> : "Não informado"}</dd></div>
          <div><dt>Hierarquia</dt><dd>{titleOf(row)}</dd></div>
          <div><dt>Acessos</dt><dd><button type="button" className={k("link")} style={{ margin: "-11px 0" }} onClick={() => setAccess(true)}>{countAccess(keys.length)}</button></dd></div>
          {data.canViewMinistries && <div><dt>Ministérios</dt><dd>{data.ministries.map((item) => item.nome).join(", ") || "Nenhum vínculo ativo"}</dd></div>}
          {data.canViewCells && <div><dt>Célula</dt><dd>{data.cells.map((item) => item.nome).join(", ") || "Nenhuma"}</dd></div>}
          {data.person.data_nascimento && <div><dt>Nascimento</dt><dd>{full(data.person.data_nascimento)}</dd></div>}
          {data.person.endereco && <div><dt>Endereço</dt><dd>{data.person.endereco}</dd></div>}
          <div><dt>Na comunidade desde</dt><dd>{full(data.person.vinculado_em)}</dd></div></dl>
          {data.ministries.length > 0 && <><h3 style={{ margin: "20px 0 4px" }}>Onde serve</h3><div className={k("list")}>{data.ministries.map((item) => <Item key={item.id} i="star" ic="v" t={item.nome} s={[item.funcao, ROLES[item.papel], item.equipes].filter(Boolean).join(" · ")} href={`/painel?view=ministerios&ministry=${item.ministerio_id}`} />)}</div></>}
          {custom.length > 0 && <><h3 style={{ margin: "20px 0 10px" }}>Liberado só para esta pessoa</h3><div className={k("row")} style={{ flexWrap: "wrap", gap: 8 }}>{custom.map((item) => <Tag key={item}>{PERMISSION_LABELS[item]}</Tag>)}</div></>}
          {row.canRemove && <button type="button" className={k("link")} style={{ color: "var(--bad)", marginTop: 16 }} onClick={onRemove}><Ic n="trash" s={18} />Remover da comunidade</button>}</>}
        {tab === "disp" && (!data.canViewMinistries ? <Empty i="lock" t="Só quem monta escalas vê" s="Peça a quem lidera o ministério." /> : <>
          {data.ministries.length ? data.ministries.map((item, index) => { const days = daysOf(item.dias_disponiveis); return <section key={item.id}><h3 style={{ margin: index ? "24px 0 10px" : "14px 0 10px" }}>{data.ministries.length > 1 ? item.nome : "Dias para servir"}</h3>
            <div className={k("week")} role="list">{DAYS.map(([id, letter, name]) => <span key={id} role="listitem" className={days.includes(id) ? k("on") : undefined} aria-label={`${name}: ${days.includes(id) ? "pode" : "não informou"}`}><b aria-hidden="true">{letter}</b></span>)}</div>
            <dl className={k("kv")} style={{ marginTop: 12 }}><div><dt>Período preferido</dt><dd>{PERIODS[item.periodo_preferido] || cap(String(item.periodo_preferido || "Flexível").toLowerCase())}</dd></div><div><dt>Limite mensal</dt><dd>{item.limite_escalas} {Number(item.limite_escalas) === 1 ? "escala" : "escalas"}</dd></div></dl></section>; }) : <Empty i="cal" t="Ainda sem ministério" s="Os dias aparecem quando a pessoa serve em uma equipe." />}
          {data.canViewAvailability ? <dl className={k("kv")}>{data.unavailable.length ? data.unavailable.map((item) => <div key={item.id}><dt>Bloqueio</dt><dd>{item.data_inicio === item.data_fim ? short(item.data_inicio) : `${short(item.data_inicio)} a ${short(item.data_fim)}`}{!item.todo_dia && `, ${item.hora_inicio || "0:00"} às ${item.hora_fim || "24:00"}`}</dd></div>) : <div><dt>Bloqueio</dt><dd>Nenhum</dd></div>}</dl>
            : <div style={{ marginTop: 14 }}><Note i="lock">Só a própria pessoa e quem monta escalas veem os bloqueios.</Note></div>}</>)}
        {tab === "escalas" && (!data.canViewSchedules ? <Empty i="lock" t="Escalas reservadas" s="Seu perfil não consulta escalas." /> : <>
          {coming.length ? <div className={k("list")}>{coming.map(line)}</div> : <Empty i="cal" t="Nenhuma escala futura" s="Quando houver, ela aparece aqui." />}
          {Boolean(stats?.total) && <><h3 style={{ margin: "22px 0 10px" }}>Participação</h3><div className={k("stats")}><div><b className={k("num")}>{stats!.confirmadas}</b><span>Confirmou</span></div><div><b className={k("num")}>{stats!.pendentes}</b><span>Sem resposta</span></div><div><b className={k("num")}>{stats!.indisponiveis}</b><span>Não pôde</span></div><div><b className={k("num")}>{stats!.ausencias}</b><span>Faltou</span></div></div></>}
          {past.length > 0 && <><h3 style={{ margin: "22px 0 4px" }}>Já aconteceram</h3><div className={k("list")}>{past.map(line)}</div></>}</>)}
        {tab === "check" && (!data.canViewChecklist ? <Empty i="lock" t="Checklist reservado" s="Só quem monta escalas vê as tarefas desta pessoa." /> : data.checklist.length ? <div className={k("list")}>{data.checklist.map((item) => { const done = item.status === "FEITO"; return <button key={`${item.origem}-${item.id}`} type="button" className={k("chk li", done && "on")} aria-pressed={done} disabled={!canCheck || item.origem !== "MINISTERIO"} onClick={() => void mark(item)}><span className={k("bx")}><Ic n="check" s={16} /></span><span className={k("g")}>{item.tarefa}<span className={k("mute sm")} style={{ display: "block" }}>{item.escala}</span></span></button>; })}</div>
          : <Empty i="check" t="Nenhuma tarefa" s="As tarefas das escalas aparecem aqui." />)}
      </div>}
  </Sheet>;
}
