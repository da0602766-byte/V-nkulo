"use client";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { groupBox, magnet, metres, resizeObject, type Guide, type Handle } from "../../lib/parking-edit";
import { getParkingShapePolygon, isPointInsideShape, normalizeAngle, type ParkingScene, type SceneObject } from "../../lib/parking-scene";
import { spaceState } from "./format";
import { ghostObject, type PlacementGhost } from "./parking-forms";
import type { MarqueeBox, SceneHint, SceneRenderOptions, TransformPatch, mountParkingRenderer } from "./parking-three";
import { PlanItem } from "./ParkingPlan";
import type { Space } from "./types";
import "./parking-scene.css";

export type EditorToolMode = "cursor" | "place" | "erase";
export type ParkingSceneViewHandle = { reset: () => void; focus: (ids?: string[]) => void; zoomIn: () => void; zoomOut: () => void; orbitLeft: () => void; orbitRight: () => void };
type Props = {
  scene: ParkingScene; spaces: Space[]; selected: string[]; highlightedIds?: string[]; tool?: EditorToolMode; placementGhost?: PlacementGhost | null; cameraMode?: "orbit" | "pan"; editing?: boolean; move?: boolean; snap?: boolean; disabled?: boolean;
  mode: "3d" | "2d"; onModeChange: (mode: "3d" | "2d") => void; /** Situação fictícia das vagas, só para a prévia. */ simulatedStates?: Record<string, string> | null; inset?: number;
  onSelect: (id: string, add: boolean) => void; onSelectMany?: (ids: string[], add: boolean) => void; onTerrainClick?: () => void; onMove?: (id: string, x: number, y: number) => void; onTransform?: (id: string, patch: TransformPatch) => void;
  onPlace?: (x: number, y: number) => void; onErase?: (id: string) => void; onContextMenu?: (id: string, clientX: number, clientY: number) => void;
};
type Point = { x: number; y: number };
type Drag = { mode: "move" | "rotate" | Handle | "marquee" | "pan"; pointer: number; x: number; y: number; spot: Point; item: SceneObject | null; ids: string[]; scroll: [number, number]; patch: TransformPatch; started: boolean; /** O que um toque parado faz. */ tap: () => void };
const TOP = 70, BOTTOM = 104;

