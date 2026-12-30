"use client";
import { useEffect, useState, type CSSProperties } from "react";
import { motionAllowed } from "../../lib/internal-motion";
import { ask } from "../api";
import { k } from "../k";
import { buzz } from "../nav";
import { say, sayError } from "../say";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { Btn, Ic, Icn, Note, Slide, Tog } from "../ui";
import { AUDIENCES, LAYERS, type Audience, type Layer } from "./model";

// Palavras que costumam vir com um assunto pessoal. Só sugere mais cuidado: quem
// escreve decide, e nada disto sai do aparelho.
const PERSONAL = /hospital|c[âa]ncer|doen[çt]|depress|separa[çr]|div[óo]rci|briga|d[íi]vida|\bluto\b|falec|v[íi]cio|abuso|viol[êe]nc|cirurgia|interna[dç]|gr[áa]vid|desempreg/i;
export type ThreadDraft = { title: string; detail: string; layer: Layer; audience: Audience; warn: boolean };
export const blankThread = (audiences: Audience[], title = "", layer: Layer = "PESSOAS"): ThreadDraft => ({ title, detail: "", layer, audience: audiences.includes("LIDERANCA") ? "LIDERANCA" : audiences[0], warn: true });

/** Alcance: três círculos, dos pastores para a comunidade. */
function Reach({ rings }: { rings: number }) {
  const radius = [22, 43, 64], amount = [4, 10, 18], colors = ["#C026F2", "#6A1BF2", "#1F6BFF"];
  return <svg viewBox="0 0 150 150" aria-hidden="true">
    {[2, 1, 0].map((ring) => <circle key={ring} className={k(ring < rings && "on")} style={{ "--i": ring } as CSSProperties} cx="75" cy="75" r={radius[ring] + 8} />)}
    {radius.flatMap((r, ring) => Array.from({ length: amount[ring] }, (_, index) => { const angle = index / amount[ring] * 6.283 + ring * .5; return <circle key={`${ring}-${index}`} className={k("pt2", ring < rings && "on")} style={{ "--i": ring * 4 + index % 6, "--c": colors[ring] } as CSSProperties} cx={(75 + r * Math.cos(angle)).toFixed(1)} cy={(75 + r * Math.sin(angle)).toFixed(1)} r={[5, 4.4, 3.8][ring]} />; }))}
  </svg>;
}
/** O número sobe até o total, para a pessoa sentir o tamanho do alcance. */
function CountUp({ to }: { to: number }) {
  const [value, setValue] = useState(to);
  useEffect(() => {
    if (!motionAllowed()) return;
    let frame = 0; const start = performance.now();
    const step = (time: number) => { const progress = Math.min(1, (time - start) / 700); setValue(Math.round(to * (1 - (1 - progress) ** 3))); if (progress < 1) frame = requestAnimationFrame(step); };
    frame = requestAnimationFrame(step);
    // Aba escondida não desenha: o total certo entra de qualquer jeito.
    const settle = window.setTimeout(() => setValue(to), 900);
    return () => { cancelAnimationFrame(frame); window.clearTimeout(settle); };
  }, [to]);
  return <b className={k("d num")}>{value}</b>;
}

