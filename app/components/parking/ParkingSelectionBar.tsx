"use client";
import { useEffect, useRef, useState } from "react";
import type { Align } from "../../lib/parking-edit";
import { SCENE_LABELS, type SceneObject } from "../../lib/parking-scene";

const ICONS = {
  left: "M3 3v14M6 6h9v3H6zM6 11h5v3H6z", turnLeft: "M4 4v4h4M4.5 8A6.5 6.5 0 1 1 3.8 12", turnRight: "M16 4v4h-4M15.5 8a6.5 6.5 0 1 0 .7 4", copy: "M7 7h9v9H7zM4 13V4h9", lock: "M5 9h10v8H5zM7 9V6.5a3 3 0 0 1 6 0V9", unlock: "M5 9h10v8H5zM7 9V6.5a3 3 0 0 1 5.8-1", trash: "M4 6h12M8 6V4h4v2M6 6l.7 11h6.6L14 6M9 9v5M11 9v5", details: "M4 6h7M15 6h1M4 14h1M9 14h7M13 4v4M7 12v4", align: "M10 3v14M5 6h10v3H5zM7 11h6v3H7z",
} as const;
const Icon = ({ name }: { name: keyof typeof ICONS }) => <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>;
const SIDES: readonly (readonly [Align, string])[] = [["left", "Esquerda"], ["center", "Centro"], ["right", "Direita"], ["top", "Em cima"], ["middle", "Meio"], ["bottom", "Embaixo"]];

type Props = { items: SceneObject[]; busy: boolean; detailsOpen: boolean; onTurn: (degrees: number) => void; onCopy: () => void; onLock: () => void; onRemove: () => void; onAlign: (to: Align) => void; onSpread: (axis: "x" | "y") => void; onDetails: () => void };

/** As ações mais usadas do item escolhido, sem precisar abrir o painel. */
export function ParkingSelectionBar({ items, busy, detailsOpen, onTurn, onCopy, onLock, onRemove, onAlign, onSpread, onDetails }: Props) {
  const [aligning, setAligning] = useState(false), many = items.length > 1, locked = items.every((item) => item.locked), held = busy || locked;
  const spaces = items.filter((item) => item.kind === "space").length, title = many ? `${items.length} ${spaces === items.length ? "vagas" : "itens"}` : items[0].name;
  return <div className="pbe-pick" role="toolbar" aria-label={`Ações para ${title}`} data-testid="parking-selection-bar">
    {many && aligning && <div className="pbe-pick-align" role="group" aria-label="Alinhar">
      {SIDES.map(([to, label]) => <button key={to} type="button" disabled={held} onClick={() => onAlign(to)}>{label}</button>)}
      {items.length > 2 && <><button type="button" disabled={held} onClick={() => onSpread("x")}>Espaçar na largura</button><button type="button" disabled={held} onClick={() => onSpread("y")}>Espaçar na altura</button></>}
    </div>}
    <div className="pbe-pick-row">
      <span className="pbe-pick-name"><strong>{title}</strong><small>{many ? "selecionados" : SCENE_LABELS[items[0].kind]}</small></span>
      <button type="button" disabled={held} aria-label="Girar para a esquerda" title="Girar 45° à esquerda (Shift+R)" onClick={() => onTurn(-45)}><Icon name="turnLeft" /></button>
      <button type="button" disabled={held} aria-label="Girar para a direita" title="Girar 45° à direita (R)" onClick={() => onTurn(45)}><Icon name="turnRight" /></button>
      {many && <button type="button" disabled={held} aria-expanded={aligning} aria-label="Alinhar e espaçar" title="Alinhar e espaçar" onClick={() => setAligning(!aligning)}><Icon name="align" /></button>}
      <button type="button" disabled={busy} aria-label="Duplicar" title="Duplicar ao lado (Ctrl+D)" onClick={onCopy}><Icon name="copy" /></button>
      <button type="button" disabled={busy} aria-pressed={locked} aria-label={locked ? "Liberar" : "Fixar no lugar"} title={locked ? "Liberar para mover" : "Fixar no lugar"} onClick={onLock}><Icon name={locked ? "lock" : "unlock"} /></button>
      <button type="button" disabled={held} className="is-danger" aria-label="Excluir" title="Excluir (Delete)" onClick={onRemove}><Icon name="trash" /></button>
      <button type="button" aria-pressed={detailsOpen} aria-label="Detalhes" title="Nome, medidas e cor" onClick={onDetails}><Icon name="details" /></button>
    </div>
  </div>;
}

const KEYS: readonly (readonly [string, string])[] = [["Setas", "Mover meio metro (com Shift, 2 m)"], ["R", "Girar 45° (Shift+R volta)"], ["Ctrl + D", "Duplicar continuando a fileira"], ["Ctrl + C / V", "Copiar e colar"], ["Ctrl + Z / Y", "Desfazer e refazer"], ["Ctrl + S", "Salvar o rascunho"], ["Ctrl + A", "Selecionar tudo"], ["Shift + arrastar", "Selecionar uma área"], ["Alt ao arrastar", "Mover sem o ímã"], ["Delete", "Excluir"], ["F", "Aproximar da seleção"], ["G", "Ligar ou desligar a grade"], ["1 e 2", "Trocar entre 3D e planta"], ["Esc", "Cancelar ou soltar a seleção"]];
export function ParkingShortcuts({ onClose }: { onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => close.current?.focus(), []);
  return <div className="pbe-modal-backdrop" role="dialog" aria-modal="true" aria-label="Atalhos do teclado" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="pbe-modal pbe-keys"><strong>Atalhos do teclado</strong><dl>{KEYS.map(([key, text]) => <div key={key}><dt>{key}</dt><dd>{text}</dd></div>)}</dl><div className="pbe-modal-actions"><button ref={close} type="button" className="pbe-btn-violet" onClick={onClose}>Entendi</button></div></div>
  </div>;
}
