"use client";
import { useCallback, useEffect, useState } from "react";
import { ask, isAbort } from "../api";
import { Av, first, HqM, HqPk, LEVELS } from "../face";
import { k } from "../k";
import { sendLater } from "../later";
import { say } from "../say";
import Sheet from "../Sheet";
import { agoLong, moment } from "../time";
import { Btn, Chips, Empty, Ic, Icn, Note, Swipe, Tag } from "../ui";
import { plain } from "../people/model";
import { Failed, Loading, Section } from "./parts";

type Wish = { nivel: number; ministerios: { id: number; nome: string; /** Esta pessoa cuida da equipe e pode responder já. */ decide: boolean }[]; celula: { id: number; nome: string } | null };
type Choice = { nivel?: number; ministerios?: Record<number, "A" | "R"> };
type Entry = { id: number; usuario_id: number; nome: string; email: string; foto_perfil: string | null; mensagem: string; status: "PENDENTE" | "APROVADA" | "RECUSADA"; solicitado_em: string; analisado_em: string | null; desejo: Wish | null };
type Kind = Entry["status"];
/** Respostas que ainda esperam o tempo de desfazer, mesmo se a tela fechar. */
const teamsOf = (item: Entry) => item.desejo?.ministerios.map((team) => team.nome).join(", ") || "";
const sent = new Map<number, Kind>();
const FULL = { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" } as const;

/** Quem quer entrar. A resposta só vai ao servidor depois do tempo de desfazer. */
export default function Entries({ now, onChanged }: { now: number; onChanged: () => void }) {
  const [list, setList] = useState<Entry[] | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0);
  const [kind, setKind] = useState<Kind>("PENDENTE"), [term, setTerm] = useState(""), [open, setOpen] = useState(0), [top, setTop] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    ask<{ solicitacoes: Entry[]; nivelMaximo: number }>("/api/pilot/solicitacoes-entrada", { signal: controller.signal, fallback: "As solicitações não abriram agora." })
      .then((data) => { setTop(data.nivelMaximo); setList(data.solicitacoes.map((item) => ({ ...item, status: sent.get(item.id) || item.status }))); setError(""); })
      .catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, [turn]);

  const mark = useCallback((id: number, status: Kind) => setList((current) => current && current.map((item) => item.id === id ? { ...item, status } : item)), []);
  const answer = (entry: Entry, status: "APROVADA" | "RECUSADA", choice: Choice = {}) => {
    if (sent.has(entry.id)) return;
    sent.set(entry.id, status); setOpen(0); mark(entry.id, status);
    const back = () => { sent.delete(entry.id); mark(entry.id, "PENDENTE"); };
    const cancel = sendLater(`/api/pilot/solicitacoes-entrada/${entry.id}`, "PATCH", status === "APROVADA" ? { acao: "APROVAR", ...choice } : { acao: "RECUSAR" }, { done: () => { sent.delete(entry.id); onChanged(); setTurn((value) => value + 1); }, failed: () => { back(); setTurn((value) => value + 1); } });
    const good = status === "APROVADA";
    say({ snd: good ? "ok" : "desf", i: good ? "check" : "x", t: `${first(entry.nome)}${good ? " entrou na comunidade" : ": pedido recusado"}`, s: good ? `Como ${LEVELS[choice.nivel || 0]}. A pessoa recebe o aviso em instantes` : "O pedido saiu da lista", l: "Desfazer", f: () => { cancel(); back(); } });
  };

  const waiting = list?.filter((item) => item.status === "PENDENTE").length || 0, query = plain(term.trim());
  const shown = (list || []).filter((item) => item.status === kind && (!query || plain(`${item.nome} ${item.email} ${item.mensagem || ""} ${teamsOf(item)}`).includes(query))), entry = list?.find((item) => item.id === open);
  const person = (item: Entry) => ({ id: item.usuario_id, nome: item.nome, foto: item.foto_perfil });
  return <Section t="Solicitações de entrada">
    <label className={k("search")}><Ic n="search" /><input type="search" placeholder="Nome da pessoa" aria-label="Buscar solicitação" value={term} onChange={(event) => setTerm(event.target.value)} /></label>
    <Chips label="Situação" at={kind} go={setKind} items={[{ id: "PENDENTE", t: "Esperando", n: list ? waiting : null }, { id: "APROVADA", t: "Aprovadas" }, { id: "RECUSADA", t: "Recusadas" }]} />
    {!list ? error ? <Failed error={error} retry={() => setTurn(turn + 1)} /> : <Loading label="Carregando as solicitações" rows={3} />
      : <div className={k("list")} style={{ marginTop: 8 }}>{shown.length ? shown.map((item) => item.status === "PENDENTE"
        ? <Swipe key={item.id} c="li" r={{ t: "Aprovar", i: "check", go: () => answer(item, "APROVADA"), bg: "#0B7A53", ink: "#fff" }} l={{ t: "Recusar", i: "x", go: () => answer(item, "RECUSADA"), bg: "#C2263F", ink: "#fff" }}><div className={k("item ln2")}><Av p={person(item)} z={42} />
          <button type="button" className={k("g")} style={{ textAlign: "left", minHeight: 44 }} onClick={() => setOpen(item.id)}><b className={k("b")}>{item.nome}</b><span className={k("mute sm cut")}>{teamsOf(item) ? `Quer servir em ${teamsOf(item)}` : item.mensagem || "Sem mensagem"} · {agoLong(item.solicitado_em, now)}</span></button>
          <button type="button" className={k("ntb n")} onClick={() => answer(item, "RECUSADA")} aria-label={`Recusar ${item.nome}`}><Ic n="x" s={18} /></button><button type="button" className={k("ntb y")} onClick={() => answer(item, "APROVADA")} aria-label={`Aprovar ${item.nome}`}><Ic n="check" s={18} /></button></div></Swipe>
        : <button key={item.id} type="button" className={k("item ln2")} onClick={() => setOpen(item.id)}><Av p={person(item)} z={42} /><span className={k("g")}><b className={k("b")}>{item.nome}</b><span className={k("mute sm")}>{agoLong(item.analisado_em || item.solicitado_em, now)}</span></span><Tag c={item.status === "APROVADA" ? "ok" : "bad"}>{item.status === "APROVADA" ? "Aprovada" : "Recusada"}</Tag></button>)
        : query ? <p className={k("mute")} style={{ padding: "22px 4px" }}>Ninguém com esse nome.</p>
          : kind === "PENDENTE" ? <Empty i="people" t="Tudo respondido" s="Novos pedidos aparecem nesta lista." /> : <Empty i="people" t="Nada aqui" s="Registros respondidos somem depois de 24 horas." />}</div>}
    <p className={k("mute sm")} style={{ marginTop: 14 }}>Depois da resposta, o pedido some desta lista em 24 horas.</p>
    {entry && <Detail key={entry.id} entry={entry} now={now} top={top} onClose={() => setOpen(0)} answer={answer} />}
  </Section>;
}

