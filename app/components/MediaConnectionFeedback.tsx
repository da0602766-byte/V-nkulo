"use client";

import { useEffect, useState } from "react";
import { MEDIA_FAILURE_EVENT, type MediaFailure } from "../lib/media-feedback";
import { authorizeGoogle } from "../lib/google-authorization-client";
import { say, sayError } from "../vk/say";
import TransientFeedback from "./TransientFeedback";

export default function MediaConnectionFeedback() {
  const [failure, setFailure] = useState<MediaFailure | null>(null);
  useEffect(() => {
    const receive = (event: Event) => {
      const next = (event as CustomEvent<MediaFailure>).detail;
      // As telas novas têm a própria faixa de avisos; as demais usam a antiga.
      if (!document.querySelector(".vk")) { setFailure(next); return; }
      if (next === "DRIVE_RECONNECT") say({ i: "link", up: true, t: "Reconecte o Google Drive", s: "Suas fotos e arquivos voltam a aparecer", l: "Reconectar", f: () => { void authorizeGoogle("/api/auth/google/start?purpose=drive&returnTo=%2Fpainel%3Fview%3Dconta").catch(sayError); } });
      else say({ i: "img", t: "Algumas imagens não abriram", s: "Quem as enviou precisa reconectar o Google Drive", snd: null });
    };
    window.addEventListener(MEDIA_FAILURE_EVENT, receive);
    return () => window.removeEventListener(MEDIA_FAILURE_EVENT, receive);
  }, []);
  if (!failure) return null;
  return <TransientFeedback>
    {failure === "DRIVE_RECONNECT" ? <>
      <p>Reconecte o Google Drive para visualizar suas fotos e arquivos.</p>
      <a href="/api/auth/google/start?purpose=drive&returnTo=%2Fpainel%3Fview%3Dconta">Reconectar Google Drive</a>
    </> : <p>Algumas mídias estão indisponíveis. A pessoa responsável pelos arquivos precisa reconectar o Google Drive.</p>}
  </TransientFeedback>;
}
