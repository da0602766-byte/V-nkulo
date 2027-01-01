"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { AppIconName } from "../../components/AppIcon";
import { motionAllowed } from "../../lib/internal-motion";
import type { TourData } from "../../lib/welcome-tour";
import { Art, communityColors, ministryLook } from "../central/art";
import { Av, first, HqM, ini, LEVELS } from "../face";
import { k } from "../k";
import { vkLayer } from "../layer";
import { buzz, visit } from "../nav";
import Pic from "../Pic";
import { useOverlay } from "../Sheet";
import { snd } from "../sound";
import { relativeDay } from "../time";
import { Btn, Ic } from "../ui";

type Area = { id: string; i: AppIconName; t: string; s: string; /** Amostra que a pessoa toca para sentir como é. */ card: [string, string]; act: [string, string] };
const AREAS: Area[] = [
  { id: "feed", i: "mega", t: "Mural", s: "Avisos e fotos da comunidade.", card: ["Culto de domingo", "A liderança publicou agora"], act: ["Amém", "Você disse amém"] },
  { id: "events", i: "cal", t: "Calendário", s: "Tudo o que vem pela frente, na palma da mão.", card: ["Encontro de jovens", "Sábado, 19h30"], act: ["Eu vou", "Presença confirmada"] },
  { id: "ministries", i: "flag", t: "Ministérios", s: "Sua escala chega aqui e você responde com um toque.", card: ["Você serve no domingo", "Recepção, 18h"], act: ["Confirmar", "Escala confirmada"] },
  { id: "cells", i: "circle3", t: "Células", s: "O encontro da semana e quem caminha com você.", card: ["Célula de quarta", "Às 20h, na casa da Ana"], act: ["Estarei lá", "A célula já sabe"] },
  { id: "care", i: "hands", t: "Pedidos", s: "Peça oração ou uma visita. Você escolhe quem vê.", card: ["Pedido de oração", "Só a liderança lê"], act: ["Pedir oração", "Estamos orando com você"] },
  { id: "chat", i: "chat", t: "Mensagens", s: "Fale com a liderança e com a sua equipe.", card: ["Liderança", "Que bom que você chegou!"], act: ["Responder", "Mensagem enviada"] },
];
const PAGES = ["Boas-vindas", "Seu lugar", "O que tem aqui", "Primeiros passos"];

