"use client";
import { useEffect, useRef, useState } from "react";
import { navigateDocument } from "../../lib/document-navigation";
import { k } from "../k";
import { Ic } from "../ui";
import { CountPill, useServerNow } from "./Count";

/** Faixa no painel de quem entrou por acesso temporário. */
export default function Banner({ label, endsAt }: { label: string; endsAt: string }) {
  const [server, setServer] = useState(0), [message, setMessage] = useState(""), now = useServerNow(server), to = Date.parse(endsAt), leaving = useRef(false);
  const over = server > 0 && now >= to;
  useEffect(() => {
    let alive = true;
    const look = async () => {
      if (document.visibilityState !== "visible" || leaving.current) return;
      try {
        const response = await fetch("/api/pilot/acesso-temporario/atual", { cache: "no-store" }), result = await response.json() as { status?: string; serverNow?: number };
        if (!alive) return;
        if (response.ok && result.status === "ATIVO") { setMessage(""); setServer((current) => current || Number(result.serverNow) || 0); return; }
        if (response.status >= 500) { setMessage("Conferindo o acesso"); return; }
        leaving.current = true;
        const status = String(result.status || "encerrado").toLowerCase();
        setMessage(status === "cancelado" ? "A liderança encerrou este acesso" : "O horário terminou");
        window.setTimeout(() => navigateDocument(`/painel?acessoTemporario=${encodeURIComponent(status)}`), 900);
      } catch { if (alive) setMessage("Conferindo o acesso"); }
    };
    void look();
    const timer = window.setInterval(() => void look(), 5_000);
    document.addEventListener("visibilitychange", look);
    return () => { alive = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", look); };
  }, [over]);
  return <aside className={k("acb")} role="status"><Ic n="clock" s={20} /><b>{message || `${label} liberado para você`}</b>{!message && server > 0 && <CountPill to={to} now={now} label="Fecha em" />}</aside>;
}
