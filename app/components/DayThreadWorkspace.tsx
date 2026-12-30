"use client";

import TransientFeedback from "./TransientFeedback";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import ActionDialog from "./ActionDialog";
import AppIcon from "./AppIcon";
import CareNotesBoard from "./CareNotesBoard";
import DayThreadComposer, { type ThreadAudience } from "./DayThreadComposer";
import PrayerMoment from "./PrayerMoment";
import { openArea } from "../lib/open-area";
import "./day-thread-ux.css";
import "./fio.css";

// O fio reúne o que já aconteceu e o que ainda vai acontecer no dia, numa
// ordem só. O que o sistema não capta sozinho entra como registro manual.

type ResumoFio = {
  visitantes: number | null;
  pedidos: number;
  registros: number;
  escalas: { total: number; confirmadas: number };
  visitantesPorCategoria: { nome: string; total: number }[];
};

type ItemFio = {
  id: string;
  camada: "CULTOS" | "PESSOAS" | "OPERACAO" | "CUIDADO";
  titulo: string;
  detalhe: string;
  ocorreEm: string;
  origem: string;
  origemId: number;
  manual: boolean;
  autor?: string;
  visibilidade?: ThreadAudience;
  podeRetirar?: boolean;
};

const CAMADAS = [
  { id: "CULTOS", label: "Cultos", icon: "music", cor: "#6420e8" },
  { id: "PESSOAS", label: "Pessoas", icon: "people", cor: "#0b7fc0" },
  { id: "OPERACAO", label: "Operação", icon: "gear", cor: "#a86508" },
  { id: "CUIDADO", label: "Cuidado", icon: "hands", cor: "#c0306f" },
] as const;
const camadaDe = (id: ItemFio["camada"]) => CAMADAS.find((camada) => camada.id === id) || CAMADAS[1];

const VISIBILIDADES: { id: ThreadAudience }[] = [{ id: "COMUNIDADE" }, { id: "LIDERANCA" }, { id: "PASTORAL" }];

// Para onde cada resumo leva quem quer agir sobre ele.
const DESTINOS: Record<string, string> = {
  Evento: "eventos", Escala: "ministerios", Visitantes: "visitantes", Pedidos: "solicitacoes", Mural: "inicio",
};

