"use client";
import { type CSSProperties } from "react";
import AppIcon from "./AppIcon";
import Sheet from "./Sheet";
import { ministryLook } from "../lib/ministry-look";
import "./ministry-tiles.css";

type Option = { id: number; nome: string; categoria: string; total_integrantes: number; responsavel_nome: string | null };

/**
 * Primeiro passo de uma escala: para qual ministério? A lista já chega só com os
 * ministérios que a pessoa pode escalar, e o servidor confere de novo ao salvar.
 */
export default function MinistryPicker({ options, current, everyMinistry, losesDraft, onPick, onClose }: {
  options: Option[]; current: number | null; everyMinistry: boolean; losesDraft: boolean; onPick: (id: number) => void; onClose: () => void;
}) {
  return <Sheet title="Para qual ministério?" onClose={onClose}>
    <div className="v-sheet-body">
      <div className="min-pick">
        {options.map((item, index) => {
          const look = ministryLook(item.categoria);
          return <button key={item.id} type="button" className="min-tone" data-tone={look.tone} aria-pressed={item.id === current}
            style={{ "--i": index } as CSSProperties} onClick={() => onPick(item.id)}>
            <AppIcon name={look.icon} size={84} className="min-big" />
            <span className="min-pick-top"><AppIcon name={look.icon} size={24} /><i><AppIcon name="check" size={15} /></i></span>
            <span><b>{item.nome}</b><small>{item.total_integrantes} {item.total_integrantes === 1 ? "pessoa" : "pessoas"}{item.responsavel_nome ? ` · ${item.responsavel_nome.trim().split(/\s+/)[0]}` : ""}</small></span>
          </button>;
        })}
      </div>
      {!everyMinistry && <p className="v-note"><AppIcon name="lock" size={20} /><span>Você vê só {options.length > 1 ? "os ministérios" : "o ministério"} sob sua responsabilidade. As outras equipes aparecem para quem cuida delas.</span></p>}
      {losesDraft && <p className="v-note warn"><AppIcon name="alert" size={20} /><span>Trocar de ministério recomeça a escala: equipe, tarefas e horários escolhidos não acompanham.</span></p>}
    </div>
  </Sheet>;
}
