"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useWorkspaceDraft } from "../../components/WorkspaceDrafts";
import { ask, isAbort } from "../api";
import { ACCESS_ICON } from "../Hier";
import { k } from "../k";
import { say } from "../say";
import Sheet from "../Sheet";
import { agoLong } from "../time";
import { Block, Btn, Ic, Icn, Note, Opt, Tag } from "../ui";
import { ACCESS, startsAt, useLadder, type Levels } from "./Ladder";
import { Section, Failed, Loading, type Actions } from "./parts";

type Settings = { active: boolean; version: number; levels: Levels; modules: string[]; administrators: number; history: { changed: number; at: string; by: string }[] };
type Impact = { affected: number; gains: Record<string, number>; losses: Record<string, number>; overrides: number };
type Saved = { version: number; cleared: number; notified: number };
const people = (total: number) => `${total} ${total === 1 ? "pessoa" : "pessoas"}`;
const send = <T,>(body: unknown) => ask<T>("/api/pilot/hierarquia", { method: "PATCH", body, fallback: "Não foi possível salvar as permissões." });

/** O que cada nível pode fazer. Nada vale antes de a assinante conferir e salvar. */
export default function Hierarchy({ now }: { now: number }) {
  const [data, setData] = useState<Settings | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    ask<Settings>("/api/pilot/hierarquia", { signal: controller.signal, fallback: "A hierarquia não abriu agora." })
      .then((next) => { if (!next.levels || !next.history) throw new Error("Só a assinante da comunidade define a hierarquia."); setData(next); setError(""); })
      .catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, [turn]);
  const reload = useCallback(() => setTurn((value) => value + 1), []);
  if (!data) return <Section t="Hierarquia e permissões" s="Quem está acima também pode o que está abaixo.">{error ? <Failed error={error} retry={reload} /> : <Loading label="Carregando a hierarquia" />}</Section>;
  return <Editor key={`${data.version}:${turn}`} data={data} now={now} reload={reload} />;
}

