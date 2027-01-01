"use client";
import { useState, type ReactNode } from "react";
import type { AppIconName } from "../../components/AppIcon";
import { navigateDocument } from "../../lib/document-navigation";
import type { Reading } from "../../lib/schedule-reading";
import { k } from "../k";
import { SignupFrame } from "../signup/parts";
import { snd } from "../sound";
import { Btn, Note } from "../ui";
import { Dial, useArrival, useServerNow } from "./Count";
import { Hall, Times, type House } from "./hall";
import Read from "./Read";

const HELP: [AppIconName, string, string][] = [["eye", "O que eu vejo aqui?", "Só esta escala: equipes, repertório e tarefas. Nenhum contato aparece."], ["clock", "Por que tem horário?", "A liderança escolhe quando o link abre e quando fecha."], ["link", "Posso encaminhar?", "Prefira não. Quem tiver o link vê a mesma escala enquanto ele estiver aberto."]];

/** Link da escala para várias pessoas: espera a hora, abre para leitura e fecha sozinho. */
export default function Shared({ house, opensAt, closesAt, sharedAt, serverNow, reading }: { house: House; opensAt: number; closesAt: number; sharedAt: number; serverNow: number; /** Só chega enquanto o link está aberto. */ reading: Reading | null }) {
  const now = useServerNow(serverNow), [inside, setInside] = useState(false), early = !reading && serverNow < opensAt, over = now >= closesAt;
  // Na hora certa a página é pedida de novo: a escala só sai do servidor depois que o link abre.
  useArrival(now, early ? opensAt : Number.NaN, () => window.setTimeout(() => window.location.reload(), 400));
  const home = <Btn c="s" i="home" onClick={() => navigateDocument("/")}>Ir para tela inicial</Btn>;
  const frame = (title: string, text: string, foot: ReactNode, children?: ReactNode) => <SignupFrame stage={early ? "espera" : over ? "fechado" : "aberto"} about="Sobre este link" items={HELP} home="/" caption={early ? "A tela se abre sozinha na hora certa" : ""} foot={foot}
    left={<Hall house={house}><Dial now={now} from={early ? sharedAt : opensAt} to={early ? opensAt : closesAt} tone={over ? "off" : early ? "" : "on"} label={over ? "Encerrado" : early ? opensAt > now ? "Abre em" : "Abrindo" : "Aberto por mais"} /></Hall>}>
    <h1 tabIndex={-1}>{title}</h1><p className={k("mute")} style={{ margin: "6px 0 16px" }}>{text}</p>{children}</SignupFrame>;
  const times = <Times a="Abre" b="Fecha" from={new Date(opensAt).toISOString()} to={new Date(closesAt).toISOString()} />;
  const join = <button type="button" className={k("link")} onClick={() => navigateDocument("/criar-conta")}>Criar uma conta no Vínkulo</button>;
  if (over || (!reading && !early)) return frame("O horário deste link terminou", "Se ainda precisar ver a escala, peça um link novo à liderança.", home);
  if (early) return frame("A escala abre em breve", "Pode deixar esta tela aberta ou voltar depois pelo mesmo link.", <><Btn c="s" aria-label="Ir para tela inicial" onClick={() => navigateDocument("/")}>Tela inicial</Btn><Btn onClick={() => window.location.reload()}>Conferir agora</Btn></>, <>{times}<div style={{ marginTop: 14 }}><Note i="music">As equipes e o repertório, com os links das músicas, aparecem aqui assim que abrir.</Note></div><p style={{ marginTop: 12 }}>{join}</p></>);
  if (!inside || !reading) return frame("Você recebeu uma escala", `${house.nome} compartilhou uma escala com você. É só para leitura.`, <Btn i="right" onClick={() => { snd("entrar"); setInside(true); window.scrollTo({ top: 0, behavior: "instant" }); }}>Acessar esta escala</Btn>, <>{times}<p style={{ marginTop: 12 }}>{join}</p></>);
  return <Read house={house} reading={reading} now={now} closesAt={closesAt} />;
}
