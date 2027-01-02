"use client";
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import type { AppIconName } from "../../components/AppIcon";
import { k } from "../k";
import { bindVideo, listen, useListening, type Playing, type Source } from "../listen";
import { buzz } from "../nav";
import { Ic } from "../ui";
import { clock, lookup, videoOf } from "./songs";

/** Ícone da música: vira um anel que se fecha junto com ela e comemora no fim. */
function Disc({ playing, icon, soft }: { playing: Playing; icon: AppIconName; soft: boolean }) {
  const on = Boolean(playing.id), part = playing.state === "fim" ? 1 : playing.total ? Math.min(1, playing.at / playing.total) : 0;
  return <span className={k("disc", soft && "v", on && "on")} data-s={on ? playing.state : undefined} style={{ "--p": part } as CSSProperties} aria-hidden="true">
    {on && <svg viewBox="0 0 46 46"><circle cx="23" cy="23" r="21" /><circle cx="23" cy="23" r="21" pathLength={1} /></svg>}
    {!on ? <><Ic n={icon} s={22} /><Ic n="play" s={20} c="pl" /></> : playing.state === "fim" ? <Ic n="check" s={22} /> : playing.state === "pausa" ? <Ic n="play" s={20} /> : <span className={k("eqz")}><i /><i /><i /><i /></span>}
    {playing.state === "fim" && <span className={k("fogo")}>{Array.from({ length: 8 }, (_, index) => <i key={index} style={{ "--a": `${index * 45}deg` } as CSSProperties} />)}</span>}</span>;
}
function Video({ id, title }: { id: string; title: string }) {
  const node = useRef<HTMLIFrameElement>(null);
  useEffect(() => node.current ? bindVideo(node.current) : undefined, [id]);
  return <div className={k("tela")}><iframe ref={node} title={`Vídeo: ${title}`} allow="autoplay; encrypted-media; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"
    src={`https://www.youtube-nocookie.com/embed/${id}?${new URLSearchParams({ autoplay: "1", playsinline: "1", rel: "0", enablejsapi: "1", origin: window.location.origin })}`} /></div>;
}

/**
 * Uma música da lista. Tocar na linha ouve: a música inteira quando há o vídeo
 * certo, ou o trecho oficial de 30 segundos.
 */
export default function SongLine({ id, ministryId, title, name = title, sub, links = [], sample, icon = "music", soft = true, end, children, c = "" }: {
  id: string; ministryId: number; /** Nome usado para procurar. */ title: string; name?: ReactNode; sub: ReactNode; links?: { url: string }[]; /** Trecho já conhecido. */ sample?: Source; icon?: AppIconName; soft?: boolean; end?: ReactNode; children?: ReactNode; c?: string;
}) {
  const playing = useListening(id), on = Boolean(playing.id), video = links.map((link) => videoOf(link.url)).find(Boolean) || "";
  const piece = async (): Promise<Source | null> => {
    if (sample?.trecho) return sample;
    const song = (await lookup(ministryId, title)).songs.find((item) => item.trecho);
    return song ? { trecho: song.trecho, apple: song.apple, titulo: title } : null;
  };
  const toggle = () => { buzz(8); void listen(id, () => video ? { video, titulo: title } : piece(), video ? piece : undefined); };
  const time = playing.state === "abre" ? "Abrindo o som…" : playing.state === "fim" ? playing.source?.video ? "Acabou" : "Fim do trecho" : `${clock(playing.at) || "0:00"} de ${clock(playing.total) || "0:30"}${playing.state === "pausa" ? " · em pausa" : ""}`;
  return <div className={k("ouv", on && "on", c)}><div className={k("row")} style={{ gap: 4 }}>
    <button type="button" className={k("item")} aria-label={`${on && playing.state === "toca" ? "Pausar" : "Ouvir"} ${title}`} aria-pressed={on} onClick={toggle}><Disc playing={playing} icon={icon} soft={soft} /><span className={k("g")}><b className={k("b")}>{name}</b><span className={k("mute sm", on && "num")}>{on ? time : sub}</span></span></button>{end}</div>
    {playing.source?.video && <Video key={playing.source.video} id={playing.source.video} title={title} />}
    {on && playing.source && !playing.source.video && <p className={k("mute sm cred")}>Trecho de 30 segundos da {playing.source.apple ? <a href={playing.source.apple} target="_blank" rel="noopener noreferrer">Apple Music</a> : "Apple Music"}</p>}
    {children}</div>;
}
/** Ao lado da linha que toca: este botão é o que escolhe a música. */
export const SongPick = ({ name, on, go, wait = false, off = false }: { name: string; on: boolean; go: () => void; wait?: boolean; off?: boolean }) => <button type="button" className={k("sfb")} aria-pressed={on} disabled={wait || off} aria-label={`${on ? "Tirar" : "Escolher"} ${name}`} onClick={go}>
  <span className={k("sfadd", on && "on", wait && "wait")}><Ic n={on ? "check" : "plus"} s={18} /></span></button>;
