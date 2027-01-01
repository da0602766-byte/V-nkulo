"use client";
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Av } from "../face";
import { k } from "../k";
import { Ic, Icn, Tag } from "../ui";

const MARINA = { id: 4, nome: "Marina Alves" }, PAULO = { id: 9, nome: "Paulo Reis" };
const Line = ({ icon, t, s, end }: { icon: ReactNode; t: string; s: string; end?: ReactNode }) => <div className={k("wbl")}>{icon}<span className={k("g")}><b>{t}</b><small>{s}</small></span>{end}</div>;
const Who = ({ tag }: { tag: ReactNode }) => <div className={k("wbp")}><Av p={MARINA} z={54} /><span className={k("g")}><b className={k("d")}>Marina Alves</b>{tag}</span></div>;

/** Cada passo mostra só o que o sistema faz hoje. */
const STEPS: { day: string; hour: string; title: string; text: string; place: string; screen: ReactNode }[] = [
  { day: "Domingo", hour: "19h10", title: "Marina entra pela primeira vez", text: "A recepção registra o nome e o WhatsApp dela. Ela deixa de ser um rosto na multidão.", place: "Visitantes", screen: <>
    <Who tag={<Tag c="v">Primeira visita</Tag>} />
    <Line icon={<Icn n="phone" s={18} />} t="WhatsApp" s="Anotado na recepção" end={<Ic n="check" s={18} c="wbok" />} />
    <Line icon={<Icn n="hands" s={18} />} t="Quem cuida dela" s="Ainda sem ninguém" />
    <span className={k("wbb")}>Escolher quem cuida</span></> },
  { day: "Segunda", hour: "9h00", title: "Alguém já sabe que é com ele", text: "Paulo ficou responsável por ela. O próximo passo tem data, e a conversa começa com um toque.", place: "Acompanhamento", screen: <>
    <Who tag={<Tag c="warn">Falar hoje</Tag>} />
    <Line icon={<Av p={PAULO} z={40} />} t="Paulo Reis" s="Cuida da Marina" />
    <Line icon={<Icn n="cal" s={18} />} t="Agradecer a visita" s="Próximo passo, hoje" />
    <span className={k("wbb")}><Ic n="chat" s={18} />Abrir WhatsApp</span></> },
  { day: "Quarta", hour: "20h00", title: "Ela encontra um grupo perto de casa", text: "O convite vira lugar à mesa. A líder da célula recebe a Marina sabendo quem ela é.", place: "Células", screen: <>
    <div className={k("wbc")}><Icn n="people" s={20} c="v" /><span className={k("g")}><b className={k("d")}>Célula Esperança</b><small>Quarta, 20h</small></span></div>
    <Line icon={<Av p={MARINA} z={40} />} t="Marina Alves" s="Primeiro encontro" end={<Tag c="ok">Presente</Tag>} />
    <Line icon={<Av p={{ id: 12, nome: "Lúcia Prado" }} z={40} />} t="Lúcia Prado" s="Líder da célula" end={<Tag c="ok">Presente</Tag>} />
    <span className={k("wbb")}>Enviar relatório</span></> },
  { day: "2 meses", hour: "depois", title: "Agora é ela quem recebe", text: "Marina entra na equipe de recepção e confirma a escala pelo celular. Quem foi acolhida passa a acolher.", place: "Minha escala", screen: <>
    <div className={k("wbc")}><Icn n="flag" s={20} c="v" /><span className={k("g")}><b className={k("d")}>Recepção</b><small>Domingo, 18h30</small></span></div>
    <Line icon={<Av p={MARINA} z={40} />} t="Marina Alves" s="Na entrada principal" end={<Tag c="ok">Confirmada</Tag>} />
    <Line icon={<Av p={PAULO} z={40} />} t="Paulo Reis" s="No estacionamento" end={<Tag c="ok">Confirmado</Tag>} />
    <span className={k("wbb wbk")}><Ic n="check" s={18} />Presença confirmada</span></> },
];

/** O caminho de uma visitante, dia por dia, com a tela que a liderança vê. */
export default function Story() {
  const [at, setAt] = useState(0), tabs = useRef<(HTMLButtonElement | null)[]>([]), step = STEPS[at];
  const move = (event: KeyboardEvent) => {
    const next = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: STEPS.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault(); const to = Math.min(STEPS.length - 1, Math.max(0, next)); setAt(to); tabs.current[to]?.focus();
  };
  return <section className={k("wbs wbw")} id="fio-do-dia" aria-labelledby="fio-titulo">
    <div className={k("wbh")}><h2 id="fio-titulo">O caminho da Marina, do primeiro domingo até fazer parte</h2><p>Toque em cada momento para ver o que aparece para a liderança.</p></div>
    <div className={k("wbd")}>
      <div className={k("wbr")} role="tablist" aria-label="Momentos da história" onKeyDown={move} style={{ "--at": at } as React.CSSProperties}><i aria-hidden="true"><b /></i>
        {STEPS.map((item, index) => <button key={item.day} ref={(node) => { tabs.current[index] = node; }} type="button" role="tab" id={`passo-${index}`} aria-selected={at === index} aria-controls="passo-tela" tabIndex={at === index ? 0 : -1} className={k(index <= at && "on")} onClick={() => setAt(index)}><em aria-hidden="true" /><span><b>{item.day}</b><small>{item.hour}</small></span></button>)}</div>
      <div className={k("wbo")} role="tabpanel" id="passo-tela" aria-labelledby={`passo-${at}`}>
        <div className={k("wbx")} key={at}><h3>{step.title}</h3><p>{step.text}</p></div>
        <div className={k("wbm")}><div className={k("wbn")}><b>{step.place}</b><small>Exemplo</small></div><div className={k("wbv")} key={at}>{step.screen}</div></div>
      </div>
    </div>
    <p className={k("mute sm")}>Pessoas e dados fictícios.</p>
  </section>;
}
