"use client";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { AppIconName } from "../../components/AppIcon";
import SafeImage from "../../components/SafeImage";
import { motionAllowed } from "../../lib/internal-motion";
import { openArea } from "../../lib/open-area";
import { prayerOfDay } from "../../lib/prayer-themes";
import { tipOfDay } from "../../lib/tips";
import { VERSE_CREDIT, verseOfDay } from "../../lib/verses";
import { ask } from "../api";
import { Line, minutesOf } from "../fio/line";
import { k } from "../k";
import { openSection, type SectionId } from "../manage/sections";
import PraySheet from "../Pray";
import { sheetsOpen } from "../Sheet";
import { markPrayed, markSignalsSeen, prayedToday } from "../signals";
import { cap, clock, moment, relativeDay } from "../time";
import { useToday } from "../today";
import { Ic } from "../ui";
import { ministryLook } from "./art";
import type { FeedItem } from "./feed";
import { MOODS, noticeTone, paint, type Tone } from "./tones";

const TURN = 6800, MOST = 8;
type Signals = { meus: number; oracoes: number; horas: string[] };
type Slide = { id: string; tone: Tone; i: AppIconName; label: string; t: ReactNode; name: string; s?: string; verse?: boolean; line?: boolean; /** Linhas curtas: hora e assunto. */ rows?: { h: string; t: string }[]; pics?: FeedItem[]; teams?: { nome: string; categoria: string }[]; b?: string; bi?: AppIconName; run?: () => void; /** Segunda informação do mesmo cartão. */ also?: { i: AppIconName; t: string; s: string; run: () => void } };

/**
 * O cartão do alto do mural. Conta o que importa hoje, um assunto por vez e cada
 * um com a sua cor: plano e avisos primeiro, depois a palavra do dia, o fio, o
 * cuidado e uma curiosidade. Se desfaz conforme a pessoa rola.
 */
