"use client";
import { useEffect, useState } from "react";
import { hourLabel, liveNow, nextLive, type LiveService } from "../lib/live-services";
import { ask } from "./api";
import { k } from "./k";
import { Ic } from "./ui";

/** Cartão do culto: aparece uma hora antes e muda sozinho quando a transmissão começa. */
export function LiveCard({ items, now, early = 60 }: { items: LiveService[]; now: number; early?: number }) {
  if (!now) return null;
  const live = liveNow(items, now), next = live ? null : nextLive(items, now), item = live || (next && next.start - now <= early * 60_000 ? next : null);
  if (!item) return null;
  const wait = Math.max(1, Math.ceil((item.start - now) / 60_000)), left = wait >= 1440 ? "" : wait >= 60 ? `Começa em ${Math.round(wait / 60)}h` : `Começa em ${wait} min`;
  return <section className={k("live", live && "on")} aria-label={live ? "Culto ao vivo agora" : "Próximo culto ao vivo"}>
    <span className={k("lvt")}><i aria-hidden="true" />{live ? "Ao vivo agora" : left || "Em breve"}</span>
    <b>{item.service.titulo}</b><small>{live ? `Começou às ${hourLabel(item.service.hora)}` : `Hoje, ${hourLabel(item.service.hora)}`}</small>
    <a className={k("btn")} href={item.service.link} target="_blank" rel="noopener noreferrer"><span className={k("lbl")}><Ic n="play" s={18} />{live ? "Assistir" : "Abrir no YouTube"}</span></a>
  </section>;
}

export default function Live({ now }: { now: number }) {
  const [items, setItems] = useState<LiveService[]>([]);
  useEffect(() => {
    const controller = new AbortController(), read = () => ask<{ itens: LiveService[] }>("/api/pilot/ao-vivo", { signal: controller.signal }).then((data) => setItems(data.itens)).catch(() => undefined);
    // Quem deixa a Central aberta também recebe um link trocado em cima da hora.
    const seen = () => { if (document.visibilityState === "visible") void read(); };
    void read(); document.addEventListener("visibilitychange", seen);
    return () => { controller.abort(); document.removeEventListener("visibilitychange", seen); };
  }, []);
  return <LiveCard items={items} now={now} />;
}
