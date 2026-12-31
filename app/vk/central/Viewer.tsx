"use client";
import { useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type WheelEvent as ReactWheelEvent } from "react";
import { createPortal } from "react-dom";
import SafeImage from "../../components/SafeImage";
import { k } from "../k";
import { vkLayer } from "../layer";
import { buzz, useWide } from "../nav";
import { useOverlay } from "../Sheet";
import { Ic } from "../ui";
import { useComments } from "./Comments";

/** Para onde a pessoa foi ao trocar de foto: a próxima entra por esse lado, sem piscar. */
let moving: "" | "ant" | "prox" = "";
const MAX = 4, limit = (value: number, edge: number) => Math.min(edge, Math.max(-edge, value));

/** Conversa da publicação ao lado da foto, no computador. */
function Talk({ postId, open, onCount }: { postId: number; open: boolean; onCount: (total: number) => void }) {
  const { body, foot } = useComments({ postId, open, onCount });
  return <><div className={k("vwc")}>{body}</div>{foot && <div className={k("vwf")}>{foot}</div>}</>;
}

/** Foto ampliada com a publicação inteira por perto: quem publicou, texto, reações e conversa. */
export default function Viewer({ postId, src, thumbnail, alt, open, talk, head, tag, title, text, acts, at, total, onCount, onSave, onClose, onBefore, onAfter }: {
  postId: number; src: string; thumbnail?: string; alt: string; open: boolean; talk: boolean; head: ReactNode; tag: ReactNode; title: string; text: string; acts: ReactNode;
  at: number; total: number; onCount: (total: number) => void; onSave: () => void; onClose: () => void; onBefore?: () => void; onAfter?: () => void;
}) {
  const root = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null), photo = useRef<HTMLDivElement>(null);
  const wide = useWide(), [from] = useState(() => moving), [clean, setClean] = useState(false), [more, setMore] = useState(false), [failed, setFailed] = useState(false), [zoomed, setZoomed] = useState(false);
  useOverlay(root, panel, { onClose, quiet: () => moving !== "", back: () => document.querySelector<HTMLElement>(`#publicacao-${postId} .vk-fot`) });
  useLayoutEffect(() => { moving = ""; }, []);
  const go = (side: "ant" | "prox") => { const next = side === "ant" ? onBefore : onAfter; if (!next) return false; moving = side; buzz(6); next(); return true; };

  // Zoom e arraste mexem direto no estilo: seguem o dedo sem redesenhar a tela.
  const view = useRef({ z: 1, x: 0, y: 0 }), points = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef({ x: 0, y: 0, vx: 0, vy: 0, gap: 0, z: 1, moved: false }), tap = useRef({ time: 0, timer: 0 });
  const paint = (soft: boolean) => {
    const node = photo.current; if (!node) return;
    const { z, x, y } = view.current;
    node.classList.toggle("vk-soft", soft);
    node.style.transform = `translate(${x}px,${y}px) scale(${z})`;
    setZoomed(z > 1);
  };
  const place = (z: number, x: number, y: number, soft = false) => {
    const box = photo.current?.getBoundingClientRect(), scale = Math.min(MAX, Math.max(1, z)), shown = view.current.z;
    const w = (box?.width || 0) / shown, h = (box?.height || 0) / shown;
    view.current = scale === 1 ? { z: 1, x: 0, y: 0 } : { z: scale, x: limit(x, (scale - 1) * w / 2), y: limit(y, (scale - 1) * h / 2) };
    paint(soft);
  };
  const toggle = () => place(view.current.z > 1 ? 1 : 2.4, 0, 0, true);
  const gap = () => { const [a, b] = [...points.current.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const mark = (x: number, y: number) => { start.current = { x, y, vx: view.current.x, vy: view.current.y, gap: points.current.size > 1 ? gap() : 0, z: view.current.z, moved: start.current.moved }; };
  function down(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    if (!points.current.size) start.current.moved = false;
    points.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    mark(event.clientX, event.clientY);
  }
  function move(event: ReactPointerEvent<HTMLDivElement>) {
    if (!points.current.has(event.pointerId)) return;
    points.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const from = start.current;
    if (points.current.size > 1) { from.moved = true; place(from.z * gap() / Math.max(1, from.gap), from.vx, from.vy); return; }
    const dx = event.clientX - from.x, dy = event.clientY - from.y;
    if (Math.hypot(dx, dy) > 8) from.moved = true;
    if (view.current.z > 1) { place(view.current.z, from.vx + dx, from.vy + dy); return; }
    if (!from.moved || !photo.current) return;
    const side = Math.abs(dx) > Math.abs(dy);
    photo.current.classList.remove("vk-soft");
    photo.current.style.transform = side ? `translateX(${dx}px)` : `translateY(${Math.max(0, dy)}px)`;
  }
  function up(event: ReactPointerEvent<HTMLDivElement>) {
    if (!points.current.delete(event.pointerId)) return;
    const from = start.current, rest = [...points.current.values()][0];
    if (rest) { mark(rest.x, rest.y); return; }
    if (view.current.z > 1 && from.moved) return;
    const dx = event.clientX - from.x, dy = event.clientY - from.y;
    if (from.moved) {
      if (event.type === "pointerup" && Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 64 && go(dx > 0 ? "ant" : "prox")) return;
      if (event.type === "pointerup" && dy > 110 && dy > Math.abs(dx)) { onClose(); return; }
      paint(true); return;
    }
    if (event.type !== "pointerup") return;
    window.clearTimeout(tap.current.timer);
    if (event.timeStamp - tap.current.time < 300) { tap.current.time = 0; toggle(); return; }
    tap.current.time = event.timeStamp;
    if (!wide) tap.current.timer = window.setTimeout(() => setClean((value) => !value), 300);
  }
  const wheel = (event: ReactWheelEvent) => place(view.current.z * (event.deltaY < 0 ? 1.18 : .85), view.current.x, view.current.y);
  useLayoutEffect(() => { const held = tap.current; return () => window.clearTimeout(held.timer); }, []);

  const layer = vkLayer();
  if (!layer) return null;
  const long = text.length > 110 || text.includes("\n");
  return createPortal(<div ref={root}><div ref={panel} className={k("vw", clean && !wide && "limpo", from || "abre")} role="dialog" aria-modal="true" aria-label={`Foto ampliada: ${alt || "publicação"}`} tabIndex={-1}
    onKeyDown={(event) => { if ((event.target as HTMLElement).closest("textarea,input")) return; if (event.key === "ArrowLeft") go("ant"); else if (event.key === "ArrowRight") go("prox"); }}>
    <div className={k("vws")}>
      <i className={k("vwb")} style={{ backgroundImage: `url(${JSON.stringify(thumbnail || src)})` }} aria-hidden="true" />
      <div className={k("vwg", zoomed && "z")} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onWheel={wheel}>
        {failed ? <button type="button" className={k("fot vaz")} onPointerDown={(event) => event.stopPropagation()} onClick={() => setFailed(false)}><Ic n="alert" s={24} /><span>A imagem não abriu. Tentar de novo</span></button>
          : <div ref={photo} className={k("vwi")}><SafeImage src={src} alt={alt || "Imagem da publicação"} draggable={false} onError={() => setFailed(true)} /></div>}
      </div>
      <div className={k("vwt")}><button type="button" className={k("ib")} onClick={onClose} aria-label="Fechar foto"><Ic n="x" /></button>
        <span className={k("g sm num")}>{total > 1 ? `${at} de ${total}` : ""}</span>
        <button type="button" className={k("ib")} onClick={toggle} aria-pressed={zoomed} aria-label={zoomed ? "Voltar ao tamanho normal" : "Aproximar"}><Ic n={zoomed ? "minus" : "plus"} /></button>
        <button type="button" className={k("ib")} onClick={onSave} aria-label="Baixar ou guardar imagem"><Ic n="dl" /></button></div>
      {onBefore && <button type="button" className={k("ib vwn a")} onClick={() => go("ant")} aria-label="Foto anterior"><Ic n="back" /></button>}
      {onAfter && <button type="button" className={k("ib vwn p")} onClick={() => go("prox")} aria-label="Próxima foto"><Ic n="next" /></button>}
    </div>
    <div className={k("vwp")}>
      <div className={k("vwh")}><div className={k("row")}>{head}</div>{tag}
        {title && <h3>{title}</h3>}
        {text && (wide || !long ? <p className={k("ptx")}>{text}</p> : <button type="button" className={k("vwx", more && "on")} aria-expanded={more} onClick={() => setMore((value) => !value)}><span className={k("ptx")}>{text}</span></button>)}</div>
      {acts}
      {wide && talk && <Talk postId={postId} open={open} onCount={onCount} />}
    </div>
  </div></div>, layer);
}
