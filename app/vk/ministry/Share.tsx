"use client";
import { useCallback, useEffect, useState } from "react";
import FileSaveActions from "../../components/FileSaveActions";
import { shareToWhatsAppApp } from "../../lib/androidNativeBridge";
import { ask, isAbort } from "../api";
import { copyText } from "../central/Share";
import { Av, face } from "../face";
import { k } from "../k";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { cap, moment } from "../time";
import { Btn, Count, Empty, Ic, Item, Note, Opt, Seg, Tag, Wait } from "../ui";
import { pdfName, pdfUrl, scheduleImage, toCalendar } from "./files";
import { crew, localInput, type Schedule } from "./model";

/** Guardar um arquivo: no aparelho, no Drive da pessoa ou neste navegador. */
export function SaveSheet({ t, source, file, name, onClose }: { t: string; source?: string; file?: File; name: string; onClose: () => void }) {
  return <Sheet t={t} onClose={onClose}><p className={k("mute")} style={{ marginBottom: 12 }}>Escolha onde guardar.</p><div className="vk-old vk-salvar"><FileSaveActions source={source} file={file} name={name} inlineFeedback /></div></Sheet>;
}
type Doc = { t: string; source?: string; file?: File; name: string };
export function Documents({ schedule }: { schedule: Schedule }) {
  const [doc, setDoc] = useState<Doc | null>(null);
  const image = async () => { try { setDoc({ t: "Imagem para compartilhar", file: await scheduleImage(schedule), name: `escala-${schedule.titulo}.png` }); } catch (error) { sayError(error); } };
  const calendar = () => { try { toCalendar(schedule); say({ i: "cal", t: "Escolha o seu calendário", s: "Confirme o evento para concluir" }); } catch (error) { sayError(error); } };
  return <><div className={k("list")}>
    <Item i="dl" t="Escala em PDF" onClick={() => setDoc({ t: "Escala em PDF", source: pdfUrl(schedule), name: pdfName(schedule) })} end={null} />
    <Item i="dl" t="Imagem para compartilhar" onClick={() => void image()} end={null} />
    <Item i="dl" t="Arquivo de calendário" onClick={calendar} end={null} /></div>
    {doc && <SaveSheet {...doc} onClose={() => setDoc(null)} />}</>;
}

/** Folha de compartilhar: documentos para todos, acesso temporário para quem lidera. */
export function ShareSchedule({ schedule, onClose, onAccess }: { schedule: Schedule; onClose: () => void; onAccess?: () => void }) {
  const url = `${window.location.origin}/painel?view=ministerios&ministry=${schedule.ministerio_id}&schedule=${schedule.id}`;
  return <Sheet t="Compartilhar escala" onClose={onClose}>
    <Documents schedule={schedule} />
    <div className={k("list")}><Item i="link" t="Copiar link" s="Só abre para quem faz parte da escala" end={null} onClick={() => void copyText(url).then(() => onClose())} />
      {onAccess && <Item i="clock" ic="v" t="Acesso temporário" s="Um link por pessoa, com hora para começar e terminar" onClick={onAccess} />}</div>
  </Sheet>;
}

type Created = { id: number; token: string; status: string; recursoLabel: string; beneficiarioNome: string; iniciaEm: string; terminaEm: string };
const when = (value: string) => moment(value).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
function groupMessage(schedule: Schedule, list: Created[]) {
  const head = list[0], url = (item: Created) => `${window.location.origin}/acesso/${item.token}`;
  const about = [`Escala: ${schedule.titulo}`, `Ministério: ${schedule.ministerio_nome}`, `Acesso permitido: ${head.recursoLabel}`, `Início: ${when(head.iniciaEm)}`, `Término: ${when(head.terminaEm)}`];
  return list.length === 1 ? [`Olá, ${head.beneficiarioNome}.`, "", ...about, "Entre com a conta vinculada à escala:", url(head)].join("\n")
    : ["Olá, equipe.", "", ...about, "", "Cada pessoa deve abrir somente o link ao lado do próprio nome:", ...list.flatMap((item, index) => ["", `${index + 1}. ${item.beneficiarioNome}`, url(item)])].join("\n");
}

