"use client";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import AppIcon, { type AppIconName } from "./AppIcon";
import Sheet from "./Sheet";
import SlideConfirm from "./SlideConfirm";
import "./fio.css";

export type ThreadLayer = "CULTOS" | "PESSOAS" | "OPERACAO" | "CUIDADO";
export type ThreadAudience = "COMUNIDADE" | "LIDERANCA" | "PASTORAL";

export const THREAD_LAYERS: { id: ThreadLayer; label: string; icon: AppIconName; color: string }[] = [
  { id: "CULTOS", label: "Cultos", icon: "music", color: "#6420e8" },
  { id: "PESSOAS", label: "Pessoas", icon: "people", color: "#0b7fc0" },
  { id: "OPERACAO", label: "Operação", icon: "gear", color: "#a86508" },
  { id: "CUIDADO", label: "Cuidado", icon: "hands", color: "#c0306f" },
];

export const THREAD_AUDIENCES: Record<ThreadAudience, { label: string; short: string; who: string; icon: AppIconName; rings: number; notice: string; send: string; sent: string }> = {
  COMUNIDADE: { label: "Toda a comunidade", short: "Todos", who: "Qualquer pessoa com vínculo ativo", icon: "people", rings: 3, notice: "", send: "Deslize para compartilhar", sent: "Enviado à comunidade" },
  LIDERANCA: { label: "Liderança", short: "Liderança", who: "Líderes, pastores e administração", icon: "flag", rings: 2, notice: "Abra o Fio do dia para ler.", send: "Compartilhar com a liderança", sent: "Enviado à liderança" },
  PASTORAL: { label: "Só os pastores", short: "Pastores", who: "Quem lê assuntos pastorais", icon: "lock", rings: 1, notice: "Abra o Fio do dia para ler com privacidade.", send: "Enviar aos pastores", sent: "Enviado aos pastores" },
};

// Palavras que costumam vir com um assunto pessoal. Só sugere mais cuidado: quem
// escreve decide, e nada disto sai do aparelho.
const PERSONAL = /hospital|c[âa]ncer|doen[çt]|depress|separa[çr]|div[óo]rci|briga|d[íi]vida|\bluto\b|falec|v[íi]cio|abuso|viol[êe]nc|cirurgia|interna[dç]|gr[áa]vid|desempreg/i;

function Reach({ rings }: { rings: number }) {
  const radius = [22, 43, 64], amount = [4, 10, 18], colors = ["#c026f2", "#6a1bf2", "#1f6bff"];
  return <svg viewBox="0 0 150 150" aria-hidden="true">
    {[2, 1, 0].map((ring) => <circle key={ring} className={`ring${ring < rings ? " on" : ""}`} cx="75" cy="75" r={radius[ring] + 8} />)}
    {radius.flatMap((r, ring) => Array.from({ length: amount[ring] }, (_, index) => {
      const angle = index / amount[ring] * 6.283 + ring * 0.5;
      return <circle key={`${ring}-${index}`} className={`dot${ring < rings ? " on" : ""}`} style={{ "--i": ring * 4 + index % 6, "--c": colors[ring] } as CSSProperties}
        cx={(75 + r * Math.cos(angle)).toFixed(1)} cy={(75 + r * Math.sin(angle)).toFixed(1)} r={[5, 4.4, 3.8][ring]} />;
    }))}
  </svg>;
}

