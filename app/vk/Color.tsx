"use client";
import { useState, type CSSProperties } from "react";
import { toHex, toHsl, type Hsl } from "./tone";
import { k } from "./k";
import { buzz } from "./nav";
import Sheet from "./Sheet";
import { Btn, Ic } from "./ui";

export const SOFT = ["#e8edf5", "#e3ecff", "#dff1f7", "#dff3e8", "#eef5d8", "#fdf3d0", "#fde8d3", "#fbe0dd", "#fbe3ef", "#f0e4fb", "#ece7df", "#dcdfe6"];
export const VIVID = ["#6420e8", "#2f6bff", "#0a84a8", "#0b7a53", "#5d8a12", "#c98a00", "#d9631e", "#d12f45", "#b02a63", "#7a3fa0", "#6b5a45", "#3c4150"];

/** Escolha de cor do Vínkulo: tons prontos ao toque e três controles para acertar. */
export default function ColorPick({ value, onChange, swatches = SOFT }: { value: string; onChange: (hex: string) => void; swatches?: readonly string[] }) {
  // A matiz continua no lugar mesmo quando a cor passa pelo cinza, pelo branco ou pelo preto.
  const [hsl, setHsl] = useState<Hsl>(() => toHsl(value));
  const apply = (change: Partial<Hsl>) => { const next = { ...hsl, ...change }; setHsl(next); onChange(toHex(next)); };
  const current = value.toLowerCase(), pure = `hsl(${hsl.h} 85% 52%)`;
  const line = (label: string, key: keyof Hsl, max: number, track: string, text: string) => <label className={k("cline")}><span className={k("row between")}><b className={k("b")}>{label}</b><span className={k("mute sm")}>{text}</span></span>
    <input type="range" min={0} max={max} value={hsl[key]} aria-valuetext={text} style={{ "--trilho": track, "--ponto": key === "h" ? pure : toHex(hsl) } as CSSProperties} onChange={(event) => apply({ [key]: Number(event.target.value) })} /></label>;
  return <div className={k("cpick")}>
    <div className={k("cswa")} role="group" aria-label="Tons prontos">{swatches.map((color) => <button key={color} type="button" style={{ background: color }} aria-label={`Usar o tom ${color}`} aria-pressed={current === color} onClick={() => { buzz(6); setHsl(toHsl(color)); onChange(color); }}>
      {current === color && <span><Ic n="check" s={17} /></span>}</button>)}</div>
    {line("Cor", "h", 359, "linear-gradient(90deg,#f33,#fc3,#3c3,#3cc,#36f,#c3f,#f36,#f33)", ["Vermelho", "Laranja", "Amarelo", "Verde", "Verde-água", "Azul", "Violeta", "Rosa", "Vermelho"][Math.round(hsl.h / 45)])}
    {line("Intensidade", "s", 100, `linear-gradient(90deg,hsl(${hsl.h} 0% ${hsl.l}%),hsl(${hsl.h} 100% ${hsl.l}%))`, `${hsl.s}%`)}
    {line("Claridade", "l", 100, `linear-gradient(90deg,#000,hsl(${hsl.h} ${hsl.s}% 50%),#fff)`, `${hsl.l}%`)}
  </div>;
}

/** Botão que mostra a cor atual e abre a escolha em uma folha. */
export function ColorField({ value, onChange, label, className, disabled }: { value: string; onChange: (hex: string) => void; label: string; className?: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false), [draft, setDraft] = useState(value);
  return <><button type="button" className={`${k("cfield")}${className ? ` ${className}` : ""}`} style={{ background: value }} aria-haspopup="dialog" aria-label={`${label}: ${value}. Trocar`} disabled={disabled} onClick={() => { setDraft(value); setOpen(true); }} />
    {open && <Sheet t={label} onClose={() => setOpen(false)} foot={<><Btn c="s" onClick={() => setOpen(false)}>Cancelar</Btn><Btn i="check" onClick={() => { onChange(draft); setOpen(false); }}>Usar esta cor</Btn></>}>
      <div className={k("camo")} style={{ background: draft }} aria-hidden="true" /><ColorPick value={draft} onChange={setDraft} swatches={VIVID} /></Sheet>}</>;
}
