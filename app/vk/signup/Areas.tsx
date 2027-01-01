"use client";
import { useState } from "react";
import type { CommunityModuleKey } from "../../lib/community-modules";
import { ask } from "../api";
import { k } from "../k";
import { say } from "../say";
import Sheet from "../Sheet";
import { snd } from "../sound";
import { Btn, Ic, Icn } from "../ui";
import { AREA_KEYS, AREAS } from "./parts";

type Plan = { nome: string; modulos: readonly CommunityModuleKey[] };
type Options = { start: readonly CommunityModuleKey[]; plan: Plan; onDraft?: (areas: CommunityModuleKey[]) => void; onSaved: (areas: CommunityModuleKey[]) => void };
/** Lista das áreas e como salvar. A construção e a Gestão montam cada uma a sua moldura. */
export function useAreas({ start, plan, onDraft, onSaved }: Options) {
  const [on, setOn] = useState<ReadonlySet<CommunityModuleKey>>(() => new Set(start));
  const list = (areas: ReadonlySet<CommunityModuleKey>) => AREA_KEYS.filter((key) => areas.has(key));
  const turn = (key: CommunityModuleKey) => {
    const next = new Set(on), needs = AREAS[key].needs;
    if (next.delete(key)) {
      const also = list(next).filter((item) => AREAS[item].needs === key);
      also.forEach((item) => next.delete(item));
      if (also.length) say({ i: "info", t: `${also.map((item) => AREAS[item].t).join(" e ")} ${also.length > 1 ? "também desligaram" : "também desligou"}`, s: `Depende de ${AREAS[key].t}` });
    } else {
      next.add(key);
      if (needs && !next.has(needs)) { next.add(needs); say({ i: "info", t: `${AREAS[needs].t} ligou junto`, s: `${AREAS[key].t} precisa dessa área` }); }
    }
    snd("toque"); setOn(next); onDraft?.(list(next));
  };
  const save = async () => {
    const result = await ask<{ modulos: CommunityModuleKey[] }>("/api/pilot/montagem", { body: { acao: "AREAS", modulos: list(on) }, fallback: "Não foi possível salvar as áreas." });
    return () => onSaved(result.modulos);
  };
  return { ready: on.size > 0, save, list: <div className={k("list")}>{AREA_KEYS.map((key) => { const area = AREAS[key], allowed = plan.modulos.includes(key), active = on.has(key); return <div key={key} className={k("item ln2")}><Icn n={area.i} s={20} c={active ? "v" : ""} />
      <span className={k("g")}><b className={k("b")}>{area.t}</b><span className={k("mute sm")}>{!allowed ? `Não faz parte do plano ${plan.nome}` : area.needs ? `Usa ${AREAS[area.needs].t}` : "Incluída no plano"}</span></span>
      {allowed ? <button type="button" className={k("tog so")} role="switch" aria-checked={active} aria-label={area.t} onClick={() => turn(key)}><i /></button> : <Ic n="lock" s={18} c="mute" />}</div>; })}</div> };
}

/** O que a comunidade usa, sempre dentro do plano. */
export default function AreasSheet({ onClose, ...options }: Options & { onClose: () => void }) {
  const { list, save, ready } = useAreas(options);
  return <Sheet full t="Áreas ligadas" onClose={onClose} foot={<Btn i="check" disabled={!ready} run={save}>Salvar áreas</Btn>}>
    <p className={k("mute")} style={{ marginBottom: 6 }}>O que ficar desligado não aparece para ninguém. Nada do que já foi registrado se perde.</p>{list}</Sheet>;
}
