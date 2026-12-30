"use client";
import { useState } from "react";
import { REQUEST_LOOK, firstName, requestAgo, requestProgress, requestWhen } from "../../lib/request-look";
import { Av, face } from "../face";
import { k } from "../k";
import { say } from "../say";
import Sheet from "../Sheet";
import { Btn, Hold, Ic, Icn, Note, Tag, Tog } from "../ui";
import type { CommunityRequest } from "./model";

type Tracked = Pick<CommunityRequest, "tipo" | "titulo" | "status" | "criado_em" | "operacional_status" | "responsavel_usuario_id" | "responsavel_nome" | "responsavel_foto" | "responsavel_titulo" | "mensagem_atendimento">;
const officer = (item: Tracked) => face({ nome: item.responsavel_nome, foto: item.responsavel_foto, titulo: item.responsavel_titulo, papel: item.responsavel_titulo, id: item.responsavel_usuario_id });

/** Cartão com o andamento: a barra, quem assumiu e a última mensagem. */
export function TrackCard({ item, open }: { item: Tracked; open?: () => void }) {
  const { labels, at, done } = requestProgress(item), look = REQUEST_LOOK[item.tipo], owned = Boolean(item.responsavel_usuario_id);
  const inner = <><div className={k("row")}><Icn n={look.icon} c="v" /><span className={k("g")}><b className={k("b")} style={{ display: "block", lineHeight: 1.25 }}>{item.titulo}</b><span className={k("mute sm")}>{look.label} · {requestAgo(item.criado_em)}</span></span><Tag c={done ? "ok" : "v"}>{labels[at]}</Tag></div>
    <div className={k("track")} role="img" aria-label={`Etapa ${at + 1} de ${labels.length}: ${labels[at]}`}>{labels.map((label, index) => <i key={label} className={k(index <= at ? "on" : index === at + 1 ? "now" : "") || undefined} />)}</div>
    <div className={k("row")} style={{ gap: 9 }}>{owned ? <Av p={officer(item)} z={28} /> : <Ic n={done ? "check" : "clock"} s={20} c="mute" />}
      <span className={k("sm g cut")} style={{ color: "var(--ink2)" }}>{owned ? <><b className={k("b")}>{firstName(item.responsavel_nome)}</b> {item.mensagem_atendimento || "assumiu seu pedido"}</> : item.mensagem_atendimento || (done ? "Pedido concluído" : "Aguardando alguém da equipe assumir")}</span></div></>;
  return open ? <button type="button" className={k("card")} style={{ width: "100%", textAlign: "left", maxWidth: 620 }} onClick={open}>{inner}</button> : <div className={k("card")} style={{ textAlign: "left", maxWidth: 620 }}>{inner}</div>;
}

/** O pedido visto por quem pediu: etapas, conversa, desfecho e exclusão. */
export default function TrackSheet({ item, onClose, onChat, onResolve, onDelete }: {
  item: CommunityRequest; onClose: () => void; onChat: (user: number) => void; onResolve: (testimony: string, share: boolean) => Promise<void>; onDelete: () => void;
}) {
  const [happy, setHappy] = useState(false);
  const { labels, at, done } = requestProgress(item), look = REQUEST_LOOK[item.tipo], owner = item.responsavel_nome, last = labels.length - 1;
  const detail = (index: number) => index === 0 ? "A equipe de cuidado recebeu seu pedido"
    : index === last ? done ? "Obrigado por confiar na sua comunidade" : "Você confirma quando estiver tudo bem"
      : index === 1 ? owner ? `${owner} está cuidando` : index <= at ? "A equipe está acompanhando" : "Aguardando alguém assumir"
        : labels[index] === "Visita marcada" && item.visita_agendada_em ? requestWhen(item.visita_agendada_em) : index <= at ? item.mensagem_atendimento || "A equipe está acompanhando" : "Próxima etapa";
  if (happy) return <Answered prayer={item.tipo === "ORACAO"} onClose={onClose} onBack={() => setHappy(false)} onResolve={onResolve} />;
  const spoken = item.mensagem_atendimento && !(at >= 2 && !done && labels[2] !== "Visita marcada");
  return <Sheet full t="Acompanhar" onClose={onClose} foot={<>
    <Hold c="bad fix" i="trash" onDone={() => { onClose(); onDelete(); }}>Segure</Hold>
    {!done && <Btn i="check" onClick={() => setHappy(true)}>{item.tipo === "ORACAO" ? "Oração atendida" : "Tudo resolvido"}</Btn>}
  </>}>
    <div className={k("row")}><Icn n={look.icon} c="v" /><span className={k("g")}><h2>{item.titulo}</h2><span className={k("mute sm")}>{look.label} · {requestAgo(item.criado_em)}</span></span></div>
    <ol className={k("thread")} style={{ marginTop: 24 }}>{labels.map((label, index) => <li key={label} className={k(index <= at ? "done" : index === at + 1 ? "now" : "") || undefined} aria-current={index === at ? "step" : undefined}>
      <span className={k("dt")}>{index <= at && <Ic n="check" s={15} />}</span><b className={k("b")}>{label}</b><p className={k("mute sm")}>{detail(index)}</p></li>)}</ol>
    {spoken && <div className={k("ev pub")}><div className={k("row sm b")} style={{ gap: 7, marginBottom: 3 }}><Ic n="chat" s={15} />Mensagem da equipe</div>{item.mensagem_atendimento}</div>}
    {item.responsavel_usuario_id && <button type="button" className={k("opt")} onClick={() => onChat(Number(item.responsavel_usuario_id))}><Av p={officer(item)} z={44} on /><span className={k("g")}><b className={k("b")}>Falar com {firstName(owner)}</b><span className={k("mute sm")} style={{ display: "block" }}>Responsável pelo seu pedido</span></span><Ic n="chat" s={20} /></button>}
    <details className={k("det")}><summary className={k("link")}>Ver o que você escreveu</summary><p style={{ whiteSpace: "pre-line" }}>{item.descricao}</p>
      {item.proximo_retorno_em && !done && <Note i="clock">Próximo retorno da equipe: {requestWhen(item.proximo_retorno_em)}</Note>}
      {item.publico_resumo && <Note i="eye">{item.publico_resumo}</Note>}</details>
    {done && <p className={k("mute sm")} style={{ marginTop: 14 }}>Pedidos concluídos somem sozinhos em 30 dias.</p>}
  </Sheet>;
}

function Answered({ prayer, onClose, onBack, onResolve }: { prayer: boolean; onClose: () => void; onBack: () => void; onResolve: (testimony: string, share: boolean) => Promise<void> }) {
  const [text, setText] = useState("");
  const [share, setShare] = useState(false);
  return <Sheet t="Que notícia boa!" onClose={onClose} onBack={onBack} foot={<Btn i="check" run={async () => {
    await onResolve(text.trim(), share && Boolean(text.trim()));
    return () => { onClose(); say({ i: prayer ? "hands" : "check", snd: "amem", t: "Obrigado por contar", s: "A equipe foi avisada" }); };
  }}>Confirmar</Btn>}>
    <div className={k("stack")}><label className={k("field")}><span>Quer contar o que aconteceu? <span className={k("mute")}>(opcional)</span></span><textarea maxLength={2000} value={text} placeholder="Seu testemunho pode animar alguém" onChange={(event) => setText(event.target.value)} /></label>
      <Tog t="Permitir compartilhar com a comunidade" s="Só é publicado com a sua autorização" on={share} go={setShare} /></div>
  </Sheet>;
}
