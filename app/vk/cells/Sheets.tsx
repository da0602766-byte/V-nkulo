"use client";
import { useRef, useState } from "react";
import SafeImage from "../../components/SafeImage";
import { saveImageOutsidePlatform } from "../../lib/media-upload-client";
import { Art } from "../central/art";
import { Av, face, first, HqL } from "../face";
import { k } from "../k";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { cap, clock } from "../time";
import { Btn, Chips, Empty, Hold, Ic, Icn, Item, Note, Opt, Seg, Tag } from "../ui";
import { artOf, DAYS, dayKey, leaderFace, materials, meetingDate, memberFace, plain, whatsapp, type Cell, type Meeting, type Member } from "./model";
import type { Store } from "./store";

type Base = { store: Store; cell: Cell; onClose: () => void };
export const chat = (userId: number) => window.dispatchEvent(new CustomEvent("vinkulo:open-chat", { detail: { userId } }));

export function JoinSheet({ store, cell, onClose }: Base) {
  const [message, setMessage] = useState(""), [contact, setContact] = useState("");
  const leader = leaderFace(cell);
  return <Sheet t={`Entrar na ${cell.nome}`} onClose={onClose} foot={<Btn i="send" run={async () => {
    await store.act(cell.id, { acao: "SOLICITACAO_CRIAR", autorizacaoContato: true, contato: contact.trim(), mensagem: message.trim() });
    return () => { onClose(); say({ i: "clock", snd: "env", t: "Pedido enviado", s: "Você recebe um aviso com a resposta" }); };
  }}>Enviar pedido</Btn>}><div className={k("stack")}>
    <div className={k("row card")}><Av p={leader} z={46} /><span className={k("g")}><b className={k("b")}>{leader.nome} vai receber seu pedido</b><span className={k("mute sm")} style={{ display: "block" }}>Seu nome, seu contato e a mensagem abaixo</span></span></div>
    <label className={k("field")}><span>Mensagem <span className={k("mute")}>(opcional)</span></span><textarea style={{ minHeight: 96 }} maxLength={500} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Conte como conheceu a célula" /></label>
    <label className={k("field")}><span>WhatsApp ou e-mail <span className={k("mute")}>(opcional)</span></span><input value={contact} maxLength={160} autoComplete="tel" onChange={(event) => setContact(event.target.value)} placeholder="Em branco, vai o e-mail da sua conta" /></label>
  </div></Sheet>;
}
export function WaitingSheet({ store, cell, onClose }: Base) {
  return <Sheet t="Aguardando resposta" onClose={onClose} foot={<Btn c="s" run={async () => {
    await store.act(cell.id, { acao: "SOLICITACAO_CANCELAR", solicitacaoId: cell.solicitacao_id });
    return () => { onClose(); say({ i: "x", t: "Pedido cancelado", s: cell.nome }); };
  }}>Cancelar pedido</Btn>}><div className={k("stack")}><p className={k("mute")}>{first(leaderFace(cell).nome)} recebeu seu pedido para entrar na {cell.nome}. Assim que responder, você recebe um aviso.</p></div></Sheet>;
}

export function MemberSheet({ store, cell, member, onClose, canChat }: Base & { member: Member; canChat: boolean }) {
  const link = whatsapp(member.telefone), userId = member.userId;
  const promote = () => { store.act(cell.id, { acao: "MEMBRO_PROMOVER_VICE", membroId: member.id }).then(() => { onClose(); say({ p: memberFace(member), t: `${first(member.name)} agora é vice-líder`, s: cell.nome }); }).catch(sayError); };
  const remove = () => { const undo = store.remove(cell, member); onClose(); say({ i: "trash", t: `${first(member.name)} saiu da célula`, s: cell.nome, l: "Desfazer", f: undo, d: 5000 }); };
  return <Sheet t={member.name} onClose={onClose}><div className={k("list")}>
    {member.kind === "EXTERNAL" && member.note && <Item i="note" t={member.note} s="Anotação da liderança" end={null} />}
    {member.kind === "COMMUNITY" && userId && member.role !== "VICE_LEADER" && <Item i="star" t="Tornar vice-líder" end={null} onClick={promote} />}
    {canChat && userId ? <Item i="chat" t="Enviar mensagem" end={null} onClick={() => { onClose(); chat(userId); }} /> : null}
    {link && <a className={k("item")} href={link} target="_blank" rel="noopener noreferrer"><Icn n="phone" /><span className={k("g")}><b className={k("b")}>WhatsApp</b><span className={k("mute sm")}>{member.telefone}</span></span></a>}
    {member.email && <Item i="send" t="E-mail" s={member.email} href={`mailto:${member.email}`} end={null} />}
    <Item i="trash" ic="bad" t="Remover da célula" end={null} onClick={remove} />
  </div></Sheet>;
}

