"use client";
import { useEffect, useState, type ReactNode } from "react";
import { ask } from "./api";
import { k } from "./k";
import { buzz } from "./nav";
import { Ic } from "./ui";

const flat = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLocaleLowerCase("pt-BR");
/** Campo de local: sugere o endereço da igreja, tirado do CEP dela, e os lugares que a equipe já usou. */
export default function PlaceField({ value, onChange, recent = [], max = 180, label = "Local", placeholder = "Rua, sala ou nome do lugar" }: { value: string; onChange: (value: string) => void; recent?: string[]; max?: number; label?: ReactNode; placeholder?: string }) {
  const [home, setHome] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    ask<{ endereco: string }>("/api/pilot/comunidades/endereco", { signal: controller.signal }).then((data) => setHome(data.endereco || "")).catch(() => undefined);
    return () => controller.abort();
  }, []);
  const typed = flat(value), count = new Map<string, { text: string; n: number }>();
  for (const item of recent) { const key = flat(item || ""); if (key && key !== flat(home)) count.set(key, { text: item.trim(), n: (count.get(key)?.n || 0) + 1 }); }
  // Com algo escrito, só ficam as sugestões que combinam.
  const fits = (text: string) => flat(text) !== typed && (!typed || flat(text).includes(typed));
  const used = [...count.values()].sort((left, right) => right.n - left.n).map((item) => item.text).filter(fits).slice(0, 3), house = Boolean(home) && fits(home);
  const pick = (text: string) => { buzz(8); onChange(text.slice(0, max)); };
  return <div className={k("lcl")}><label className={k("field")}><span>{label}</span><input value={value} maxLength={max} placeholder={placeholder} autoComplete="off" onChange={(event) => onChange(event.target.value)} /></label>
    {house && <button type="button" className={k("lch")} onClick={() => pick(home)}><Ic n="pin" s={19} /><span className={k("g")}><b>{home}</b><small>Endereço da igreja. Falta só o número.</small></span><em>Usar</em></button>}
    {used.length > 0 && <div className={k("lcu")} role="group" aria-label="Lugares já usados">{used.map((text) => <button key={text} type="button" className={k("chip")} onClick={() => pick(text)}><Ic n="clock" s={15} /><span>{text}</span></button>)}</div>}</div>;
}