/** Registrar em dois passos: escrever e conferir quem recebe. */
export default function ComposeSheet({ day, today, dayLabel, audiences, draft, setDraft, onClose, onSaved }: {
  day: string; today: string; dayLabel: string; audiences: Audience[]; draft: ThreadDraft; setDraft: (draft: ThreadDraft) => void; onClose: () => void; onSaved: (id: number) => void;
}) {
  const [step, setStep] = useState(1);
  const [reach, setReach] = useState<Partial<Record<Audience, number>>>({});
  const [author, setAuthor] = useState("Você");
  const [busy, setBusy] = useState(false);
  const set = (change: Partial<ThreadDraft>) => setDraft({ ...draft, ...change });
  const { title, detail, layer, audience, warn } = draft, info = AUDIENCES[audience], total = reach[audience], ready = title.trim().length >= 3;
  const personal = audience !== "PASTORAL" && audiences.includes("PASTORAL") && PERSONAL.test(`${title} ${detail}`);
  useEffect(() => {
    const controller = new AbortController();
    // Sem o número a tela continua dizendo quem lê; só não mostra quantos.
    ask<{ alcance?: Partial<Record<Audience, number>>; autor?: string }>("/api/pilot/fio?alcance=1", { signal: controller.signal }).then((data) => { if (data.alcance) setReach(data.alcance); if (data.autor) setAuthor(data.autor); }).catch(() => undefined);
    return () => controller.abort();
  }, []);
  const pick = (change: Partial<ThreadDraft>) => { buzz(6); snd("toque"); set(change); };

  async function save() {
    setBusy(true);
    try {
      const result = await ask<{ id: number; avisados?: number }>("/api/pilot/fio", { body: { titulo: title.trim(), detalhe: detail.trim(), camada: layer, visibilidade: audience, avisar: warn, ocorreEm: day === today ? new Date().toISOString() : `${day}T12:00:00` }, fallback: "Não foi possível registrar." });
      const told = Number(result.avisados || 0);
      return () => {
        onSaved(result.id);
        say({ snd: "pub", i: info.i, t: info.sent, s: told ? `${told} ${told === 1 ? "pessoa avisada" : "pessoas avisadas"}` : "Ninguém recebeu aviso", l: "Desfazer", d: 6500, f: () => { void ask("/api/pilot/fio", { method: "DELETE", body: { id: result.id } }).then(() => onSaved(0)).catch(sayError); } });
      };
    } finally { setBusy(false); }
  }

  if (step === 1) return <Sheet full t="Registrar no fio" step={1} steps={2} onClose={onClose} foot={<Btn disabled={!ready} onClick={() => setStep(2)}>Continuar</Btn>}>
    <div className={k("stack")} style={{ gap: 16 }}>
      {day !== today && <Note i="cal">Vai entrar em <b className={k("b")}>{dayLabel}</b>.</Note>}
      <label className={k("field")}><span>{day === today ? "O que marcou o seu dia?" : "O que marcou esse dia?"}</span><input maxLength={160} placeholder="Ex.: Reencontrei um amigo no culto" value={title} onChange={(event) => set({ title: event.target.value })} onKeyDown={(event) => { if (event.key === "Enter" && ready) { event.preventDefault(); setStep(2); } }} /></label>
      <div className={k("cam4")} role="group" aria-label="Assunto">{LAYERS.map((item) => <button key={item.id} type="button" className={k(layer === item.id && "on")} style={{ "--kc": item.c } as CSSProperties} aria-pressed={layer === item.id} onClick={() => pick({ layer: item.id })}><Ic n={item.i} s={20} />{item.t}</button>)}</div>
      <label className={k("field")}><span>Detalhe <span className={k("mute")}>(opcional)</span></span><textarea maxLength={900} style={{ minHeight: 84 }} value={detail} onChange={(event) => set({ detail: event.target.value })} /></label>
      <div><div className={k("lab")} style={{ marginBottom: 8 }}>Com quem compartilhar</div><div className={k("cp3", audiences.length === 2 && "dois")} role="group" aria-label="Com quem compartilhar">{audiences.map((id) => <button key={id} type="button" className={k(audience === id && "on")} aria-pressed={audience === id} onClick={() => pick({ audience: id })}><Ic n={AUDIENCES[id].i} s={21} /><b className={k("b")} style={{ lineHeight: 1.15 }}>{AUDIENCES[id].t}</b><span className={k("mute xs num")}>{reach[id] === undefined ? "\u00a0" : `${reach[id]} ${reach[id] === 1 ? "pessoa" : "pessoas"}`}</span></button>)}</div></div>
    </div>
  </Sheet>;

  const verb = total === 1 ? [warn ? "vai" : "pode", "pessoa"] : [warn ? "vão" : "podem", "pessoas"];
  return <Sheet full t="Antes de compartilhar" step={2} steps={2} busy={busy} onClose={onClose} onBack={() => setStep(1)}
    foot={audience === "COMUNIDADE" ? <Slide disabled={!ready} onDone={async () => { const done = await save(); done(); }}>{info.send}</Slide> : <Btn i="send" disabled={!ready} run={save}>{info.send}</Btn>}>
    <div className={k("alc")} data-v={audience === "COMUNIDADE" ? "t" : audience === "LIDERANCA" ? "l" : "p"} role="status"><Reach rings={info.rings} /><div>{total !== undefined && <CountUp key={`${audience}:${total}`} to={total} />}<span>{total === undefined ? info.who : verb[1]} {verb[0]} ler{warn ? " e receber um aviso" : ", sem aviso"}</span></div></div>
    <div className={k("cq")}><Icn n={info.i} s={20} c="v" /><span className={k("g")}><b className={k("b")}>{info.t}</b><span className={k("mute sm")}>{info.who}</span></span><button type="button" className={k("link")} onClick={() => setStep(1)}>Trocar</button></div>
    {personal && <div className={k("note warn")} role="alert" style={{ marginTop: 12, flexWrap: "wrap" }}><Ic n="alert" s={20} /><span className={k("g")}>Parece um assunto pessoal. Quer deixar só com os pastores?</span><button type="button" className={k("btn s sml")} style={{ width: "100%", "--c": "var(--bg)" } as CSSProperties} onClick={() => pick({ audience: "PASTORAL" })}>Mandar só para pastores</button></div>}
    <div className={k("lab")} style={{ margin: "18px 0 8px" }}>O aviso chega assim</div>
    <div className={k("tmk", !warn && "off")}><Icn n="clock" s={17} /><span className={k("tx")}><b>{audience === "COMUNIDADE" ? `${author} registrou no Fio do dia` : audience === "LIDERANCA" ? "Novo registro para a liderança" : "Novo registro reservado aos pastores"}</b><span>{audience === "COMUNIDADE" ? title.trim() : "Abra o Fio do dia para ler"}</span></span><time>agora</time></div>
    {audience !== "COMUNIDADE" && <p className={k("mute sm row")} style={{ gap: 6, marginTop: 8 }}><Ic n="lock" s={15} />O texto não aparece no aviso, só para quem abrir.</p>}
    <div style={{ marginTop: 8 }}><Tog t="Enviar o aviso agora" s={warn ? "Chega no Vínkulo e no celular" : "O registro aparece no fio sem avisar"} on={warn} go={(value) => set({ warn: value })} /></div>
  </Sheet>;
}