function Editor({ data, now, reload }: { data: Settings; now: number; reload: () => void }) {
  const [draft, setDraft] = useState<Levels>(data.levels), [impact, setImpact] = useState<Impact | null>(null), [keep, setKeep] = useState(false);
  const { stairs, editor } = useLadder({ levels: draft, onChange: setDraft, modules: data.modules });
  const changed = Object.keys(ACCESS).filter((key) => data.levels[key] !== draft[key]), busy = useRef(false);
  useWorkspaceDraft(changed.length > 0, "Hierarquia e permissões");

  const review = async () => { const next = await send<Impact>({ levels: draft, preview: true }); return () => { setKeep(false); setImpact(next); }; };
  const save = async () => {
    const saved = await send<Saved>({ levels: draft, version: data.version, excecoes: impact?.overrides && !keep ? "SEGUIR" : "MANTER" });
    return () => {
      setImpact(null); reload();
      // Desfazer só aparece quando dá para voltar exatamente ao que era.
      const back = data.active && !saved.cleared;
      say({ snd: "trava", i: "medalha", t: data.active ? "Permissões atualizadas" : "Hierarquia ativada", s: saved.notified ? `${people(saved.notified)} ${saved.notified === 1 ? "avisada" : "avisadas"}` : "Ninguém precisou de aviso", d: 6500,
        ...(back ? { l: "Desfazer", f: () => { if (busy.current) return; busy.current = true; void send({ levels: data.levels, version: saved.version, excecoes: "MANTER" }).then(() => { say({ snd: "desf", i: "check", t: "Permissões como estavam" }); }).catch((cause) => say({ snd: "erro", i: "alert", t: (cause as Error).message })).finally(() => { busy.current = false; reload(); }); } } : {}) });
    };
  };
  const discard = () => { setDraft(data.levels); say({ i: "x", t: "Mudanças descartadas" }); };
  const actions: Actions = changed.length ? { main: <Btn i="check" run={review}>Salvar mudanças</Btn>, side: <Btn c="s" onClick={discard}>Descartar</Btn> } : !data.active ? { main: <Btn i="medalha" run={review}>Ativar hierarquia</Btn> } : null;
  const listed = Object.keys(ACCESS).filter((key) => changed.includes(key) || (impact && (impact.gains[key] || impact.losses[key])));
  return <Section t="Hierarquia e permissões" s="Quem está acima também pode o que está abaixo." actions={actions} stick>
    {!data.active && <div style={{ marginBottom: 14 }}><Note c="v" i="medalha">Esta comunidade ainda usa as regras antigas. Nada muda até você tocar em <b className={k("b")}>Ativar hierarquia</b>.</Note></div>}
    <div className={k("hqpn")}>{stairs}</div>{editor}
    {data.administrators > 0 && <p className={k("mute sm")} style={{ marginTop: 14 }}>{data.administrators === 1 ? "1 pessoa administra" : `${data.administrators} pessoas administram`} a comunidade com você: têm todos os acessos, menos os assuntos pastorais.</p>}
    {data.history.length > 0 && <Block t="Últimas mudanças"><ol className={k("thread")}>{data.history.slice(0, 5).map((item, index) => <li key={`${item.at}:${index}`} className={k("done")}><span className={k("dt")}><Ic n="check" s={14} /></span><b className={k("b")}>{item.by} mudou {item.changed === 1 ? "uma permissão" : `${item.changed} permissões`}</b><p className={k("mute sm")}>{agoLong(item.at, now)}</p></li>)}</ol></Block>}
    {impact && <Sheet t={data.active ? "O que vai mudar" : "Ativar a hierarquia"} onClose={() => setImpact(null)} foot={<><Btn c="s fix" onClick={() => setImpact(null)}>Voltar</Btn><Btn i="check" run={save}>{data.active ? "Salvar permissões" : "Ativar"}</Btn></>}>
      {listed.length ? <div className={k("list")}>{listed.map((key) => {
        // Na primeira vez não há nível anterior: quem conta é o número de pessoas.
        const gains = impact.gains[key] || 0, losses = impact.losses[key] || 0, more = data.active && changed.includes(key) ? draft[key] < data.levels[key] : gains >= losses;
        return <div key={key} className={k("item ln2")}><Icn n={ACCESS_ICON[key] || "check"} s={20} c={more ? "v" : ""} /><span className={k("g")}><b className={k("b")}>{ACCESS[key].label}</b><span className={k("mute sm")}>{startsAt(draft[key])}{gains + losses > 0 && ` · ${[gains && `${gains} ${gains === 1 ? "ganha" : "ganham"}`, losses && `${losses} ${losses === 1 ? "perde" : "perdem"}`].filter(Boolean).join(", ")}`}</span></span><Tag c={more ? "ok" : "warn"}>{more ? "Mais gente" : "Menos gente"}</Tag></div>;
      })}</div> : <p className={k("mute")}>Os níveis passam a valer do jeito que estão na tela. Ninguém ganha nem perde acesso agora.</p>}
      <p className={k("mute sm")} style={{ marginTop: 14 }}>{impact.affected ? `${people(impact.affected)} ${impact.affected === 1 ? "fica" : "ficam"} com acessos diferentes. Quem tem um nível recebe um aviso.` : listed.length ? "Ninguém ganha nem perde acesso agora." : ""}</p>
      {impact.overrides > 0 && <div style={{ marginTop: 16 }}><h3 style={{ marginBottom: 10 }}>{people(impact.overrides)} {impact.overrides === 1 ? "tem" : "têm"} permissões dadas uma a uma</h3><div className={k("stack")} role="radiogroup" aria-label="Permissões individuais antigas">
        <Opt on={!keep} go={() => setKeep(false)}><span className={k("g")}><b className={k("b")} style={{ display: "block" }}>Seguir só a hierarquia</b><span className={k("mute sm")}>Recomendado. Retira as antigas e guarda o registro do que havia.</span></span></Opt>
        <Opt on={keep} go={() => setKeep(true)}><span className={k("g")}><b className={k("b")} style={{ display: "block" }}>Manter as antigas também</b><span className={k("mute sm")}>Essas pessoas podem continuar com mais acesso do que o nível delas.</span></span></Opt></div></div>}
    </Sheet>}
  </Section>;
}
