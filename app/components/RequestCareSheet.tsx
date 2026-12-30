"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import AppIcon from "./AppIcon";
import { RequestAvatar } from "./RequestReaders";
import Sheet from "./Sheet";
import { REQUEST_LOOK, firstName, requestAgo, requestTime, requestWhen, type RequestType } from "../lib/request-look";

export type CareItem = {
  id: number; tipo: "ORACAO" | "VISITA"; item_status: string; responsavel_usuario_id: number | null; responsavel_nome: string;
  proximo_retorno_em: string | null; visita_agendada_em: string | null; prioridade: "NORMAL" | "URGENTE"; resultado: string; retorno_atrasado: number;
  testemunho: string; testemunho_compartilhavel: number; testemunho_publicado_em: string | null; solicitante_telefone: string;
  preferencia_contato: string; disponibilidade: string; data_preferencial: string | null; contato_autorizado: number;
  eventos: Array<{ id: number; tipo: string; mensagem: string; visivel_membro: number; criado_em: string; autor_nome: string }>;
};
export type CareRow = { key: string; requestId: number; category: RequestType; title: string; description: string; person: string; photo: string; date: string; status: string; priority: string; overdue: boolean; final: boolean };
export type CareUpdate = {
  status: string; prioridade: "NORMAL" | "URGENTE"; proximoRetornoEm: string; visitaAgendadaEm: string; resultado?: string;
  mensagemAtendimento?: string; testemunho?: string; testemunhoPermissao?: string;
};

