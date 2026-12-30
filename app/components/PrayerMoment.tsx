"use client";
import { useEffect, useState } from "react";
import AppIcon from "./AppIcon";
import Sheet from "./Sheet";
import "./fio.css";

const SECONDS = 60;

/**
 * Um minuto de oração. Os pedidos continuam só com quem cuida deles: aqui há,
 * no máximo, a quantidade. Quem atende recebe o atalho para a Central.
 */
export default function PrayerMoment({ requests, canAttend, onClose, onPray }: {
  requests: number; canAttend: boolean; onClose: () => void; onPray: () => void;
}) {
  const [left, setLeft] = useState(SECONDS);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (done) return;
    const timer = window.setInterval(() => setLeft((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [done]);
  return <Sheet title={done ? "Amém" : "Um minuto de oração"} onClose={onClose}>
    <div className="v-sheet-body fio-pray">
      <div className={`fio-orb${done ? " done" : ""}`} aria-hidden="true"><i /><i /><i /><AppIcon name={done ? "check" : "hands"} size={42} /></div>
      {done
        ? <p>Obrigado por cuidar. Isso faz diferença.</p>
        : <><p>{requests ? `${requests} pessoas pediram oração nesta semana. ` : ""}Respire fundo e ore por quem precisa de cuidado na sua comunidade.</p>
          <small>{requests ? "Os pedidos ficam guardados com a equipe de cuidado." : "No seu tempo, do seu jeito."}</small>
          <span className="fio-count" role="timer" aria-label={`${left} segundos`}>{left ? `0:${String(left).padStart(2, "0")}` : "Quando quiser"}</span></>}
      {canAttend && <a href="/painel?view=solicitacoes">Ver os pedidos para atender<AppIcon name="next" size={17} /></a>}
    </div>
    <footer className="v-sheet-foot">
      {done ? <button type="button" className="v-btn act" onClick={onClose}>Fechar</button>
        : <button type="button" className="v-btn act" onClick={() => { setDone(true); onPray(); }}>Amém</button>}
    </footer>
  </Sheet>;
}
