"use client";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { CENTER, cut, hold, MAX_ZOOM, seen, type Frame, type Size } from "../../lib/image-crop";
import { k } from "../k";
import Sheet from "../Sheet";
import { Btn, Chips, Ic } from "../ui";

const SHAPES = [["livre", "Inteira", 0], ["paisagem", "Paisagem", 16 / 9], ["quadrada", "Quadrada", 1], ["retrato", "Retrato", 4 / 5]] as const;
type Shape = (typeof SHAPES)[number][0];
export type Cropped = { file: File } & Size;
const LARGEST = 1920;

async function render(file: File, size: Size, ratio: number, frame: Frame): Promise<Cropped> {
  const part = cut(frame, size, ratio), scale = Math.min(1, LARGEST / Math.max(part.w, part.h));
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error("O navegador não conseguiu abrir esta imagem. Tente JPG, PNG ou WebP."); });
  try {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(part.w * scale)); canvas.height = Math.max(1, Math.round(part.h * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Não foi possível ajustar a imagem neste aparelho.");
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, part.x, part.y, part.w, part.h, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/webp", .94));
    if (!blob) throw new Error("Não foi possível ajustar a imagem neste aparelho.");
    return { file: new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "imagem"}.${blob.type === "image/png" ? "png" : "webp"}`, { type: blob.type }), w: canvas.width, h: canvas.height };
  } finally { bitmap.close(); }
}

/** Escolher o formato e mover a foto dentro dele antes de publicar. */
export default function CropSheet({ file, onUse, onBack, onClose }: { file: File; onUse: (result: Cropped) => Promise<void>; onBack: () => void; onClose: () => void }) {
  const [url, setUrl] = useState(""), [size, setSize] = useState<Size | null>(null), [failed, setFailed] = useState(false);
  const [shape, setShape] = useState<Shape>("livre"), [frame, setFrame] = useState<Frame>(CENTER);
  const box = useRef<HTMLDivElement>(null), points = useRef(new Map<number, { x: number; y: number }>());
  useEffect(() => { const next = URL.createObjectURL(file), timer = window.setTimeout(() => setUrl(next), 0); return () => { window.clearTimeout(timer); URL.revokeObjectURL(next); }; }, [file]);
  const ratio = SHAPES.find(([id]) => id === shape)![2] || (size ? size.w / size.h : 1), part = size && seen(size, ratio, frame.zoom);
  const change = (next: (current: Frame) => Frame) => { if (size) setFrame((current) => hold(next(current), size, ratio)); };
  // A rolagem do mouse aproxima; precisa de um ouvinte que possa segurar a página.
  const wheel = useRef(change);
  useEffect(() => { wheel.current = change; });
  useEffect(() => {
    const node = box.current;
    if (!node) return;
    const turn = (event: WheelEvent) => { event.preventDefault(); wheel.current((current) => ({ ...current, zoom: current.zoom * Math.exp(-event.deltaY / 500) })); };
    node.addEventListener("wheel", turn, { passive: false });
    return () => node.removeEventListener("wheel", turn);
  }, []);

  function move(event: PointerEvent<HTMLDivElement>) {
    const before = points.current.get(event.pointerId), area = box.current?.getBoundingClientRect();
    if (!before || !area || !size || !part) return;
    const all = [...points.current.values()], other = [...points.current].find(([id]) => id !== event.pointerId)?.[1], now = { x: event.clientX, y: event.clientY };
    const share = 1 / all.length, dx = (now.x - before.x) * share / area.width * part.w / size.w, dy = (now.y - before.y) * share / area.height * part.h / size.h;
    const pinch = other ? Math.hypot(now.x - other.x, now.y - other.y) / Math.max(1, Math.hypot(before.x - other.x, before.y - other.y)) : 1;
    points.current.set(event.pointerId, now);
    change((current) => ({ x: current.x - dx, y: current.y - dy, zoom: current.zoom * pinch }));
  }
  function keys(event: KeyboardEvent) {
    const step = .04 / frame.zoom, way = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (way) { event.preventDefault(); change((current) => ({ ...current, x: current.x + way[0], y: current.y + way[1] })); }
    else if (event.key === "+" || event.key === "=" || event.key === "-") { event.preventDefault(); change((current) => ({ ...current, zoom: current.zoom * (event.key === "-" ? .9 : 1.1) })); }
  }
  const image: CSSProperties | undefined = size && part ? { width: `${size.w / part.w * 100}%`, height: `${size.h / part.h * 100}%`, left: `${-(frame.x * size.w - part.w / 2) / part.w * 100}%`, top: `${-(frame.y * size.h - part.h / 2) / part.h * 100}%` } : { opacity: 0 };
  return <Sheet full t="Ajustar a imagem" stepKey="ajustar" onClose={onClose} onBack={onBack} foot={<Btn i="check" disabled={!size} run={async () => {
    if (!size) return false;
    await onUse(shape === "livre" && frame.zoom === 1 ? { file, ...size } : await render(file, size, ratio, frame));
    return false;
  }}>Usar esta imagem</Btn>}>
    <div className={k("cropw")}><div ref={box} className={k("crop")} style={{ "--r": ratio } as CSSProperties} tabIndex={0} role="group" aria-label="Enquadramento da imagem. Use as setas para mover e mais ou menos para aproximar" onKeyDown={keys}
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); points.current.set(event.pointerId, { x: event.clientX, y: event.clientY }); }} onPointerMove={move}
      onPointerUp={(event) => points.current.delete(event.pointerId)} onPointerCancel={(event) => points.current.delete(event.pointerId)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && <img src={url} alt="" draggable={false} style={image} onError={() => setFailed(true)} onLoad={(event) => { const { naturalWidth: w, naturalHeight: h } = event.currentTarget; if (w && h) setSize({ w, h }); else setFailed(true); }} />}
      <i aria-hidden="true" /></div></div>
    {failed ? <p className={k("mute")} role="alert" style={{ marginTop: 14 }}>Esta imagem não abriu. Tente JPG, PNG ou WebP.</p> : <>
      <p className={k("mute sm")} style={{ margin: "12px 0", textAlign: "center" }}>Arraste para mover. É assim que ela vai aparecer no mural.</p>
      <Chips c="wrapc" label="Formato" at={shape} go={(next) => { setShape(next); setFrame(CENTER); }} items={SHAPES.map(([id, t]) => ({ id, t }))} />
      <div className={k("row")} style={{ gap: 12, marginTop: 8 }}><Ic n="img" s={18} c="mute" /><input className={k("vol")} type="range" min={100} max={MAX_ZOOM * 100} value={Math.round(frame.zoom * 100)} aria-label="Aproximar a imagem" style={{ "--v0": `${(frame.zoom - 1) / (MAX_ZOOM - 1) * 100}%` } as CSSProperties} onChange={(event) => change((current) => ({ ...current, zoom: Number(event.target.value) / 100 }))} /><Ic n="img" s={26} c="mute" /></div></>}
  </Sheet>;
}
