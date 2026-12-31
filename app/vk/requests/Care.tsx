"use client";
import { useState, type CSSProperties } from "react";
import type { AppIconName } from "../../components/AppIcon";
import { REQUEST_LOOK, firstName, requestAgo, requestWhen } from "../../lib/request-look";
import { Av, face, first, HqL } from "../face";
import { k } from "../k";
import { buzz } from "../nav";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { Btn, Empty, Hold, Ic, Note, Opt, Seg, Tag, Tog } from "../ui";
import { PausePersonSheet } from "./Limits";
import { CONTACT_NAMES, EVENT_NAMES, canCare, finishStatus, localValue, statusName, statusesOf, told, type Assignee, type Row } from "./model";
import type { RequestStore } from "./store";

type View = "" | "pause" | "who" | "date" | "visit" | "status" | "story" | "delete";
const person = (item: Assignee) => face({ id: item.id, nome: item.nome, foto: item.foto, papel: item.papel, titulo: item.funcao === item.papel ? "" : item.funcao });

export async function take(store: RequestStore, row: Row) {
  await store.care(row, "ASSUMIR_ITEM");
  say({ i: "hands", t: "Você assumiu este pedido", s: told(row), l: "Desfazer", f: () => { store.care(row, "DEVOLVER_ITEM").catch(sayError); } });
}

