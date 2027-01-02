"use client";
import { useEffect, useState } from "react";
const MIN = .85, MAX = 1.25;
/** Tamanho do texto escolhido pela pessoa, o mesmo que vale no painel da comunidade. */
export function useFontScale(email: string) {
  const key = `vinkulo:font-scale:${email.trim().toLowerCase()}`, [scale, setScale] = useState<number | null>(null);
  useEffect(() => { const timer = window.setTimeout(() => { let saved = 1; try { saved = Number(window.localStorage.getItem(key) ?? "1"); } catch { /* fica no padrão */ } setScale(saved >= MIN && saved <= MAX ? Math.round(saved * 100) / 100 : 1); }, 0); return () => window.clearTimeout(timer); }, [key]);
  useEffect(() => {
    if (scale == null) return;
    const root = document.documentElement;
    root.style.zoom = String(scale); root.style.setProperty("--vinkulo-ui-scale", String(scale)); root.style.setProperty("--vinkulo-ui-scale-inverse", String(1 / scale));
    root.dataset.vinkuloScale = scale > 1 ? "ampliado" : scale < 1 ? "reduzido" : "normal";
    try { window.localStorage.setItem(key, String(scale)); window.localStorage.setItem("vinkulo:font-scale", String(scale)); } catch { /* vale nesta visita */ }
  }, [key, scale]);
  return [scale ?? 1, (value: number) => setScale(Math.min(MAX, Math.max(MIN, Math.round(value * 100) / 100)))] as const;
}