export function AddSheet({ store, cell, onClose }: Base) {
  const [outside, setOutside] = useState(!store.canManage), [term, setTerm] = useState(""), [name, setName] = useState(""), [note, setNote] = useState(""), [busy, setBusy] = useState(0);
  const inside = new Set(cell.membros.map((member) => member.userId)), found = store.users.filter((user) => !inside.has(user.id) && plain(user.nome).includes(plain(term.trim())));
  const add = async (id: number, person: string) => {
    if (busy) return;
    setBusy(id);
    try { await store.act(cell.id, { acao: "MEMBRO_ADICIONAR_INTERNO", usuarioId: id }); say({ i: "check", t: `${first(person)} entrou na ${cell.nome}` }); } catch (error) { sayError(error); } finally { setBusy(0); }
  };
  return <Sheet full t="Adicionar à célula" onClose={onClose} foot={outside ? <Btn i="plus" disabled={name.trim().length < 2} run={async () => {
    await store.act(cell.id, { acao: "MEMBRO_ADICIONAR_EXTERNO", nomeExterno: name.trim(), descricaoExterna: note.trim() });
    return () => { onClose(); say({ i: "check", t: `${first(name.trim())} entrou na ${cell.nome}`, s: "Sem conta no Vínkulo" }); };
  }}>Adicionar</Btn> : undefined}><div className={k("stack")}>
    {store.canManage && <Seg label="Quem adicionar" items={["Da comunidade", "De fora"]} at={outside ? 1 : 0} go={(index) => setOutside(index === 1)} />}
    {outside ? <>
      {!store.canManage && <Note i="info">Quem já é da comunidade entra pelo botão “Quero participar” da célula, e você aprova.</Note>}
      <label className={k("field")}><span>Nome completo</span><input value={name} maxLength={120} onChange={(event) => setName(event.target.value)} /></label>
      <label className={k("field")}><span>Anotação <span className={k("mute")}>(opcional)</span></span><input value={note} maxLength={300} placeholder="Contato ou contexto, só a liderança vê" onChange={(event) => setNote(event.target.value)} /></label></> : <>
      <label className={k("search")}><Ic n="search" s={20} /><input type="search" value={term} aria-label="Buscar pessoa" placeholder="Buscar pessoa" onChange={(event) => setTerm(event.target.value)} /></label>
      <div className={k("list")}>{found.slice(0, 60).map((user) => { const p = face({ nome: user.nome, foto_perfil: user.foto_perfil, titulo: user.titulo, papel: user.papel, usuario_id: user.id }); return <button key={user.id} type="button" className={k("item")} disabled={busy > 0} aria-label={`Adicionar ${user.nome}`} onClick={() => void add(user.id, user.nome)}><Av p={p} z={42} /><span className={k("g")}><b className={k("b")}>{user.nome}</b><HqL p={p} /></span><Icn n={busy === user.id ? "clock" : "plus"} s={18} c="v" /></button>; })}</div>
      {!found.length && <Empty i="search" t="Ninguém encontrado" s="Confira o nome ou adicione alguém de fora." />}
      {found.length > 60 && <p className={k("mute sm")}>Mostrando 60 de {found.length}. Digite o nome para achar mais rápido.</p>}</>}
  </div></Sheet>;
}