const ParkingSceneView = forwardRef<ParkingSceneViewHandle, Props>(function ParkingSceneView({ scene, spaces, selected, highlightedIds, tool = "cursor", placementGhost = null, cameraMode = "orbit", editing = false, move = true, snap = true, disabled = false, mode, onModeChange, simulatedStates, inset = 0,
  onSelect, onSelectMany, onTerrainClick, onMove, onTransform, onPlace, onErase, onContextMenu }, ref) {
  const [failed, setFailed] = useState(false), [loading, setLoading] = useState(true), [marquee, setMarquee] = useState<MarqueeBox | null>(null), flat = mode === "2d" || failed;
  const host = useRef<HTMLDivElement>(null), engine = useRef<ReturnType<typeof mountParkingRenderer> | null>(null), pill = useRef<HTMLDivElement>(null);
  /* A etiqueta do cursor muda a cada movimento: vai direto ao elemento, sem redesenhar a tela. */
  const showHint = useCallback((hint: SceneHint | null) => { const box = pill.current; if (!box) return; box.hidden = !hint; if (hint) { box.textContent = hint.text; box.style.transform = `translate(${Math.round(hint.x)}px,${Math.round(hint.y)}px) translate(-50%,-165%)`; } }, []);

  const states = useMemo(() => {
    if (simulatedStates) return simulatedStates;
    const byId = new Map(spaces.map((space) => [space.id, space])), byCode = new Map(spaces.map((space) => [space.codigo, space]));
    return Object.fromEntries(scene.objects.filter((item) => item.kind === "space").map((item) => { const space = (item.spaceId && byId.get(item.spaceId)) || byCode.get(item.name); return [item.id, !space ? "available" : space.minha_reserva ? "mine" : spaceState(space).className]; }));
  }, [scene.objects, spaces, simulatedStates]);
  const tints = useMemo(() => new Map(scene.sectors.map((sector) => [sector.id, sector.color])), [scene.sectors]);

  /* ---- maquete 3D ---- */
  const options: SceneRenderOptions = {
    scene, selected, highlightedIds, states, editing: editing && !disabled, top: false, move, snap, cameraMode, inset, tool, placementGhost, onMarqueeChange: setMarquee, onHint: showHint,
    onSelect: (id, add) => { if (!disabled) onSelect(id, add); }, onSelectMany: (ids, add) => { if (!disabled) onSelectMany?.(ids, add); }, onTerrainClick: () => { if (!disabled) onTerrainClick?.(); }, onMove: (id, x, y) => { if (!disabled) onMove?.(id, x, y); }, onTransform: (id, patch) => { if (!disabled) onTransform?.(id, patch); },
    onPlace: (x, y) => { if (!disabled) onPlace?.(x, y); }, onErase: (id) => { if (!disabled) onErase?.(id); }, onContextMenu: (id, x, y) => { if (!disabled) onContextMenu?.(id, x, y); }, onError: () => { setFailed(true); onModeChange("2d"); },
  };
  const latest = useRef(options);
  useEffect(() => { latest.current = options; engine.current?.update(options); });
  useEffect(() => {
    if (flat) return;
    let gone = false; const fail = () => { if (gone) return; setFailed(true); setLoading(false); latest.current.onError(); };
    import("./parking-three").then((three) => { if (gone || !host.current) return; engine.current = three.mountParkingRenderer(host.current, latest.current); setLoading(false); }).catch(fail);
    return () => { gone = true; engine.current?.dispose(); engine.current = null; setLoading(true); };
  }, [flat]);

  /* ---- planta 2D ---- */
  const board = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null), drag = useRef<Drag | null>(null), fingers = useRef(new Map<number, Point>()), pinch = useRef<{ far: number; scale: number } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 }), [picked, setPicked] = useState(0), [hover, setHover] = useState(""), [cursor, setCursor] = useState<Point | null>(null), [live, setLive] = useState<{ ids: string[]; dx: number; dy: number; guides: Guide[] } | { id: string; patch: TransformPatch } | null>(null);
  const fit = Math.max(1, Math.min((size.w - 48) / scene.width, (size.h - TOP - BOTTOM) / scene.depth)), scale = picked || fit, px = 1 / scale, padX = size.w * .6, padY = size.h * .6, hold = useRef<{ spot: Point; at: Point } | null>(null);
  const outline = useMemo(() => getParkingShapePolygon(scene.width, scene.depth, scene.shape || "rectangle").map((point) => point.join(",")).join(" "), [scene.width, scene.depth, scene.shape]);
  const middle = useCallback(() => ({ x: size.w / 2, y: TOP + (size.h - TOP - BOTTOM) / 2 }), [size]);
  const resize = useCallback((next: number, at?: Point) => {
    const box = board.current; if (!box) return; const spot = at || { x: size.w / 2, y: size.h / 2 }, value = Math.max(Math.min(fit * .6, 6), Math.min(110, next));
    hold.current = { at: spot, spot: { x: (box.scrollLeft + spot.x - padX) / scale, y: (box.scrollTop + spot.y - padY) / scale } }; setPicked(value);
  }, [fit, padX, padY, scale, size]);
  useLayoutEffect(() => { const box = board.current; if (!box || !size.w) return; const { spot, at } = hold.current || { spot: { x: scene.width / 2, y: scene.depth / 2 }, at: middle() }; if (hold.current || !picked) { box.scrollLeft = padX + spot.x * scale - at.x; box.scrollTop = padY + spot.y * scale - at.y; } hold.current = null; }, [scale, size, padX, padY, picked, scene.width, scene.depth, middle]);
  useEffect(() => {
    const box = board.current; if (!flat || !box) return; const watch = new ResizeObserver(() => setSize({ w: box.clientWidth, h: box.clientHeight })); watch.observe(box); return () => watch.disconnect();
  }, [flat]);
  useEffect(() => {
    const box = board.current; if (!flat || !box) return;
    const wheel = (event: WheelEvent) => { event.preventDefault(); const edge = box.getBoundingClientRect(); resize(scale * Math.exp(-Math.max(-90, Math.min(90, event.deltaY)) * .0032), { x: event.clientX - edge.left, y: event.clientY - edge.top }); };
    box.addEventListener("wheel", wheel, { passive: false }); return () => box.removeEventListener("wheel", wheel);
  }, [flat, resize, scale]);

  const point = (event: { clientX: number; clientY: number }): Point => { const matrix = svg.current?.getScreenCTM(); if (!matrix) return { x: 0, y: 0 }; const spot = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()); return { x: spot.x, y: spot.y }; };
  const grid = (value: number) => snap ? Math.round(value * 2) / 2 : Math.round(value * 10) / 10, inside = (event: { clientX: number; clientY: number }) => { const edge = board.current!.getBoundingClientRect(); return { x: event.clientX - edge.left, y: event.clientY - edge.top }; };
  const under = (event: ReactPointerEvent | React.MouseEvent) => { const id = (event.target as Element).closest?.("[data-item]")?.getAttribute("data-item"); return id ? scene.objects.find((item) => item.id === id) || null : null; };
  const halt = () => { drag.current = null; setLive(null); setMarquee(null); showHint(null); };

  const down = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (disabled) return; const box = board.current!; showHint(null);
    if (event.pointerType === "touch") { fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY }); if (fingers.current.size === 2) { const [a, b] = [...fingers.current.values()]; halt(); pinch.current = { far: Math.hypot(a.x - b.x, a.y - b.y) || 1, scale }; return; } }
    if (event.button > 1 || drag.current) return; const spot = point(event), item = under(event), handle = (event.target as Element).getAttribute?.("data-handle") as Handle | "rotate" | null;
    const base: Drag = { mode: "pan", pointer: event.pointerId, x: event.clientX, y: event.clientY, spot, item, ids: [], scroll: [box.scrollLeft, box.scrollTop], patch: {}, started: false, tap: () => undefined };
    event.currentTarget.setPointerCapture(event.pointerId);
    if (event.button === 1) { event.preventDefault(); drag.current = base; return; }
    if (editing && tool === "place") { if (event.pointerType !== "mouse") setCursor({ x: grid(spot.x), y: grid(spot.y) }); drag.current = { ...base, tap: () => onPlace?.(grid(spot.x), grid(spot.y)) }; return; }
    if (handle && editing) { const chosen = scene.objects.find((object) => object.id === selected[0]); if (chosen && !chosen.locked) { drag.current = { ...base, mode: handle, item: chosen }; return; } }
    if (!item) { drag.current = { ...base, mode: editing && event.shiftKey ? "marquee" : "pan", tap: () => { if (editing) onTerrainClick?.(); } }; return; }
    if (!editing && item.kind !== "space") { drag.current = base; return; }
    if (editing && tool === "erase") { drag.current = { ...base, tap: () => onErase?.(item.id) }; return; }
    const shift = event.shiftKey, tap = () => onSelect(item.id, shift), mine = selected.includes(item.id);
    /* No toque, só arrasta o que já está selecionado: assim o dedo passeia pela planta sem tirar nada do lugar. */
    if (editing && move && !shift && !item.locked && cameraMode !== "pan" && (event.pointerType === "mouse" || mine)) { drag.current = { ...base, mode: "move", ids: mine ? selected : [item.id], tap }; return; }
    drag.current = { ...base, tap };
  };
  const track = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (fingers.current.has(event.pointerId)) { fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY }); const start = pinch.current; if (start && fingers.current.size === 2) { const [a, b] = [...fingers.current.values()]; resize(start.scale * Math.hypot(a.x - b.x, a.y - b.y) / start.far, inside({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 })); return; } }
    const active = drag.current, box = board.current!;
    if (!active) {
      if (editing && tool === "place") { const spot = point(event); setCursor({ x: grid(spot.x), y: grid(spot.y) }); return; } if (event.pointerType !== "mouse") return;
      const item = under(event), handle = (event.target as Element).getAttribute?.("data-handle"), id = item && (editing || item.kind === "space") ? item.id : ""; if (id !== hover) setHover(id);
      const text = handle ? handle === "rotate" ? "Arraste para girar" : "Arraste para mudar o tamanho" : id && item ? `${item.name} · ${metres(item.width).replace(" m", "")} × ${metres(item.depth)}${item.locked ? " · fixado" : ""}` : ""; showHint(text ? { text, ...inside(event) } : null); return;
    }
    if (active.pointer !== event.pointerId) return; if (!active.started && Math.hypot(event.clientX - active.x, event.clientY - active.y) <= (event.pointerType === "mouse" ? 4 : 9)) return; if (!active.started) setHover(""); active.started = true; const spot = point(event), item = active.item!;
    if (active.mode === "pan") { box.scrollLeft = active.scroll[0] - event.clientX + active.x; box.scrollTop = active.scroll[1] - event.clientY + active.y; return; }
    if (active.mode === "marquee") { const from = inside({ clientX: active.x, clientY: active.y }), to = inside(event); setMarquee({ left: Math.min(from.x, to.x), top: Math.min(from.y, to.y), width: Math.abs(to.x - from.x), height: Math.abs(to.y - from.y) }); active.patch = { x: spot.x, y: spot.y }; return; }
    if (active.mode === "move") {
      let dx = grid(item.x + spot.x - active.spot.x) - item.x, dy = grid(item.y + spot.y - active.spot.y) - item.y, guides: Guide[] = []; if (snap && !event.altKey) ({ dx, dy, guides } = magnet(scene, active.ids, dx, dy, Math.min(.8, 10 * px)));
      const x = Math.max(0, Math.min(scene.width, item.x + dx)), y = Math.max(0, Math.min(scene.depth, item.y + dy)); active.patch = { x, y }; setLive({ ids: active.ids, dx: x - item.x, dy: y - item.y, guides }); showHint({ text: `${metres(x).replace(" m", "")} ; ${metres(y)}`, ...inside(event) }); return;
    }
    if (active.mode === "rotate") { const step = event.shiftKey ? 45 : snap ? 15 : 1; active.patch = { rotation: normalizeAngle(Math.round(Math.atan2(spot.x - item.x, item.y - spot.y) * 180 / Math.PI / step) * step) }; showHint({ text: `${active.patch.rotation}°`, ...inside(event) }); }
    else { const next = resizeObject(item, active.mode, spot.x, spot.y, snap ? .5 : .1); active.patch = next; showHint({ text: `${metres(next.width).replace(" m", "")} × ${metres(next.depth)}`, ...inside(event) }); }
    setLive({ id: item.id, patch: active.patch });
  };
  const up = (event: ReactPointerEvent<SVGSVGElement>) => {
    fingers.current.delete(event.pointerId); if (pinch.current) { if (!fingers.current.size) pinch.current = null; return; } const active = drag.current; if (!active || active.pointer !== event.pointerId) return; halt(); if (!active.started) { active.tap(); return; }
    if (active.mode === "move") onMove?.(active.item!.id, active.patch.x!, active.patch.y!); else if (active.mode === "marquee") { const [x0, x1] = [active.spot.x, active.patch.x!].sort((a, b) => a - b), [y0, y1] = [active.spot.y, active.patch.y!].sort((a, b) => a - b); onSelectMany?.(scene.objects.filter((item) => item.x >= x0 && item.x <= x1 && item.y >= y0 && item.y <= y1).map((item) => item.id), true); } else if (active.mode !== "pan") onTransform?.(active.item!.id, active.patch);
  };
  const cancel = (event: ReactPointerEvent<SVGSVGElement>) => { fingers.current.delete(event.pointerId); if (!fingers.current.size) pinch.current = null; if (drag.current?.pointer === event.pointerId) halt(); };

  useImperativeHandle(ref, () => ({
    reset: () => { if (!flat) engine.current?.reset(); else { hold.current = { spot: { x: scene.width / 2, y: scene.depth / 2 }, at: middle() }; setPicked(0); if (!picked && board.current) { board.current.scrollLeft = padX + scene.width / 2 * scale - middle().x; board.current.scrollTop = padY + scene.depth / 2 * scale - middle().y; } } },
    focus: (ids) => {
      if (!flat) { engine.current?.focus(ids); return; } const list = scene.objects.filter((item) => (ids?.length ? ids : selected).includes(item.id)); if (!list.length || !size.w) return; const box = groupBox(list), next = Math.max(fit, Math.min(48, (size.w - 120) / (box.right - box.left + 6), (size.h - TOP - BOTTOM) / (box.bottom - box.top + 6)));
      hold.current = { spot: { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 }, at: middle() }; if (next === scale && board.current) { board.current.scrollLeft = padX + hold.current.spot.x * scale - hold.current.at.x; board.current.scrollTop = padY + hold.current.spot.y * scale - hold.current.at.y; hold.current = null; } else setPicked(next);
    },
    zoomIn: () => { if (flat) resize(scale * 1.28); else engine.current?.zoom(.78); }, zoomOut: () => { if (flat) resize(scale / 1.28); else engine.current?.zoom(1.28); }, orbitLeft: () => engine.current?.orbitBy(-30), orbitRight: () => engine.current?.orbitBy(30),
  }), [flat, scene, selected, scale, fit, size, padX, padY, picked, middle, resize]);

  const flagged = useMemo(() => new Set(highlightedIds || []), [highlightedIds]), chosen = new Set(selected), dark = scene.graphic === "cinema" || scene.graphic === "blueprint";
  const ordered = useMemo(() => [...scene.objects].sort((a, b) => Number(b.kind === "road") - Number(a.kind === "road") || a.height - b.height), [scene.objects]);
  const shown = (raw: SceneObject) => !live ? raw : "ids" in live ? live.ids.includes(raw.id) && !raw.locked ? { ...raw, x: raw.x + live.dx, y: raw.y + live.dy } : raw : live.id === raw.id ? { ...raw, ...live.patch } : raw;
  const single = editing && selected.length === 1 && tool === "cursor" ? scene.objects.find((item) => item.id === selected[0] && !item.locked) : undefined, held = single && shown(single), ghost = editing && tool === "place" && placementGhost && cursor ? ghostObject(placementGhost, cursor.x, cursor.y) : null;
  const ring = (item: SceneObject, color: string, wide: number, fill = "none") => <rect transform={`translate(${item.x} ${item.y}) rotate(${item.rotation})`} x={-item.width / 2 - 3 * px} y={-item.depth / 2 - 3 * px} width={item.width + 6 * px} height={item.depth + 6 * px} rx={3 * px} fill={fill} stroke={color} strokeWidth={wide * px} pointerEvents="none" />;

  return <section className="parking-scene is-studio-view" aria-label={editing ? "Editor visual do estacionamento" : "Mapa visual do estacionamento"}>
    {!flat ? <div className="parking-scene-stage" ref={host} data-testid="parking-3d-stage">{loading && <div className="parking-scene-loading" role="status">Montando a maquete…</div>}</div>
      : <div className="parking-scene-flat" ref={board} data-testid="parking-2d-stage"><div style={{ width: scene.width * scale + padX * 2, height: scene.depth * scale + padY * 2, padding: `${padY}px ${padX}px` }}>
        <svg ref={svg} viewBox={`0 0 ${scene.width} ${scene.depth}`} width={scene.width * scale} height={scene.depth * scale} role="img" aria-label="Planta do estacionamento" style={{ cursor: editing && tool === "place" ? "crosshair" : hover ? editing ? "grab" : "pointer" : cameraMode === "pan" ? "move" : "default" }}
          onPointerDown={down} onPointerMove={track} onPointerUp={up} onPointerCancel={cancel} onPointerLeave={() => { if (!drag.current) { setHover(""); setCursor(null); showHint(null); } }} onContextMenu={(event) => { const item = under(event); if (!editing || !item) return; event.preventDefault(); onContextMenu?.(item.id, event.clientX, event.clientY); }}>
          <defs><pattern id="parking-2d-grid" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M5 0H0V5" fill="none" stroke={scene.graphic === "blueprint" ? "#93c5fd55" : "#ffffff1f"} strokeWidth=".06" /></pattern></defs>
          {/* Fundo maior que o terreno: arrastar fora dele também passeia pela planta. */}
          <rect x={-padX * px} y={-padY * px} width={scene.width + padX * 2 * px} height={scene.depth + padY * 2 * px} fill="transparent" />
          <polygon points={outline} fill={dark ? "#3a3f63" : "#d5d8dd"} stroke={dark ? "#3a3f63" : "#d5d8dd"} strokeWidth="2" strokeLinejoin="round" /><polygon points={outline} fill={scene.ground} />{(editing || scene.graphic === "blueprint") && <polygon points={outline} fill="url(#parking-2d-grid)" />}
          {ordered.map((raw) => { const item = shown(raw); return <g key={raw.id} data-item={raw.id} transform={`translate(${item.x} ${item.y}) rotate(${item.rotation})`}><rect x={-Math.max(item.width, 12 * px) / 2} y={-Math.max(item.depth, 12 * px) / 2} width={Math.max(item.width, 12 * px)} height={Math.max(item.depth, 12 * px)} fill="transparent" /><PlanItem o={item} state={states[raw.id] || "available"} tint={tints.get(raw.sectorId || "")} /></g>; })}
          {ordered.map((raw) => chosen.has(raw.id) ? <g key={raw.id}>{ring(shown(raw), raw.locked ? "#f2a91f" : "#8b4dff", 2.5, "#8b4dff24")}</g> : flagged.has(raw.id) ? <g key={raw.id}>{ring(raw, "#f97316", 3)}</g> : raw.id === hover ? <g key={raw.id}>{ring(raw, "#c4b0ff", 2)}</g> : null)}
          {live && "ids" in live && live.guides.map(({ axis, at, from, to }) => <path key={axis} d={axis === "x" ? `M${at} ${from - 1}V${to + 1}` : `M${from - 1} ${at}H${to + 1}`} stroke="#ff3fa4" strokeWidth={1.5 * px} pointerEvents="none" />)}
          {held && !live && <g transform={`translate(${held.x} ${held.y}) rotate(${held.rotation})`}><path d={`M0 ${-held.depth / 2 - 3 * px}V${-held.depth / 2 - 30 * px}`} stroke="#8b4dff" strokeWidth={2 * px} />
            {([["rotate", 0, -held.depth / 2 - 30 * px], ...(held.kind === "lamp" ? [] : [["side", held.width / 2 + 12 * px, 0], ["end", 0, held.depth / 2 + 12 * px], ["corner", held.width / 2 + 10 * px, held.depth / 2 + 10 * px]])] as [Handle | "rotate", number, number][]).map(([kind, x, y]) => <g key={kind}><circle cx={x} cy={y} r={7 * px} fill={kind === "rotate" ? "#8b4dff" : "#fff"} stroke={kind === "rotate" ? "#fff" : "#8b4dff"} strokeWidth={2.5 * px} pointerEvents="none" /><circle data-handle={kind} cx={x} cy={y} r={15 * px} fill="transparent" style={{ cursor: kind === "rotate" ? "grab" : kind === "side" ? "ew-resize" : kind === "end" ? "ns-resize" : "nwse-resize" }} /></g>)}</g>}
          {ghost && <g pointerEvents="none" opacity=".92"><g transform={`translate(${ghost.x} ${ghost.y}) rotate(${ghost.rotation})`}><PlanItem o={ghost} state="available" /></g>{isPointInsideShape(ghost.x, ghost.y, scene.width, scene.depth, scene.shape || "rectangle") ? ring(ghost, "#8b4dff", 2.5, "#8b4dff24") : ring(ghost, "#ef4444", 2.5, "#ef444455")}</g>}
        </svg></div></div>}
    {marquee && <div className="parking-marquee-rect" style={{ left: marquee.left, top: marquee.top, width: marquee.width, height: marquee.height }} />}
    <div ref={pill} className="parking-hint" hidden aria-hidden="true" />
  </section>;
});
export default ParkingSceneView;
