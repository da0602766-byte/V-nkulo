"use client";
import { useState } from "react";
import { face, Av } from "./face";
import { k } from "./k";
import { ministryLook } from "./central/art";
import { say } from "./say";
import Sheet from "./Sheet";
import { cap, daysBetween, moment } from "./time";
import { Btn, Empty, Ic, Opt } from "./ui";

export type TripSchedule = {
  id: number; ministerio_id: number; ministerio_nome: string; ministerio_categoria?: string; titulo: string; inicia_em: string; termina_em: string; local: string; status: string;
  equipes?: { horario_encontro?: string | null }[]; modelo_snapshot?: { chegada?: string };
  designacoes: { id: number; usuario_id: number; nome: string; funcao: string; status: string; is_mine: number }[];
  substitution_candidates?: { voluntarioId: number; usuarioId: number; nome: string; funcao: string; fotoPerfil: string | null }[];
};
/** PENDENTE desfaz o "não posso" enquanto ninguém assumiu o lugar. */
export type Respond = (id: number, status: "CONFIRMADA" | "INDISPONIVEL" | "PENDENTE", substitute?: number) => Promise<void>;
export const answer = (status: "CONFIRMADA" | "INDISPONIVEL" | "PENDENTE", substitute?: number) => status === "PENDENTE" ? { acao: "DESFAZER_RESPOSTA" } : { acao: "RESPONDER", status, ...(status === "INDISPONIVEL" ? substitute ? { substitutoVoluntarioId: substitute } : { semSubstituto: true } : {}) };
export const hour = (date: Date) => date.getMinutes() ? `${date.getHours()}h${String(date.getMinutes()).padStart(2, "0")}` : `${date.getHours()}h`;
export const longDay = (date: Date) => cap(date.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }).replace("-feira", ""));
export const inDays = (date: Date, now: number) => { const left = daysBetween(new Date(now), date); return left <= 0 ? "hoje" : left === 1 ? "amanhã" : `em ${left} dias`; };

/** Cartão da próxima escala: confirmar ou avisar que não pode, sem sair da tela. */
export default function Trip({ schedule, now, respond, open }: { schedule: TripSchedule; now: number; respond: Respond; open: () => void }) {
  const [asking, setAsking] = useState(false);
  const start = moment(schedule.inicia_em), look = ministryLook(schedule.ministerio_categoria), mine = schedule.designacoes.find((item) => Boolean(item.is_mine));
  const at = schedule.equipes?.map((team) => team.horario_encontro).find(Boolean) || schedule.modelo_snapshot?.chegada;
  const meet = at ? `${Number(at.slice(0, 2))}h${at.slice(3) === "00" ? "" : at.slice(3)}` : "";
  const link = { color: "#CDB6FF" };
  return <><div className={k("card dark trip")} style={{ maxWidth: 560 }}>
    <div className={k("hd")}><div className={k("row between")}><span className={k("tag")} style={{ background: "#2B2540", color: "#D9C8FF" }}><Ic n={look.i} s={14} />{schedule.ministerio_nome}</span><span className={k("mute sm")}>{now ? inDays(start, now) : ""}</span></div>
      <div className={k("row")} style={{ alignItems: "flex-end", marginTop: 16, gap: 16 }}><span className={k("d when num")}>{start.toLocaleTimeString("pt-BR", { hour: "numeric", minute: "2-digit" })}</span><div className={k("g")}><b className={k("b")}>{schedule.titulo}</b><span className={k("mute sm")} style={{ display: "block" }}>{longDay(start)}{meet ? ` · chegar às ${meet}` : schedule.local ? ` · ${schedule.local}` : ""}</span></div></div></div>
    <div className={k("ft")}>{mine?.status === "CONFIRMADA"
      ? <div className={k("row between")}><span className={k("row")} style={{ gap: 9, color: "#6FE0AE" }}><Ic n="check" /><b className={k("b")}>Presença confirmada</b></span><button type="button" className={k("link")} style={link} onClick={open}>Ver escala</button></div>
      : mine?.status === "INDISPONIVEL"
        ? <div className={k("row between")}><span className={k("mute")}>Você avisou que não pode. Buscando substituto.</span><button type="button" className={k("link")} style={link} onClick={() => void respond(schedule.id, "PENDENTE").catch((error) => say({ i: "alert", snd: "erro", t: (error as Error).message }))}>Desfazer</button></div>
        : <div className={k("duo")}><Btn c="s" onClick={() => setAsking(true)}>Não posso</Btn>
          <Btn i="check" aria-label="Confirmar minha presença" run={async () => { await respond(schedule.id, "CONFIRMADA"); say({ i: "cal", t: "Presença confirmada", s: meet ? `${cap(start.toLocaleDateString("pt-BR", { weekday: "long" }))}, chegar às ${meet}` : longDay(start), l: "Ver escala", f: open, snd: "ok" }); }}>Confirmar</Btn></div>}</div>
  </div>
    {asking && <Decline schedule={schedule} respond={respond} onClose={() => setAsking(false)} />}</>;
}

export function Decline({ schedule, respond, onClose }: { schedule: TripSchedule; respond: Respond; onClose: () => void }) {
  const [picked, setPicked] = useState(0);
  const people = schedule.substitution_candidates || [];
  const send = (substitute?: number) => async () => {
    await respond(schedule.id, "INDISPONIVEL", substitute);
    return () => { onClose(); say({ i: "swap", t: "Liderança avisada", s: substitute ? "A pessoa indicada recebeu a escala para confirmar" : "Obrigado por avisar com antecedência" }); };
  };
  return <Sheet t="Quem pode ir no seu lugar?" onClose={onClose} foot={<><Btn c="s" run={send()}>Só avisar</Btn>{people.length > 0 && <Btn disabled={!picked} run={send(picked)}>Pedir troca</Btn>}</>}>
    {people.length ? <div className={k("stack")} role="radiogroup" aria-label="Quem pode ir no seu lugar"><p className={k("mute")}>Pessoas ativas no mesmo ministério.</p>
      {people.map((person) => <Opt key={person.voluntarioId} on={picked === person.voluntarioId} go={() => setPicked(person.voluntarioId)}><Av p={face({ nome: person.nome, foto: person.fotoPerfil, id: person.usuarioId })} z={42} /><span className={k("g")}><b className={k("b")}>{person.nome}</b><span className={k("mute sm")} style={{ display: "block" }}>{person.funcao || "Mesmo ministério"}</span></span></Opt>)}</div>
      : <Empty i="people" t="Ninguém disponível agora" s="Avise a liderança e ela cuida da troca." />}
  </Sheet>;
}
