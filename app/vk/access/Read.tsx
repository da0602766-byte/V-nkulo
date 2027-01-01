"use client";
import type { CSSProperties } from "react";
import StableLink from "../../components/StableLink";
import type { Reading } from "../../lib/schedule-reading";
import { Art, communityColors } from "../central/art";
import { Av, ini } from "../face";
import { k } from "../k";
import { ThemeButton } from "../open/Open";
import Pic from "../Pic";
import { Ic, Tag } from "../ui";
import { CountPill } from "./Count";
import { day, time, type House } from "./hall";
import Songs, { hasSongs } from "./Songs";
import "../vk.css";

const STATE: Record<string, [string, string]> = { CONFIRMADA: ["ok", "Confirmado"], PENDENTE: ["warn", "Aguardando"], INDISPONIVEL: ["bad", "Não pode"], SUBSTITUICAO_SOLICITADA: ["bad", "Pediu troca"], AUSENTE: ["bad", "Faltou"], FEITO: ["ok", "Feito"], NAO_FEITO: ["bad", "Não feito"] };
const State = ({ value }: { value: string }) => { const [tone, name] = STATE[value] || ["", ""]; return name ? <Tag c={tone}>{name}</Tag> : null; };

/** A escala em modo leitura: o repertório primeiro, depois quem serve e o que falta fazer. */
export default function Read({ house, reading, now, closesAt, job = "" }: { house: House; reading: Reading; now: number; closesAt: number; /** Função de quem está lendo. */ job?: string }) {
  const colors = communityColors(house.paleta), tasks = reading.tarefas.filter((item) => item.tarefa);
  return <main className="vk" data-motion-experience="premium"><div className={k("lei")} id="conteudo-escala">
    <header className={k("leh")}><div className={k("hab")} aria-hidden="true"><Art c={colors} k={house.capa} /></div>
      <div className={k("let")}><StableLink href="/" aria-label="Ir para tela inicial"><span style={{ background: colors[0] }}><Pic src={house.logo}>{ini(house.nome)}</Pic></span><b>{reading.comunidade}</b></StableLink><ThemeButton /></div>
      <h1>{reading.titulo}</h1><p>{[reading.ministerio, job && `sua função: ${job}`].filter(Boolean).join(" · ")}</p>
      <ul><li><Ic n="cal" s={17} />{day(reading.inicio)}</li><li><Ic n="clock" s={17} />{time(reading.inicio)} às {time(reading.fim)}</li>{reading.local && <li><Ic n="pin" s={17} />{reading.local}</li>}{!job && reading.responsavel && <li><Ic n="people" s={17} />{reading.responsavel}</li>}</ul></header>
    <div className={k("lec")}><CountPill to={closesAt} now={now} label="Este link fecha em" /></div>
    <div className={k("leb")}>
      <section><h2>Repertório</h2>{hasSongs(reading.repertorio) ? <Songs data={reading.repertorio} /> : <p className={k("mute")}>A equipe ainda não publicou as músicas.</p>}</section>
      <section><h2>Quem serve</h2>{reading.equipes.length ? <div className={k("leq")}>{reading.equipes.map((team) => <article key={team.id} style={{ "--tq": team.cor || "var(--act)" } as CSSProperties}><header><b>{team.nome}</b>{(team.destino || team.encontro) && <small>{[team.destino, team.encontro && `encontro ${team.encontro}`].filter(Boolean).join(" · ")}</small>}</header>
        {team.pessoas.length ? <ul>{team.pessoas.map((person) => <li key={person.id}><Av p={{ id: person.id, nome: person.nome, foto: "" }} z={36} /><span><b>{person.nome}{person.eu && <i>você</i>}</b><small>{person.funcao}</small></span><State value={person.estado} /></li>)}</ul> : <p className={k("mute sm")}>Ninguém nesta equipe ainda.</p>}</article>)}</div> : <p className={k("mute")}>Ninguém foi escalado ainda.</p>}</section>
      {tasks.length > 0 && <section><h2>O que precisa ser feito</h2><ul className={k("lek")}>{tasks.map((item) => <li key={item.id} data-ok={item.estado === "FEITO" || undefined}><i>{item.estado === "FEITO" && <Ic n="check" s={15} />}</i><span><b>{item.tarefa}</b><small>{item.quem || "Equipe"}</small></span></li>)}</ul></section>}
    </div>
    <footer><p>Só leitura. Nenhum contato aparece aqui.</p><StableLink className={k("link")} href="/">Ir para tela inicial</StableLink></footer></div></main>;
}
