"use client";
import { useEffect, useState } from "react";
import { displayCustomValue, readCustomValues } from "../../lib/visitor-spreadsheet";
import { visitorIntegrationGaps } from "../../lib/visitor-care";
import { Av, first } from "../face";
import { k } from "../k";
import { buzz } from "../nav";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { clock, moment } from "../time";
import { Btn, Empty, Hold, Ic, Icn, Note, Tabs, Tag, Wait } from "../ui";
import { age, answer, today, type Pessoa, type Status } from "./data";
import { caretaker, CHANNELS, channelName, dateText, lateReturn, rawText, STATUS, STATUS_KEY, STATUS_TONE, waLink, whenText, type Change, type Contact, type Store } from "./model";

const TABS = [["perfil", "Perfil"], ["caminho", "Caminhada"], ["contatos", "Contatos"]] as const;
const GAP_STEP = (gap: string) => gap.includes("Doa a Doa") ? 2 : 1;
export const talkLater = (person: Pessoa, onContact: () => void) => window.setTimeout(() => say({ i: "chat", t: `Falou com ${first(person.nome)}?`, s: "Guarde o contato na ficha", l: "Registrar", f: onContact, d: 9000 }), 700);

/** Ficha do visitante: em que etapa está, o que combinar e tudo o que já aconteceu. */
export default function VisitorSheet({ store, person: p, onClose, onEdit, onContact, onChange }: { store: Store; person: Pessoa; onClose: () => void; onEdit: (step: number) => void; onContact: () => void; onChange: (action: Change) => void }) {
  const { can } = store;
  const [tab, setTab] = useState<typeof TABS[number][0]>("perfil"), [moving, setMoving] = useState<Status | "">("");
  const raw = p.raw, custom = readCustomValues(raw.campos_personalizados), gaps = visitorIntegrationGaps({ ...raw, celula_id: Number(raw.celula_id) || (p.celula ? 1 : null) } as Parameters<typeof visitorIntegrationGaps>[0]);
  const whatsapp = waLink(p.telefone), at = STATUS.indexOf(moving || p.status), years = age(p.nascimento), who = caretaker(p, store.categories) || rawText(raw, "responsavel_categoria"), late = lateReturn(p);
  const extra = store.fields.filter((field) => custom[field.id] !== undefined && custom[field.id] !== "");
  async function move(next: Status) {
    if (!can.edit || p.arquivado || moving || next === p.status) return;
    const before = p.status, put = (status: Status) => store.save(p, { agora: true, status: STATUS_KEY[status], confirmarDuplicidade: true });
    setMoving(next); buzz(10);
    try {
      await put(next); snd(next === "Integrado" ? "amem" : "ok");
      say({ i: next === "Integrado" ? "star" : "check", t: next === "Integrado" ? `${first(p.nome)} está integrado à comunidade` : `${first(p.nome)}: ${next.toLowerCase()}`, l: "Desfazer", f: () => { void put(before).catch(sayError); } });
    } catch (error) { sayError(error); } finally { setMoving(""); }
  }
  const actions = [
    whatsapp && <a key="z" href={whatsapp} target="_blank" rel="noopener noreferrer" onClick={() => { if (can.contact && !p.arquivado) talkLater(p, onContact); }}><Ic n="chat" />WhatsApp</a>,
    p.telefone && <a key="t" href={`tel:${p.telefone.replace(/[^+\d]/g, "")}`}><Ic n="phone" />Ligar</a>,
    !whatsapp && p.email && <a key="m" href={`mailto:${p.email}`}><Ic n="send" />E-mail</a>,
    can.edit && !p.arquivado && <button key="e" type="button" onClick={() => onEdit(0)}><Ic n="edit" />Editar</button>,
    can.contact && !p.arquivado && <button key="c" type="button" onClick={onContact}><Ic n="note" />Contato</button>,
  ].filter(Boolean);
  const row = (name: string, value: React.ReactNode) => value ? <div><dt>{name}</dt><dd>{value}</dd></div> : null;
  return <Sheet full t="Ficha" onClose={onClose}>
    <div className={k("hero-p")}><Av p={{ nome: p.nome }} z={92} /><h2>{p.nome}</h2><div className={k("row")} style={{ justifyContent: "center", gap: 6, flexWrap: "wrap", marginTop: 8 }}><Tag>{p.tipo}</Tag>{p.categoria && <Tag>{p.categoria}</Tag>}{p.arquivado && <Tag c="bad">Arquivada</Tag>}</div>
      <p className={k("mute")} style={{ marginTop: 8 }}>Chegou {whenText(p.entrada)}{p.recebeu ? `, recebida por ${p.recebeu}` : ""}</p></div>
    {actions.length > 0 && <div className={k("qa")} style={{ gridTemplateColumns: `repeat(${actions.length},1fr)` }}>{actions}</div>}
    <div className={k("vsteps")} role="radiogroup" aria-label="Etapa do acompanhamento">{STATUS.map((item, index) => <button key={item} type="button" role="radio" aria-checked={index === at} disabled={!can.edit || p.arquivado || Boolean(moving)} className={k(index < at && "ok", index === at && "on")} onClick={() => void move(item)}><i>{index < at ? <Ic n="check" s={14} /> : index + 1}</i><span>{item === "Em acompanhamento" ? "Acompanhando" : item}</span></button>)}</div>
    {p.proximaAcao && <div className={k("card vnext", late && "late")}><span className={k("sm mute")}>Próximo passo</span><h3>{p.proximaAcao}</h3><p className={k("sm")}>{p.prazo ? <>Até {dateText(p.prazo)} · <b>{whenText(p.prazo)}</b></> : "Sem prazo combinado"}</p>{can.edit && !p.arquivado && <Btn c="s sml" i="check" run={async () => { await store.change([p], "concluir"); snd("ok"); say({ i: "check", t: "Próximo passo concluído", s: p.nome, l: "Desfazer", f: () => { void store.save(p, { agora: true, proximaAcao: p.proximaAcao, dataProximaAcao: p.prazo || "", confirmarDuplicidade: true }).catch(sayError); } }); }}>Concluir</Btn>}</div>}
    {p.retorno && <div style={{ marginTop: 10 }}><Note i="bell" c={p.retorno.slice(0, 10) <= today() ? "warn" : ""}>Falar de novo em <b>{dateText(p.retorno)}</b> ({whenText(p.retorno)}).</Note></div>}
    <Tabs items={TABS} at={tab} go={setTab} label="Partes da ficha" />
    <div key={tab} className={k("rise")} style={{ paddingTop: 8 }}>
      {tab === "perfil" && <><dl className={k("kv")}>
        {row("Telefone", p.telefone || "Não informado")}{row("E-mail", p.email)}{row("Nascimento", p.nascimento ? `${dateText(p.nascimento)}${years === undefined ? "" : ` · ${years} anos`}` : "Não informado")}
        {row("Chegada", dateText(p.entrada))}{row("Categoria", p.categoria || "Sem categoria")}{row("Quem cuida", who || "Ninguém ainda")}{row("Endereço", rawText(raw, "endereco"))}{row("Parente ou referência", rawText(raw, "parente"))}{row("Quem recebeu", p.recebeu)}
        {extra.map((field) => <div key={field.id}><dt>{field.nome}</dt><dd>{displayCustomValue(custom[field.id], field.tipo)}</dd></div>)}</dl>
        {p.observacoes && <><h3 style={{ margin: "20px 0 8px" }}>Observações</h3><p className={k("pre")}>{p.observacoes}</p></>}
        {(can.archive || can.remove) && <div className={k("stack")} style={{ marginTop: 22, gap: 8 }}>
          {can.archive && (!p.arquivado || can.edit) && <Btn c="s w" i={p.arquivado ? "back" : "out"} onClick={() => onChange(p.arquivado ? "reativar" : "arquivar")}>{p.arquivado ? "Reativar ficha" : "Arquivar ficha"}</Btn>}
          {can.remove && <button type="button" className={k("link")} style={{ color: "var(--bad)", justifyContent: "center" }} onClick={() => onChange("excluir")}><Ic n="trash" s={18} />Excluir para sempre</button>}</div>}</>}
      {tab === "caminho" && <>{gaps.length > 0 && !p.arquivado && <><h3 style={{ margin: "10px 0 8px" }}>O que falta</h3><div className={k("row")} style={{ flexWrap: "wrap", gap: 8 }}>{gaps.map((gap) => can.edit ? <button key={gap} type="button" className={k("chip")} onClick={() => onEdit(GAP_STEP(gap))}>{gap}</button> : <Tag key={gap}>{gap}</Tag>)}</div></>}
        <dl className={k("kv")} style={{ marginTop: 10 }}>{row("Célula", p.celula || "Ainda sem célula")}{row("Ministério", p.ministerio || "Não informado")}{row("Batismo", p.batizado)}{row("Certificado de batismo", p.certificado)}{row("Discipulado", [p.discipulado, rawText(raw, "discipulador")].filter(Boolean).join(" · "))}
          {row("Encontro com Deus", raw.encontro_com_deus ? "Participou" : "Não registrado")}{row("Curso de membros", raw.curso_membros ? "Participou" : "Não registrado")}{row("Oficial", [answer(raw.oficial), rawText(raw, "funcao_oficial")].filter(Boolean).join(" · "))}{row("Doa a Doa", answer(raw.doa_a_doa))}{row("Precisa de apoio", p.apoio)}</dl>
        {raw.doacoes_realizadas && <><h3 style={{ margin: "20px 0 8px" }}>Doações realizadas</h3><p className={k("pre")}>{raw.doacoes_realizadas}</p></>}</>}
      {tab === "contatos" && <History key={`${p.id}:${p.ultimo || ""}`} store={store} person={p} onContact={onContact} />}
    </div>
    <span className={k("vh")}><Tag c={STATUS_TONE[p.status]}>{p.status}</Tag></span>
  </Sheet>;
}