// O fio do dia desenhado: das 6h às 23h, com um nó por acontecimento.
const INICIO_FIO = 360, FIM_FIO = 1380;
function pontoDoFio(minuto: number) {
  const parte = Math.max(0, Math.min(1, (minuto - INICIO_FIO) / (FIM_FIO - INICIO_FIO)));
  return [14 + parte * 572, 34 + Math.sin(parte * Math.PI * 3.2) * 11] as const;
}
function trechoDoFio(ate: number) {
  let caminho = "";
  for (let minuto = INICIO_FIO; minuto <= Math.max(INICIO_FIO, Math.min(FIM_FIO, ate)); minuto += 10) {
    const [x, y] = pontoDoFio(minuto);
    caminho += `${caminho ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return caminho;
}
const minutoLocal = (data: Date) => data.getHours() * 60 + data.getMinutes();

function diaLocal(valor: Date) {
  const mes = String(valor.getMonth() + 1).padStart(2, "0");
  const dia = String(valor.getDate()).padStart(2, "0");
  return `${valor.getFullYear()}-${mes}-${dia}`;
}

function somarDias(valor: string, dias: number) {
  const data = new Date(`${valor}T12:00:00`);
  data.setDate(data.getDate() + dias);
  return diaLocal(data);
}

function faltam(minutos: number) {
  if (minutos < 1) return "agora";
  if (minutos < 60) return `em ${minutos} min`;
  const resto = minutos % 60;
  return `em ${Math.floor(minutos / 60)} h${resto ? ` ${resto}` : ""}`;
}

function formatarHora(valor: string) {
  const data = new Date(valor);
  return Number.isNaN(data.getTime())
    ? "--:--"
    : data.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

function formatarDiaLongo(valor: string) {
  const data = new Date(`${valor}T12:00:00`);
  return Number.isNaN(data.getTime())
    ? valor
    : data.toLocaleDateString("pt-BR", {
        weekday: "long",
        day: "numeric",
        month: "long",
      });
}

export default function DayThreadWorkspace({
  permissions,
  hierarchyActive = false,
}: {
  permissions: string[];
  hierarchyActive?: boolean;
}) {
  const hoje = useMemo(() => diaLocal(new Date()), []);
  const [dia, setDia] = useState(hoje);
  const [resultadoAtual, setResultadoAtual] = useState<{ key: string; itens: ItemFio[]; resumo: ResumoFio | null } | null>(null);
  const [falhaConsulta, setFalhaConsulta] = useState<{ key: string; message: string } | null>(null);
  const [camadasAtivas, setCamadasAtivas] = useState<ItemFio["camada"][]>([]);
  const [aviso, setAviso] = useState("");
  const [formAberto, setFormAberto] = useState(false);
  const [orando, setOrando] = useState(false);
  const [orou, setOrou] = useState(false);
  const [retirando, setRetirando] = useState<ItemFio | null>(null);
  const [erroRetirar, setErroRetirar] = useState("");
  const [salvando, setSalvando] = useState(false);
  const envioEmCurso = useRef(false);
  const podeRegistrar = permissions.includes("fio.register");
  const podeRegistrarPastoral =
    permissions.includes("pastoral.panel.view") ||
    permissions.includes("community.admin.view");
  // Com a hierarquia, quem registra sempre pode falar só com a pastoral; falar
  // com toda a comunidade exige publicar no mural ou liderar. Igual ao servidor.
  const podeRegistrarParaTodos = !hierarchyActive ||
    permissions.includes("feed.publish") || permissions.includes("leadership.panel.view");
  const visibilidadesDisponiveis = VISIBILIDADES.filter((item) =>
    item.id === "PASTORAL" ? hierarchyActive || podeRegistrarPastoral : item.id !== "COMUNIDADE" || podeRegistrarParaTodos).map((item) => item.id);
  const semana = useMemo(() => Array.from({ length: 7 }, (_, indice) => somarDias(hoje, indice - 6)), [hoje]);

  const [recarga, setRecarga] = useState(0);
  const recarregar = useCallback(() => setRecarga((n) => n + 1), []);
  const consultaKey = JSON.stringify([dia, recarga]);
  const atual = resultadoAtual?.key === consultaKey ? resultadoAtual : null;
  const erroConsulta = falhaConsulta?.key === consultaKey ? falhaConsulta.message : "";
  const carregando = !atual && !erroConsulta;
  const itens = useMemo(() => atual?.itens || [], [atual]);
  const resumo = atual?.resumo;

  // A chave oculta o dia anterior já na primeira renderização da nova data.
  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const resposta = await fetch(`/api/pilot/fio?dia=${dia}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const resultado = await resposta.json();
        if (controller.signal.aborted) return;
        if (!resposta.ok) {
          throw new Error(resultado.error || "Não foi possível abrir o fio do dia.");
        }
        if (!Array.isArray(resultado.itens)) throw new Error("Não foi possível ler os registros. Tente novamente.");
        setResultadoAtual({ key: consultaKey, itens: resultado.itens, resumo: resultado.resumo || null });
        setFalhaConsulta(null);
      } catch (falha) {
        if (!controller.signal.aborted) setFalhaConsulta({ key: consultaKey, message: (falha as Error).message });
      }
    })();
    return () => {
      controller.abort();
    };
  }, [dia, consultaKey]);

  // O mural e o botão Adicionar abrem o registro direto, sem um segundo toque.
  useEffect(() => {
    if (!podeRegistrar) return;
    const abrir = (event: Event) => { event.preventDefault(); setDia(hoje); setFormAberto(true); };
    window.addEventListener("vinkulo:new-thread-entry", abrir);
    return () => window.removeEventListener("vinkulo:new-thread-entry", abrir);
  }, [hoje, podeRegistrar]);

  // "Agora" precisa vir de estado, nunca de Date.now() durante a renderização:
  // no servidor e no cliente o valor seria diferente e a hidratação quebraria.
  const [agora, setAgora] = useState(0);
  useEffect(() => {
    const acertar = () => setAgora(Date.now());
    // O primeiro acerto é agendado em vez de chamado direto: escrever estado
    // no corpo do efeito dispara renderização em cascata.
    const primeiro = window.setTimeout(acertar, 0);
    const relogio = window.setInterval(acertar, 60000);
    return () => {
      window.clearTimeout(primeiro);
      window.clearInterval(relogio);
    };
  }, []);

  const visiveis = useMemo(
    () =>
      camadasAtivas.length
        ? itens.filter((item) => camadasAtivas.includes(item.camada))
        : itens,
    [camadasAtivas, itens],
  );

  // O marcador "agora" só faz sentido no dia de hoje. Num dia passado tudo já
  // aconteceu, e num dia futuro nada aconteceu ainda. Enquanto o relógio não
  // acerta no cliente (agora === 0), nada é marcado.
  const indiceAgora =
    dia === hoje && agora
      ? visiveis.findIndex((item) => Date.parse(item.ocorreEm) >= agora)
      : -1;
  const horaAgora = agora
    ? new Date(agora).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    : "--:--";

  function alternarCamada(camada: ItemFio["camada"]) {
    setCamadasAtivas((atuais) =>
      atuais.includes(camada)
        ? atuais.filter((item) => item !== camada)
        : [...atuais, camada],
    );
  }

  async function retirar(item: ItemFio) {
    if (envioEmCurso.current) return;
    envioEmCurso.current = true;
    setSalvando(true);
    setErroRetirar("");
    try {
      const resposta = await fetch("/api/pilot/fio", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.origemId }),
      });
      const resultado = await resposta.json();
      if (!resposta.ok) throw new Error(resultado.error || "Não foi possível retirar o registro.");
      setRetirando(null);
      setAviso("Registro retirado do Fio.");
      recarregar();
    } catch (falha) {
      setErroRetirar((falha as Error).message);
    } finally {
      envioEmCurso.current = false;
      setSalvando(false);
    }
  }

  const proximo = dia === hoje && agora ? visiveis.find((item) => ["Evento", "Escala"].includes(item.origem) && Date.parse(item.ocorreEm) > agora) : undefined;
  const minutoAgora = agora ? minutoLocal(new Date(agora)) : INICIO_FIO;
  const [agoraX, agoraY] = pontoDoFio(minutoAgora);

  return (
    <section className="day-thread-workspace fio-v6" aria-labelledby="day-thread-title">
      <header className="fio-head">
        <div>
          <h2 id="day-thread-title">{formatarDiaLongo(dia)}</h2>
          <p className="day-thread-count" role="status">
            {carregando
              ? "Organizando o dia…"
              : erroConsulta ? "Consulta indisponível"
              : `${visiveis.length} ${visiveis.length === 1 ? "registro" : "registros"}${camadasAtivas.length ? ` de ${itens.length}` : ""}`}
          </p>
        </div>
        <label className="fio-date"><AppIcon name="cal" size={21} /><span className="fio-hidden">Escolher outra data</span>
          <input type="date" value={dia} max={hoje} disabled={salvando} onChange={(evento) => { setDia(evento.target.value || hoje); }} />
        </label>
        {podeRegistrar && <button type="button" className="fio-register" aria-haspopup="dialog" onClick={() => setFormAberto(true)}><AppIcon name="plus" size={20} />Registrar no Fio</button>}
      </header>

      <div className="fio-days" role="group" aria-label="Últimos sete dias">
        {semana.map((valor) => <button key={valor} type="button" className={valor === dia ? "on" : ""} aria-pressed={valor === dia} aria-label={formatarDiaLongo(valor)} onClick={() => setDia(valor)}>
          <span>{valor === hoje ? "Hoje" : new Date(`${valor}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "")}</span><b>{Number(valor.slice(8))}</b>
        </button>)}
      </div>
      {dia !== hoje && <button type="button" className="fio-link" onClick={() => setDia(hoje)}>Voltar para hoje</button>}

      {proximo && <a className="fio-next" href={`/painel?view=${DESTINOS[proximo.origem] || "eventos"}`}>
        <span><small>A seguir, {faltam(Math.round((Date.parse(proximo.ocorreEm) - agora) / 60000))}</small><b>{proximo.titulo}</b>
          <small>{formatarHora(proximo.ocorreEm)}{proximo.detalhe ? ` · ${proximo.detalhe}` : ""}</small></span><AppIcon name="right" size={24} />
      </a>}

      {atual && <div className="fio-line" aria-hidden="true">
        <svg viewBox="0 0 600 68">
          <defs><linearGradient id="fio-cor" x1="0" x2="600" y1="0" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#c026f2" /><stop offset=".5" stopColor="#6a1bf2" /><stop offset="1" stopColor="#28a8ff" /></linearGradient></defs>
          <path className="base" d={trechoDoFio(FIM_FIO)} />
          <path key={dia} className="feito" pathLength="1" d={trechoDoFio(dia === hoje ? minutoAgora : FIM_FIO)} />
          {visiveis.map((item, indice) => {
            const [x, y] = pontoDoFio(minutoLocal(new Date(item.ocorreEm)));
            return <circle key={item.id} className={dia === hoje && agora && Date.parse(item.ocorreEm) > agora ? "no futuro" : "no"} style={{ "--i": Math.min(indice, 12), "--kc": camadaDe(item.camada).cor } as CSSProperties} cx={x} cy={y} r="7" />;
          })}
          {dia === hoje && agora > 0 && <g className="agora" transform={`translate(${agoraX.toFixed(1)} ${agoraY.toFixed(1)})`}><circle r="11" /><circle r="5" /></g>}
        </svg>
        <div><span>6h</span><span>12h</span><span>18h</span><span>23h</span></div>
      </div>}

      {resumo && (
        <div className="day-thread-stats-v5 fio-stats">
          <article><strong>{resumo.registros}</strong><small>{resumo.registros === 1 ? "Registro" : "Registros"}</small></article>
          {resumo.visitantes !== null && (
            <article><strong>{resumo.visitantes}</strong><small>{resumo.visitantes === 1 ? "Visitante" : "Visitantes"}</small></article>
          )}
          <article><strong>{resumo.pedidos}</strong><small>{resumo.pedidos === 1 ? "Pedido" : "Pedidos"}</small></article>
          <article data-alerta={
            resumo.escalas.total > 0 && resumo.escalas.confirmadas < resumo.escalas.total
              ? "1"
              : undefined
          }>
            <strong>{resumo.escalas.confirmadas}<span>/{resumo.escalas.total}</span></strong><small>Escalas</small>
          </article>
        </div>
      )}

      {dia === hoje && <div className="fio-signals">
        <button type="button" onClick={() => setOrando(true)}><span className={orou ? "ok" : ""}><AppIcon name={orou ? "check" : "hands"} size={21} /></span>
          <span><b>{orou ? "Você já orou hoje" : "Um minuto para orar"}</b><small>{orou ? "Obrigado por cuidar" : "Por quem precisa de cuidado"}</small></span></button>
        <button type="button" onClick={() => openArea("solicitacoes", "vinkulo:new-visit-request")}><span className="visita"><AppIcon name="walk" size={21} /></span>
          <span><b>Quer receber uma visita?</b><small>Alguém da equipe vai até você</small></span></button>
      </div>}

      {podeRegistrar && formAberto && <DayThreadComposer day={dia} today={hoje} dayLabel={formatarDiaLongo(dia)} audiences={visibilidadesDisponiveis}
        onClose={() => setFormAberto(false)} onSaved={(mensagem) => { setFormAberto(false); setAviso(mensagem); recarregar(); }} />}
      {orando && <PrayerMoment requests={0} canAttend={permissions.includes("requests.manage")} onClose={() => setOrando(false)} onPray={() => setOrou(true)} />}
      {retirando && <ActionDialog title="Retirar este registro?" busy={salvando} failed={Boolean(erroRetirar)} onClose={() => { if (!salvando) setRetirando(null); }}>
        <p>“{retirando.titulo}” sai do Fio de todo mundo. Quem já recebeu o aviso deixa de ver o texto.</p>
        {erroRetirar && <p role="alert">{erroRetirar}</p>}
        <footer><button type="button" disabled={salvando} onClick={() => setRetirando(null)}>Manter</button><button type="button" className="danger vinkulo-brand-action" disabled={salvando} onClick={() => void retirar(retirando)}>{salvando ? "Retirando…" : "Retirar registro"}</button></footer>
      </ActionDialog>}

      {aviso && (
        <TransientFeedback tone="success" role="status">
          {aviso}
        </TransientFeedback>
      )}

      <div className="day-thread-body-v5 fio-body">
      <div className="day-thread-main-v5" aria-busy={carregando}>
      <div className="day-thread-layers fio-chips" role="group" aria-label="Assuntos do dia">
        <button
          type="button"
          className={camadasAtivas.length === 0 ? "active" : ""}
          aria-pressed={camadasAtivas.length === 0}
          onClick={() => setCamadasAtivas([])}
        >
          Tudo
        </button>
        {CAMADAS.map((camada) => (
          <button
            key={camada.id}
            type="button"
            className={camadasAtivas.includes(camada.id) ? "active" : ""}
            aria-pressed={camadasAtivas.includes(camada.id)}
            onClick={() => alternarCamada(camada.id)}
          >
            <i style={{ background: camada.cor }} aria-hidden="true" />
            {camada.label}
          </button>
        ))}
      </div>
      {carregando ? (
        <p className="home-thread-empty" role="status">Organizando o dia…</p>
      ) : erroConsulta ? (
        <div className="day-thread-load-error"><p role="alert">{erroConsulta}</p><button type="button" className="day-thread-secondary" onClick={recarregar}>Tentar novamente</button></div>
      ) : visiveis.length ? (
        <ol className="home-timeline day-thread-timeline fio-list">
          {visiveis.map((item, indice) => (
            <li
              key={item.id}
              data-camada={item.camada}
              data-status={
                dia !== hoje
                  ? dia < hoje ? "concluido" : "futuro"
                  : indice === indiceAgora
                    ? "agora"
                    : agora && Date.parse(item.ocorreEm) < agora
                      ? "concluido"
                      : "futuro"
              }
              data-futuro={
                dia === hoje && agora && Date.parse(item.ocorreEm) > agora ? "1" : undefined
              }
              style={{ "--kc": camadaDe(item.camada).cor } as CSSProperties}
            >
              {indice === indiceAgora && (
                <div className="home-timeline-now" aria-label="Momento atual">
                  <time>{horaAgora}</time>
                  <span>Agora</span>
                </div>
              )}
              <time dateTime={item.ocorreEm}>{formatarHora(item.ocorreEm)}</time>
              <span className="home-timeline-node" aria-hidden="true"><AppIcon name={camadaDe(item.camada).icon} size={15} /></span>
              <div className="home-timeline-content">
                <h3>{item.titulo}</h3>
                {item.detalhe && <p>{item.detalhe}</p>}
                <small>
                  {item.visibilidade && item.visibilidade !== "COMUNIDADE" && <span className="fio-lock"><AppIcon name="lock" size={13} />{item.visibilidade === "PASTORAL" ? "Só pastores" : "Liderança"}</span>}
                  {item.manual ? item.autor || item.origem : item.origem}
                </small>
              </div>
              {item.podeRetirar && <button type="button" className="fio-remove" aria-label={`Retirar “${item.titulo}”`} title="Retirar" onClick={() => { setErroRetirar(""); setRetirando(item); }}><AppIcon name="trash" size={18} /></button>}
            </li>
          ))}
          {indiceAgora < 0 && dia === hoje && agora > 0 && (
            <li className="home-timeline-now-row">
              <div className="home-timeline-now">
                <time>{horaAgora}</time>
                <span>Agora</span>
              </div>
            </li>
          )}
        </ol>
      ) : (
        <div className="home-thread-empty">
          <strong>
            {camadasAtivas.length
              ? "Nenhum registro nas camadas selecionadas"
              : "Nada registrado neste dia"}
          </strong>
          <p>
            {camadasAtivas.length
              ? "Limpe o filtro para ver o dia inteiro."
              : "Cultos, escalas, visitantes e publicações entram sozinhos."}
          </p>
          {camadasAtivas.length > 0 && <button type="button" className="day-thread-secondary" onClick={() => setCamadasAtivas([])}>Limpar filtros</button>}
        </div>
      )}
      <a className="fio-link" href="/painel?view=eventos">Ver a agenda completa<AppIcon name="next" size={16} /></a>
      </div>

      <aside className="day-thread-aside-v5" aria-label="Resumo do dia">
        <CareNotesBoard compact mobileQuickAdd />
        {resumo && resumo.visitantesPorCategoria.length > 0 && (
          <section>
            <h3>Visitantes por categoria</h3>
            {(() => {
              const teto = Math.max(
                1,
                ...resumo.visitantesPorCategoria.map((linha) => linha.total),
              );
              return resumo.visitantesPorCategoria.map((linha) => (
                <div key={linha.nome} className="day-thread-bar-v5">
                  <span>{linha.nome}<b>{linha.total}</b></span>
                  <i><em style={{ width: `${Math.round((linha.total / teto) * 100)}%` }} /></i>
                </div>
              ));
            })()}
          </section>
        )}
      </aside>
      </div>
    </section>
  );
}
