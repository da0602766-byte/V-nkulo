"use client";
import { useRef, useState } from "react";
import { ask } from "../api";
import type { LatLng } from "../../lib/distance";
import { k } from "../k";
import Sheet from "../Sheet";
import { cepMask, Field, placeName, useCep, type Place } from "../signup/parts";
import { Btn, Note } from "../ui";

/** De onde a pessoa está olhando. Fica só nesta tela: nada é salvo nem enviado para a comunidade. */
export type Near = { nome: string; cidade: string; ponto: LatLng | null };

const here = () => new Promise<LatLng>((resolve, reject) => {
  const slow = "Sua localização demorou para responder. Use o CEP.";
  if (!navigator.geolocation) { reject(new Error("Este aparelho não informa a localização. Use o CEP.")); return; }
  // O tempo limite do navegador não conta a espera pela permissão.
  const timer = window.setTimeout(() => reject(new Error(slow)), 20_000);
  navigator.geolocation.getCurrentPosition(({ coords }) => { window.clearTimeout(timer); resolve([coords.latitude, coords.longitude]); },
    (cause) => { window.clearTimeout(timer); reject(new Error(cause.code === 1 ? "A localização não foi liberada. Use o CEP." : slow)); }, { timeout: 12_000, maximumAge: 600_000 });
});

export default function NearSheet({ onPick, onClose }: { onPick: (near: Near) => void; onClose: () => void }) {
  const [value, setValue] = useState(""), [problem, setProblem] = useState(""), cep = useCep(value), ready = value.length === 9, asking = useRef(false);
  // O aplicativo Android ainda não pede a permissão de localização.
  const canAsk = !window.VinkuloAndroid && "geolocation" in navigator;
  const byCep = async () => {
    const place = await ask<Place & { ponto: LatLng | null }>(`/api/public/cep/${value.replace(/\D/g, "")}?ponto=1`, { fallback: "A consulta de CEP não respondeu agora." });
    return () => onPick({ nome: place.cidade, cidade: place.estado ? `${place.cidade}, ${place.estado}` : place.cidade, ponto: place.ponto });
  };
  const byDevice = async () => {
    if (asking.current) return false;
    asking.current = true; setProblem("");
    try { const ponto = await here(); return () => onPick({ nome: "você", cidade: "", ponto }); }
    catch (cause) { setProblem((cause as Error).message); return false; } finally { asking.current = false; }
  };
  return <Sheet t="Perto de você" onClose={onClose} foot={<Btn i="search" disabled={!ready || cep.missing} run={byCep}>Ver igrejas perto</Btn>}>
    <div className={k("stack")} style={{ gap: 14 }}>
      {canAsk && <Btn c="s w" i="pin" run={byDevice}>Usar minha localização</Btn>}
      {problem && <Note i="alert">{problem}</Note>}
      <Field id="perto-cep" label={canAsk ? "Ou digite um CEP" : "Seu CEP"} inputMode="numeric" autoComplete="postal-code" maxLength={9} placeholder="00000-000" value={value} onChange={(event) => setValue(cepMask(event.target.value))} ok={Boolean(cep.place)} error={cep.missing ? "Este CEP não existe. Confira os números." : ""} hint={cep.place ? placeName(cep.place) : undefined} />
      <p className={k("mute sm")}>Sua localização serve só para ordenar a lista agora. O Vínkulo não guarda.</p></div></Sheet>;
}
