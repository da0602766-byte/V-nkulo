"use client";
import { useEffect, useState } from "react";
import { k } from "./k";
import Sheet from "./Sheet";
import { snd } from "./sound";
import { Btn, Ic } from "./ui";

const SECONDS = 60;
/**
 * Um minuto de oração. Os pedidos continuam só com quem cuida deles: aqui há,
 * no máximo, a quantidade. Quem atende recebe o atalho para a Central.
 */
export default function PraySheet({ requests, onAttend, onRegister, onClose, onPray }: { requests: number; onAttend?: () => void; onRegister?: () => void; onClose: () => void; onPray: () => void }) {
  const [left, setLeft] = useState(SECONDS);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (done) return;
    const timer = window.setInterval(() => setLeft((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [done]);
  return <Sheet full t={done ? "" : "Um minuto de oração"} label={done ? "Amém" : undefined} onClose={onClose} stepKey={done ? "fim" : "ore"} foot={done ? <><Btn c={onRegister ? "s fix" : "s"} onClick={onClose}>Fechar</Btn>{onRegister && <Btn i="plus" onClick={onRegister}>Registrar no meu fio</Btn>}</> : <Btn i="hands" onClick={() => { setDone(true); snd("amem"); onPray(); }}>Amém</Btn>}>
    <div className={k("ora", done && "fim")}>
      <div className={k("orb")} aria-hidden="true"><i /><i /><i /><span style={{ position: "relative", color: "var(--act-text)" }}><Ic n={done ? "check" : "hands"} s={36} /></span></div>
      {done ? <><h1>Amém</h1><p className={k("mute")}>Obrigado por cuidar. Isso faz diferença.</p></>
        : <><p className={k("ort d")}>{requests ? `${requests} pessoas pediram oração nesta semana` : "Ore por alguém da sua comunidade"}</p>
          <p className={k("mute")}>{requests ? "Os pedidos ficam guardados com a equipe de cuidado." : "Respire fundo. No seu tempo, do seu jeito."}</p>
          <span className={k("orn num")} role="timer" aria-label={`${left} segundos`} style={{ fontSize: 17 }}>{left ? `0:${String(left).padStart(2, "0")}` : "Quando quiser"}</span></>}
      {onAttend && <button type="button" className={k("link")} onClick={onAttend}>Ver os pedidos para atender</button>}
    </div>
  </Sheet>;
}
