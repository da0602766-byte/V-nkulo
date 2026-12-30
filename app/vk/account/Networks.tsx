"use client";
import { useEffect, useState, type ReactNode } from "react";
import { ask, isAbort } from "../api";
import { Av } from "../face";
import { k } from "../k";
import Page from "../page";
import { say } from "../say";
import Sheet from "../Sheet";
import { Block, Btn, Chips, Empty, Head, Icn, Item, Note, Tag, Tog, Wait } from "../ui";

type Network = { id: number; nome: string; comunidade_mae_nome: string; plano_id: number | null; plano_nome: string | null; limite_afiliadas: number; valor_futuro_centavos: number; isenta: number; teste_inicio: string | null; teste_fim: string | null; status_comercial: string; can_manage: number };
type Unit = { id: number; rede_id: number; comunidade_nome: string; tipo: string; regiao: string | null; status: string; restricao_nivel: number; responsavel_nome: string | null; pastor_interino_nome: string | null };
type Manager = { id: number; rede_id: number; usuario_id: number; papel: string; regiao: string | null; nome: string };
type Named = { id: number; nome: string };
type Data = { redes: Network[]; unidades: Unit[]; gestores: Manager[]; comunidadesDisponiveis: Named[]; usuariosDisponiveis: Named[]; planos: Named[]; canManageCommercial: boolean; flags: { affiliateCreationEnabled: boolean } };
const UNIT: Record<string, string> = { SEDE: "Sede", AFILIADA: "Afiliada", CONGREGACAO: "Congregação", UNIDADE_REGIONAL: "Unidade regional", INDEPENDENTE: "Independente" };
const STATUS: Record<string, string> = { ATIVA: "Ativa", AGUARDANDO_RESPONSAVEL: "Sem responsável", EM_REGULARIZACAO: "Em regularização", SOB_RESPONSABILIDADE_INTERINA: "Responsabilidade interina", RESTRITA_TEMPORARIAMENTE: "Restrita por um tempo", SUSPENSA: "Suspensa" };
const ROLE: Record<string, string> = { NETWORK_OWNER: "Responsável da rede", NETWORK_PRESIDENT: "Presidência", NETWORK_ADMIN: "Administração da rede", REGIONAL_SUPERVISOR: "Supervisão regional", NETWORK_AUDITOR: "Auditoria", LOCAL_PASTOR: "Pastor local", INTERIM_PASTOR: "Pastor interino", LOCAL_ADMIN: "Administração local" };
const LIMIT = { "0": "Sem restrição", "1": "Com aviso", "2": "Operação limitada", "3": "Restrição crítica" }, BILLING: Record<string, string> = { SEM_COBRANCA: "Sem cobrança", EM_TESTE: "Em teste", ISENTA: "Isenta", PREPARADA: "Preparada", PENDENTE_PAGAMENTO: "Pendente", ATIVA: "Ativa", EM_CARENCIA: "Em carência", RESTRITA_FINANCEIRAMENTE: "Restrita" };

type Field = { id: string; t: string; type?: "text" | "number" | "date" | "money" | "check"; from?: [string, string][]; empty?: string; required?: boolean; start?: string; max?: number };
type Task = { action: string; t: string; s: string; i: "plus" | "link" | "shield" | "people" | "card"; save: string; note?: string; blocked?: string; fields: Field[]; done: string };

/** Formulário curto, montado a partir da lista de campos de cada ação. */
function TaskSheet({ task, network, onSaved, onClose }: { task: Task; network: number | null; onSaved: () => void; onClose: () => void }) {
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(task.fields.map((field) => [field.id, field.start ?? (field.from && field.required ? "" : field.from && !field.empty ? field.from[0]?.[0] || "" : "")])));
  const put = (id: string, value: string) => setValues((current) => ({ ...current, [id]: value })), missing = task.fields.some((field) => field.required && !values[field.id]?.trim());
  const send = async () => {
    const body: Record<string, unknown> = { action: task.action, ...(network ? { redeId: network } : {}) };
    for (const field of task.fields) { if (field.type === "check") body[field.id] = values[field.id] === "1"; else if (field.type === "money") body.valorFuturoCentavos = Math.round(Number(values[field.id].replace(",", ".") || 0) * 100); else body[field.id] = values[field.id].trim(); }
    if (Number.isNaN(body.valorFuturoCentavos)) throw new Error("Digite um valor em reais, como 49,90.");
    await ask("/api/pilot/redes", { body, fallback: "A alteração não foi salva." });
    return () => { onSaved(); onClose(); say({ i: "check", t: task.done, s: "Registrado no histórico" }); };
  };
  return <Sheet t={task.t} onClose={onClose} foot={<Btn disabled={missing || Boolean(task.blocked)} run={send}>{task.save}</Btn>}><div className={k("stack")} style={{ gap: 14 }}>
    {(task.blocked || task.note) && <Note c={task.blocked ? "warn" : ""} i="info">{task.blocked || task.note}</Note>}
    {task.fields.map((field) => field.type === "check" ? <Tog key={field.id} t={field.t} on={values[field.id] === "1"} go={(on) => put(field.id, on ? "1" : "")} /> : <label key={field.id} className={k("field")}><span>{field.t}</span>
      {field.from ? <select value={values[field.id]} onChange={(event) => put(field.id, event.target.value)}>{field.required && <option value="" disabled>Escolha</option>}{field.empty && <option value="">{field.empty}</option>}{field.from.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
        : <input type={field.type === "date" || field.type === "number" ? field.type : "text"} inputMode={field.type === "money" ? "decimal" : undefined} min={field.type === "number" ? 0 : undefined} max={field.type === "number" ? 10000 : undefined} maxLength={field.max} value={values[field.id]} onChange={(event) => put(field.id, event.target.value)} />}</label>)}
  </div></Sheet>;
}