export default function DayThreadComposer({ day, today, dayLabel, audiences, onClose, onSaved }: {
  day: string; today: string; dayLabel: string; audiences: ThreadAudience[];
  onClose: () => void; onSaved: (message: string) => void;
}) {
  const [step, setStep] = useState(1);
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [layer, setLayer] = useState<ThreadLayer>("PESSOAS");
  const [audience, setAudience] = useState<ThreadAudience>(audiences.includes("LIDERANCA") ? "LIDERANCA" : audiences[0]);
  const [warn, setWarn] = useState(true);
  const [reach, setReach] = useState<Partial<Record<ThreadAudience, number>> | null>(null);
  const [author, setAuthor] = useState("Você");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [discarding, setDiscarding] = useState(false);
  const sending = useRef(false);
  const info = THREAD_AUDIENCES[audience];
  const people = reach?.[audience];
  const personal = useMemo(() => audience !== "PASTORAL" && audiences.includes("PASTORAL") && PERSONAL.test(`${title} ${detail}`), [audience, audiences, title, detail]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/pilot/fio?alcance=1", { cache: "no-store", signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => { if (!controller.signal.aborted && data?.alcance) { setReach(data.alcance); if (data.autor) setAuthor(data.autor); } })
      // Sem o número a tela continua dizendo quem lê; só não mostra quantos.
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  function leave() {
    if (saving) return;
    if ((title.trim() || detail.trim()) && !discarding) { setDiscarding(true); return; }
    onClose();
  }

  async function save() {
    if (sending.current || title.trim().length < 3) return;
    sending.current = true;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/pilot/fio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          titulo: title, detalhe: detail, camada: layer, visibilidade: audience, avisar: warn,
          ocorreEm: day === today ? new Date().toISOString() : `${day}T12:00:00`,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível registrar.");
      const told = Number(result.avisados || 0);
      onSaved(`${info.sent}. ${told ? `${told} ${told === 1 ? "pessoa avisada" : "pessoas avisadas"}.` : "Ninguém recebeu aviso."}`);
    } catch (failure) {
      setError((failure as Error).message);
      sending.current = false;
      setSaving(false);
    }
  }

  if (discarding) {
    return <Sheet title="Descartar o que você escreveu?" onClose={() => setDiscarding(false)}>
      <div className="v-sheet-body"><p>O registro ainda não foi compartilhado com ninguém.</p></div>
      <footer className="v-sheet-foot">
        <button type="button" className="v-btn" onClick={onClose}>Descartar</button>
        <button type="button" className="v-btn act" onClick={() => setDiscarding(false)}>Continuar escrevendo</button>
      </footer>
    </Sheet>;
  }

  if (step === 1) {
    return <Sheet title="Registrar no Fio" step={1} steps={2} onClose={leave}>
      <form id="day-thread-register-form" onSubmit={(event) => { event.preventDefault(); if (title.trim().length >= 3) setStep(2); }}>
        <div className="v-sheet-body fio-form">
          {day !== today && <p className="v-note"><AppIcon name="cal" size={19} /><span>Vai entrar em <b>{dayLabel}</b>.</span></p>}
          <label className="v-field">O que marcou o dia?
            <input autoFocus value={title} maxLength={160} required placeholder="Ex.: Visita à família Bento" onChange={(event) => setTitle(event.target.value)} />
          </label>
          <div className="fio-layers" role="group" aria-label="Assunto">
            {THREAD_LAYERS.map((item) => <button key={item.id} type="button" className={layer === item.id ? "on" : ""} aria-pressed={layer === item.id}
              style={{ "--kc": item.color } as CSSProperties} onClick={() => setLayer(item.id)}><AppIcon name={item.icon} size={20} />{item.label}</button>)}
          </div>
          <label className="v-field"><span>Detalhe <small>(opcional)</small></span>
            <textarea value={detail} rows={3} maxLength={900} onChange={(event) => setDetail(event.target.value)} />
          </label>
          <div>
            <h3 className="fio-label">Com quem compartilhar</h3>
            <div className="fio-audiences" role="group" aria-label="Com quem compartilhar">
              {audiences.map((id) => <button key={id} type="button" className={audience === id ? "on" : ""} aria-pressed={audience === id} onClick={() => setAudience(id)}>
                <AppIcon name={THREAD_AUDIENCES[id].icon} size={21} /><b>{THREAD_AUDIENCES[id].label}</b>
                {reach?.[id] !== undefined && <small>{reach[id]} {reach[id] === 1 ? "pessoa" : "pessoas"}</small>}
              </button>)}
            </div>
          </div>
        </div>
        <footer className="v-sheet-foot"><button type="submit" className="v-btn act" disabled={title.trim().length < 3}>Continuar</button></footer>
      </form>
    </Sheet>;
  }

  return <Sheet title="Antes de compartilhar" step={2} steps={2} busy={saving} onClose={leave} onBack={() => { setError(""); setStep(1); }}>
    <div className="v-sheet-body fio-form">
      <div className="fio-reach" role="status">
        <Reach rings={info.rings} />
        <div>
          {people !== undefined && <b>{people}</b>}
          <span>{people === undefined
            ? `${info.who} ${warn ? "vai ler e receber um aviso" : "pode ler, sem aviso"}`
            : people === 1
              ? `pessoa ${warn ? "vai ler e receber um aviso" : "pode ler, sem aviso"}`
              : `pessoas ${warn ? "vão ler e receber um aviso" : "podem ler, sem aviso"}`}</span>
        </div>
      </div>
      <div className="fio-who"><span><AppIcon name={info.icon} size={20} /></span><div><b>{info.label}</b><small>{info.who}</small></div>
        <button type="button" disabled={saving} onClick={() => setStep(1)}>Trocar</button></div>
      {personal && <div className="v-note warn" role="alert"><AppIcon name="alert" size={20} /><div>
        <p>Parece um assunto pessoal. Quer deixar só com os pastores?</p>
        <button type="button" className="v-btn" disabled={saving} onClick={() => setAudience("PASTORAL")}>Mandar só para os pastores</button>
      </div></div>}
      <div>
        <h3 className="fio-label">O aviso chega assim</h3>
        <div className={`fio-preview${warn ? "" : " off"}`} aria-hidden={!warn}><span><AppIcon name="clock" size={17} /></span>
          <div><b>{audience === "COMUNIDADE" ? `${author} registrou no Fio do dia` : audience === "LIDERANCA" ? "Novo registro para a liderança" : "Novo registro reservado aos pastores"}</b>
            <small>{info.notice || title.trim()}</small></div><time>agora</time></div>
        {audience !== "COMUNIDADE" && <p className="fio-private"><AppIcon name="lock" size={15} />O texto não aparece no aviso, só para quem abrir.</p>}
        <label className="fio-toggle"><span><b>Enviar o aviso agora</b><small>{warn ? "Chega no Vínkulo e no celular" : "Aparece no Fio sem avisar ninguém"}</small></span>
          <input type="checkbox" role="switch" checked={warn} disabled={saving} onChange={(event) => setWarn(event.target.checked)} /></label>
      </div>
      {error && <p className="v-note bad" role="alert"><AppIcon name="alert" size={20} /><span>{error} O que você escreveu continua aqui.</span></p>}
    </div>
    <footer className="v-sheet-foot">
      {audience === "COMUNIDADE"
        ? <SlideConfirm key={error} label={info.send} busyLabel="Compartilhando…" busy={saving} onConfirm={() => void save()} />
        : <button type="button" className="v-btn act" disabled={saving} aria-busy={saving} onClick={() => void save()}><AppIcon name="send" size={20} />{saving ? "Enviando…" : info.send}</button>}
    </footer>
  </Sheet>;
}