/** Um pedido na mão de quem cuida: ler, assumir, responder, registrar e concluir. */
export default function CareSheet({ row, store, onClose }: { row: Row; store: RequestStore; onClose: () => void }) {
  const [view, setView] = useState<View>("");
  const [kind, setKind] = useState(row.outside ? 1 : 0);
  const [record, setRecord] = useState("NOTA_INTERNA");
  const [text, setText] = useState("");
  const look = REQUEST_LOOK[row.category], people = canCare(row, store.central.assignees), close = () => setView("");
  const lines: [AppIconName, string, string, View | "urgent", boolean?][] = [
    ["people", "Responsável", row.owner?.nome || "Ninguém ainda", "who"],
    ["clock", "Próximo retorno", row.next ? `${row.overdue ? "Era para " : ""}${requestWhen(row.next)}` : row.overdue ? "Atrasado" : "Escolher data", "date", row.overdue],
    ["flag", "Prioridade", row.urgent ? "Urgente" : "Normal", "urgent"],
    ...(row.category === "VISITA" ? [["cal", "Visita", row.visit ? requestWhen(row.visit) : "Marcar data", "visit"] as [AppIconName, string, string, View]] : []),
    ["check", "Situação", statusName(row.status, Boolean(row.owner)), "status"],
    ...(row.final || row.testimony ? [["star", "Testemunho", row.published ? "Compartilhado no mural" : row.testimony ? "Ver o que foi contado" : "Registrar", "story"] as [AppIconName, string, string, View]] : []),
  ];
  const update = (change: Record<string, unknown>) => store.care(row, "ATUALIZAR_ITEM", { status: row.status === "ABERTA" || row.status === "EM_ANALISE" ? "EM_ACOMPANHAMENTO" : row.status, prioridade: row.urgent ? "URGENTE" : "NORMAL", proximoRetornoEm: row.next || "", visitaAgendadaEm: row.visit || "", mensagemAtendimento: "", testemunho: "", testemunhoPermissao: "NAO_INFORMADO", resultado: "", ...change });
  async function finish() {
    const before = row.status;
    await update({ status: finishStatus(row.category), proximoRetornoEm: "" });
    return () => { onClose(); say({ t: "Atendimento concluído", s: "Fica disponível por 30 dias", l: "Desfazer", f: () => { update({ status: ["ABERTA", "EM_ANALISE"].includes(before) ? "EM_ACOMPANHAMENTO" : before }).catch(sayError); } }); };
  }
  const urgent = () => { buzz(8); store.care(row, "AJUSTAR_ITEM", { prioridade: row.urgent ? "NORMAL" : "URGENTE" }).catch(sayError); };
  const type = kind ? record : "ATUALIZACAO_MEMBRO";

  return <><Sheet full t="Pedido" onClose={onClose} foot={row.final ? <Btn c="s" i="edit" onClick={() => setView("status")}>Reabrir ou ajustar</Btn>
    : row.owner ? <><Btn c="s fix" i="swap" onClick={() => setView("who")}>Transferir</Btn><Btn i="check" run={finish}>Concluir</Btn></> : <Btn i="hands" run={() => take(store, row)}>Assumir pedido</Btn>}>
    <div className={k("row")}><Av p={row.person} z={56} /><span className={k("g")}><h2>{row.title}</h2><span className={k("mute sm")}>{row.person.nome} · {look.label} · {requestAgo(row.date)}</span></span></div>
    <p style={{ margin: "16px 0", fontSize: 17, lineHeight: 1.5, whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{row.text}</p>
    <div className={k("row")} style={{ flexWrap: "wrap", gap: 8 }}><Tag c={row.final ? "ok" : "v"}>{statusName(row.status, Boolean(row.owner))}</Tag>{row.urgent && !row.final && <Tag c="bad">Urgente</Tag>}
      {row.phone ? <a className={k("tag ok")} href={`tel:${row.phone.replace(/[^\d+]/g, "")}`}><Ic n="phone" s={14} />{row.phone}</a> : <Tag><Ic n="lock" s={14} />{row.phoneAllowed ? "Sem telefone no perfil" : row.outside ? "Sem telefone" : "Telefone não autorizado"}</Tag>}
      {CONTACT_NAMES[row.contact] && <Tag>{CONTACT_NAMES[row.contact]}</Tag>}{row.preferred && <Tag><Ic n="cal" s={14} />{requestWhen(row.preferred)}</Tag>}{row.availability && <Tag><Ic n="clock" s={14} />{row.availability}</Tag>}</div>
    {row.outside && <div style={{ marginTop: 12 }}><Note i="link">Esta pessoa pediu pelo link e não usa o Vínkulo. {row.phone ? "Fale com ela pelo telefone." : "Ela não deixou telefone."}</Note>{row.phone && <a className={k("btn s w")} style={{ marginTop: 10 }} href={`https://wa.me/${row.phone.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer"><span className={k("lbl")}><Ic n="chat" s={20} />Chamar no WhatsApp</span></a>}</div>}
    {row.audience && <div style={{ marginTop: 12 }}><Note i="eye">{row.audience}</Note></div>}
    <div className={k("list")} style={{ marginTop: 14 }}>{lines.map(([icon, label, value, to, late]) => <button key={label} type="button" className={k("item")} style={{ minHeight: 60 }} aria-haspopup={to === "urgent" ? undefined : "dialog"} onClick={() => (to === "urgent" ? urgent() : setView(to))}>
      <span className={k("icn")} style={{ width: 40, height: 40, borderRadius: 13 }}><Ic n={icon} s={20} /></span><span className={k("g")}><span className={k("mute sm")}>{label}</span><b className={k("b")} style={late ? { color: "var(--bad)" } : undefined}>{value}</b></span><Ic n="next" s={18} c="mute" /></button>)}</div>
    <h3 style={{ margin: "22px 0 10px" }}>Registrar</h3>
    {!row.outside && <Seg label="Quem lê" items={["Para o membro", "Nota interna"]} at={kind} go={setKind} />}
    {kind === 1 && <div className={k("chips wrapc")} style={{ marginTop: 10 }} role="group" aria-label="Tipo de nota">{([["NOTA_INTERNA", "Anotação"], ["TENTATIVA_CONTATO", "Tentei contato"], ...(row.category === "VISITA" ? [["REGISTRO_VISITA", "Fiz a visita"]] : [])] as [string, string][]).map(([id, label]) => <button key={id} type="button" className={k("chip", record === id && "on")} aria-pressed={record === id} onClick={() => setRecord(id)}>{label}</button>)}</div>}
    <div className={k("ev", kind ? "int" : "pub")} style={{ margin: "10px 0 0" }}><div className={k("row sm b")} style={{ gap: 7 }}><Ic n={kind ? "lock" : "eye"} s={17} />{kind ? "Só a equipe autorizada lê" : `${first(row.person.nome)} vai receber e ler`}</div>
      <textarea aria-label="Escreva o registro" rows={2} maxLength={2000} value={text} onChange={(event) => setText(event.target.value)} style={{ width: "100%", border: 0, background: "none", outline: 0, resize: "none", marginTop: 8 }} placeholder={!kind ? "Escreva uma mensagem de cuidado" : record === "TENTATIVA_CONTATO" ? "Como foi a tentativa?" : record === "REGISTRO_VISITA" ? "Como foi a visita?" : "Anote algo para a equipe"} />
      <div style={{ textAlign: "right" }}><Btn c="k sml" disabled={text.trim().length < 3} run={async () => { await store.care(row, "ADICIONAR_EVENTO", { tipo: type, mensagem: text.trim() }); setText(""); say(kind ? { i: "lock", t: record === "NOTA_INTERNA" ? "Nota interna guardada" : "Registro guardado" } : { i: "send", snd: "env", t: "Mensagem enviada ao membro" }); }}>Registrar</Btn></div></div>
    <h3 style={{ margin: "22px 0 10px" }}>Histórico</h3>
    {row.events.length ? row.events.map((event) => { const [name, icon] = EVENT_NAMES[event.tipo] || ["Atualização", "eye"]; return <div key={event.id} className={k("ev", event.tipo === "ATUALIZACAO_MEMBRO" ? "pub" : event.visivel_membro ? "" : "int")}><div className={k("row sm b")} style={{ gap: 7, marginBottom: 3 }}><Ic n={icon} s={15} />{name}<span className={k("mute")} style={{ fontWeight: 400 }}>{firstName(event.autor_nome)}, {requestAgo(event.criado_em)}</span></div><span style={{ overflowWrap: "anywhere" }}>{event.mensagem}</span></div>; }) : <p className={k("mute")}>Nenhum registro ainda.</p>}
    {row.final && row.owner && <button type="button" className={k("link")} style={{ marginTop: 8 }} onClick={() => setView("who")}><Ic n="swap" s={18} />Transferir</button>}
    {store.central.canManageRepositories && !row.outside && row.person.id && row.person.id !== store.central.currentActor.id ? <button type="button" className={k("link")} style={{ marginTop: 14, display: "flex" }} onClick={() => setView("pause")}><Ic n="clock" s={18} />Pausar pedidos desta pessoa</button> : null}
    <button type="button" className={k("link")} style={{ color: "var(--bad)", marginTop: 14 }} onClick={() => setView("delete")}><Ic n="trash" s={18} />Excluir pedido</button>
  </Sheet>
    {view === "who" && <WhoSheet row={row} people={people} store={store} onClose={close} />}
    {view === "date" && <DateSheet title="Próximo retorno" value={row.next} onClose={close} clear={row.next ? "Tirar lembrete" : ""} save={async (value) => { await store.care(row, "AJUSTAR_ITEM", { proximoRetornoEm: value }); say({ i: "clock", t: value ? "Lembrete marcado" : "Lembrete retirado" }); }} />}
    {view === "visit" && <DateSheet title="Quando é a visita?" value={row.visit} days onClose={close} save={async (value) => { await update({ visitaAgendadaEm: value, status: ["ABERTO", "AGUARDANDO_CONTATO", "EM_PROCESSO"].includes(row.status) ? "VISITA_AGENDADA" : row.status }); say({ i: "cal", t: "Visita marcada", s: told(row) }); }} />}
    {view === "status" && <StatusSheet row={row} onClose={close} save={update} />}
    {view === "story" && <StorySheet row={row} actor={store.central.currentActor.id} store={store} save={update} onClose={close} />}
    {view === "pause" && row.person.id && <PausePersonSheet id={row.person.id} name={first(row.person.nome)} onClose={close} />}
    {view === "delete" && <Sheet t="Excluir este pedido?" onClose={close} foot={<><Btn c="s" onClick={close}>Manter pedido</Btn><Hold i="trash" onDone={() => { close(); onClose(); store.remove(row.requestId); }}>Segure para excluir</Hold></>}><p>“{row.title}”, de {row.person.nome}, some com todo o histórico, para a equipe e para quem pediu.</p></Sheet>}
  </>;
}

function WhoSheet({ row, people, store, onClose }: { row: Row; people: Assignee[]; store: RequestStore; onClose: () => void }) {
  const [term, setTerm] = useState("");
  const [extra, setExtra] = useState(false);
  const [busy, setBusy] = useState(0);
  const plain = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const list = people.filter((item) => plain(item.nome).includes(plain(term.trim())));
  async function choose(item: Assignee) {
    if (busy) return;
    setBusy(item.id);
    try {
      if (!extra && !row.owner && item.id === store.central.currentActor.id) await store.care(row, "ASSUMIR_ITEM");
      else await store.care(row, extra ? "ADICIONAR_PARTICIPANTE" : "TRANSFERIR_ITEM", { userId: item.id });
      onClose();
      say(extra ? { p: person(item), t: `${first(item.nome)} entrou neste cuidado`, s: "O responsável continua o mesmo" } : { p: person(item), t: `Pedido com ${first(item.nome)}`, s: "A pessoa recebeu um aviso discreto" });
    } catch (error) { sayError(error); setBusy(0); }
  }
  return <Sheet t="Quem vai cuidar?" busy={Boolean(busy)} onClose={onClose}>
    {people.length > 8 && <label className={k("search")} style={{ marginBottom: 14 }}><Ic n="search" /><input type="search" value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Buscar na equipe" aria-label="Buscar na equipe" /></label>}
    <div className={k("stack")}>{list.map((item) => { const p = person(item), on = row.owner?.id === item.id; return <button key={item.id} type="button" className={k("opt", on && "on")} disabled={Boolean(busy) || (on && !extra)} aria-busy={busy === item.id || undefined} onClick={() => void choose(item)}><Av p={p} z={42} /><span className={k("g")}><b className={k("b")}>{item.nome}</b><HqL p={p} x={on ? "Está cuidando" : p.h ? "" : undefined} /></span></button>; })}
      {!list.length && <Empty i="people" t="Ninguém por aqui" s={term ? "Tente outro nome." : "Dê acesso aos pedidos para mais alguém da liderança."} />}</div>
    {row.owner && people.length > 1 && <div className={k("card")} style={{ padding: "4px 16px", marginTop: 14 }}><Tog t="Só adicionar ao cuidado" s={`${first(row.owner.nome)} continua responsável`} on={extra} go={setExtra} /></div>}
  </Sheet>;
}

function DateSheet({ title, value, days = false, clear, save, onClose }: { title: string; value: string | null; days?: boolean; clear?: string; save: (value: string) => Promise<void>; onClose: () => void }) {
  const [now] = useState(() => new Date());
  const [own, setOwn] = useState(() => (value ? localValue(new Date(/Z$|[+-]\d{2}:\d{2}$/.test(value) ? value : `${value.replace(" ", "T")}Z`)) : ""));
  const [busy, setBusy] = useState(false);
  const at = (offset: number, hour: number) => { const date = new Date(now); date.setDate(date.getDate() + offset); date.setHours(hour, 0, 0, 0); return date; };
  const saturday = (6 - now.getDay() + 7) % 7 || 7;
  const quick: [string, Date][] = days ? [["Amanhã, às 19h", at(1, 19)], ["Sábado, às 10h", at(saturday, 10)], ["Sábado, às 15h", at(saturday, 15)]]
    : [...(now.getHours() < 19 ? [["Hoje, às 19h", at(0, 19)] as [string, Date]] : []), ["Amanhã, às 9h", at(1, 9)], ["Em 3 dias", at(3, 9)], ["Em 1 semana", at(7, 9)]];
  async function choose(next: string) { setBusy(true); try { await save(next); onClose(); } catch (error) { sayError(error); setBusy(false); } }
  return <Sheet t={title} busy={busy} onClose={onClose} foot={own ? <Btn disabled={busy} onClick={() => void choose(new Date(own).toISOString())}>Usar esta data</Btn> : undefined}>
    <div className={k("stack")}>{quick.map(([label, date]) => <button key={label} type="button" className={k("opt")} disabled={busy} onClick={() => void choose(date.toISOString())}><Ic n="clock" /><b className={k("b")}>{label}</b></button>)}
      <label className={k("field")}><span>Outra data</span><input type="datetime-local" value={own} onChange={(event) => setOwn(event.target.value)} /></label>
      {clear && <button type="button" className={k("link")} disabled={busy} onClick={() => void choose("")}>{clear}</button>}</div>
  </Sheet>;
}

function StatusSheet({ row, save, onClose }: { row: Row; save: (change: Record<string, unknown>) => Promise<void>; onClose: () => void }) {
  const list = statusesOf(row.category);
  const [status, setStatus] = useState(list.includes(row.status) ? row.status : "EM_ACOMPANHAMENTO");
  const [text, setText] = useState("");
  return <Sheet t="Situação" onClose={onClose} foot={<Btn run={async () => { await save({ status, mensagemAtendimento: text.trim() }); return () => { onClose(); say({ i: "check", t: "Situação atualizada", s: told(row) }); }; }}>Salvar</Btn>}>
    <div className={k("stack")} role="radiogroup" aria-label="Situação">{list.map((id) => <Opt key={id} on={status === id} go={() => setStatus(id)}><b className={k("b g")}>{statusName(id)}</b></Opt>)}</div>
    {!row.outside && <label className={k("field")} style={{ marginTop: 16 } as CSSProperties}><span>Mensagem para {first(row.person.nome)} <span className={k("mute")}>(opcional)</span></span><textarea maxLength={2000} value={text} placeholder="Ex.: marcamos a visita para sábado, às 15h." onChange={(event) => setText(event.target.value)} /></label>}
    {!row.owner && <div style={{ marginTop: 12 }}><Note i="hands">O pedido passa a ficar com você.</Note></div>}
  </Sheet>;
}

function StorySheet({ row, actor, store, save, onClose }: { row: Row; actor: number; store: RequestStore; save: (change: Record<string, unknown>) => Promise<void>; onClose: () => void }) {
  const [text, setText] = useState(row.testimony);
  const [share, setShare] = useState(row.shareable);
  const mine = Number(row.owner?.id) === actor, changed = text.trim() !== row.testimony.trim() || share !== row.shareable;
  return <Sheet t="Testemunho" onClose={onClose} foot={row.published ? undefined : <><Btn c="s" disabled={!text.trim() || !changed} run={async () => { await save({ testemunho: text.trim(), testemunhoPermissao: share ? "PERMITIR" : "NAO_PERMITIR" }); say({ i: "star", t: "Testemunho guardado" }); }}>Guardar</Btn>
    {mine && <Btn i="mega" disabled={changed || !row.testimony || !row.shareable} run={async () => { await store.setup({ action: "PUBLICAR_TESTEMUNHO", itemId: row.itemId }); await store.refresh(); return () => { onClose(); say({ snd: "pub", i: "mega", t: "Testemunho no mural" }); }; }}>Publicar no mural</Btn>}</>}>
    <div className={k("stack")}><label className={k("field")}><span>O que aconteceu</span><textarea maxLength={2000} readOnly={row.published} value={text} onChange={(event) => setText(event.target.value)} /></label>
      <Tog t="A pessoa autorizou compartilhar" s="Só marque com o sim de quem foi atendido" on={share} disabled={row.published} go={setShare} />
      {row.published ? <Note i="check">Este testemunho já está no mural.</Note> : !mine && <Note>Só quem realizou o atendimento pode publicar no mural.</Note>}</div>
  </Sheet>;
}
