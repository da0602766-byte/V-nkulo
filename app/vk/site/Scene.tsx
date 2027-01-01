"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getMotionSnapshot, setMotionPreference, subscribeMotion } from "../../lib/motion-preference";
import Lights from "../central/Lights";
import { k } from "../k";
import { Ic } from "../ui";

const Layer = ({ name, c }: { name: string; c: string }) => <picture className={k(c)}><source media="(max-width:700px)" srcSet={`/site/${name}-celular.webp`} /><img src={`/site/${name}.webp`} alt="" fetchPriority="high" decoding="async" /></picture>;

/** Abertura em camadas: as luzes passam entre o fundo e a pessoa, e a câmera se aproxima devagar. */
export default function Scene() {
  const box = useRef<HTMLDivElement>(null), [paused, setPaused] = useState(false), [away, setAway] = useState(false);
  const motion = useSyncExternalStore(subscribeMotion, getMotionSnapshot, () => "auto:normal"), off = motion.startsWith("reduced") || (motion.startsWith("auto") && motion !== "auto:normal");
  useEffect(() => {
    // Fora da tela, nada se move: poupa bateria e deixa a rolagem livre.
    const watcher = new IntersectionObserver(([entry]) => setAway(!entry.isIntersecting));
    // A caixa de fora não ocupa espaço (display:contents); quem tem tamanho é a cena dentro dela.
    const scene = box.current?.firstElementChild;
    if (scene) watcher.observe(scene);
    return () => watcher.disconnect();
  }, []);
  return <>
    <div ref={box} className={k("wbk", (paused || away) && "para")} aria-hidden="true"><div><Layer name="culto-fundo" c="wb1" /><span className={k("wbfx")}><i /><i /><i /><i /></span><b /><Layer name="culto-pessoa" c="wb2" /></div><Lights /></div>
    <button type="button" className={k("wbmv")} aria-label={off ? "Ligar movimento" : paused ? "Continuar movimento" : "Pausar movimento"} onClick={() => { if (off) { setMotionPreference("full"); setPaused(false); } else setPaused(!paused); }}>{off || paused ? <Ic n="play" s={18} /> : <i aria-hidden="true" />}{off && <span>Ligar movimento</span>}</button>
  </>;
}
