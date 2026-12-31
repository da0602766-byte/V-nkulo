"use client";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import SafeImage from "../../components/SafeImage";
import { navigateDocument } from "../../lib/document-navigation";
import type { CommunityPageData } from "../../lib/public-directory";
import { ask } from "../api";
import { Art, communityColors } from "../central/art";
import ShareSheet from "../central/Share";
import { ini } from "../face";
import { k } from "../k";
import { sendLater } from "../later";
import Page from "../page";
import { say } from "../say";
import Sheet from "../Sheet";
import { Block, Btn, Ic, Icn, Item, Note, Slide, Tag } from "../ui";
import { whenLabel } from "../../lib/live-services";
import { LiveCard } from "../Live";
import { PlaceLogo } from "./Directory";
import { dayOf, fullDay, hourOf, monthOf, weekdayOf } from "./when";

type Cell = CommunityPageData["celulas"][number];
type Open = null | { t: "compartilhar" | "entrar" | "pedir" | "situacao" | "historia" | "celulas" } | { t: "evento"; id: number };
const DAYS: Record<string, string> = { DOM: "Domingo", SEG: "Segunda", TER: "Terça", QUA: "Quarta", QUI: "Quinta", SEX: "Sexta", SAB: "Sábado" };
const phone = (digits: string) => digits.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");