export default function Peek({ communityId, userId, colors, permissions, areas, sections, payer, posts, onPhoto }: { communityId: number; userId: number; colors: readonly [string, string, string]; permissions: string[]; areas: string[]; sections: SectionId[]; /** Assina ou responde pela comunidade. */ payer: boolean; posts: FeedItem[]; onPhoto: (id: number) => void }) {
  const root = useRef<HTMLElement>(null), touch = useRef<{ x: number; y: number } | null>(null);
  const can = (permission: string) => permissions.includes(permission), has = (area: string) => areas.includes(area), withFio = has("fio");
  const [signals, setSignals] = useState<Signals>({ meus: 0, oracoes: 0, horas: [] });
  const [now, setNow] = useState<Date | null>(null);
  const [turn, setTurn] = useState({ at: 0, count: 0 });
  const [praying, setPraying] = useState(false), [prayed, setPrayed] = useState(false);
  const today = useToday(communityId, userId), ready = Boolean(today && now);

  const slides: Slide[] = [];
  if (today && now) {
    const { aviso, evento, plano, mostrar, dia, cultos, horarios, reserva, equipes } = today, verse = mostrar.versiculo ? verseOfDay(now) : null, event = mostrar.evento ? evento : null;
    const agenda = event && { i: "cal" as const, t: event.titulo, s: relativeDay(event.inicio, now), run: () => openArea("eventos") };
    if (plano) slides.push({ id: "plano", tone: plano.late ? MOODS.atraso : MOODS.plano, i: "card", label: "Só você vê", t: plano.t, name: plano.t, s: plano.s, ...(sections.includes("assinatura") ? { b: "Ver o plano", bi: "right", run: () => openSection("assinatura") } : {}) });
    if (aviso) slides.push({ id: "aviso", tone: noticeTone(aviso.cor, colors), i: "mega", label: "Aviso da comunidade", t: aviso.texto, name: aviso.texto, ...(can("community.theme.manage") ? { b: "Editar aviso", bi: "edit", run: () => openSection("destaque") } : {}) });
    if (reserva && has("estacionamento")) { const said = { CONFIRMADA: `Sua vaga ${reserva.vaga} está garantida`, RECUSADA: "Sua reserva de vaga não foi aceita", PENDENTE: `Sua vaga ${reserva.vaga} está em análise` }[reserva.status]; slides.push({ id: "reserva", tone: reserva.status === "RECUSADA" ? MOODS.recusa : MOODS.evento, i: "car", label: "Estacionamento", t: said, name: said, s: [reserva.evento, relativeDay(reserva.inicio, now)].filter(Boolean).join(" · "), b: reserva.status === "RECUSADA" ? "Escolher outra vaga" : "Ver reserva", bi: "car", run: () => openArea("estacionamento") }); }
    const calendar = has("eventos");
    if (calendar && dia.total) slides.push({ id: "dia", tone: MOODS.dia, i: "sun", label: "O seu dia", t: dia.total === 1 ? "Um compromisso hoje" : `${dia.total} compromissos hoje`, name: "O seu dia", rows: dia.itens.slice(0, 2).map((item) => ({ h: item.diaInteiro ? "Dia todo" : clock(item.inicio), t: item.titulo })), b: "Abrir calendário", bi: "cal", run: () => openArea("eventos") });
    // Com menos de uma hora, o cartão do culto acima do mural já avisa.
    const next = cultos.find((item) => Date.parse(item.inicio) - now.getTime() > 3600000), soon = next && Date.parse(next.inicio) - now.getTime() < 2 * 86400000;
    const services: Slide | null = next ? { id: "cultos", tone: MOODS.culto, i: "play", label: "Próximo ao vivo", t: next.titulo, name: next.titulo, s: relativeDay(next.inicio, now), rows: cultos.filter((item) => item !== next && Date.parse(item.inicio) > now.getTime()).slice(0, 1).map((item) => ({ h: relativeDay(item.inicio, now), t: item.titulo })), b: "Abrir no YouTube", bi: "play", run: () => { window.open(next.link, "_blank", "noopener,noreferrer"); } }
      : horarios ? { id: "cultos", tone: MOODS.culto, i: "clock", label: "Horários de culto", t: horarios, name: "Horários de culto", ...(calendar ? { b: "Ver a agenda", bi: "cal" as const, run: () => openArea("eventos") } : {}) } : null;
    if (services && soon) slides.push(services);
    if (verse) slides.push({ id: "palavra", tone: MOODS.palavra, i: "book", label: "Palavra do dia", verse: true, t: <>{verse.t}<cite>{verse.r} · {VERSE_CREDIT}</cite></>, name: verse.r, ...(agenda ? { also: agenda } : {}) });
    else if (agenda) slides.push({ id: "evento", tone: MOODS.evento, i: "cal", label: agenda.s, t: agenda.t, name: agenda.t, s: event?.local, b: "Ver na agenda", bi: "cal", run: agenda.run });
    // Só fotos abertas a toda a comunidade; as de grupos reservados ficam no grupo.
    const pics = posts.filter((post) => post.imagem_url && post.audiencia_tipo !== "MINISTERIOS" && post.status === "PUBLICADA").slice(0, 4);
    if (pics.length) slides.push({ id: "fotos", tone: MOODS.foto, i: "img", label: "A comunidade em fotos", t: pics[0].titulo || "Novas fotos no mural", name: "Fotos da comunidade", s: pics[0].autor_nome || undefined, pics, b: "Ver foto", bi: "img", run: () => onPhoto(pics[0].id) });
    const theme = prayerOfDay(now);
    slides.push({ id: "orar", tone: MOODS.cuidado, i: "hands", label: signals.oracoes > 1 ? `${signals.oracoes} pessoas pediram oração` : "Oração de hoje", t: prayed ? "Você já orou hoje" : theme.t, s: prayed ? undefined : theme.s, name: "Orar", b: prayed ? "Orar de novo" : "Orar agora", bi: "hands", run: () => setPraying(true),
      ...(has("solicitacoes") ? { also: { i: "walk" as const, t: "Quer uma visita?", s: "Peça por aqui", run: () => openArea("solicitacoes", "vinkulo:new-visit-request") } } : {}) });
    if (withFio) slides.push(can("fio.register")
      ? { id: "fio", tone: MOODS.fio, i: "clock", label: "Fio do dia", line: true, t: signals.meus ? `Seu dia já tem ${signals.meus} ${signals.meus > 1 ? "registros" : "registro"}` : "O que marcou o seu dia?", name: "Fio do dia", b: signals.meus ? "Registrar mais" : "Registrar no fio", bi: "plus", run: () => openArea("fio", "vinkulo:new-thread-entry") }
      : { id: "fio", tone: MOODS.fio, i: "clock", label: "Fio do dia", line: true, t: "Veja o que marcou o dia", name: "Fio do dia", b: "Ver o fio", bi: "clock", run: () => openArea("fio") });
    if (services && !soon) slides.push(services);
    if (equipes && has("ministerios")) slides.push({ id: "equipes", tone: MOODS.equipes, i: "flag", label: "Quem serve", t: equipes.total === 1 ? `${equipes.nomes[0].nome} em ação` : `${equipes.total} ministérios em ação`, name: "Ministérios", s: equipes.pessoas > 1 ? `${equipes.pessoas} pessoas servindo juntas` : undefined, teams: equipes.nomes.slice(0, 6), b: "Ver ministérios", bi: "flag", run: () => openArea("ministerios") });
    if (calendar && !dia.total && !dia.fora) slides.push({ id: "dia", tone: MOODS.dia, i: "cal", label: "O seu dia", t: "Nada marcado para hoje", name: "O seu dia", s: "Seu calendário de fora também pode aparecer aqui", b: "Trazer calendário", bi: "link", run: () => openArea("eventos", "vinkulo:outside-calendar") });
    const tip = tipOfDay(now, { permissions, areas, sections, owner: payer });
    if (tip) slides.push({ id: "dica", tone: MOODS.dica, i: "sinal", label: "Você sabia?", t: tip.t, name: "Você sabia?", ...(tip.b ? { b: tip.b, bi: tip.i, run: () => tip.area && sections.includes(tip.area as SectionId) ? openSection(tip.area as SectionId) : tip.area ? openArea(tip.area, tip.event) : void window.dispatchEvent(new CustomEvent(tip.event!)) } : {}) });
  }
  slides.splice(MOST);
  const total = slides.length, at = total ? turn.at % total : 0, still = turn.count >= total;
  const show = (index: number) => setTurn({ at: (index + total) % total, count: Infinity });

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => { setNow(new Date()); setPrayed(prayedToday()); markSignalsSeen(); }, 0);
    if (withFio) ask<Signals>("/api/pilot/fio?sinais=1", { signal: controller.signal })
      .then((data) => setSignals({ meus: Number(data.meus) || 0, oracoes: Number(data.oracoes) || 0, horas: Array.isArray(data.horas) ? data.horas : [] })).catch(() => undefined);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [withFio]);

  // Dá uma volta completa e para: cartão que não sossega vira ruído. Também
  // espera se a pessoa está lendo, com a aba escondida ou com uma folha aberta.
  useEffect(() => {
    if (!ready || still || !motionAllowed()) return;
    const timer = window.setInterval(() => {
      const node = root.current;
      if (!node || document.visibilityState !== "visible" || sheetsOpen() || node.matches(":hover,:focus-within,.vk-sumiu")) return;
      setTurn((current) => ({ at: current.at + 1, count: current.count + 1 }));
    }, TURN);
    return () => window.clearInterval(timer);
  }, [ready, still]);

  useEffect(() => {
    let frame = 0;
    const fade = () => {
      frame = 0;
      const node = root.current;
      if (!node) return;
      const progress = Math.max(0, Math.min(1, window.scrollY / (node.offsetHeight * .72)));
      node.style.setProperty("--p", progress.toFixed(3));
      node.classList.toggle("vk-sumiu", progress >= 1);
    };
    const queue = () => { if (!frame) frame = window.requestAnimationFrame(fade); };
    queue();
    window.addEventListener("scroll", queue, { passive: true });
    return () => { window.removeEventListener("scroll", queue); window.cancelAnimationFrame(frame); };
  }, []);

  const lift = (event: ReactPointerEvent) => {
    const from = touch.current; touch.current = null;
    if (!from || total < 2) return;
    const dx = event.clientX - from.x;
    if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(event.clientY - from.y) * 1.4) show(at + (dx < 0 ? 1 : -1));
  };
  const slide = slides[at];
  return <><section ref={root} className={k("fpk")} aria-label="O seu dia na comunidade" style={paint(slide?.tone || MOODS.fio)}
    onPointerDown={(event) => { if (event.pointerType === "touch") touch.current = { x: event.clientX, y: event.clientY }; }} onPointerUp={lift} onPointerCancel={() => { touch.current = null; }}>
    <div className={k("fpb")} aria-hidden="true"><i /><i /><i />{slide?.pics && <span className={k("fpf")}><SafeImage src={slide.pics[0].imagem_url!} alt="" /></span>}</div>
    <div className={k("fpc")}>
      <div className={k("fph")}>{slide && <b key={slide.id}><Ic n={slide.i} s={17} />{slide.label}</b>}{now && <span>{cap(now.toLocaleDateString("pt-BR", { weekday: "long" }).split("-")[0])}, {now.getDate()}</span>}</div>
      <div className={k("fps")}>{slides.map((item, index) => <div key={item.id} className={k("fpi", index === at && "on", item.verse && "ver", item.name.length > 52 && !item.verse && "lon")} inert={index !== at}>
        {item.verse ? <blockquote>{item.t}</blockquote> : <div><h2>{item.t}</h2>{item.s && <p>{item.s}</p>}{item.rows && item.rows.length > 0 && <ul className={k("fpr")}>{item.rows.map((row) => <li key={`${row.h}${row.t}`}><b>{row.h}</b><span className={k("cut")}>{row.t}</span></li>)}</ul>}
          {item.teams && <span className={k("fpm")} aria-hidden="true">{item.teams.map((team) => { const look = ministryLook(team.categoria); return <i key={team.nome} style={{ background: look.c, color: look.k }}><Ic n={look.i} s={17} /></i>; })}</span>}</div>}
        {(item.b || item.also) && <div className={k("fpa")}>{item.b && <button type="button" className={k("fpn")} onClick={item.run}><Ic n={item.bi || item.i} s={18} />{item.b}</button>}
          {item.also && <button type="button" className={k("fpx")} onClick={item.also.run}><Ic n={item.also.i} s={18} /><span><b className={k("cut")}>{item.also.t}</b><small className={k("cut")}>{item.also.s}</small></span></button>}
          {index === at && item.pics?.slice(1).map((pic) => <button key={pic.id} type="button" className={k("fpq")} aria-label={`Ver foto: ${pic.titulo || "publicação"}`} onClick={() => onPhoto(pic.id)}><SafeImage src={pic.imagem_thumbnail_url || pic.imagem_url!} alt="" /></button>)}</div>}
        {item.line && <button type="button" className={k("fpl")} onClick={() => openArea("fio")} aria-label="Abrir o Fio do dia"><Line small ready={Boolean(now)} now={now ? minutesOf(now) : null} knots={signals.horas.map((hour, knot) => ({ id: `${hour}:${knot}`, at: minutesOf(moment(hour)) }))} /></button>}
      </div>)}</div>
      {total > 1 && <div className={k("fpg")} style={{ "--n": total } as React.CSSProperties}>{slides.map((item, index) => <button key={item.id} type="button" className={k(index === at && "on", still && "para")} aria-label={`Mostrar: ${item.name}`} aria-pressed={index === at} onClick={() => show(index)}><i /></button>)}</div>}
    </div>
  </section>
    {praying && <PraySheet requests={signals.oracoes} onAttend={can("requests.manage") && has("solicitacoes") ? () => { setPraying(false); openArea("solicitacoes"); } : undefined} onClose={() => setPraying(false)} onPray={() => { setPrayed(true); markPrayed(); }} />}</>;
}
