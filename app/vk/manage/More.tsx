"use client";
import { useEffect, useState } from "react";
import type { AppIconName } from "../../components/AppIcon";
import OfflineModeEntry from "../../components/OfflineModeEntry";
import { ask, isAbort } from "../api";
import { k } from "../k";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { cap, moment } from "../time";
import { Btn, Empty, Ic, Note, Tag } from "../ui";
import { Failed, Loading, Section } from "./parts";

type Parking = { ativo: boolean; nomeModulo: string; corDestaque: string; responsavelUsuarioId: number | null; instrucoes: string };
const FIXED: [AppIconName, string, string][] = [["cal", "Agenda", "events"], ["circle3", "Células", "cells"], ["hands", "Pedidos de cuidado", ""], ["chat", "Mensagens", ""]];
/** O que a comunidade usa. Só o Estacionamento liga e desliga. */
export function Modules({ modules, canPark, onParking }: { modules: string[]; canPark: boolean; onParking: (on: boolean) => void }) {
  const [parking, setParking] = useState<Parking | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0), [asking, setAsking] = useState(false), included = modules.includes("parking");
  useEffect(() => {
    if (!canPark || !included) return;
    const controller = new AbortController();
    ask<Parking>("/api/pilot/estacionamento/configuracao", { signal: controller.signal, fallback: "O Estacionamento não respondeu agora." }).then((next) => { setParking(next); setError(""); }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, [canPark, included, turn]);
  const turnTo = async (ativo: boolean) => {
    const next = await ask<Parking>("/api/pilot/estacionamento/configuracao", { method: "PATCH", body: { ...parking, ativo }, fallback: "Não foi possível mudar o Estacionamento." });
    setParking(next); onParking(next.ativo);
  };
  const open = async () => { snd("toque"); try { await turnTo(true); say({ i: "car", t: "Estacionamento ativo" }); } catch (cause) { sayError(cause); } };
  const name = parking?.nomeModulo || "Estacionamento";
  return <Section t="Módulos"><div className={k("list")}>
    {FIXED.map(([icon, label, module]) => <div key={label} className={k("item ln2")}><span className={k("icn")}><Ic n={icon} s={20} /></span><b className={k("b g")}>{label}</b><Tag>{!module || modules.includes(module) ? "Essencial" : "Fora do plano"}</Tag></div>)}
    <div className={k("item ln2")}><span className={k("icn", parking?.ativo && "v")}><Ic n="car" s={20} /></span><span className={k("g")}><b className={k("b")}>{name}</b><span className={k("mute sm")}>{!included ? "Não faz parte do plano atual" : !canPark ? "Quem cuida do estacionamento liga e desliga" : parking ? parking.ativo ? "Reservas, portaria e mapa 3D" : "Pausado, dados guardados" : error || "Consultando"}</span></span>
      {!included ? <Tag>Fora do plano</Tag> : canPark && (parking ? <button type="button" className={k("tog so")} role="switch" aria-checked={parking.ativo} aria-label={name} onClick={() => parking.ativo ? setAsking(true) : void open()}><i /></button> : error && <button type="button" className={k("link")} onClick={() => setTurn(turn + 1)}>Tentar de novo</button>)}</div></div>
    {asking && <Sheet pop t={`Pausar o ${name}?`} onClose={() => setAsking(false)} foot={<><Btn c="s" onClick={() => setAsking(false)}>Manter ativo</Btn><Btn c="bad" run={async () => { await turnTo(false); return () => { setAsking(false); say({ i: "car", t: "Estacionamento pausado", l: "Desfazer", f: () => { void turnTo(true).catch(sayError); } }); }; }}>Pausar</Btn></>}>
      <p>Ninguém consegue reservar vagas ou usar a portaria até você ligar de novo.</p><div style={{ marginTop: 14 }}><Note c="v" i="shield">Mapa, veículos e histórico continuam guardados.</Note></div></Sheet>}
  </Section>;
}

/** Só aparece enquanto o modo offline do aplicativo estiver liberado. */
export const Offline = () => <Section t="Modo offline"><div className="vk-old pilot-dashboard" data-ui-version="v2"><OfflineModeEntry /></div><p className={k("mute sm")} style={{ marginTop: 14 }}>Pedidos de cuidado e conversas não ficam guardados no aparelho.</p></Section>;

const SHIELD: [string, string][] = [["Mural, células e escalas", "Só membros aprovados"], ["Pedidos de cuidado", "Só quem foi escolhido"], ["Telefone", "Só com autorização da pessoa"], ["Página pública", "Qualquer pessoa"]];
export const Privacy = () => <Section t="Privacidade">
  <div className={k("gsh")}><span className={k("esc2")}><Ic n="shield" s={34} /></span><b className={k("d")}>Conteúdo interno protegido</b><span>Esta proteção é obrigatória e não pode ser desligada.</span></div>
  <div className={k("list")} style={{ marginTop: 14 }}>{SHIELD.map(([what, who], index) => <div key={what} className={k("item ln2")}><span className={k("icn")}><Ic n={index === 3 ? "eye" : "lock"} s={19} /></span><b className={k("b g")}>{what}</b><span className={k("mute sm")} style={{ textAlign: "right" }}>{who}</span></div>)}</div>
</Section>;

type Past = { id: number; em: string; texto: string };
const when = (value: string, now: number) => {
  const date = moment(value), today = new Date(now), day = date.toDateString(), before = new Date(now - 86_400_000).toDateString();
  const label = day === today.toDateString() ? "Hoje" : day === before ? "Ontem" : date.toLocaleDateString("pt-BR", { day: "numeric", month: "short", ...(date.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }) }).replace(/\./g, "").replace(/ de /g, " ");
  return `${label}, ${date.getHours()}h${String(date.getMinutes()).padStart(2, "0")}`;
};
/** Quem mudou o quê na gestão. Cuidado pastoral nunca entra nesta lista. */
export function History({ now }: { now: number }) {
  const [list, setList] = useState<Past[] | null>(null), [next, setNext] = useState<number | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    ask<{ itens: Past[]; proximo: number | null }>("/api/pilot/historico", { signal: controller.signal, fallback: "O histórico não abriu agora." }).then((data) => { setList(data.itens); setNext(data.proximo); setError(""); }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, [turn]);
  const more = async () => { const data = await ask<{ itens: Past[]; proximo: number | null }>(`/api/pilot/historico?antes=${next}`, { fallback: "Não foi possível buscar mais." }); setList((current) => [...(current || []), ...data.itens]); setNext(data.proximo); };
  return <Section t="Histórico de ações">{!list ? error ? <Failed error={error} retry={() => setTurn(turn + 1)} /> : <Loading label="Carregando o histórico" rows={6} />
    : list.length ? <><ol className={k("thread")}>{list.map((item) => <li key={item.id} className={k("done")}><span className={k("dt")}><Ic n="check" s={14} /></span><b className={k("b")}>{cap(item.texto)}</b><p className={k("mute sm")}>{when(item.em, now)}</p></li>)}</ol>{next && <Btn c="s sml" run={more}>Ver mais</Btn>}</>
      : <Empty i="list" t="Nada mudou ainda" s="Quando alguém ajustar a comunidade, a ação aparece aqui." />}</Section>;
}
