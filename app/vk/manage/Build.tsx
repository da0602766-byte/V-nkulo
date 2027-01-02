"use client";
import { useEffect, useState } from "react";
import { navigateDocument } from "../../lib/document-navigation";
import type { TourData } from "../../lib/welcome-tour";
import Tour from "../account/Tour";
import { ask, isAbort } from "../api";
import { k } from "../k";
import { Btn, Icn, Note } from "../ui";
import { Failed, Loading, Section } from "./parts";

type State = { construcao: { feito: number; total: number } | null };
/** Porta de volta para a construção, e a apresentação que cada pessoa nova recebe. */
export default function Build({ person }: { /** Quem está vendo: a amostra cumprimenta a pessoa, não a igreja. */ person: string }) {
  const [data, setData] = useState<State | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0), [tour, setTour] = useState<TourData | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    ask<State>("/api/pilot/montagem", { signal: controller.signal, fallback: "A construção não abriu agora." }).then((result) => { setData(result); setError(""); }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, [turn]);
  const title = { t: "Construção da comunidade", s: "O passo a passo que deixa tudo com a cara de vocês." };
  if (!data) return <Section {...title}>{error ? <Failed error={error} retry={() => setTurn(turn + 1)} /> : <Loading label="Abrindo a construção" rows={2} />}</Section>;
  const open = data.construcao;
  return <Section {...title}><div className={k("bld")}>
    <div className={k("card")}><Icn n="sala" c="v" /><h3>{open ? "Continue de onde parou" : "Rever o passo a passo"}</h3><p className={k("mute sm")}>{open ? `${open.feito} de ${open.total} escolhas feitas.` : "Cores, áreas, encontros, ministérios, hierarquia, entrada e convites."}</p>
      <Btn i="right" run={async () => { await ask("/api/pilot/montagem", { body: { acao: "INICIAR" }, fallback: "A construção não abriu agora." }); return () => navigateDocument("/painel?construir=1"); }}>{open ? "Continuar" : "Abrir o passo a passo"}</Btn></div>
    <div className={k("card")}><Icn n="star" c="v" /><h3>Boas-vindas de quem chega</h3><p className={k("mute sm")}>Toda pessoa nova vê, pelo link ou pelo pedido.</p>
      <Btn c="s" i="eye" run={async () => { const result = await ask<TourData>("/api/pilot/recepcao?passeio=rever", { fallback: "A apresentação não abriu agora." }); return () => setTour(result); }}>Ver a apresentação</Btn></div></div>
    <div style={{ marginTop: 14, maxWidth: 560 }}><Note>Abrir o passo a passo não muda nada sozinho. Só vale o que você salvar.</Note></div>
    {tour && <Tour data={tour} name={person} preview onClose={() => setTour(null)} />}</Section>;
}