/** Redes: sede, afiliadas e quem responde por cada unidade. */
export default function Networks() {
  const [data, setData] = useState<Data | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0), [at, setAt] = useState(0), [task, setTask] = useState<Task | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    ask<Data>("/api/pilot/redes", { signal: controller.signal, fallback: "Não foi possível carregar as redes." }).then((result) => { setData(result); setError(""); }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, [turn]);
  const again = () => setTurn((value) => value + 1), page = (children: ReactNode) => <Page title="Redes"><Head t="Redes" s="Sede, afiliadas e quem responde por cada unidade." />{children}</Page>;
  if (error && !data) return page(<Empty i="alert" t="As redes não abriram" s={error}><Btn c="s" onClick={again}>Tentar de novo</Btn></Empty>);
  if (!data) return page(<Wait label="Carregando redes" rows={6} />);
  const network = data.redes.find((item) => item.id === at) || data.redes[0], units = data.unidades.filter((item) => item.rede_id === network?.id), managers = data.gestores.filter((item) => item.rede_id === network?.id);
  const alone = units.filter((item) => !item.responsavel_nome && !item.pastor_interino_nome), limited = units.filter((item) => item.restricao_nivel > 0 || item.status.includes("RESTRITA"));
  const from = (list: Named[]) => list.map((item): [string, string] => [String(item.id), item.nome]), people = from(data.usuariosDisponiveis), places = from(data.comunidadesDisponiveis), money = "Nenhuma cobrança é feita por aqui.";
  const tasks: Task[] = [
    ...(places.length ? [{ action: "CRIAR_REDE", t: "Criar rede", s: "Nome e igreja-mãe", i: "plus", save: "Criar rede", done: "Rede criada", fields: [{ id: "nome", t: "Nome da rede", required: true, max: 120 }, { id: "comunidadeMaeId", t: "Igreja-mãe", from: places, required: true }] }] as Task[] : []),
    ...(network?.can_manage ? [
      { action: "VINCULAR_UNIDADE", t: "Vincular unidade", s: "Afiliada, congregação ou regional", i: "link", save: "Vincular", done: "Unidade vinculada", blocked: data.flags.affiliateCreationEnabled ? "" : "A equipe do Vínkulo ainda não liberou a criação de afiliadas.", fields: [{ id: "comunidadeId", t: "Comunidade", from: places, required: true }, { id: "tipo", t: "Tipo", from: Object.entries(UNIT).filter(([id]) => ["AFILIADA", "CONGREGACAO", "UNIDADE_REGIONAL"].includes(id)) }, { id: "regiao", t: "Região (opcional)", max: 80 }] },
      { action: "DEFINIR_RESPONSAVEL", t: "Definir responsável", s: "Quem responde, situação e restrição", i: "shield", save: "Salvar", done: "Responsável salvo", fields: [{ id: "unidadeId", t: "Unidade", from: units.map((item) => [String(item.id), item.comunidade_nome]), required: true }, { id: "responsavelUsuarioId", t: "Responsável local", from: people, empty: "Não definido" }, { id: "pastorInterinoUsuarioId", t: "Pastor interino", from: people, empty: "Não definido" }, { id: "status", t: "Situação", from: Object.entries(STATUS) }, { id: "restricaoNivel", t: "Restrição", from: Object.entries(LIMIT) }, { id: "prazoResponsavel", t: "Prazo para ter responsável (opcional)", type: "date" }] },
      { action: "ADICIONAR_GESTOR", t: "Adicionar gestor", s: "Quem cuida da rede com você", i: "people", save: "Adicionar", done: "Gestor adicionado", fields: [{ id: "usuarioId", t: "Pessoa", from: people, required: true }, { id: "papel", t: "Função", from: Object.entries(ROLE), start: "NETWORK_ADMIN" }, { id: "regiao", t: "Região (opcional)", max: 80 }] },
    ] as Task[] : []),
    ...(data.canManageCommercial ? [{ action: "SALVAR_PLANO", t: "Criar plano", s: "Limite de afiliadas e valor", i: "card", save: "Salvar plano", done: "Plano salvo", note: money, fields: [{ id: "nome", t: "Nome do plano", required: true, max: 80 }, { id: "limiteAfiliadas", t: "Limite de afiliadas (0 é sem limite)", type: "number", start: "0" }, { id: "valorFuturoReais", t: "Valor previsto, em reais", type: "money", start: "0,00" }] }] as Task[] : []),
    ...(data.canManageCommercial && network?.can_manage ? [{ action: "ATUALIZAR_COMERCIAL", t: "Preparação comercial", s: "Plano, teste e situação da rede", i: "card", save: "Salvar", done: "Preparação salva", note: money, fields: [{ id: "planoId", t: "Plano", from: from(data.planos), empty: "Sem plano", start: network.plano_id ? String(network.plano_id) : "" }, { id: "limiteAfiliadas", t: "Limite de afiliadas (0 é sem limite)", type: "number", start: String(network.limite_afiliadas) }, { id: "valorFuturoReais", t: "Valor previsto, em reais", type: "money", start: (network.valor_futuro_centavos / 100).toFixed(2).replace(".", ",") }, { id: "statusComercial", t: "Situação", from: Object.entries(BILLING), start: network.status_comercial }, { id: "testeInicio", t: "Início do teste", type: "date", start: network.teste_inicio?.slice(0, 10) || "" }, { id: "testeFim", t: "Fim do teste", type: "date", start: network.teste_fim?.slice(0, 10) || "" }, { id: "isenta", t: "Rede isenta", type: "check", start: network.isenta ? "1" : "" }] }] as Task[] : []),
  ];
  return page(<div className={k("narrow")}>
    {data.redes.length > 1 && <Chips label="Escolher rede" at={String(network.id)} go={(id) => setAt(Number(id))} items={data.redes.map((item) => ({ id: String(item.id), t: item.nome }))} />}
    {!network ? <Empty i="link" t="Nenhuma rede criada" s="Cada comunidade segue independente até uma rede ser criada com a sua igreja-mãe." /> : <>
      <div className={k("row")} style={{ margin: "14px 0", gap: 12 }}><Icn n="sala" c="v" /><span className={k("g")}><b className={k("d")} style={{ fontSize: 20, display: "block" }}>{network.nome}</b><span className={k("mute sm")}>Sede: {network.comunidade_mae_nome}</span></span></div>
      <dl className={k("kv")}><div><dt>Unidades</dt><dd>{units.length}</dd></div><div><dt>Com restrição</dt><dd>{limited.length}</dd></div><div><dt>Plano</dt><dd>{network.plano_nome || "Sem plano"}</dd></div><div><dt>Limite de afiliadas</dt><dd>{network.limite_afiliadas || "Sem limite"}</dd></div><div><dt>Situação</dt><dd>{BILLING[network.status_comercial] || "Sem cobrança"}</dd></div></dl>
      {alone.length > 0 && <div style={{ marginTop: 12 }}><Note c="warn" i="alert">{alone.length === 1 ? "Uma unidade está sem responsável." : `${alone.length} unidades estão sem responsável.`} Defina alguém antes de ampliar o acesso.</Note></div>}
      <Block t="Unidades"><div className={k("list")}>{units.map((item) => <div key={item.id} className={k("item ln2")}><Icn n={item.tipo === "SEDE" ? "home" : "door"} c={item.tipo === "SEDE" ? "v" : ""} /><span className={k("g")}><b className={k("b")}>{item.comunidade_nome}</b><span className={k("mute sm")}>{[UNIT[item.tipo] || item.tipo, item.regiao, item.responsavel_nome || (item.pastor_interino_nome ? `${item.pastor_interino_nome}, interino` : "Sem responsável")].filter(Boolean).join(" · ")}</span></span>{item.status !== "ATIVA" && <Tag c="warn">{STATUS[item.status] || item.status}</Tag>}</div>)}</div>{!units.length && <Empty i="door" t="Nenhuma unidade vinculada" />}</Block>
      <Block t="Equipe da rede"><div className={k("list")}>{managers.map((item) => <div key={item.id} className={k("item ln2")}><Av p={{ id: item.usuario_id, nome: item.nome }} z={42} /><span className={k("g")}><b className={k("b")}>{item.nome}</b><span className={k("mute sm")}>{[ROLE[item.papel] || item.papel, item.regiao].filter(Boolean).join(" · ")}</span></span></div>)}</div>{!managers.length && <Empty i="people" t="Nenhum gestor ativo" />}</Block></>}
    {tasks.length > 0 && <Block t="Organizar"><div className={k("list")}>{tasks.map((item) => <Item key={item.action} i={item.i} t={item.t} s={item.s} onClick={() => setTask(item)} />)}</div></Block>}
    <div style={{ marginTop: 14 }}><Note i="lock">Estar na mesma rede não abre assuntos pastorais, denúncias, documentos ou atendimentos de uma unidade para a outra.</Note></div>
    {task && <TaskSheet key={`${task.action}-${network?.id}`} task={task} network={task.action === "CRIAR_REDE" || task.action === "SALVAR_PLANO" ? null : network?.id || null} onSaved={again} onClose={() => setTask(null)} />}
  </div>);
}
