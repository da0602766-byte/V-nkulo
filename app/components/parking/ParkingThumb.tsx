"use client";
import { useEffect, useRef, useState } from "react";
import type { CatalogModelItem } from "../../lib/parking-catalog";
import { ghostObject } from "./parking-forms";
import { PlanItem } from "./ParkingPlan";

/** Miniatura do item: a foto do próprio modelo 3D e, até ela ficar pronta (ou sem placa de vídeo), o desenho visto de cima. */
export default function ParkingThumb({ item }: { item: CatalogModelItem }) {
  const box = useRef<HTMLSpanElement>(null), [url, setUrl] = useState("");
  useEffect(() => {
    const node = box.current; if (!node) return; let gone = false, stop = () => undefined as void;
    const watch = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return; watch.disconnect();
      import("./parking-thumbs").then(({ thumbnail }) => { if (!gone) stop = thumbnail(item, (next) => { if (!gone) setUrl(next); }); }).catch(() => undefined);
    }, { rootMargin: "120px" });
    watch.observe(node); return () => { gone = true; watch.disconnect(); stop(); };
  }, [item]);
  const size = Math.max(item.width, item.depth * 1.4) * 1.16;
  return <span ref={box} className="pbe-thumb" aria-hidden="true">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {url ? <img src={url} alt="" decoding="async" /> : <svg viewBox={`${-size / 2} ${-size / 2.8} ${size} ${size / 1.4}`}><PlanItem o={{ ...ghostObject({ kind: item.kind, name: "", width: item.width, depth: item.depth, height: item.height, color: item.color, rotation: 0, modelKey: item.key }), id: `mini-${item.key}` }} state="available" /></svg>}</span>;
}
