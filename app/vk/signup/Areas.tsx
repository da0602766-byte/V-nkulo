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

/** O que a comunidade usa, sempre dentro do plano. Serve à montagem e à Gestão. */
export default function AreasSheet({ start, plan, onDraft, onSaved, onClose }: { start: readonly CommunityModuleKey[]; plan: { nome: string; modulos: readonly CommunityModuleKey[] }; onDraft?: (areas: CommunityModuleKey[]) => void; onSaved: (areas: CommunityModuleKey[]) => void; onClose: () => void }) {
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
  return <Sheet full t="Áreas ligadas" onClose={onClose} foot={<Btn i="check" disabled={!on.size} run={save}>Salvar áreas</Btn>}>
    <p className={k("mute")} style={{ marginBottom: 6 }}>O que ficar desligado não aparece para ninguém. Nada do que já foi registrado se perde.</p>
    <div className={k("list")}>{AREA_KEYS.map((key) => { const area = AREAS[key], allowed = plan.modulos.includes(key), active = on.has(key); return <div key={key} className={k("item ln2")}><Icn n={area.i} s={20} c={active ? "v" : ""} />
      <span className={k("g")}><b className={k("b")}>{area.t}</b><span className={k("mute sm")}>{!allowed ? `Não faz parte do plano ${plan.nome}` : area.needs ? `Usa ${AREAS[area.needs].t}` : "Incluída no plano"}</span></span>
      {allowed ? <button type="button" className={k("tog so")} role="switch" aria-checked={active} aria-label={area.t} onClick={() => turn(key)}><i /></button> : <Ic n="lock" s={18} c="mute" />}</div>; })}</div>
  </Sheet>;
}