/** Página pública: o que a comunidade liberou, os próximos encontros e como participar. */
export default function Community({ data, out, head, foot, back, canChat = false, enter }: {
  data: CommunityPageData; out: boolean; head?: ReactNode; foot?: ReactNode; back: () => void; canChat?: boolean;
  /** Abre a comunidade por dentro; quem participa de mais de uma troca antes. */
  enter?: (path: string) => void | Promise<void>;
}) {
  const { comunidade: place, historia: story, eventos, celulas, estado, pessoa } = data, colors = communityColors(place.paletteId), address = `/comunidades/${place.slug}`;
  const [request, setRequest] = useState(estado.pedido), [going, setGoing] = useState(estado.inscrito), [open, setOpen] = useState<Open>(null), [now, setNow] = useState(0);
  useEffect(() => { const first = window.setTimeout(() => setNow(Date.now()), 0), timer = window.setInterval(() => setNow(Date.now()), 60_000); return () => { window.clearTimeout(first); window.clearInterval(timer); }; }, []);
  useEffect(() => {
    // O link de um evento compartilhado abre direto no evento.
    const id = Number(/^#evento-(\d+)$/.exec(window.location.hash)?.[1] || 0);
    if (!id || !eventos.some((event) => event.id === id)) return;
    const timer = window.setTimeout(() => setOpen({ t: "evento", id }), 350);
    return () => window.clearTimeout(timer);
  }, [eventos]);
  const waiting = request === "PENDENTE", close = () => setOpen(null);
  const goIn = async (path = "/painel?view=inicio") => {
    if (enter) { await enter(path); return; }
    await ask("/api/pilot/comunidade-ativa", { body: { comunidadeId: place.id }, fallback: "Não foi possível abrir a comunidade agora." });
    navigateDocument(path);
  };
  const login = (hash = "") => navigateDocument(`/login?returnTo=${encodeURIComponent(address + hash)}`);
  const cta = (small = "") => estado.participa ? <Btn c={`k ${small}`} i="home" run={async () => { await goIn(); return false; }}>Abrir minha comunidade</Btn>
    : waiting ? <Btn c={`s ${small}`} i="clock" onClick={() => setOpen({ t: "situacao" })}>Pedido em análise</Btn>
      : <Btn c={small} i="sprout" onClick={() => setOpen({ t: out ? "entrar" : "pedir" })}>Pedir para participar</Btn>;
  const cancel = () => {
    close(); setRequest(null);
    const stop = sendLater(`/api/pilot/comunidades/${place.id}/solicitacao`, "DELETE", {}, { failed: () => setRequest("PENDENTE") });
    say({ i: "x", t: "Pedido cancelado", l: "Desfazer", f: () => { stop(); setRequest("PENDENTE"); } });
  };
  const paragraphs = story?.body.split(/\n\s*\n/).map((line) => line.trim()).filter(Boolean) || [], long = paragraphs.length > 1 || (paragraphs[0]?.length || 0) > 220 || Boolean(story?.mission);
  const event = open?.t === "evento" ? eventos.find((item) => item.id === open.id) : undefined;
  return <Page title={place.nome} back={back} action={cta()}>{head}<div className={k("pgc")}>
    <LiveCard items={data.cultos || []} now={now} />
    <div className={k("cover")} style={{ background: colors[0] }}>{place.bannerUrl ? <SafeImage src={place.bannerUrl} alt="" /> : <Art c={colors} k={place.cover} />}</div>
    <div className={k("prof")}><div className={k("row between")} style={{ alignItems: "flex-end" }}><div className={k("logo")}><div style={{ background: colors[0] }}>{place.logoUrl ? <SafeImage src={place.logoUrl} alt="" /> : ini(place.nome)}</div></div>
      <span className={k("row")} style={{ gap: 8 }}><Btn c="s sml" i="share" onClick={() => setOpen({ t: "compartilhar" })}>Compartilhar</Btn><span className={k("deskact")}>{cta("sml")}</span></span></div>
      <h1 style={{ marginTop: 14 }}>{place.nome}</h1>
      {(place.cidade || place.horarios) && <p className={k("mute row")} style={{ marginTop: 4, gap: 4 }}><Ic n="pin" s={16} />{[place.cidade, place.horarios].filter(Boolean).join(" · ")}</p>}
      <p style={{ marginTop: 12, maxWidth: "56ch", fontSize: 16.5, lineHeight: 1.5, overflowWrap: "anywhere" } as CSSProperties}>{place.descricao || "Esta comunidade ainda está escrevendo a apresentação dela."}{paragraphs[0] && ` ${paragraphs[0].length > 220 ? `${paragraphs[0].slice(0, 200).trimEnd()}…` : paragraphs[0]}`}</p>
      {(story?.foundedYear || long) && <p className={k("mute sm row")} style={{ marginTop: 8, gap: 12 }}>{story?.foundedYear && <span>Desde {story.foundedYear}</span>}{long && <button type="button" className={k("link")} onClick={() => setOpen({ t: "historia" })}>Ler a nossa história</button>}</p>}</div>
    <div className={k("cols")}><div>
      {data.cultos?.length > 0 && <Block t="Cultos ao vivo"><div className={k("list")}>{data.cultos.map((item) => <Item key={item.id} i="play" t={item.titulo} s={whenLabel(item)} href={item.link} />)}</div></Block>}
      {data.pedir && <Block t="Precisa de cuidado?"><div className={k("two askc")}><a className={k("ct")} href={`${data.pedir}?tipo=oracao`}><Ic n="hands" s={30} /><span><b>Pedir oração</b><small>Não precisa de conta</small></span></a><a className={k("ct alt")} href={`${data.pedir}?tipo=visita`}><Ic n="walk" s={30} /><span><b>Pedir visita</b><small>Receba alguém em casa</small></span></a></div></Block>}
      <Block t="Próximos eventos">{eventos.length ? <div className={k("list")}>{eventos.map((item) => <button key={item.id} id={`evento-${item.id}`} type="button" className={k("item")} onClick={() => setOpen({ t: "evento", id: item.id })}><span className={k("date")}><span>{monthOf(item.iniciaEm)}</span><b>{dayOf(item.iniciaEm)}</b></span><span className={k("g")}><b className={k("b")}>{item.titulo}</b><span className={k("mute sm")}>{weekdayOf(item.iniciaEm)}, {hourOf(item.iniciaEm)}</span></span>{going.includes(item.id) ? <Tag c="ok">Você vai</Tag> : <Tag>Aberto</Tag>}</button>)}</div>
        : <p className={k("mute")}>Novos encontros em breve. Volte para acompanhar a programação.</p>}</Block>
      {celulas.length > 0 && <Block t="Células abertas"><button type="button" className={k("row card")} style={{ width: "100%", textAlign: "left" }} onClick={() => setOpen({ t: "celulas" })}><Ic n="circle3" s={24} /><span className={k("g")}><b className={k("b")}>{celulas.length === 1 ? "Uma célula recebe visitantes" : `${celulas.length} células recebem visitantes`}</b><span className={k("mute sm")} style={{ display: "block" }}>Veja o que a liderança liberou e peça para participar</span></span><Ic n="next" s={16} c="mute" /></button></Block>}
      {place.telefone && <Block t="Contato"><div className={k("list")}><Item i="phone" t={phone(place.telefone)} s="Ligar para a comunidade" href={`tel:+55${place.telefone}`} /></div></Block>}</div>
      <aside><Block t="Como participar"><ol className={k("thread")}>{[["Você pede para entrar", "Com uma mensagem, se quiser"], ["A comunidade analisa", "Uma pessoa responsável responde"], ["Você recebe um aviso", "E já entra no mural, células e agenda"]].map(([title, detail], index) => <li key={title} className={k(waiting && index === 0 && "done", waiting && index === 1 && "now")}><span className={k("dt")}>{waiting && index === 0 && <Ic n="check" s={15} />}</span><b className={k("b")}>{title}</b><p className={k("mute sm")}>{detail}</p></li>)}</ol>
        {request === "RECUSADA" && <Note>Seu último pedido não foi aprovado. Você pode enviar outro.</Note>}</Block>
        <details className={k("more2")}><summary><Ic n="lock" s={18} />O que continua privado</summary><p className={k("mute sm")}>Membros e dados pessoais, publicações internas, conteúdo das células, escalas e pedidos de cuidado.</p></details>{foot}</aside></div></div>
    {open?.t === "compartilhar" && <ShareSheet url={`${window.location.origin}${address}`} message={`Conheça a comunidade ${place.nome} no Vínkulo.`} note="Qualquer pessoa com o link vê esta página." canChat={canChat} onClose={close} />}
    {open?.t === "entrar" && <Sheet t="Entre para pedir" onClose={close} foot={<Btn i="right" onClick={() => login()}>Entrar na minha conta</Btn>}><div className={k("row card")}><PlaceLogo place={place} z={52} /><span className={k("g")}><b className={k("b")}>{place.nome}</b><span className={k("mute sm")} style={{ display: "block" }}>Depois de entrar, você volta para esta página</span></span></div></Sheet>}
    {open?.t === "pedir" && <AskSheet name={place.nome} id={place.id} onClose={close} onSent={() => { close(); setRequest("PENDENTE"); say({ snd: "trava", i: "clock", t: "Pedido enviado", s: "Você recebe um aviso com a resposta" }); }} />}
    {open?.t === "situacao" && <Sheet t="Pedido em análise" onClose={close} foot={<Btn c="bad" onClick={cancel}>Cancelar pedido</Btn>}><p>A comunidade <b>{place.nome}</b> recebeu seu pedido. A resposta chega nos seus avisos.</p></Sheet>}
    {open?.t === "historia" && story && <Sheet full t={story.title || "Nossa história"} onClose={close}><div className={k("stack")} style={{ lineHeight: 1.6, overflowWrap: "anywhere" }}>{paragraphs.map((line, index) => <p key={index}>{line}</p>)}{story.mission && <div className={k("card")}><b className={k("b")}>Nosso propósito</b><p style={{ marginTop: 6 }}>{story.mission}</p></div>}</div></Sheet>}
    {open?.t === "celulas" && <CellsSheet cells={celulas} person={pessoa} onClose={close} />}
    {event && <Sheet t={event.titulo} onClose={close} foot={estado.participa ? <Btn i="cal" run={async () => { await goIn(`/painel?view=eventos&evento=${event.id}`); return false; }}>Ver no calendário</Btn>
      : out ? <Btn i="right" onClick={() => login(`#evento-${event.id}`)}>Entrar para se inscrever</Btn> : going.includes(event.id) ? <Btn c="s" i="check" onClick={close}>Inscrição confirmada</Btn>
        : <Btn i="check" run={async () => { await ask(`/api/eventos-publicos/${event.id}/inscricao`, { method: "POST", fallback: "Não foi possível confirmar a inscrição." }); return () => { setGoing((list) => [...list, event.id]); close(); say({ i: "cal", t: "Inscrição confirmada", s: event.titulo }); }; }}>Confirmar inscrição</Btn>}>
      <div className={k("list")}><div className={k("item")}><Icn n="cal" /><span className={k("g")}><b className={k("b")}>{fullDay(event.iniciaEm)}</b><span className={k("mute sm")}>{hourOf(event.iniciaEm)}{event.terminaEm ? ` às ${hourOf(event.terminaEm)}` : ""}</span></span></div>{event.local && <div className={k("item")}><Icn n="pin" /><span className={k("g")}><b className={k("b")}>{event.local}</b></span></div>}</div>
      {event.descricao && <p style={{ marginTop: 12, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{event.descricao}</p>}
      {!out && !estado.participa && !going.includes(event.id) && pessoa && <div style={{ marginTop: 14 }}><Note i="lock">A comunidade recebe seu nome e e-mail, e você aparece como participante de fora.</Note></div>}</Sheet>}
  </Page>;
}

function AskSheet({ id, name, onSent, onClose }: { id: number; name: string; onSent: () => void; onClose: () => void }) {
  const [text, setText] = useState("");
  return <Sheet t={`Participar da ${name}`} onClose={onClose} foot={<Slide onDone={async () => { await ask(`/api/pilot/comunidades/${id}/solicitacao`, { body: { mensagem: text.trim() }, fallback: "Não foi possível enviar o pedido." }); onSent(); }}>Deslize para enviar</Slide>}>
    <label className={k("field")}><span>Mensagem para a comunidade <span className={k("mute")}>(opcional)</span></span><textarea style={{ minHeight: 104 }} maxLength={500} placeholder="Conte como conheceu a comunidade" value={text} onChange={(event) => setText(event.target.value)} /></label>
    <div style={{ marginTop: 14 }}><Note i="lock">A comunidade recebe seu nome, e-mail e esta mensagem. O pedido não libera o acesso na hora.</Note></div>
  </Sheet>;
}

function CellsSheet({ cells, person, onClose }: { cells: Cell[]; person: CommunityPageData["pessoa"]; onClose: () => void }) {
  const [cell, setCell] = useState<Cell | null>(null), [draft, setDraft] = useState({ nome: person?.nome || "", contato: person?.email || "", mensagem: "" });
  const set = (next: Partial<typeof draft>) => setDraft((current) => ({ ...current, ...next })), days = (item: Cell) => item.dias.map((day) => DAYS[day] || day).join(", ");
  if (!cell) return <Sheet t="Células abertas" stepKey="lista" onClose={onClose}><div className={k("list")}>{cells.map((item) => <Item key={item.id} i="circle3" t={item.nome} s={[days(item), item.endereco].filter(Boolean).join(" · ") || "Consulte a liderança"} onClick={() => setCell(item)} />)}</div></Sheet>;
  return <Sheet t={cell.nome} stepKey="celula" onBack={() => setCell(null)} onClose={onClose} foot={<Btn i="send" disabled={!draft.nome.trim() || !draft.contato.trim()} run={async () => {
    await ask(`/api/public/celulas/${cell.id}/solicitar`, { body: { nome: draft.nome.trim(), contato: draft.contato.trim(), mensagem: draft.mensagem.trim() }, fallback: "Não foi possível enviar o pedido." });
    return () => { onClose(); say({ snd: "trava", i: "clock", t: "Pedido enviado", s: "A liderança da célula recebe agora" }); };
  }}>Pedir para participar</Btn>}>
    <p style={{ overflowWrap: "anywhere" }}>{cell.descricao}</p>
    <div className={k("list")} style={{ margin: "8px 0 14px" }}>{[["cal", days(cell) || "Dia a combinar", cell.proximoEncontro ? `Próximo: ${fullDay(cell.proximoEncontro)}, ${hourOf(cell.proximoEncontro)}` : ""], ["pin", cell.endereco || "Local com a liderança", ""], ["people", cell.lider || "Liderança da comunidade", `${cell.membros} ${cell.membros === 1 ? "participante" : "participantes"}`]].map(([icon, title, detail]) => <div key={icon} className={k("item")}><Icn n={icon as "cal"} /><span className={k("g")}><b className={k("b")}>{title}</b>{detail && <span className={k("mute sm")}>{detail}</span>}</span></div>)}</div>
    <div className={k("stack")}><label className={k("field")}><span>Seu nome</span><input maxLength={120} autoComplete="name" value={draft.nome} onChange={(event) => set({ nome: event.target.value })} /></label>
      <label className={k("field")}><span>Contato</span><input maxLength={160} placeholder="WhatsApp ou e-mail" value={draft.contato} onChange={(event) => set({ contato: event.target.value })} /></label>
      <label className={k("field")}><span>Mensagem <span className={k("mute")}>(opcional)</span></span><textarea maxLength={500} placeholder="Conte um pouco sobre você" value={draft.mensagem} onChange={(event) => set({ mensagem: event.target.value })} /></label></div>
  </Sheet>;
}