/** Uma pessoa por vez: o que ela informou e como entra. */
function Detail({ entry, now, top, onClose, answer }: { entry: Entry; now: number; top: number; onClose: () => void; answer: (entry: Entry, status: "APROVADA" | "RECUSADA", choice?: Choice) => void }) {
  const [level, setLevel] = useState(0), [teams, setTeams] = useState<Record<number, "A" | "R">>({}), wish = entry.desejo, waiting = entry.status === "PENDENTE";
  const turn = (id: number, value: "A" | "R") => { const next = { ...teams }; if (next[id] === value) delete next[id]; else next[id] = value; setTeams(next); };
  return <Sheet t={entry.nome} onClose={onClose} foot={waiting ? <><Btn c="bad" onClick={() => answer(entry, "RECUSADA")}>Recusar</Btn><Btn i="check" onClick={() => answer(entry, "APROVADA", { ...(level ? { nivel: level } : {}), ministerios: teams })}>{level ? `Receber como ${LEVELS[level]}` : "Aprovar"}</Btn></> : undefined}>
    <p className={k("mute")}>Pediu para entrar {agoLong(entry.solicitado_em, now)}</p>
    <div className={k("card")} style={{ marginTop: 14 }}><p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{entry.mensagem || "Não deixou mensagem."}</p></div>
    {waiting && <>{(top > 0 || Boolean(wish?.nivel)) && <><div className={k("lab")} style={{ margin: "18px 0 8px" }}>Entra como</div>
      {Boolean(wish?.nivel) && <div className={k("row")} style={{ gap: 10, marginBottom: 10 }}><HqM h={wish!.nivel} z={30} /><span className={k("sm")}>Disse que hoje é <b>{LEVELS[wish!.nivel]}</b></span></div>}
      {top > 0 ? <HqPk value={level} to={top} onPick={setLevel} label="Entra como" /> : <p className={k("mute sm")}>Entra como Membro. Quem cuida da hierarquia pode mudar depois.</p>}</>}
      {wish && wish.ministerios.length > 0 && <><div className={k("lab")} style={{ margin: "18px 0 4px" }}>Quer servir em</div><div className={k("list")}>{wish.ministerios.map((team) => <div key={team.id} className={k("item ln2")}><Icn n="flag" s={20} /><span className={k("g")}><b className={k("b")}>{team.nome}</b><span className={k("mute sm")}>{teams[team.id] === "A" ? "Entra na equipe agora" : teams[team.id] === "R" ? "Não entra nesta equipe" : "A liderança da equipe responde"}</span></span>
        {team.decide && <><button type="button" className={k("ntb n", teams[team.id] === "R" && "on")} aria-pressed={teams[team.id] === "R"} aria-label={`Não aceitar em ${team.nome}`} onClick={() => turn(team.id, "R")}><Ic n="x" s={18} /></button><button type="button" className={k("ntb y", teams[team.id] === "A" && "on")} aria-pressed={teams[team.id] === "A"} aria-label={`Aceitar em ${team.nome}`} onClick={() => turn(team.id, "A")}><Ic n="check" s={18} /></button></>}</div>)}</div></>}
      {wish?.celula && <div style={{ marginTop: 14 }}><Note i="circle3">Também quer participar da célula <b>{wish.celula.nome}</b>. A liderança dela recebe o pedido quando você aprovar.</Note></div>}</>}
    <p className={k("mute sm")} style={{ marginTop: 14, overflowWrap: "anywhere" }}>{entry.email}<br />{moment(entry.solicitado_em).toLocaleString("pt-BR", FULL)}</p></Sheet>;
}
