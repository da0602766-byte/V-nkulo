"use client";
import AppIcon from "./AppIcon";
import { ministryLook } from "../lib/ministry-look";
import "./ministry-tiles.css";

const ZONE = "America/Sao_Paulo";
const hour = (value: string) => new Date(value).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: ZONE }).replace(/^0/, "");
const day = (value: string) => {
  const text = new Date(value).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: ZONE });
  return text.charAt(0).toUpperCase() + text.slice(1);
};
const dayNumber = (time: number) => Date.parse(new Date(time).toLocaleDateString("en-CA", { timeZone: ZONE })) / 86_400_000;
function distance(value: string, now: number) {
  const days = Math.round(dayNumber(Date.parse(value)) - dayNumber(now));
  return days <= 0 ? "é hoje" : days === 1 ? "é amanhã" : `em ${days} dias`;
}

/** A próxima escala da pessoa, com a resposta ao alcance do polegar. */
export default function NextScheduleCard({ schedule, status, category, meeting, now, busy, onConfirm, onDecline, onOpen }: {
  schedule: { titulo: string; ministerio_nome: string; inicia_em: string; local: string }; status: string; category: string;
  meeting?: string; now: number; busy: boolean; onConfirm: () => void; onDecline: () => void; onOpen: () => void;
}) {
  return <article className="min-next" aria-label="Sua próxima escala">
    <div className="min-next-main">
      <p><span className="min-next-tag"><AppIcon name={ministryLook(category).icon} size={15} />{schedule.ministerio_nome}</span><small>{distance(schedule.inicia_em, now)}</small></p>
      <div><time dateTime={schedule.inicia_em}>{hour(schedule.inicia_em)}</time>
        <span><b>{schedule.titulo}</b><small>{[day(schedule.inicia_em), schedule.local, meeting && `chegar às ${meeting}`].filter(Boolean).join(" · ")}</small></span></div>
    </div>
    <div className="min-next-foot">
      {status === "PENDENTE" ? <>
        <button type="button" disabled={busy} onClick={onDecline}>Não posso</button>
        <button type="button" className="act" disabled={busy} aria-busy={busy} onClick={onConfirm}><AppIcon name="check" size={19} />Confirmar</button>
      </> : <>
        <p className={status === "CONFIRMADA" ? "ok" : ""}><AppIcon name={status === "CONFIRMADA" ? "check" : "swap"} size={19} />{status === "CONFIRMADA" ? "Presença confirmada" : "Você avisou que não pode"}</p>
        <button type="button" className="link" onClick={onOpen}>Ver escala</button>
      </>}
    </div>
  </article>;
}
