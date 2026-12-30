"use client";
import { useState } from "react";
import AppIcon from "./AppIcon";
import Sheet from "./Sheet";
import { REQUEST_LOOK, firstName, isFinished, requestAgo, requestProgress, requestWhen, type RequestType } from "../lib/request-look";

export type TrackedRequest = {
  id: number; tipo: RequestType; titulo: string; descricao: string; status: string; criado_em: string;
  operacional_status: string | null; responsavel_nome: string; responsavel_usuario_id: number | null;
  proximo_retorno_em: string | null; visita_agendada_em: string | null; mensagem_atendimento: string;
  publico_resumo: string; is_mine: number;
};

/** O pedido visto por quem pediu: etapa, resposta da equipe, desfecho e exclusão. */
export default function RequestTracker({ item, busy, error, onClose, onConfirm, onDelete, onChat }: {
  item: TrackedRequest; busy: boolean; error: string; onClose: () => void; onChat: (userId: number) => void;
  onConfirm: (testimony: string, permission: string) => void; onDelete: () => void;
}) {
  const [view, setView] = useState<"main" | "answered" | "delete">("main");
  const [testimony, setTestimony] = useState("");
  const [share, setShare] = useState(false);
  const { labels, at, done } = requestProgress(item);
  const look = REQUEST_LOOK[item.tipo];
  const answerable = item.tipo === "ORACAO" && !isFinished(item.operacional_status || item.status);
  const owner = item.responsavel_nome;
  const detail = (index: number) => {
    if (index === 0) return `Enviado ${requestAgo(item.criado_em)}`;
    if (index === labels.length - 1) return done ? "Obrigado por confiar na sua comunidade" : answerable ? "Você confirma quando a resposta chegar" : "A equipe encerra quando tudo estiver bem";
    if (labels[index] === "Assumido") return owner ? `${owner} está cuidando` : "Aguardando alguém assumir";
    if (labels[index] === "Visita marcada") return item.visita_agendada_em ? requestWhen(item.visita_agendada_em) : "A data aparece aqui";
    return index <= at ? "A equipe está acompanhando" : "Próxima etapa";
  };
  const problem = error && <p className="v-note bad" role="alert"><AppIcon name="alert" size={20} /><span>{error}</span></p>;

  if (view === "delete") return <Sheet title="Excluir este pedido?" busy={busy} onClose={onClose} onBack={() => setView("main")}>
    <div className="v-sheet-body rq-body"><p>“{item.titulo}” e todo o histórico somem para você e para a equipe. Não dá para desfazer.</p>{problem}</div>
    <footer className="v-sheet-foot"><button type="button" className="v-btn" disabled={busy} onClick={() => setView("main")}>Manter pedido</button>
      <button type="button" className="v-btn rq-danger" disabled={busy} aria-busy={busy} onClick={onDelete}>{busy ? "Excluindo…" : "Excluir pedido"}</button></footer>
  </Sheet>;

  if (view === "answered") return <Sheet title="Que notícia boa!" busy={busy} onClose={onClose} onBack={() => setView("main")}>
    <div className="v-sheet-body rq-body">
      <label className="v-field"><span>Quer contar o que aconteceu? <small>(opcional)</small></span>
        <textarea value={testimony} rows={4} maxLength={2000} placeholder="Seu testemunho pode animar alguém" onChange={(event) => setTestimony(event.target.value)} /></label>
      {testimony.trim() && <label className="rq-toggle"><span><b>Permitir compartilhar com a comunidade</b><small>{share ? "A equipe poderá publicar no mural" : "Fica só entre você e a equipe"}</small></span>
        <input type="checkbox" role="switch" checked={share} disabled={busy} onChange={(event) => setShare(event.target.checked)} /></label>}
      {problem}
    </div>
    <footer className="v-sheet-foot"><button type="button" className="v-btn act" disabled={busy} aria-busy={busy} onClick={() => onConfirm(testimony, share ? "PERMITIR" : "NAO_PERMITIR")}><AppIcon name="check" size={20} />{busy ? "Confirmando…" : "Confirmar oração atendida"}</button></footer>
  </Sheet>;

  return <Sheet title="Acompanhar" busy={busy} onClose={onClose}>
    <div className="v-sheet-body rq-body">
      <div className="rq-row"><span className="rq-icon v"><AppIcon name={look.icon} size={24} /></span><span><b className="rq-title">{item.titulo}</b><small>{look.label} · {requestAgo(item.criado_em)}</small></span></div>
      <p className="rq-text">{item.descricao}</p>
      <ol className="rq-thread">{labels.map((label, index) => <li key={label} className={index <= at ? "done" : index === at + 1 && !done ? "now" : ""} aria-current={index === at ? "step" : undefined}>
        <i aria-hidden="true">{index <= at && <AppIcon name="check" size={15} />}</i><b>{label}</b><small>{detail(index)}</small></li>)}</ol>
      {item.mensagem_atendimento && <div className="rq-ev pub"><b><AppIcon name="chat" size={16} />Mensagem da equipe</b><p>{item.mensagem_atendimento}</p></div>}
      {item.proximo_retorno_em && !done && <p className="v-note"><AppIcon name="clock" size={20} /><span>Próximo retorno da equipe: {requestWhen(item.proximo_retorno_em)}</span></p>}
      {item.publico_resumo && <p className="v-note"><AppIcon name="eye" size={20} /><span>{item.publico_resumo}</span></p>}
      {owner && item.responsavel_usuario_id && <button type="button" className="rq-option" onClick={() => onChat(Number(item.responsavel_usuario_id))}>
        <span className="rq-icon"><AppIcon name="chat" size={22} /></span><span><b>Falar com {firstName(owner)}</b><small>Responsável pelo seu pedido</small></span><AppIcon name="next" size={18} /></button>}
      {done && <p className="rq-under">Pedidos concluídos saem sozinhos depois de 30 dias.</p>}
      {problem}
    </div>
    {Boolean(item.is_mine) && <footer className="v-sheet-foot">
      <button type="button" className="v-btn rq-trash" disabled={busy} onClick={() => setView("delete")}><AppIcon name="trash" size={20} />Excluir</button>
      {answerable && <button type="button" className="v-btn act" disabled={busy} onClick={() => setView("answered")}><AppIcon name="check" size={20} />Oração atendida</button>}
    </footer>}
  </Sheet>;
}