/** Apresentação de quem acabou de entrar, nas cores da comunidade e com o lugar da própria pessoa. */
export default function Tour({ data, name, preview = false, onClose }: { data: TourData; name: string; /** Só mostrar: os atalhos não saem da tela. */ preview?: boolean; onClose: (result: { pulada: boolean; etapa: number }) => void }) {
  const root = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null), strip = useRef<HTMLDivElement>(null), [at, setAt] = useState(0), [now] = useState(() => new Date());
  const areas = AREAS.filter((area) => ["feed", "care", "chat"].includes(area.id) || data.areas.includes(area.id)), [picked, setPicked] = useState("feed"), [tried, setTried] = useState<string[]>([]), area = areas.find((item) => item.id === picked) || areas[0];
  const [a, b, d] = communityColors(data.paleta), last = at === PAGES.length - 1, leave = (skipped: boolean) => onClose({ pulada: skipped, etapa: at + 1 });
  useOverlay(root, panel, { onClose: () => leave(!last) });
  useEffect(() => { snd("entrar"); }, []);
  const go = (next: number) => { const node = strip.current; if (!node) return; node.scrollTo({ left: node.clientWidth * next, behavior: motionAllowed() ? "smooth" : "instant" }); snd("toque"); };
  const open = (view: string) => { leave(false); if (!preview) window.setTimeout(() => visit({ view }, "push"), 0); };
  const attempt = () => { setTried(tried.includes(area.id) ? tried.filter((id) => id !== area.id) : [...tried, area.id]); snd("ok"); buzz([8, 40, 14]); };
  const waiting = data.equipes.filter((team) => !team.certo).length + (data.celula && !data.celula.certo ? 1 : 0);
  const next: [AppIconName, string, string, string, boolean][] = [
    ["cam", data.foto ? "Sua foto já está no perfil" : "Coloque sua foto", data.foto ? "As pessoas vão reconhecer você" : "Assim as pessoas reconhecem você", "conta", Boolean(data.foto)],
    ...(data.areas.includes("ministries") ? [["flag", data.equipes.length ? data.equipes.some((team) => team.certo) ? "Você já serve em uma equipe" : "Seu pedido para servir foi enviado" : "Escolha onde servir", data.equipes.length ? data.equipes.map((team) => team.nome).join(", ") : "A liderança da equipe responde", "ministerios", data.equipes.length > 0] as [AppIconName, string, string, string, boolean]] : []),
    ...(data.areas.includes("events") ? [["cal", data.encontro?.titulo || "Veja o que vem por aí", data.encontro ? relativeDay(data.encontro.inicio, now) : "O calendário tem os próximos encontros", "eventos", false] as [AppIconName, string, string, string, boolean]] : []),
  ];
  const layer = vkLayer();
  if (!layer) return null;
  return createPortal(<div ref={root}><div ref={panel} className={k("ola tur")} role="dialog" aria-modal="true" aria-label={`Apresentação da ${data.nome}`} tabIndex={-1} style={{ "--ta": a, "--tb": b, "--td": d } as CSSProperties} data-at={at}>
    <div className={k("turb")} aria-hidden="true"><Art c={[a, b, d]} k={data.capa} /></div>
    <header><span className={k("turl")}><Pic src={data.logo}>{ini(data.nome)}</Pic></span><b className={k("cut g")}>{data.nome}</b><button type="button" onClick={() => leave(true)}>{preview ? "Fechar" : "Pular"}</button></header>
    <div ref={strip} className={k("turs")} onScroll={(event) => { const node = event.currentTarget, page = Math.round(node.scrollLeft / Math.max(1, node.clientWidth)); if (page !== at) { setAt(page); buzz(6); } }}>
      <section inert={at !== 0} aria-label={PAGES[0]}><div className={k("turo")} aria-hidden="true">{[0, 1, 2].map((ring) => <u key={ring} />)}{areas.slice(0, 5).map((item, index) => <i key={item.id} style={{ "--o": index, "--n": Math.min(5, areas.length) } as CSSProperties}><Ic n={item.i} s={20} /></i>)}<b><Pic src={data.logo}>{ini(data.nome)}</Pic></b><em><Av p={{ id: 0, nome: name, foto: data.foto }} z={58} /></em></div><div className={k("tur0")}><h1>{first(name)}, que bom ter você aqui</h1>
        {data.boas ? <blockquote><p>{data.boas}</p><footer>{data.dono && <Av p={{ id: 0, nome: data.dono.nome, foto: data.dono.foto }} z={36} />}<span>{data.dono ? data.dono.nome : `Liderança da ${data.nome}`}</span></footer></blockquote> : <p>Agora você faz parte da {data.nome}. Em menos de um minuto você conhece tudo.</p>}</div></section>
      <section inert={at !== 1} aria-label={PAGES[1]}><h2>Seu lugar na comunidade</h2><div className={k("turm")}><HqM h={data.nivel} z={104} c="br" /><b>{LEVELS[data.nivel]}</b><span>{data.nivel ? "Este sinal acompanha o seu nome" : "É assim que todo mundo começa"}</span></div>
        <ul>{data.equipes.map((team) => { const look = ministryLook(team.categoria); return <li key={team.nome}><i style={{ background: look.c, color: look.k }}><Ic n={look.i} s={20} /></i><b>{team.nome}</b><span>{team.certo ? "Você está na equipe" : "Em análise"}</span></li>; })}
          {data.celula && <li><i><Ic n="circle3" s={20} /></i><b>{data.celula.nome}</b><span>{data.celula.certo ? "Sua célula" : "Em análise"}</span></li>}
          {!data.equipes.length && !data.celula && <li><i><Ic n="sprout" s={20} /></i><b>Sem equipe por enquanto</b><span>Você escolhe no fim</span></li>}</ul>
        {waiting > 0 && <p>Cada liderança responde o seu pedido. O aviso chega para você.</p>}</section>
      <section inert={at !== 2} aria-label={PAGES[2]}><h2>Toque e experimente</h2><div className={k("turg")} role="tablist" aria-label="Áreas">{areas.map((item) => <button key={item.id} type="button" role="tab" aria-selected={item.id === area.id} onClick={() => { setPicked(item.id); snd("toque"); buzz(6); }}><Ic n={item.i} s={24} />{item.t}</button>)}</div>
        <div className={k("turc")} key={area.id} role="tabpanel"><p>{area.s}</p><div><i><Ic n={area.i} s={20} /></i><span><b>{area.card[0]}</b><small>{area.card[1]}</small></span></div><button type="button" aria-pressed={tried.includes(area.id)} onClick={attempt}>{tried.includes(area.id) && <Ic n="check" s={18} />}{area.act[tried.includes(area.id) ? 1 : 0]}</button><small>É só um exemplo. Nada é enviado.</small></div></section>
      <section inert={at !== 3} aria-label={PAGES[3]}><h2>Por onde começar</h2><div className={k("turn")}>{next.map(([icon, title, text, view, ready]) => <button key={view} type="button" onClick={() => open(view)}><i data-ok={ready || undefined}><Ic n={ready ? "check" : icon} s={21} /></i><span><b>{title}</b><small>{text}</small></span><Ic n="next" s={18} /></button>)}</div><p>Para ver esta apresentação de novo, abra Meu perfil e conta.</p></section>
    </div>
    <footer className={k("turf")}><div role="group" aria-label="Partes da apresentação">{PAGES.map((title, page) => <button key={title} type="button" aria-label={title} aria-current={page === at ? "step" : undefined} onClick={() => go(page)}><i /></button>)}</div><Btn onClick={() => last ? leave(false) : go(at + 1)}>{last ? preview ? "Fechar" : `Entrar na ${data.nome}`.length > 26 ? "Entrar na comunidade" : `Entrar na ${data.nome}` : at ? "Continuar" : "Conhecer"}</Btn></footer>
  </div></div>, layer);
}