export function History({ store, person, onContact }: { store: Store; person: Pessoa; onContact: () => void }) {
  const [list, setList] = useState<Contact[] | null>(null), [next, setNext] = useState<number | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0);
  const { history, can } = store, { id } = person;
  useEffect(() => {
    if (!can.history) return;
    let on = true;
    history(person).then((result) => { if (on) { setList(result.list); setNext(result.next); setError(""); } }).catch((cause: Error) => { if (on) setError(cause.message); });
    return () => { on = false; }; // A ficha é a mesma enquanto o número dela não muda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, turn, can.history]);
  if (!can.history) return <Empty i="lock" t="Contatos reservados" s="Seu acesso não mostra o histórico de contatos." />;
  if (error) return <Empty i="alert" t="O histórico não abriu" s={error}><Btn c="s sml" onClick={() => setTurn(turn + 1)}>Tentar de novo</Btn></Empty>;
  if (!list) return <Wait label="Buscando os contatos" rows={3} />;
  return <>{can.contact && !person.arquivado && <div style={{ margin: "8px 0 4px" }}><Btn c="s w" i="plus" onClick={onContact}>Registrar contato</Btn></div>}
    {list.length ? <ol className={k("vline")}>{list.map((item) => <li key={item.id}><Icn n={CHANNELS.find((channel) => channel[0] === item.tipo)?.[2] || "note"} s={18} /><div className={k("g")}><b className={k("b")}>{item.resultado}</b><span className={k("mute sm")}>{channelName(item.tipo)} · {moment(item.criado_em).toLocaleDateString("pt-BR", { day: "numeric", month: "long" })}, {clock(item.criado_em)}</span>{item.descricao && <p className={k("pre")}>{item.descricao}</p>}<span className={k("mute xs")}>{item.responsavel_email}{item.proximo_contato ? ` · combinou voltar em ${dateText(item.proximo_contato)}` : ""}</span></div></li>)}</ol>
      : <Empty i="chat" t="Nenhum contato ainda" s="A primeira conversa costuma decidir se a pessoa volta." />}
    {next && <Btn c="s w" run={async () => { const more = await history(person, next); setList((current) => [...(current || []), ...more.list.filter((item) => !(current || []).some((old) => old.id === item.id))]); setNext(more.next); }}>Ver contatos anteriores</Btn>}</>;
}

/** Confirmações de arquivar, reativar e excluir, para uma ou várias fichas. */
export function ChangeSheet({ store, people, action, onClose, onDone }: { store: Store; people: Pessoa[]; action: Change; onClose: () => void; onDone: () => void }) {
  const many = people.length > 1, name = many ? `${people.length} fichas` : people[0].nome, [busy, setBusy] = useState(false);
  const run = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const undo = await store.change(people, action); onDone();
      if (action === "arquivar") say({ snd: "desf", i: "out", t: many ? `${people.length} fichas arquivadas` : `${first(name)} foi para os arquivados`, l: undo ? "Desfazer" : undefined, f: undo || undefined });
      else say({ i: action === "excluir" ? "trash" : "check", t: action === "excluir" ? (many ? `${people.length} fichas excluídas` : "Ficha excluída") : "Ficha de volta à lista", s: many ? undefined : name });
    } catch (error) { sayError(error); setBusy(false); }
  };
  if (action === "excluir") return <Sheet pop t={`Excluir ${name}?`} busy={busy} onClose={onClose} foot={<><Btn c="s" onClick={onClose} disabled={busy}>Voltar</Btn><Hold i="trash" disabled={busy} onDone={() => void run()}>Segure para excluir</Hold></>}><p className={k("mute")}>{store.removeNote}</p><p className={k("mute")} style={{ marginTop: 10 }}>Se só não quer ver na lista, arquive: dá para trazer de volta depois.</p></Sheet>;
  return <Sheet pop t={action === "arquivar" ? `Arquivar ${name}?` : `Reativar ${name}?`} busy={busy} onClose={onClose} foot={<><Btn c="s" onClick={onClose} disabled={busy}>Voltar</Btn><Btn i="check" disabled={busy} onClick={() => void run()}>{action === "arquivar" ? "Arquivar" : "Reativar"}</Btn></>}><p className={k("mute")}>{action === "arquivar" ? "Sai da lista ativa e das pendências. A ficha e o histórico ficam guardados em Arquivados." : "Volta para a lista ativa, em acompanhamento."}</p></Sheet>;
}
