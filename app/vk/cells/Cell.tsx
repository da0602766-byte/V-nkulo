"use client";
import { useState } from "react";
import SafeImage from "../../components/SafeImage";
import { Art } from "../central/art";
import { Av, HqL } from "../face";
import { k } from "../k";
import { useParam, visit } from "../nav";
import Page from "../page";
import { say } from "../say";
import { clock } from "../time";
import { Block, Btn, Empty, Ic, Icn, Item, Tag } from "../ui";
import { artOf, health, HEALTH, leaderFace, meetingDate, memberFace, memberRole, standing, weekly, whenText, type Cell as CellType, type Meeting, type Member, type Report } from "./model";
import { Joining, Spark } from "./parts";
import { HistorySheet, ReportSheet } from "./Report";
import { AddSheet, chat, EditSheet, JoinSheet, MeetingSheet, MeetSheet, MemberSheet, WaitingSheet } from "./Sheets";
import type { Store } from "./store";

type Open = { k: "report"; report?: Report } | { k: "history" } | { k: "join" } | { k: "waiting" } | { k: "add" } | { k: "meet" } | { k: "edit" } | { k: "member"; member: Member } | { k: "meeting"; item: Meeting };
export default function Cell({ store, cell, canChat, start, onBack }: { store: Store; cell: CellType; canChat: boolean; start?: boolean; onBack: () => void }) {
  const [open, setOpen] = useState<Open | null>(start ? { k: "report" } : null);
  const tab = useParam("aba"), asked = Number(useParam("relatorio")) || 0, day = useParam("data") || "";
  const op = cell.can_operate, state = standing(cell), leader = leaderFace(cell), look = artOf(cell), archived = !cell.ativo, status = op && !archived ? health(cell, store.now) : null, bars = weekly(cell, store.now);
  // Links de avisos e relatórios chegam com a aba no endereço.
  const linked: Open | null = op && !archived && tab === "relatorio" ? asked ? { k: "history" } : { k: "report" } : null;
  const shown = open || linked;
  const close = () => { setOpen(null); if (linked) visit({ aba: null, relatorio: null, data: null }, "none", true); };
  const talk = Boolean(canChat && cell.lider_usuario_id && cell.minha_participacao !== "LEADER");
  const main = archived ? store.canManage ? <Btn i="check" run={async () => { await store.act(cell.id, { acao: "REATIVAR" }); say({ i: "check", t: "Célula reativada", s: cell.nome }); }}>Reativar célula</Btn> : null
    : op ? <Btn i="note" onClick={() => setOpen({ k: "report" })}>Relatório do encontro</Btn>
      : state === "mine" ? talk ? <Btn i="chat" onClick={() => chat(cell.lider_usuario_id!)}>Falar com a liderança</Btn> : null
        : state === "waiting" ? <Btn c="s" i="clock" onClick={() => setOpen({ k: "waiting" })}>Aguardando resposta</Btn>
          : <Btn i="sprout" onClick={() => setOpen({ k: "join" })}>Quero participar</Btn>;
  const meetings = [...cell.agenda].sort((a, b) => a.inicia_em.localeCompare(b.inicia_em)).filter((item) => !store.now || meetingDate(item.termina_em).getTime() >= store.now), past = cell.agenda.filter((item) => !meetings.includes(item)).reverse();
  const row = (item: Meeting) => { const date = meetingDate(item.inicia_em); return <button key={item.id} type="button" className={k("item")} onClick={() => setOpen({ k: "meeting", item })}><span className={k("date")}><span>{date.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "").toUpperCase()}</span><b>{String(date.getDate()).padStart(2, "0")}</b></span><span className={k("g")}><b className={k("b")}>{item.titulo}</b><span className={k("mute sm")}>{clock(date.toISOString())} · {item.visibilidade === "PUBLICO" ? "Público" : "Só liderança"}</span></span>{item.lembrete && <Ic n="note" s={18} c="mute" />}</button>; };
  const lead = <><Av p={leader} z={46} on /><span className={k("g")}><b className={k("b")}>{leader.nome}</b><HqL p={leader} x="Lidera a célula" /></span></>;
  const vice = cell.vice_lider_nome && !cell.membros.some((member) => member.role === "VICE_LEADER") ? cell.vice_lider_nome : "";

  return <Page title={cell.nome} back={onBack} action={main}>
    <div className={k("cover")} style={{ background: look.c[0] }}>{cell.foto_capa ? <SafeImage src={cell.foto_capa} alt="" /> : <Art c={look.c} k={look.k} />}</div>
    <div className={k("cols")}><div>
      <div className={k("pagehead")}><div className={k("row")} style={{ gap: 8, flexWrap: "wrap" }}>{cell.rede && <Tag>{cell.rede}</Tag>}{archived && <Tag c="warn">Arquivada</Tag>}{status && <Tag c={HEALTH[status][0]}>{HEALTH[status][1]}</Tag>}</div>
        <h1 style={{ marginTop: 12 }}>{cell.nome}</h1><p>{cell.descricao_publica || "Um grupo pequeno para conversar, orar e caminhar junto."}</p>
        {cell.temas.length > 0 && <div className={k("row")} style={{ gap: 8, flexWrap: "wrap", marginTop: 12 }}>{cell.temas.map((theme) => <Tag key={theme} c="v">{theme}</Tag>)}</div>}
        {main && <div className={k("deskact")} style={{ marginTop: 16 }}>{main}</div>}</div>
      <div className={k("list narrow")}>
        <div className={k("item")}><Icn n="cal" /><span className={k("g")}><b className={k("b")}>{whenText(cell)}</b><span className={k("mute sm")}>Toda semana</span></span></div>
        <div className={k("item")}><Icn n="pin" /><span className={k("g")}><b className={k("b")}>{cell.endereco_publico || "Local a combinar"}</b><span className={k("mute sm")}>{cell.endereco_publico ? "Local do encontro" : "A liderança informa onde é"}</span></span></div>
        {talk ? <button type="button" className={k("item")} aria-label={`Conversar com ${leader.nome}, que lidera a célula`} onClick={() => chat(cell.lider_usuario_id!)}>{lead}<Ic n="chat" s={20} /></button> : <div className={k("item")}>{lead}</div>}
        {vice && <div className={k("item")}><Icn n="star" /><span className={k("g")}><b className={k("b")}>{vice}</b><span className={k("mute sm")}>Vice-líder</span></span></div>}
        {op && cell.observacoes && <div className={k("item")}><Icn n="lock" /><span className={k("g")}><b className={k("b")}>Observações internas</b><span className={k("mute sm")} style={{ whiteSpace: "pre-wrap" }}>{cell.observacoes}</span></span></div>}
      </div>
      {op && cell.solicitacoes.length > 0 && <Joining store={store} items={cell.solicitacoes.map((item) => ({ cell, item }))} />}
      {cell.membros.length > 0 && <Block t="Quem participa" link={op && !archived && <button type="button" className={k("link")} onClick={() => setOpen({ k: "add" })}><Ic n="plus" s={18} />Adicionar</button>}>
        <div className={k("list narrow")}>{cell.membros.map((member) => { const p = memberFace(member); return <div key={member.id} className={k("item")} style={{ minHeight: 60 }}><Av p={p} z={42} /><span className={k("g")}><b className={k("b")}>{member.name}</b><HqL p={p} x={memberRole(member)} /></span>{op && !archived && member.role !== "LEADER" && <button type="button" className={k("ib")} aria-label={`Opções de ${member.name}`} onClick={() => setOpen({ k: "member", member })}><Ic n="more" /></button>}</div>; })}</div></Block>}
      {!cell.membros.length && op && <Block t="Quem participa" link={!archived && <button type="button" className={k("link")} onClick={() => setOpen({ k: "add" })}><Ic n="plus" s={18} />Adicionar</button>}><p className={k("mute")}>Ninguém por aqui ainda.</p></Block>}</div>
      <aside>
        <Block t="Próximos encontros" link={op && !archived && <button type="button" className={k("link")} onClick={() => setOpen({ k: "meet" })}>Marcar</button>}>{meetings.length ? <div className={k("list")}>{meetings.map(row)}</div> : <Empty i="cal" t="Nenhum encontro marcado" s={op ? "Marque o próximo para todo mundo se organizar." : "Quando a liderança marcar, aparece aqui."} />}</Block>
        {past.length > 0 && <Block t="Da última semana"><div className={k("list")}>{past.map(row)}</div></Block>}
        {op && <Block t="Presença recente" link={<button type="button" className={k("link")} onClick={() => setOpen({ k: "history" })}>Relatórios</button>}><button type="button" className={k("row between card")} style={{ width: "100%", textAlign: "left" }} onClick={() => setOpen({ k: "history" })}><Spark bars={bars} /><span style={{ textAlign: "right" }}><b className={k("d num")} style={{ fontSize: 26 }}>{cell.relatorios.find((item) => item.aconteceu)?.presentes ?? 0}</b><span className={k("mute sm")} style={{ display: "block" }}>no último encontro</span></span></button></Block>}
        {op && !archived && <Block t="Ajustes"><div className={k("list")}><Item i="gear" t="Editar célula" s="Capa, dias, horário, endereço e temas" onClick={() => setOpen({ k: "edit" })} /></div></Block>}
      </aside></div>

    {shown?.k === "report" && <ReportSheet key={shown.report?.id || day || "novo"} store={store} cell={cell} report={shown.report} day={shown.report ? "" : /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : ""} onClose={close} onFix={(report) => setOpen({ k: "report", report })} />}
    {shown?.k === "history" && <HistorySheet store={store} cell={cell} only={linked ? asked : 0} onNew={() => setOpen({ k: "report" })} onClose={close} />}
    {shown?.k === "join" && <JoinSheet store={store} cell={cell} onClose={close} />}
    {shown?.k === "waiting" && <WaitingSheet store={store} cell={cell} onClose={close} />}
    {shown?.k === "add" && <AddSheet store={store} cell={cell} onClose={close} />}
    {shown?.k === "meet" && <MeetSheet store={store} cell={cell} onClose={close} />}
    {shown?.k === "meeting" && <MeetingSheet item={shown.item} cell={cell} onClose={close} />}
    {shown?.k === "edit" && <EditSheet store={store} cell={cell} onClose={close} onGone={() => { setOpen(null); onBack(); }} />}
    {shown?.k === "member" && <MemberSheet store={store} cell={cell} member={shown.member} canChat={canChat} onClose={close} />}
  </Page>;
}