const localInput = (value: string | null) => {
  if (!value) return "";
  const date = requestTime(value);
  return Number.isNaN(date.getTime()) ? "" : new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const iso = (value: string) => (value ? new Date(value).toISOString() : "");
const STATUSES: Record<"ORACAO" | "VISITA", Array<[string, string]>> = {
  ORACAO: [["ABERTO", "Aguardando"], ["EM_ORACAO", "Em oração"], ["EM_ACOMPANHAMENTO", "Em acompanhamento"], ["AGUARDANDO_RETORNO", "Aguardando retorno"], ["FINALIZADO", "Finalizado"], ["ORACAO_ATENDIDA", "Oração atendida"]],
  VISITA: [["ABERTO", "Aguardando"], ["AGUARDANDO_CONTATO", "Aguardando contato"], ["EM_PROCESSO", "Sendo organizada"], ["VISITA_AGENDADA", "Visita agendada"], ["AGUARDANDO_RETORNO", "Aguardando retorno"], ["VISITA_REALIZADA", "Visita realizada"], ["VISITA_CONCLUIDA", "Visita concluída"], ["NOVA_VISITA", "Solicita nova visita"]],
};
const RECORDS = [
  { id: "ATUALIZACAO_MEMBRO", label: "Para quem pediu", icon: "eye", action: "Enviar mensagem", hint: "Escreva uma mensagem de cuidado" },
  { id: "NOTA_INTERNA", label: "Nota interna", icon: "lock", action: "Guardar nota", hint: "Anote algo para a equipe" },
  { id: "TENTATIVA_CONTATO", label: "Tentei contato", icon: "phone", action: "Registrar contato", hint: "Como foi a tentativa?" },
  { id: "REGISTRO_VISITA", label: "Fiz a visita", icon: "walk", action: "Registrar visita", hint: "Como foi a visita?" },
] as const;
const EVENTS: Record<string, string> = {
  PEDIDO_RECEBIDO: "Pedido recebido", PEDIDO_ENCAMINHADO: "Pedido encaminhado", RESPONSAVEL_ATRIBUIDO: "Alguém assumiu", RESPONSAVEL_TRANSFERIDO: "Atendimento transferido",
  PARTICIPANTE_ADICIONADO: "Participante adicionado", STATUS_ATUALIZADO: "Situação atualizada", NOTA_INTERNA: "Nota interna", ATUALIZACAO_MEMBRO: "Mensagem para quem pediu",
  TENTATIVA_CONTATO: "Tentativa de contato", REGISTRO_VISITA: "Visita registrada", ORACAO_ATENDIDA: "Oração atendida",
};
const CONTACT: Record<string, string> = { SISTEMA: "Prefere resposta pelo Vínkulo", WHATSAPP: "Prefere WhatsApp", TELEFONE: "Prefere ligação" };

type Props = {
  row: CareRow; item?: CareItem; actorId: number; canDelete: boolean; busy: boolean; error: string; statusLabel: string; audience: string;
  people: Array<{ id: number; nome: string; funcao: string }>;
  onClose: () => void; onTake: () => Promise<boolean>; onUpdate: (update: CareUpdate, message: string) => Promise<boolean>;
  onRecord: (type: string, message: string) => Promise<boolean>; onAssign: (userId: number, transfer: boolean) => Promise<boolean>;
  onPublish: () => Promise<boolean>; onDelete: () => void; onGeneral: (status: "EM_ANALISE" | "CONCLUIDA") => void;
};
type View = "main" | "edit" | "people" | "finish" | "testimony" | "delete";

/** Um pedido na mão de quem cuida: ler, assumir, responder, registrar e concluir. */
export default function RequestCareSheet(props: Props) {
  const { row, item, busy, error, onClose } = props;
  const [view, setView] = useState<View>("main");
  const back = () => setView("main");
  const problem = error ? <p className="v-note bad" role="alert"><AppIcon name="alert" size={20} /><span>{error}</span></p> : null;
  const shared = { ...props, problem, back };

  if (view === "delete") return <Sheet title="Excluir este pedido?" busy={busy} onClose={onClose} onBack={back}>
    <div className="v-sheet-body rq-body"><p>“{row.title}”, de {row.person}, some com todo o histórico, para a equipe e para quem pediu. Não dá para desfazer.</p>{problem}</div>
    <footer className="v-sheet-foot"><button type="button" className="v-btn" disabled={busy} onClick={back}>Manter pedido</button>
      <button type="button" className="v-btn rq-danger" disabled={busy} aria-busy={busy} onClick={props.onDelete}>{busy ? "Excluindo…" : "Excluir pedido"}</button></footer>
  </Sheet>;
  if (item && view === "edit") return <EditView {...shared} item={item} />;
  if (item && view === "people") return <PeopleView {...shared} item={item} />;
  if (item && view === "finish") return <FinishView {...shared} item={item} />;
  if (item && view === "testimony") return <TestimonyView {...shared} item={item} />;

  const look = REQUEST_LOOK[row.category];
  const phone = item?.contato_autorizado ? item.solicitante_telefone : "";
  const link = (icon: "people" | "clock" | "cal" | "star", label: string, value: string, to: View, late = false) => <button type="button" className="rq-option" disabled={busy} onClick={() => setView(to)}>
    <span className="rq-icon"><AppIcon name={icon} size={20} /></span><span><small>{label}</small><b className={late ? "late" : ""}>{value}</b></span><AppIcon name="next" size={18} /></button>;
  return <Sheet title="Pedido" busy={busy} onClose={onClose}>
    <div className="v-sheet-body rq-body">
      <div className="rq-row"><RequestAvatar name={row.person} photo={row.photo} size={54} /><span><b className="rq-title">{row.title}</b><small>{row.person} · {look.label} · {requestAgo(row.date)}</small></span></div>
      <p className="rq-text">{row.description}</p>
      <div className="rq-tags"><span className={row.final ? "ok" : "v"}>{props.statusLabel}</span>{row.priority === "URGENTE" && !row.final && <span className="bad">Urgente</span>}
        {item && (phone ? <a href={`tel:${phone.replace(/[^\d+]/g, "")}`}><AppIcon name="phone" size={15} />{phone}</a> : <span><AppIcon name="lock" size={14} />{item.contato_autorizado ? "Sem telefone no perfil" : "Telefone não autorizado"}</span>)}
        {item?.preferencia_contato && CONTACT[item.preferencia_contato] && <span>{CONTACT[item.preferencia_contato]}</span>}
        {item?.data_preferencial && <span><AppIcon name="cal" size={14} />{requestWhen(item.data_preferencial)}</span>}
        {item?.disponibilidade && <span><AppIcon name="clock" size={14} />{item.disponibilidade}</span>}</div>
      {!item && <p className="v-note"><AppIcon name="eye" size={20} /><span>{props.audience || "Público autorizado"}</span></p>}
      {item && <>
        <div className="rq-options tight">
          {link("people", "Responsável pelo atendimento", item.responsavel_nome || "Ninguém ainda", "people")}
          {link("clock", "Próximo retorno", item.proximo_retorno_em ? `${item.retorno_atrasado ? "Atrasado · " : ""}${requestWhen(item.proximo_retorno_em)}` : "Escolher data", "edit", Boolean(item.retorno_atrasado))}
          {item.tipo === "VISITA" && link("cal", "Visita", item.visita_agendada_em ? requestWhen(item.visita_agendada_em) : "Marcar data", "edit")}
          {(row.final || item.testemunho) && link("star", "Testemunho", item.testemunho_publicado_em ? "Compartilhado no mural" : item.testemunho ? "Ver o que foi contado" : "Registrar", "testimony")}
        </div>
        <RecordForm {...props} item={item} />
        <h3>Histórico</h3>
        {item.eventos.length ? item.eventos.map((event) => <div key={event.id} className={`rq-ev ${event.tipo === "NOTA_INTERNA" ? "int" : event.visivel_membro ? "pub" : ""}`}>
          <b><AppIcon name={event.visivel_membro ? "eye" : "lock"} size={15} />{EVENTS[event.tipo] || "Atualização"}<small>{event.visivel_membro ? "" : "só a equipe · "}{requestAgo(event.criado_em)}</small></b>
          <p>{event.mensagem}</p><small>{event.autor_nome}</small></div>) : <p className="rq-under">Nenhum registro ainda.</p>}
      </>}
      {problem}
      {props.canDelete && <button type="button" className="rq-link bad" disabled={busy} onClick={() => setView("delete")}><AppIcon name="trash" size={18} />Excluir pedido</button>}
    </div>
    {item ? !item.responsavel_usuario_id && !row.final
      ? <footer className="v-sheet-foot"><button type="button" className="v-btn act" disabled={busy} aria-busy={busy} onClick={() => void props.onTake()}><AppIcon name="hands" size={20} />{busy ? "Assumindo…" : "Assumir pedido"}</button></footer>
      : <footer className="v-sheet-foot"><button type="button" className="v-btn" disabled={busy} onClick={() => setView("edit")}><AppIcon name="edit" size={19} />Atualizar</button>
        {!row.final && <button type="button" className="v-btn act" disabled={busy} onClick={() => setView("finish")}><AppIcon name="check" size={20} />Concluir</button>}</footer>
      : !row.final && <footer className="v-sheet-foot">{row.status !== "EM_ANALISE" && <button type="button" className="v-btn" disabled={busy} onClick={() => props.onGeneral("EM_ANALISE")}>Em análise</button>}
        <button type="button" className="v-btn act" disabled={busy} onClick={() => props.onGeneral("CONCLUIDA")}><AppIcon name="check" size={20} />Concluir</button></footer>}
  </Sheet>;
}

function RecordForm({ row, item, busy, onRecord }: Props & { item: CareItem }) {
  const [type, setType] = useState<string>("ATUALIZACAO_MEMBRO");
  const [text, setText] = useState("");
  const record = RECORDS.find((option) => option.id === type) || RECORDS[0];
  const toMember = type === "ATUALIZACAO_MEMBRO";
  async function save(event: FormEvent) {
    event.preventDefault();
    if (text.trim().length >= 3 && await onRecord(type, text.trim())) setText("");
  }
  return <><h3>Registrar</h3>
    <form className="rq-record" onSubmit={save}>
      <div className="rq-chips" role="group" aria-label="Tipo de registro">{RECORDS.filter((option) => option.id !== "REGISTRO_VISITA" || item.tipo === "VISITA").map((option) => <button key={option.id} type="button" aria-pressed={type === option.id} onClick={() => setType(option.id)}>{option.label}</button>)}</div>
      <div className={`rq-ev ${toMember ? "pub" : "int"}`}>
        <b><AppIcon name={toMember ? "eye" : "lock"} size={16} />{toMember ? `${firstName(row.person)} vai receber e ler` : "Só a equipe autorizada lê"}</b>
        <textarea aria-label={record.label} rows={2} maxLength={2000} value={text} placeholder={record.hint} onChange={(event) => setText(event.target.value)} />
        <button type="submit" disabled={busy || text.trim().length < 3}>{record.action}</button>
      </div>
    </form></>;
}

type ViewProps = Props & { item: CareItem; problem: ReactNode; back: () => void };

function EditView({ row, item, busy, problem, back, onClose, onUpdate }: ViewProps) {
  const [status, setStatus] = useState(item.item_status);
  const [urgent, setUrgent] = useState(item.prioridade === "URGENTE");
  const [next, setNext] = useState(localInput(item.proximo_retorno_em));
  const [visit, setVisit] = useState(localInput(item.visita_agendada_em));
  const [message, setMessage] = useState("");
  async function save(event: FormEvent) {
    event.preventDefault();
    if (await onUpdate({ status, prioridade: urgent ? "URGENTE" : "NORMAL", proximoRetornoEm: iso(next), visitaAgendadaEm: iso(visit), mensagemAtendimento: message.trim() }, "Atendimento atualizado.")) back();
  }
  return <Sheet title="Atualizar atendimento" busy={busy} onClose={onClose} onBack={back}>
    <form onSubmit={save}><div className="v-sheet-body rq-body">
      <h3>Situação</h3>
      <div className="rq-chips wrap" role="group" aria-label="Situação">{STATUSES[item.tipo].map(([id, label]) => <button key={id} type="button" aria-pressed={status === id} onClick={() => setStatus(id)}>{label}</button>)}</div>
      {item.tipo === "VISITA" && <label className="v-field">Visita agendada<input type="datetime-local" value={visit} onChange={(event) => { setVisit(event.target.value); if (event.target.value && ["ABERTO", "AGUARDANDO_CONTATO", "EM_PROCESSO"].includes(status)) setStatus("VISITA_AGENDADA"); }} /></label>}
      <label className="v-field">Próximo retorno<input type="datetime-local" value={next} onChange={(event) => setNext(event.target.value)} /></label>
      <label className="rq-toggle"><span><b>Pedido urgente</b><small>Sobe para o começo da fila</small></span><input type="checkbox" role="switch" checked={urgent} onChange={(event) => setUrgent(event.target.checked)} /></label>
      <label className="v-field"><span>Mensagem para {firstName(row.person)} <small>(opcional)</small></span><textarea rows={3} maxLength={2000} value={message} placeholder="Ex.: Marcamos a visita para sábado, às 15h." onChange={(event) => setMessage(event.target.value)} /></label>
      <p className="v-note"><AppIcon name="bell" size={20} /><span>{firstName(row.person)} recebe um aviso discreto desta atualização.{item.responsavel_usuario_id ? "" : " O pedido passa a ficar com você."}</span></p>
      {problem}
    </div><footer className="v-sheet-foot"><button type="submit" className="v-btn act" disabled={busy} aria-busy={busy}>{busy ? "Salvando…" : "Salvar"}</button></footer></form>
  </Sheet>;
}

function PeopleView({ item, people, busy, problem, back, onClose, onAssign, onTake }: ViewProps) {
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState(0);
  const plain = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const list = people.filter((person) => plain(person.nome).includes(plain(search.trim())));
  const act = async (transfer: boolean) => { if (await onAssign(chosen, transfer)) back(); };
  return <Sheet title="Quem cuida deste pedido" busy={busy} onClose={onClose} onBack={back}>
    <div className="v-sheet-body rq-body">
      <p>{item.responsavel_nome ? `Está com ${item.responsavel_nome}.` : "Ninguém assumiu ainda."}</p>
      {!item.responsavel_usuario_id && <button type="button" className="v-btn act" disabled={busy} onClick={async () => { if (await onTake()) back(); }}><AppIcon name="hands" size={20} />Assumir pedido</button>}
      <label className="v-field">Buscar na equipe<input type="search" value={search} placeholder="Digite um nome" onChange={(event) => setSearch(event.target.value)} /></label>
      <div className="rq-choose"><div role="group" aria-label="Equipe">{list.map((person) => <button key={person.id} type="button" className="rq-pick" aria-pressed={chosen === person.id} disabled={busy} onClick={() => setChosen(chosen === person.id ? 0 : person.id)}><RequestAvatar name={person.nome} size={38} /><span><b>{person.nome}</b></span><i><AppIcon name="check" size={15} /></i></button>)}</div>{!list.length && <p>Ninguém da equipe com esse nome.</p>}</div>
      {problem}
    </div>
    <footer className="v-sheet-foot"><button type="button" className="v-btn" disabled={busy || !chosen} onClick={() => void act(false)}>Só adicionar</button><button type="button" className="v-btn act" disabled={busy || !chosen} onClick={() => void act(true)}><AppIcon name="swap" size={19} />Transferir</button></footer>
  </Sheet>;
}

function FinishView({ row, item, busy, problem, back, onClose, onUpdate }: ViewProps) {
  const [status, setStatus] = useState(item.tipo === "VISITA" ? "VISITA_CONCLUIDA" : "FINALIZADO");
  const [result, setResult] = useState(item.resultado || "");
  const [message, setMessage] = useState("");
  async function save(event: FormEvent) {
    event.preventDefault();
    if (await onUpdate({ status, prioridade: item.prioridade, proximoRetornoEm: "", visitaAgendadaEm: item.visita_agendada_em || "", resultado: result.trim(), mensagemAtendimento: message.trim() }, "Pedido concluído.")) back();
  }
  return <Sheet title="Concluir atendimento" busy={busy} onClose={onClose} onBack={back}>
    <form onSubmit={save}><div className="v-sheet-body rq-body">
      {item.tipo === "ORACAO" && <div className="rq-reach" role="group" aria-label="Desfecho">{[["FINALIZADO", "Finalizado"], ["ORACAO_ATENDIDA", "Oração atendida"]].map(([id, label]) => <button key={id} type="button" aria-pressed={status === id} onClick={() => setStatus(id)}>{label}</button>)}</div>}
      <label className="v-field"><span>Mensagem final para {firstName(row.person)} <small>(opcional)</small></span><textarea rows={3} maxLength={2000} value={message} onChange={(event) => setMessage(event.target.value)} /></label>
      <label className="v-field"><span>Resultado, só para a equipe <small>(opcional)</small></span><textarea rows={2} maxLength={2000} value={result} onChange={(event) => setResult(event.target.value)} /></label>
      {problem}
    </div><footer className="v-sheet-foot"><button type="submit" className="v-btn act" disabled={busy} aria-busy={busy}><AppIcon name="check" size={20} />{busy ? "Concluindo…" : "Concluir pedido"}</button></footer></form>
  </Sheet>;
}

function TestimonyView({ item, actorId, busy, problem, back, onClose, onUpdate, onPublish }: ViewProps) {
  const [text, setText] = useState(item.testemunho || "");
  const [allowed, setAllowed] = useState(item.testemunho_compartilhavel === 1);
  const published = Boolean(item.testemunho_publicado_em);
  const mine = Number(item.responsavel_usuario_id) === actorId;
  async function save(event: FormEvent) {
    event.preventDefault();
    await onUpdate({ status: item.item_status, prioridade: item.prioridade, proximoRetornoEm: item.proximo_retorno_em || "", visitaAgendadaEm: item.visita_agendada_em || "", testemunho: text.trim(), testemunhoPermissao: allowed ? "PERMITIR" : "NAO_PERMITIR" }, "Testemunho guardado.");
  }
  const changed = text.trim() !== (item.testemunho || "").trim() || allowed !== (item.testemunho_compartilhavel === 1);
  return <Sheet title="Testemunho" busy={busy} onClose={onClose} onBack={back}>
    <form onSubmit={save}><div className="v-sheet-body rq-body">
      <label className="v-field">O que aconteceu<textarea rows={4} maxLength={2000} readOnly={published} value={text} onChange={(event) => setText(event.target.value)} /></label>
      <label className="rq-toggle"><span><b>A pessoa autorizou compartilhar</b><small>Consentimento da pessoa atendida para compartilhar o testemunho no mural</small></span><input type="checkbox" role="switch" checked={allowed} disabled={published} onChange={(event) => setAllowed(event.target.checked)} /></label>
      {published ? <p className="v-note"><AppIcon name="check" size={20} /><span>Este testemunho já está no mural.</span></p>
        : !mine && <p className="v-note"><AppIcon name="info" size={20} /><span>Só quem realizou o atendimento pode publicar no mural.</span></p>}
      {problem}
    </div>
    {!published && <footer className="v-sheet-foot"><button type="submit" className="v-btn" disabled={busy || !text.trim() || !changed}>Guardar</button>
      {mine && <button type="button" className="v-btn act" disabled={busy || changed || !item.testemunho || item.testemunho_compartilhavel !== 1} onClick={() => void onPublish()}><AppIcon name="share" size={19} />Publicar no mural</button>}</footer>}
    </form>
  </Sheet>;
}