const time = (value: string) => clock(meetingDate(value).toISOString());
export function MeetingSheet({ item, cell, onClose }: { item: Meeting; cell: Cell; onClose: () => void }) {
  const { rest, links } = materials(item.lembrete || "");
  return <Sheet t={item.titulo} onClose={onClose}><div className={k("stack")}>
    <div className={k("list")}><Item i="cal" t={cap(meetingDate(item.inicia_em).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }))} s={`${time(item.inicia_em)} às ${time(item.termina_em)}`} end={null} />
      {cell.endereco_publico && <Item i="pin" t={cell.endereco_publico} s="Local do encontro" end={null} />}
      <Item i={item.visibilidade === "PUBLICO" ? "people" : "lock"} t={item.visibilidade === "PUBLICO" ? "Público" : "Só liderança"} end={null} /></div>
    {rest && <p style={{ whiteSpace: "pre-wrap" }}>{rest}</p>}
    {links.length > 0 && <div className={k("list")}>{links.map((link) => <a key={link.url} className={k("item")} href={link.url} target="_blank" rel="noopener noreferrer"><Icn n="note" c="v" /><span className={k("g")}><b className={k("b")}>Abrir material</b><span className={k("mute sm")}>{link.host}</span></span></a>)}</div>}
  </div></Sheet>;
}
export function MeetSheet({ store, cell, onClose }: Base) {
  const soon = () => { const date = new Date(store.now || Date.now()), days = DAYS.map(([id]) => id); for (let step = 0; step < 7; step += 1) { const next = new Date(date.getTime() + step * 86400000); if (cell.dias_reuniao.includes(days[next.getDay()])) return dayKey(next); } return dayKey(date); };
  const [title, setTitle] = useState("Encontro da semana"), [day, setDay] = useState(soon), [from, setFrom] = useState("20:00"), [to, setTo] = useState("21:30"), [open, setOpen] = useState(true), [text, setText] = useState("");
  const [busy, setBusy] = useState<string[]>([]);
  const start = new Date(`${day}T${from}`), end = new Date(`${day}T${to}`);
  if (end <= start) end.setDate(end.getDate() + 1);
  return <Sheet full t="Marcar encontro" onClose={onClose} foot={<Btn i="cal" disabled={title.trim().length < 2 || !day || !from || !to} run={async () => {
    setBusy([]);
    const response = await fetch(`/api/pilot/celulas/${cell.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "AGENDA_CRIAR", titulo: title.trim(), iniciaEm: start.toISOString(), terminaEm: end.toISOString(), visibilidade: open ? "PUBLICO" : "PRIVADO", lembrete: text.trim() }) });
    const result = await response.json().catch(() => ({})) as { error?: string; conflicts?: { nome: string; titulo: string }[] };
    if (!response.ok) { if (result.conflicts?.length) setBusy(result.conflicts.map((item) => `${item.nome} está em ${item.titulo}`)); throw new Error(result.error || "Não foi possível marcar o encontro."); }
    void store.retry();
    return () => { onClose(); say({ i: "cal", snd: "ok", t: "Encontro marcado", s: `${cap(start.toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "short" }))}, ${from}` }); };
  }}>Conferir e marcar</Btn>}><div className={k("stack")}>
    <label className={k("field")}><span>Nome do encontro</span><input value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} /></label>
    <label className={k("field")}><span>Dia</span><input type="date" value={day} onChange={(event) => setDay(event.target.value)} /></label>
    <div className={k("duo")}><label className={k("field")}><span>Começa</span><input type="time" value={from} onChange={(event) => setFrom(event.target.value)} /></label><label className={k("field")}><span>Termina</span><input type="time" value={to} onChange={(event) => setTo(event.target.value)} /></label></div>
    <div className={k("stack")} role="radiogroup" aria-label="Quem vê"><Opt on={open} go={() => setOpen(true)}><Icn n="people" /><span className={k("g")}><b className={k("b")}>Público</b><span className={k("mute sm")} style={{ display: "block" }}>Aparece para a comunidade</span></span></Opt><Opt on={!open} go={() => setOpen(false)}><Icn n="lock" /><span className={k("g")}><b className={k("b")}>Só liderança</b><span className={k("mute sm")} style={{ display: "block" }}>Líder, vice-líder e gestão</span></span></Opt></div>
    <label className={k("field")}><span>Lembrete e materiais <span className={k("mute")}>(opcional)</span></span><textarea style={{ minHeight: 92 }} maxLength={500} value={text} onChange={(event) => setText(event.target.value)} placeholder="Texto ou links https dos materiais" /></label>
    {busy.length > 0 && <Note i="alert" c="warn"><b className={k("b")}>Já têm compromisso neste horário</b>{busy.map((line) => <span key={line} style={{ display: "block" }}>{line}</span>)}</Note>}
  </div></Sheet>;
}

export function DaysPick({ value, onChange }: { value: string[]; onChange: (days: string[]) => void }) {
  return <div><div className={k("lab")} style={{ marginBottom: 8 }}>Dias de encontro</div><div className={k("week curto")} role="group" aria-label="Dias de encontro">{DAYS.map(([id, name]) => { const on = value.includes(id); return <button key={id} type="button" aria-pressed={on} className={on ? k("on") : undefined} onClick={() => onChange(on ? value.filter((day) => day !== id) : [...value, id])}>{name}</button>; })}</div></div>;
}
const PUBLIC = "O que você escrever aqui aparece na página pública da comunidade. Não use o endereço da casa de alguém sem permissão.";
export function EditSheet({ store, cell, onClose, onGone }: Base & { onGone: () => void }) {
  const [form, setForm] = useState({ nome: cell.nome, horarioTexto: cell.horario_texto, rede: cell.rede, enderecoPublico: cell.endereco_publico, descricaoPublica: cell.descricao_publica, observacoes: cell.observacoes || "", temas: cell.temas.join(", "), fotoCapa: cell.foto_capa || "" });
  const [days, setDays] = useState(cell.dias_reuniao), [sending, setSending] = useState(false), [leaving, setLeaving] = useState(false);
  const input = useRef<HTMLInputElement>(null), look = artOf(cell);
  const field = (name: keyof typeof form) => ({ value: form[name], onChange: (event: { target: { value: string } }) => setForm((current) => ({ ...current, [name]: event.target.value })) });
  const upload = async (file?: File) => {
    if (!file) return;
    setSending(true);
    try { const saved = await saveImageOutsidePlatform(file, "cell-cover", cell.id); setForm((current) => ({ ...current, fotoCapa: saved.url })); if (saved.storage === "LOCAL") say({ i: "info", t: "Imagem só neste aparelho", s: "Conecte o Google Drive para todos verem a capa" }); }
    catch (error) { sayError(error); } finally { setSending(false); }
  };
  if (leaving) return <Sheet t={`Arquivar ${cell.nome}?`} onClose={onClose} onBack={() => setLeaving(false)} stepKey="arquivar" step={2}><div className={k("stack")}><Note i="alert" c="warn">A célula some para os participantes e os visitantes ligados a ela ficam sem célula. O histórico continua guardado e a gestão pode reativar depois.</Note>
    <Hold i="trash" onDone={() => { store.archive(cell.id).then(() => { onGone(); say({ i: "trash", t: "Célula arquivada", s: cell.nome }); }).catch(sayError); }}>Segure para arquivar</Hold></div></Sheet>;
  return <Sheet full t="Editar célula" onClose={onClose} busy={sending} stepKey="editar" step={1} foot={<Btn disabled={form.nome.trim().length < 2 || !days.length || sending} run={async () => {
    await store.act(cell.id, { acao: "CONFIGURACOES_ATUALIZAR", ...form, nome: form.nome.trim(), diasReuniao: days, temas: form.temas.split(",").map((item) => item.trim()).filter(Boolean) });
    return () => { onClose(); say({ i: "check", t: "Célula atualizada", s: form.nome.trim() }); };
  }}>Salvar</Btn>}><div className={k("stack")}>
    <div className={k("cover")} style={{ height: 132, margin: 0, borderRadius: 22, background: look.c[0] }}>{form.fotoCapa ? <SafeImage src={form.fotoCapa} alt="" /> : <Art c={look.c} k={look.k} />}</div>
    <input ref={input} type="file" accept="image/*" hidden onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void upload(file); }} />
    <div className={k("duo")}><Btn c="s" i="img" disabled={sending} onClick={() => input.current?.click()}>{sending ? "Enviando…" : form.fotoCapa ? "Trocar capa" : "Escolher capa"}</Btn>{form.fotoCapa && <Btn c="s" onClick={() => setForm((current) => ({ ...current, fotoCapa: "" }))}>Tirar capa</Btn>}</div>
    <label className={k("field")}><span>Nome</span><input maxLength={100} {...field("nome")} /></label>
    <DaysPick value={days} onChange={setDays} />
    <div className={k("duo")}><label className={k("field")}><span>Horário</span><input maxLength={120} placeholder="20h" {...field("horarioTexto")} /></label><label className={k("field")}><span>Rede</span><input maxLength={80} placeholder="Rede Azul" {...field("rede")} /></label></div>
    <label className={k("field")}><span>Temas</span><input maxLength={400} placeholder="Família, oração, comunhão" {...field("temas")} /></label>
    <label className={k("field")}><span>Observações internas</span><textarea style={{ minHeight: 76 }} maxLength={1000} placeholder="Só a liderança vê" {...field("observacoes")} /></label>
    <Note i="eye">{PUBLIC}</Note>
    <label className={k("field")}><span>Endereço público</span><input maxLength={240} placeholder="Rua e bairro do encontro" {...field("enderecoPublico")} /></label>
    <label className={k("field")}><span>Descrição pública</span><textarea style={{ minHeight: 92 }} maxLength={700} placeholder="Uma frase para quem procura uma célula perto de casa" {...field("descricaoPublica")} /></label>
    {store.canManage && <button type="button" className={k("link")} style={{ color: "var(--bad)", justifySelf: "start" }} onClick={() => setLeaving(true)}>Arquivar célula</button>}
  </div></Sheet>;
}

/** Criar em três passos curtos: quem lidera, quando acontece e o que é público. */
export function CreateSheet({ store, onClose, onCreated }: { store: Store; onClose: () => void; onCreated: (id: number) => void }) {
  const [step, setStep] = useState(1), [term, setTerm] = useState(""), [lead, setLead] = useState(0), [days, setDays] = useState<string[]>([]);
  const [form, setForm] = useState({ nome: "", horarioTexto: "", rede: "", observacoes: "", enderecoPublico: "", descricaoPublica: "" });
  const field = (name: keyof typeof form) => ({ value: form[name], onChange: (event: { target: { value: string } }) => setForm((current) => ({ ...current, [name]: event.target.value })) });
  const chosen = store.users.find((user) => user.id === lead), found = store.users.filter((user) => user.id !== lead && plain(user.nome).includes(plain(term.trim())));
  const people = [...(chosen ? [chosen] : []), ...found].slice(0, 30);
  return <Sheet full t="Criar célula" step={step} steps={3} onClose={onClose} onBack={step > 1 ? () => setStep(step - 1) : undefined} foot={step < 3 ? <Btn disabled={step === 1 ? form.nome.trim().length < 2 || !lead : !days.length} onClick={() => setStep(step + 1)}>Continuar</Btn> : <Btn i="check" run={async () => {
    const id = await store.create({ ...form, nome: form.nome.trim(), liderUsuarioId: lead, diasReuniao: days });
    return () => { onCreated(id); say({ i: "circle3", snd: "ok", t: `${form.nome.trim()} foi criada`, s: `${first(chosen?.nome || "")} já pode liderar` }); };
  }}>Criar célula</Btn>}>
    {step === 1 && <div className={k("stack")}><h3>Como se chama e quem lidera?</h3><label className={k("field")}><span>Nome da célula</span><input maxLength={100} {...field("nome")} /></label>
      <div className={k("lab")}>Quem lidera</div><label className={k("search")}><Ic n="search" s={20} /><input type="search" value={term} aria-label="Buscar líder" placeholder="Buscar pessoa" onChange={(event) => setTerm(event.target.value)} /></label>
      <div className={k("stack")} role="radiogroup" aria-label="Quem lidera" style={{ gap: 8 }}>{people.map((user) => { const p = face({ nome: user.nome, foto_perfil: user.foto_perfil, titulo: user.titulo, papel: user.papel, usuario_id: user.id }); return <Opt key={user.id} on={lead === user.id} go={() => setLead(user.id)}><Av p={p} z={42} /><span className={k("g")}><b className={k("b")}>{user.nome}</b><HqL p={p} /></span></Opt>; })}</div>
      {!people.length && <p className={k("mute")}>Ninguém com esse nome.</p>}</div>}
    {step === 2 && <div className={k("stack")}><h3>Quando vocês se encontram?</h3><DaysPick value={days} onChange={setDays} />
      <div className={k("duo")}><label className={k("field")}><span>Horário</span><input maxLength={120} placeholder="20h" {...field("horarioTexto")} /></label><label className={k("field")}><span>Rede</span><input maxLength={80} placeholder="Rede Azul" {...field("rede")} /></label></div>
      <label className={k("field")}><span>Observações internas <span className={k("mute")}>(opcional)</span></span><textarea style={{ minHeight: 76 }} maxLength={1000} placeholder="Só a liderança vê" {...field("observacoes")} /></label></div>}
    {step === 3 && <div className={k("stack")}><h3>Quer que apareça na página pública?</h3><Note i="eye">{PUBLIC} Deixe em branco para ela ficar só dentro da comunidade.</Note>
      <label className={k("field")}><span>Endereço público</span><input maxLength={240} placeholder="Rua e bairro do encontro" {...field("enderecoPublico")} /></label>
      <label className={k("field")}><span>Descrição pública</span><textarea style={{ minHeight: 92 }} maxLength={700} placeholder="Uma frase para quem procura uma célula perto de casa" {...field("descricaoPublica")} /></label></div>}
  </Sheet>;
}

export function VerseSheet({ store, onClose }: { store: Store; onClose: () => void }) {
  const [title, setTitle] = useState(store.highlight.titulo), [text, setText] = useState(store.highlight.mensagem);
  return <Sheet t="Mensagem das células" onClose={onClose} foot={<Btn disabled={title.trim().length < 2 || text.trim().length < 2} run={async () => { await store.saveHighlight(title.trim(), text.trim()); return () => { onClose(); say({ i: "check", t: "Mensagem atualizada", s: title.trim() }); }; }}>Salvar</Btn>}><div className={k("stack")}>
    <label className={k("field")}><span>Título ou referência</span><input value={title} maxLength={80} onChange={(event) => setTitle(event.target.value)} /></label>
    <label className={k("field")}><span>Mensagem</span><textarea style={{ minHeight: 110 }} value={text} maxLength={400} onChange={(event) => setText(event.target.value)} /></label></div></Sheet>;
}

export type Filter = { rede: string; status: "" | "mine" | "waiting" | "open" };
export function FilterSheet({ redes, value, onChange, onClose }: { redes: string[]; value: Filter; onChange: (value: Filter) => void; onClose: () => void }) {
  return <Sheet t="Filtrar células" onClose={onClose} foot={<><Btn c="s" onClick={() => onChange({ rede: "", status: "" })}>Limpar</Btn><Btn onClick={onClose}>Ver células</Btn></>}><div className={k("stack")}>
    <div className={k("lab")}>Participação</div><Chips label="Participação" at={value.status} go={(status) => onChange({ ...value, status })} items={[{ id: "", t: "Todas" }, { id: "mine", t: "Já participo" }, { id: "waiting", t: "Aguardando" }, { id: "open", t: "Abertas" }]} />
    {redes.length > 0 && <><div className={k("lab")}>Rede</div><Chips label="Rede" at={value.rede} go={(rede) => onChange({ ...value, rede })} items={[{ id: "", t: "Todas" }, ...redes.map((rede) => ({ id: rede, t: rede }))]} /></>}
  </div></Sheet>;
}

/** Quando há mais de uma célula, primeiro escolhe de qual é o relatório. */
export function PickSheet({ cells, onPick, onClose }: { cells: Cell[]; onPick: (cell: Cell) => void; onClose: () => void }) {
  return <Sheet t="Relatório de qual célula?" onClose={onClose}><div className={k("list")}>{cells.map((cell) => <Item key={cell.id} i="circle3" t={cell.nome} s={leaderFace(cell).nome} end={cell.relatorios.length ? undefined : <Tag c="warn">Sem relatório</Tag>} onClick={() => onPick(cell)} />)}</div></Sheet>;
}
