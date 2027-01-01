"use client";
import { useEffect, useState } from "react";
import { navigateDocument } from "../../lib/document-navigation";
import type { Reading as ReadingData } from "../../lib/schedule-reading";
import { ask, isDenied } from "../api";
import { k } from "../k";
import { SignupFrame } from "../signup/parts";
import { Btn } from "../ui";
import { Dial, useServerNow } from "./Count";
import { Hall, type House } from "./hall";
import Read from "./Read";

/** Leitura pessoal: confere com o servidor e some da tela quando o acesso termina ou é cancelado. */
export default function Reading({ token, house, reading, job, startsAt, endsAt, serverNow }: { token: string; house: House; reading: ReadingData; job: string; startsAt: string; endsAt: string; serverNow: number }) {
  const [closed, setClosed] = useState(""), now = useServerNow(serverNow), to = Date.parse(endsAt), over = Number.isFinite(to) && now >= to;
  useEffect(() => {
    let alive = true;
    const look = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const result = await ask<{ status: string; userMatches: boolean; communityMatches: boolean }>(`/api/acesso-temporario/${token}`);
        if (alive && (result.status !== "ATIVO" || !result.userMatches || !result.communityMatches)) setClosed(result.status === "CANCELADO" ? "A liderança encerrou este acesso." : "O horário liberado terminou.");
      } catch (error) { if (alive && (isDenied(error) || (error as { status?: number }).status === 404)) setClosed("Este acesso não existe mais."); }
    };
    const timer = window.setInterval(() => void look(), 5_000);
    document.addEventListener("visibilitychange", look);
    return () => { alive = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", look); };
  }, [token]);
  if (closed || over) return <SignupFrame stage="fechado" home="/" about="Sobre este acesso" items={[["clock", "Por que fechou?", "Todo acesso temporário tem hora para terminar."]]} caption="" left={<Hall house={house}><Dial now={now} from={Date.parse(startsAt)} to={to} tone="off" label="Encerrado" /></Hall>}
    foot={<Btn c="s" i="home" onClick={() => navigateDocument("/")}>Ir para tela inicial</Btn>}><h1 tabIndex={-1}>Acesso encerrado</h1><p className={k("mute")} style={{ margin: "6px 0 16px" }}>{closed || "O horário liberado terminou."} Se ainda precisar, peça um novo link.</p></SignupFrame>;
  return <Read house={house} reading={reading} now={now} closesAt={to} job={job} />;
}
