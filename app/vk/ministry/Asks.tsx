"use client";
import { useCallback, useEffect, useState } from "react";
import { ask } from "../api";
import { ministryLook } from "../central/art";
import { Av, first } from "../face";
import { k } from "../k";
import { sendLater } from "../later";
import { say } from "../say";
import Sheet from "../Sheet";
import { agoLong } from "../time";
import { Block, Btn, Ic, Icn, Swipe } from "../ui";

type Received = { ministerioId: number; ministerio: string; usuarioId: number; nome: string; foto: string; em: string };
type Team = { id: number; nome: string; categoria: string; pedido: "PENDENTE" | "RECUSADO" | null };
const URL = "/api/pilot/ministerios/pedidos", keyOf = (item: Received) => `${item.ministerioId}:${item.usuarioId}`;

/** Quem quer servir e onde esta pessoa pode pedir para entrar. Nada vale sem a resposta da liderança. */
export default function Asks({ now, onJoined }: { now: number; onJoined: () => void }) {
  const [data, setData] = useState<{ recebidos: Received[]; equipes: Team[] } | null>(null), [hidden, setHidden] = useState<string[]>([]), [choosing, setChoosing] = useState(false);
  const load = useCallback(async () => { try { setData(await ask<{ recebidos: Received[]; equipes: Team[] }>(URL)); } catch { /* as equipes continuam na tela */ } }, []);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  if (!data) return null;
  const answer = (item: Received, aceitar: boolean) => {
    const key = keyOf(item), back = () => setHidden((list) => list.filter((other) => other !== key));
    setHidden((list) => [...list, key]);
    const cancel = sendLater(URL, "PATCH", { ministerio: item.ministerioId, usuario: item.usuarioId, aceitar }, { done: () => { void load().then(back); if (aceitar) onJoined(); }, failed: () => { back(); void load(); } });
    say({ snd: aceitar ? "ok" : "desf", i: aceitar ? "check" : "x", t: aceitar ? `${first(item.nome)} entrou em ${item.ministerio}` : `${first(item.nome)}: pedido recusado`, s: "A pessoa recebe o aviso em instantes", l: "Desfazer", f: () => { cancel(); back(); } });
  };
  const waiting = data.recebidos.filter((item) => !hidden.includes(keyOf(item))), mine = data.equipes.filter((team) => team.pedido === "PENDENTE");
  const drop = async (team: Team) => { await ask(URL, { method: "DELETE", body: { ministerio: team.id }, fallback: "Não foi possível cancelar o pedido." }); await load(); return () => say({ i: "x", t: "Pedido cancelado", s: team.nome }); };
  const request = async (team: Team) => { await ask(URL, { body: { ministerio: team.id }, fallback: "Não foi possível enviar o pedido." }); await load(); return () => say({ snd: "trava", i: "check", t: "Pedido enviado", s: `A liderança de ${team.nome} já foi avisada` }); };
  return <>
    {waiting.length > 0 && <Block t="Querem servir com vocês"><div className={k("list")} style={{ maxWidth: 560 }}>{waiting.map((item) => <Swipe key={keyOf(item)} c="li" r={{ t: "Aceitar", i: "check", go: () => answer(item, true), bg: "#0B7A53", ink: "#fff" }} l={{ t: "Recusar", i: "x", go: () => answer(item, false), bg: "#C2263F", ink: "#fff" }}><div className={k("item ln2")}><Av p={{ id: item.usuarioId, nome: item.nome, foto: item.foto }} z={42} />
      <span className={k("g")}><b className={k("b")}>{item.nome}</b><span className={k("mute sm")}>{item.ministerio} · {agoLong(item.em, now)}</span></span>
      <button type="button" className={k("ntb n")} onClick={() => answer(item, false)} aria-label={`Recusar ${item.nome} em ${item.ministerio}`}><Ic n="x" s={18} /></button><button type="button" className={k("ntb y")} onClick={() => answer(item, true)} aria-label={`Aceitar ${item.nome} em ${item.ministerio}`}><Ic n="check" s={18} /></button></div></Swipe>)}</div></Block>}
    {data.equipes.length > 0 && <button type="button" className={k("row card srv")} onClick={() => setChoosing(true)}><Icn n="hands" c="v" /><span className={k("g")}><b className={k("b")}>{mine.length ? mine.length === 1 ? `${mine[0].nome} está analisando` : `${mine.length} pedidos em análise` : "Quero servir em uma equipe"}</b><span className={k("mute sm")}>{mine.length ? "Você recebe um aviso com a resposta" : "Peça e a liderança da equipe responde"}</span></span><Ic n="next" s={16} c="mute" /></button>}
    {choosing && <Sheet t="Onde você quer servir?" onClose={() => setChoosing(false)}><p className={k("mute")} style={{ marginBottom: 6 }}>Você entra na equipe depois que a liderança dela aceitar.</p>
      <div className={k("list")}>{data.equipes.map((team) => <div key={team.id} className={k("item ln2")}><Icn n={ministryLook(team.categoria).i} s={20} c={team.pedido === "PENDENTE" ? "v" : ""} /><span className={k("g")}><b className={k("b")}>{team.nome}</b>{team.pedido && <span className={k("mute sm")}>{team.pedido === "PENDENTE" ? "Em análise" : "Não foi aceito desta vez"}</span>}</span>
        {team.pedido === "PENDENTE" ? <Btn c="s sml" run={() => drop(team)}>Cancelar</Btn> : <Btn c="k sml" run={() => request(team)}>{team.pedido ? "Pedir de novo" : "Pedir"}</Btn>}</div>)}</div></Sheet>}
  </>;
}