export function AccessSheet({ schedule, onClose, onBack }: { schedule: Schedule; onClose: () => void; onBack: () => void }) {
  const people = crew(schedule).filter((item) => ["PENDENTE", "CONFIRMADA"].includes(item.status));
  const parking = schedule.ministerio_categoria === "ESTACIONAMENTO" || schedule.ministerio_nome.toLocaleLowerCase("pt-BR").includes("estacionamento");
  const [picked, setPicked] = useState<number[]>(people.length === 1 ? [people[0].id] : []);
  const [resource, setResource] = useState(parking ? 1 : 0);
  const [from, setFrom] = useState(() => localInput(moment(schedule.inicia_em))), [to, setTo] = useState(() => localInput(moment(schedule.termina_em)));
  const [created, setCreated] = useState<Created[]>([]), [message, setMessage] = useState("");
  const one = created.length === 1 ? schedule.designacoes.find((item) => item.nome === created[0].beneficiarioNome) : undefined;
  async function create() {
    const start = Date.parse(from), end = Date.parse(to);
    if (!picked.length) throw new Error("Escolha pelo menos uma pessoa.");
    if (!Number.isFinite(start) || !Number.isFinite(end)) throw new Error("Informe datas e horários válidos.");
    if (end <= start) throw new Error("O término precisa ser depois do início.");
    if (end <= Date.now()) throw new Error("O término da liberação precisa estar no futuro.");
    if (end - start > 31 * 86400000) throw new Error("A liberação pode durar no máximo 31 dias.");
    const result = await ask<{ acessos?: Created[] }>(`/api/pilot/escalas/${schedule.id}/acessos`, { method: "POST", fallback: "Não foi possível criar os acessos.",
      body: { designacaoIds: picked, recurso: resource ? "ESTACIONAMENTO" : "ESCALA_LEITURA", iniciaEm: new Date(start).toISOString(), terminaEm: new Date(end).toISOString() } });
    if (!result.acessos?.length) throw new Error("Não foi possível criar os acessos.");
    const list = result.acessos;
    return () => { setCreated(list); setMessage(groupMessage(schedule, list)); };
  }
  const text = message.trim().slice(0, 6000);
  async function send() {
    if (shareToWhatsAppApp(text)) return;
    const phone = String(one?.telefone || "").replace(/\D/g, "");
    window.open(`https://wa.me/${phone.length >= 10 ? (phone.length <= 11 ? `55${phone}` : phone) : ""}?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  }
  if (created.length) return <Sheet t="Links prontos" onClose={onClose} onBack={() => setCreated([])} stepKey="links" step={2} foot={<><Btn c="s" i="share" onClick={() => void copyText(text, "Mensagem copiada")}>Copiar</Btn><Btn i="phone" onClick={() => void send()}>WhatsApp</Btn></>}>
    <div className={k("stack")}><Note i="lock">Cada link só abre na conta da pessoa escalada e para no horário marcado. Eles aparecem só agora: copie antes de fechar.</Note>
      <label className={k("field")}><span>Mensagem</span><textarea rows={9} maxLength={6000} value={message} onChange={(event) => setMessage(event.target.value)} /></label>
      <div className={k("list")}><Item i="send" t="Telegram" end={null} onClick={() => window.open(`https://t.me/share/url?url=${encodeURIComponent(`${window.location.origin}/acesso/${created[0].token}`)}&text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer")} />
        <Item i="note" t="E-mail" end={null} href={`mailto:?subject=${encodeURIComponent(`Acesso temporário: ${schedule.titulo}`)}&body=${encodeURIComponent(text)}`} />
        {typeof navigator !== "undefined" && "share" in navigator && <Item i="share" t="Outros aplicativos" end={null} onClick={() => void navigator.share({ title: `Acesso temporário: ${schedule.titulo}`, text }).catch(() => undefined)} />}</div>
      {created.length > 1 && <div className={k("list")}>{created.map((item) => <Item key={item.id} i="link" t={item.beneficiarioNome} s="Copiar só este link" end={null} onClick={() => void copyText(`${window.location.origin}/acesso/${item.token}`)} />)}</div>}</div></Sheet>;
  return <Sheet t="Acesso temporário" onClose={onClose} onBack={onBack} stepKey="escolher" step={1} foot={<Btn disabled={!picked.length} run={create}>{picked.length > 1 ? `Criar ${picked.length} links` : "Criar link"}</Btn>}>
    {people.length ? <div className={k("stack")}>
      {parking && <Seg label="O que a pessoa pode ver" items={["Escala", "Estacionamento"]} at={resource} go={setResource} />}
      <div className={k("row between")}><b className={k("b")}>Para quem</b>{people.length > 1 && <button type="button" className={k("link")} onClick={() => setPicked(picked.length === people.length ? [] : people.map((item) => item.id))}>{picked.length === people.length ? "Limpar" : "Todos"}</button>}</div>
      {people.map((item) => <Opt key={item.id} on={picked.includes(item.id)} go={() => setPicked((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id])}><Av p={face(item)} z={42} /><span className={k("g")}><b className={k("b")}>{item.nome}</b><span className={k("mute sm")} style={{ display: "block" }}>{item.funcao}</span></span></Opt>)}
      <label className={k("field")}><span>Começa</span><input type="datetime-local" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
      <label className={k("field")}><span>Termina</span><input type="datetime-local" value={to} onChange={(event) => setTo(event.target.value)} /></label>
      <Note i="shield">O link mostra só {resource ? "o estacionamento" : "esta escala, em leitura"}. Você pode cancelar a qualquer hora no Histórico do ministério.</Note></div>
      : <Empty i="people" t="Ninguém para liberar" s="Escale alguém antes de criar um acesso." />}
  </Sheet>;
}

type Entry = { id: number; beneficiarioNome: string; recursoLabel?: string; status: string; iniciaEm: string; terminaEm: string; criadoEm?: string; scheduleId: number; scheduleTitle: string };
const STATE: Record<string, string> = { PENDENTE: "Aguardando abrir", AGUARDANDO_HORARIO: "Agendado", ATIVO: "Ativo agora", EXPIRADO: "Encerrado", CANCELADO: "Cancelado", NEGADO: "Recusado" };
const live = (entry: Entry) => ["PENDENTE", "AGUARDANDO_HORARIO", "ATIVO"].includes(entry.status);
/** Histórico: escalas publicadas e acessos temporários, do mais novo ao mais antigo. */
export function History({ schedules, onSchedule }: { schedules: Schedule[]; onSchedule: (schedule: Schedule) => void }) {
  const [entries, setEntries] = useState<Entry[] | null>(null), [error, setError] = useState(""), [days, setDays] = useState(30);
  const [open, setOpen] = useState<Entry | null>(null), [keeping, setKeeping] = useState(false);
  const ids = schedules.filter((item) => Boolean(item.can_manage)).map((item) => item.id).join(",");
  const load = useCallback(async (signal?: AbortSignal) => {
    const list = ids ? ids.split(",").map(Number) : [];
    try {
      const results = await Promise.all(list.map(async (id) => ({ id, data: await ask<{ acessos?: Entry[]; retencaoDias?: number }>(`/api/pilot/escalas/${id}/acessos`, { signal, fallback: "O histórico não abriu agora." }) })));
      setDays(results[0]?.data.retencaoDias || 30);
      setEntries(results.flatMap(({ id, data }) => (data.acessos || []).map((entry) => ({ ...entry, scheduleId: id, scheduleTitle: "" }))).sort((left, right) => right.id - left.id));
      setError("");
    } catch (cause) { if (!isAbort(cause)) setError((cause as Error).message); }
  }, [ids]);
  useEffect(() => { const controller = new AbortController(), timer = window.setTimeout(() => void load(controller.signal), 0); return () => { window.clearTimeout(timer); controller.abort(); }; }, [load]);
  if (error) return <Empty i="alert" t="O histórico não abriu" s={error}><Btn c="s sml" run={async () => load()}>Tentar de novo</Btn></Empty>;
  if (!entries) return <Wait label="Carregando histórico" rows={3} />;
  const title = (id: number) => schedules.find((item) => item.id === id)?.titulo || "Escala";
  const rows = [
    ...entries.map((entry) => ({ key: `a${entry.id}`, at: entry.criadoEm || entry.iniciaEm, done: !live(entry), t: `Acesso temporário ${(STATE[entry.status] || "encerrado").toLowerCase()}`, s: `${entry.beneficiarioNome} · ${title(entry.scheduleId)}`, go: () => setOpen(entry) })),
    ...schedules.filter((item) => item.status !== "RASCUNHO").map((item) => ({ key: `e${item.id}`, at: item.criado_em, done: true, t: item.status === "CANCELADA" ? "Escala cancelada" : item.status === "ENCERRADA" ? "Escala encerrada" : item.status === "AGENDADA" ? "Escala agendada" : "Escala publicada", s: item.titulo, go: () => onSchedule(item) })),
  ].sort((left, right) => moment(right.at).getTime() - moment(left.at).getTime()).slice(0, 60);
  return <>
    {rows.length ? <ol className={k("thread")} style={{ marginTop: 6 }}>{rows.map((row) => <li key={row.key} className={k(row.done ? "done" : "now")}><button type="button" className={k("etp")} onClick={row.go}><span className={k("dt")}>{row.done && <Ic n="check" s={14} />}</span><b className={k("b")}>{row.t}</b><span className={k("mute sm")} style={{ display: "block" }}>{row.s}</span></button></li>)}</ol>
      : <Empty i="clock" t="Nada por aqui ainda" s="Escalas publicadas e acessos temporários aparecem aqui." />}
    {ids && <div className={k("list")}><Item i="trash" t="Limpeza automática" s={`Acessos encerrados somem depois de ${days} ${days === 1 ? "dia" : "dias"}`} onClick={() => setKeeping(true)} /></div>}
    {keeping && <Retention days={days} scheduleId={Number(ids.split(",")[0])} onClose={() => setKeeping(false)} onSaved={() => { setKeeping(false); void load(); }} />}
    {open && <Sheet t={open.beneficiarioNome} onClose={() => setOpen(null)} foot={live(open) ? <><Btn c="s" run={async () => { await ask(`/api/pilot/escalas/${open.scheduleId}/acessos/${open.id}`, { method: "DELETE", fallback: "Não foi possível excluir." }); return () => { setOpen(null); void load(); say({ i: "trash", t: "Acesso cancelado e excluído" }); }; }}>Excluir</Btn>
      <Btn c="bad" run={async () => { await ask(`/api/pilot/escalas/${open.scheduleId}/acessos/${open.id}`, { method: "PATCH", body: { acao: "CANCELAR" }, fallback: "Não foi possível cancelar." }); return () => { setOpen(null); void load(); say({ i: "lock", t: "Acesso cancelado", s: "O link parou de funcionar" }); }; }}>Cancelar acesso</Btn></>
      : <Btn c="s" i="trash" run={async () => { await ask(`/api/pilot/escalas/${open.scheduleId}/acessos/${open.id}`, { method: "DELETE", fallback: "Não foi possível excluir." }); return () => { setOpen(null); void load(); say({ i: "trash", t: "Registro excluído" }); }; }}>Excluir registro</Btn>}>
      <div className={k("stack")}><span><Tag c={live(open) ? "ok" : ""}>{STATE[open.status] || cap(open.status.toLowerCase())}</Tag></span><p>{title(open.scheduleId)}{open.recursoLabel ? ` · ${open.recursoLabel}` : ""}</p><p className={k("mute")}>De {when(open.iniciaEm)} até {when(open.terminaEm)}</p></div></Sheet>}
  </>;
}
function Retention({ days, scheduleId, onClose, onSaved }: { days: number; scheduleId: number; onClose: () => void; onSaved: () => void }) {
  const [value, setValue] = useState(days);
  return <Sheet t="Limpeza automática" onClose={onClose} foot={<Btn run={async () => { const result = await ask<{ excluidos?: number }>(`/api/pilot/escalas/${scheduleId}/acessos`, { method: "PATCH", body: { retencaoDias: value }, fallback: "Não foi possível salvar o prazo." }); return () => { onSaved(); say({ t: "Prazo salvo", s: result.excluidos ? `${result.excluidos} registros antigos excluídos` : "A limpeza acontece sozinha" }); }; }}>Salvar prazo</Btn>}>
    <p className={k("mute")} style={{ marginBottom: 16 }}>Por quantos dias guardar os acessos que já terminaram.</p><Count value={value} set={setValue} min={1} max={30} label="dias" unit={value === 1 ? "dia" : "dias"} /></Sheet>;
}
