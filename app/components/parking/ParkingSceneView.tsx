"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  GRAPHIC_THEME_PRESETS,
  SCENE_LABELS,
  getParkingShapePolygon,
  isPointInsideShape,
  type ParkingScene,
  type SceneKind,
} from "../../lib/parking-scene";
import type { Space } from "./types";
import { spaceState } from "./ParkingSpaceMap";
import type { SceneRenderOptions, mountParkingRenderer } from "./parking-three";
import "./parking-scene.css";

export type EditorToolMode = "cursor" | "place" | "erase";

type Props = {
  scene: ParkingScene;
  spaces: Space[];
  selected: string[];
  onSelect: (id: string, add: boolean) => void;
  onMove?: (id: string, x: number, y: number) => void;
  onTransform?: (
    id: string,
    patch: { width?: number; depth?: number; rotation?: number },
  ) => void;
  onPlace?: (x: number, y: number) => void;
  onErase?: (id: string) => void;
  tool?: EditorToolMode;
  placeKind?: SceneKind;
  editing?: boolean;
  move?: boolean;
  snap?: boolean;
  disabled?: boolean;
  defaultMode?: "3d" | "2d" | "list";
  simulatedStates?: Record<string, string>;
};
export default function ParkingSceneView({
  scene,
  spaces,
  selected,
  onSelect,
  onMove,
  onTransform,
  onPlace,
  onErase,
  tool = "cursor",
  placeKind = "space",
  editing = false,
  move = false,
  snap = true,
  disabled = false,
  defaultMode = "3d",
  simulatedStates,
}: Props) {
  const [mode, setMode] = useState<"3d" | "2d" | "list">(defaultMode);
  const [topView, setTopView] = useState(false);
  const [showGrid, setShowGrid] = useState(editing);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(
    null,
  );
  const host = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const engine = useRef<ReturnType<typeof mountParkingRenderer> | null>(null);
  const states = useMemo(() => {
    if (simulatedStates && Object.keys(simulatedStates).length > 0) {
      return simulatedStates;
    }
    const byId = new Map(spaces.map((s) => [s.id, s]));
    const byCode = new Map(spaces.map((s) => [s.codigo, s]));
    return Object.fromEntries(
      scene.objects
        .filter((o) => o.kind === "space")
        .map((o) => {
          const sp =
            (o.spaceId && byId.get(o.spaceId)) || byCode.get(o.name) || null;
          if (!sp) return [o.id, "available"];
          if (sp.minha_reserva) return [o.id, "mine"];
          return [o.id, spaceState(sp).className];
        }),
    );
  }, [scene.objects, spaces, simulatedStates]);
  const sectorColors = useMemo(
    () => Object.fromEntries(scene.sectors.map((s) => [s.id, s.color])),
    [scene.sectors],
  );
  const graphicPreset = GRAPHIC_THEME_PRESETS[scene.graphic || "asphalt"];
  const lotShape = scene.shape || "rectangle";
  const polygonPoints = useMemo(
    () =>
      getParkingShapePolygon(scene.width, scene.depth, lotShape)
        .map(([px, py]) => `${px},${py}`)
        .join(" "),
    [scene.width, scene.depth, lotShape],
  );
  const options: SceneRenderOptions = {
    scene,
    selected,
    states,
    editing: editing && !disabled,
    top: topView,
    move,
    snap,
    tool,
    onSelect: (id, add) => {
      if (!disabled) onSelect(id, add);
    },
    onMove: (id, x, y) => {
      if (!disabled) onMove?.(id, x, y);
    },
    onPlace: (x, y) => {
      if (!disabled) onPlace?.(x, y);
    },
    onErase: (id) => {
      if (!disabled) onErase?.(id);
    },
    onError: () => {
      setFailed(true);
      setMode("2d");
    },
  };
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
    engine.current?.update(options);
  });
  useEffect(() => {
    if (mode !== "3d" || failed) return;
    let cancelled = false;
    import("./parking-three")
      .then(({ mountParkingRenderer }) => {
        if (cancelled || !host.current) return;
        try {
          engine.current = mountParkingRenderer(host.current, latest.current);
          setLoading(false);
        } catch {
          setFailed(true);
          setMode("2d");
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true);
          setMode("2d");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
      engine.current?.dispose();
      engine.current = null;
    };
  }, [mode, failed]);
  const drag = useRef<{
    pointerId: number;
    id: string;
    action: "move" | "rotate" | "resize";
    x: number;
    y: number;
    clientX: number;
    clientY: number;
    originalX: number;
    originalY: number;
    originalW: number;
    originalD: number;
    originalR: number;
  } | null>(null);
  const xy = (e: React.PointerEvent) => {
    const m = svg.current?.getScreenCTM();
    if (!m) return null;
    return new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
  };
  const picked = scene.objects.find((o) => selected.includes(o.id));
  const visible = editing
    ? scene.objects
    : scene.objects.filter((o) => o.kind === "space");
  return (
    <section
      className="parking-scene"
      aria-label={
        editing
          ? "Editor visual do estacionamento"
          : "Mapa visual do estacionamento"
      }
    >
      <div className="parking-scene-toolbar">
        <div role="group" aria-label="Visualização">
          <button
            type="button"
            aria-pressed={mode === "3d"}
            disabled={failed}
            onClick={() => {
              setLoading(true);
              setMode("3d");
            }}
          >
            3D Maquete
          </button>
          <button
            type="button"
            aria-pressed={mode === "2d"}
            onClick={() => setMode("2d")}
          >
            2D Planta / Assentos
          </button>
          <button
            type="button"
            aria-pressed={mode === "list"}
            onClick={() => setMode("list")}
          >
            Lista
          </button>
        </div>
        <div>
          {mode === "3d" && (
            <button
              type="button"
              aria-pressed={topView}
              onClick={() => setTopView((v) => !v)}
            >
              {topView ? "Câmera 3D inclinada" : "Vista aérea 90°"}
            </button>
          )}
          {mode === "2d" && editing && (
            <button
              type="button"
              aria-pressed={showGrid}
              onClick={() => setShowGrid((v) => !v)}
            >
              Grade {showGrid ? "ativa" : "oculta"}
            </button>
          )}
          <button
            type="button"
            aria-label="Diminuir zoom"
            onClick={() => {
              engine.current?.zoom(1.2);
              setZoom((z) => Math.max(0.5, z / 1.2));
            }}
          >
            −
          </button>
          <button
            type="button"
            aria-label="Aumentar zoom"
            onClick={() => {
              engine.current?.zoom(0.8);
              setZoom((z) => Math.min(5, z * 1.2));
            }}
          >
            +
          </button>
          <button
            type="button"
            onClick={() => {
              engine.current?.reset();
              setZoom(1);
            }}
          >
            Centralizar
          </button>
          {mode === "3d" && selected.length > 0 && (
            <button type="button" onClick={() => engine.current?.focus()}>
              Localizar seleção
            </button>
          )}
        </div>
      </div>
      {failed && (
        <p role="status">
          Visualização 2D ativada. O 3D não está disponível neste aparelho.
        </p>
      )}
      {mode === "3d" && (
        <div
          className="parking-scene-stage"
          ref={host}
          style={{ background: graphicPreset.sky }}
        >
          {loading && (
            <span className="parking-scene-loading" role="status">
              Preparando a maquete…
            </span>
          )}
        </div>
      )}
      {mode === "2d" && (
        <div
          className="parking-scene-flat"
          style={{ background: graphicPreset.sky }}
        >
          <svg
            ref={svg}
            role="img"
            aria-label="Planta do estacionamento; seleção também disponível na lista"
            viewBox={`0 0 ${scene.width} ${scene.depth}`}
            style={{
              width: `${zoom * 100}%`,
              minHeight: 380 * zoom,
              cursor:
                editing && tool === "place"
                  ? "crosshair"
                  : editing && tool === "erase"
                    ? "pointer"
                    : "default",
            }}
            onPointerLeave={() => setHoverPos(null)}
            onPointerDown={(e) => {
              if (!editing || disabled || !e.isPrimary || e.button !== 0)
                return;
              if (tool !== "place") return;
              const target = e.target as Element;
              const hitEl = target.closest("[data-object]");
              if (hitEl) {
                const hitObj = scene.objects.find(
                  (item) => item.id === hitEl.getAttribute("data-object"),
                );
                if (hitObj && hitObj.kind !== "road" && hitObj.kind !== "planter")
                  return;
              }
              const p = xy(e);
              if (!p) return;
              if (
                !isPointInsideShape(
                  p.x,
                  p.y,
                  scene.width,
                  scene.depth,
                  lotShape,
                )
              )
                return;
              const round = (n: number) =>
                Math.max(
                  0,
                  snap ? Math.round(n * 2) / 2 : Math.round(n * 10) / 10,
                );
              onPlace?.(round(p.x), round(p.y));
            }}
            onPointerMove={(e) => {
              const p = xy(e);
              if (editing && tool === "place" && p) {
                const round = (n: number) =>
                  Math.max(
                    0,
                    snap ? Math.round(n * 2) / 2 : Math.round(n * 10) / 10,
                  );
                setHoverPos({ x: round(p.x), y: round(p.y) });
              } else if (hoverPos) {
                setHoverPos(null);
              }
              const d = drag.current;
              if (!d || !p || d.pointerId !== e.pointerId) return;
              const node = svg.current?.querySelector(
                `[data-object="${d.id}"]`,
              );
              if (d.action === "move") {
                node?.setAttribute(
                  "transform",
                  `translate(${d.originalX + p.x - d.x} ${d.originalY + p.y - d.y}) rotate(${d.originalR})`,
                );
              } else if (d.action === "rotate") {
                const angle =
                  ((Math.atan2(p.y - d.originalY, p.x - d.originalX) * 180) /
                    Math.PI +
                    90 +
                    360) %
                  360;
                const snapped = snap ? Math.round(angle / 15) * 15 : angle;
                node?.setAttribute(
                  "transform",
                  `translate(${d.originalX} ${d.originalY}) rotate(${snapped})`,
                );
              }
            }}
            onPointerUp={(e) => {
              const d = drag.current,
                p = xy(e);
              if (!d || !p || d.pointerId !== e.pointerId) return;
              drag.current = null;
              const moved =
                Math.hypot(e.clientX - d.clientX, e.clientY - d.clientY) > 5;
              const round = (n: number) =>
                Math.max(0, snap ? Math.round(n * 2) / 2 : Math.round(n * 10) / 10);
              if (d.action === "move") {
                if (moved)
                  onMove?.(
                    d.id,
                    round(d.originalX + p.x - d.x),
                    round(d.originalY + p.y - d.y),
                  );
                else onSelect(d.id, e.shiftKey);
              } else if (d.action === "rotate" && moved) {
                const rawAngle =
                  ((Math.atan2(p.y - d.originalY, p.x - d.originalX) * 180) /
                    Math.PI +
                    90 +
                    360) %
                  360;
                const rotation =
                  (snap ? Math.round(rawAngle / 15) * 15 : Math.round(rawAngle)) %
                  360;
                onTransform?.(d.id, { rotation });
              } else if (d.action === "resize" && moved) {
                const rad = (-d.originalR * Math.PI) / 180;
                const dx = p.x - d.originalX;
                const dy = p.y - d.originalY;
                const localX = Math.abs(dx * Math.cos(rad) - dy * Math.sin(rad)) * 2;
                const localY = Math.abs(dx * Math.sin(rad) + dy * Math.cos(rad)) * 2;
                onTransform?.(d.id, {
                  width: Math.max(0.5, round(localX)),
                  depth: Math.max(0.5, round(localY)),
                });
              }
            }}
            onPointerCancel={(e) => {
              const d = drag.current;
              if (d && d.pointerId !== e.pointerId) return;
              if (d) {
                const o = scene.objects.find((o) => o.id === d.id);
                svg.current
                  ?.querySelector(`[data-object="${d.id}"]`)
                  ?.setAttribute(
                    "transform",
                    `translate(${d.originalX} ${d.originalY}) rotate(${o?.rotation || 0})`,
                  );
              }
              drag.current = null;
            }}
          >
            <defs>
              <pattern
                id="parking-2d-grid"
                width="4"
                height="4"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M 4 0 L 0 0 0 4"
                  fill="none"
                  stroke={
                    scene.graphic === "blueprint" ? "#93c5fd38" : "#ffffff18"
                  }
                  strokeWidth="0.08"
                />
              </pattern>
              <clipPath id="parking-lot-shape-clip">
                <polygon points={polygonPoints} />
              </clipPath>
            </defs>
            <g clipPath="url(#parking-lot-shape-clip)">
              <rect
                width={scene.width}
                height={scene.depth}
                fill={scene.ground}
              />
              {(showGrid || scene.graphic === "blueprint") && (
                <rect
                  width={scene.width}
                  height={scene.depth}
                  fill="url(#parking-2d-grid)"
                  pointerEvents="none"
                />
              )}
            </g>
            <polygon
              points={polygonPoints}
              fill="none"
              stroke={graphicPreset.line}
              strokeWidth="0.22"
              pointerEvents="none"
            />
            {[...scene.objects]
              .sort(
                (a, b) =>
                  Number(a.kind === "space") - Number(b.kind === "space"),
              )
              .map((o) => {
                const isSelected = selected.includes(o.id);
                const state = states[o.id] || "available";
                const sectorColor = o.sectorId
                  ? sectorColors[o.sectorId] || "#8b5cf6"
                  : "#8b5cf6";
                const spaceFill =
                  state === "occupied"
                    ? "#334155"
                    : state === "reserved"
                      ? "#92400e"
                      : state === "blocked"
                        ? "#3f3f46"
                        : state === "mine"
                          ? "#4c1d95"
                          : isSelected
                            ? "#5b2fc4"
                            : o.spaceType === "PCD"
                              ? "#1d4ed8"
                              : o.spaceType === "IDOSO"
                                ? "#1e3a8a"
                                : o.spaceType === "RESERVADA"
                                  ? "#581c87"
                                  : "#166534";
                const stopFill =
                  state === "occupied"
                    ? "#94a3b8"
                    : state === "reserved"
                      ? "#fbbf24"
                      : state === "blocked"
                        ? "#ef4444"
                        : state === "mine"
                          ? "#c4b5fd"
                          : isSelected
                            ? "#ddd6fe"
                            : "#4ade80";
                return (
                  <g
                    key={o.id}
                    data-object={o.id}
                    transform={`translate(${o.x} ${o.y}) rotate(${o.rotation})`}
                    onPointerDown={(e) => {
                      if (!e.isPrimary || e.button !== 0) return;
                      if (disabled || (!editing && o.kind !== "space")) return;
                      if (editing && tool === "erase") {
                        e.stopPropagation();
                        onErase?.(o.id);
                        return;
                      }
                      if (editing && tool === "place") {
                        if (o.kind === "road" || o.kind === "planter") return;
                        onSelect(o.id, e.shiftKey);
                        return;
                      }
                      const p = xy(e);
                      if (editing && tool === "cursor" && move && !o.locked && p) {
                        e.currentTarget.setPointerCapture(e.pointerId);
                        drag.current = {
                          pointerId: e.pointerId,
                          id: o.id,
                          action: "move",
                          x: p.x,
                          y: p.y,
                          clientX: e.clientX,
                          clientY: e.clientY,
                          originalX: o.x,
                          originalY: o.y,
                          originalW: o.width,
                          originalD: o.depth,
                          originalR: o.rotation,
                        };
                      } else onSelect(o.id, e.shiftKey);
                    }}
                    style={{
                      cursor:
                        editing && tool === "erase"
                          ? "pointer"
                          : editing && tool === "cursor" && move && !o.locked
                            ? "move"
                            : "pointer",
                      touchAction: editing && move ? "none" : "auto",
                    }}
                  >
                    {o.kind === "tree" ? (
                      <>
                        <ellipse
                          rx={o.width / 2}
                          ry={o.depth / 2}
                          fill={o.color}
                          stroke={isSelected ? "#b18aff" : "#2d4f28"}
                          strokeWidth={isSelected ? 0.2 : 0.08}
                        />
                        <circle
                          r={Math.min(o.width, o.depth) * 0.22}
                          fill="#76a36a"
                        />
                      </>
                    ) : o.kind === "crosswalk" ? (
                      <g>
                        <rect
                          x={-o.width / 2}
                          y={-o.depth / 2}
                          width={o.width}
                          height={o.depth}
                          fill="#00000022"
                        />
                        {Array.from(
                          { length: Math.max(2, Math.floor(o.width / 0.7)) },
                          (_, idx) => (
                            <rect
                              key={idx}
                              x={-o.width / 2 + idx * 0.7 + 0.1}
                              y={-o.depth / 2}
                              width={0.38}
                              height={o.depth}
                              rx={0.05}
                              fill={o.color}
                            />
                          ),
                        )}
                      </g>
                    ) : o.kind === "arrow" ? (
                      <polygon
                        points={`0,${-o.depth / 2} ${o.width / 2},0 ${o.width / 5},0 ${o.width / 5},${o.depth / 2} ${-o.width / 5},${o.depth / 2} ${-o.width / 5},0 ${-o.width / 2},0`}
                        fill={o.color}
                        stroke={isSelected ? "#b18aff" : "none"}
                        strokeWidth={0.15}
                      />
                    ) : o.kind === "lamp" ? (
                      <>
                        <circle
                          r={Math.max(0.8, o.width * 1.8)}
                          fill="#fef08a33"
                        />
                        <circle
                          r={Math.max(0.25, o.width / 2)}
                          fill="#fde047"
                          stroke={isSelected ? "#b18aff" : "#475569"}
                          strokeWidth={0.1}
                        />
                      </>
                    ) : o.kind === "space" ? (
                      <>
                        {/* Cinema Seat / Parking Bay Body */}
                        <rect
                          x={-o.width / 2}
                          y={-o.depth / 2}
                          width={o.width}
                          height={o.depth}
                          rx={0.35}
                          fill={spaceFill}
                          stroke={
                            isSelected
                              ? "#c4b5fd"
                              : state === "available"
                                ? "#86efac"
                                : "#e2e8f0"
                          }
                          strokeWidth={isSelected ? 0.24 : 0.1}
                        />
                        {/* Cinema Seat Armrests / Bay Guides */}
                        <rect
                          x={-o.width / 2 + 0.08}
                          y={-o.depth * 0.22}
                          width={0.14}
                          height={o.depth * 0.52}
                          rx={0.07}
                          fill={sectorColor}
                          opacity={0.85}
                        />
                        <rect
                          x={o.width / 2 - 0.22}
                          y={-o.depth * 0.22}
                          width={0.14}
                          height={o.depth * 0.52}
                          rx={0.07}
                          fill={sectorColor}
                          opacity={0.85}
                        />
                        {/* Cinema Seat Backrest / Wheel Stop Bumper */}
                        <rect
                          x={-o.width * 0.34}
                          y={-o.depth / 2 + 0.22}
                          width={o.width * 0.68}
                          height={0.32}
                          rx={0.14}
                          fill={stopFill}
                        />
                        {/* Top-down Car silhouette when occupied */}
                        {state === "occupied" && (
                          <g opacity={0.88}>
                            <rect
                              x={-o.width * 0.3}
                              y={-o.depth * 0.28}
                              width={o.width * 0.6}
                              height={o.depth * 0.58}
                              rx={0.35}
                              fill="#94a3b8"
                            />
                            <rect
                              x={-o.width * 0.24}
                              y={-o.depth * 0.12}
                              width={o.width * 0.48}
                              height={o.depth * 0.26}
                              rx={0.15}
                              fill="#1e293b"
                            />
                          </g>
                        )}
                      </>
                    ) : (
                      <rect
                        x={-o.width / 2}
                        y={-o.depth / 2}
                        width={o.width}
                        height={o.depth}
                        rx={0.2}
                        fill={o.color}
                        stroke={isSelected ? "#b18aff" : "#ffffff28"}
                        strokeWidth={isSelected ? 0.2 : 0.06}
                      />
                    )}
                    {o.kind === "space" && (
                      <>
                        <text
                          y={0.25}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fill="white"
                          fontWeight="700"
                          fontSize={Math.min(0.82, o.width / 3.4)}
                        >
                          {o.name}
                        </text>
                        <text
                          y={o.depth / 2 - 0.55}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fill="#f8fafc"
                          fontSize={Math.min(0.48, o.width / 5.2)}
                          opacity={0.92}
                        >
                          {state === "mine"
                            ? "★ SUA VAGA"
                            : isSelected && !editing
                              ? "✓ SELECIONADA"
                              : o.spaceType === "PCD"
                                ? "♿ PCD"
                                : o.spaceType === "IDOSO"
                                  ? "60+ IDOSO"
                                  : o.spaceType === "RESERVADA"
                                    ? "★ VIP"
                                    : state === "reserved"
                                      ? "RESERVADA"
                                      : state === "occupied"
                                        ? "OCUPADA"
                                        : state === "blocked"
                                          ? "BLOQUEADA"
                                          : "LIVRE"}
                        </text>
                      </>
                    )}
                    {(o.kind === "sign" ||
                      o.kind === "gate" ||
                      o.kind === "building") && (
                      <text
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill={o.kind === "gate" ? "#1e293b" : "white"}
                        fontWeight="700"
                        fontSize={Math.min(0.85, o.width / 4.2)}
                      >
                        {o.name}
                      </text>
                    )}
                    {editing && isSelected && !o.locked && onTransform && (
                      <g>
                        {/* Rotation Handle */}
                        <line
                          x1={0}
                          y1={-o.depth / 2}
                          x2={0}
                          y2={-o.depth / 2 - 1.1}
                          stroke="#c4b5fd"
                          strokeWidth={0.12}
                        />
                        <circle
                          cx={0}
                          cy={-o.depth / 2 - 1.1}
                          r={0.42}
                          fill="#7c3aed"
                          stroke="#ffffff"
                          strokeWidth={0.1}
                          style={{ cursor: "grab" }}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            const p = xy(e);
                            if (!p) return;
                            svg.current?.setPointerCapture(e.pointerId);
                            drag.current = {
                              pointerId: e.pointerId,
                              id: o.id,
                              action: "rotate",
                              x: p.x,
                              y: p.y,
                              clientX: e.clientX,
                              clientY: e.clientY,
                              originalX: o.x,
                              originalY: o.y,
                              originalW: o.width,
                              originalD: o.depth,
                              originalR: o.rotation,
                            };
                          }}
                        />
                        {/* Corner Resize Handle */}
                        <rect
                          x={o.width / 2 - 0.35}
                          y={o.depth / 2 - 0.35}
                          width={0.7}
                          height={0.7}
                          rx={0.12}
                          fill="#7c3aed"
                          stroke="#ffffff"
                          strokeWidth={0.1}
                          style={{ cursor: "nwse-resize" }}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            const p = xy(e);
                            if (!p) return;
                            svg.current?.setPointerCapture(e.pointerId);
                            drag.current = {
                              pointerId: e.pointerId,
                              id: o.id,
                              action: "resize",
                              x: p.x,
                              y: p.y,
                              clientX: e.clientX,
                              clientY: e.clientY,
                              originalX: o.x,
                              originalY: o.y,
                              originalW: o.width,
                              originalD: o.depth,
                              originalR: o.rotation,
                            };
                          }}
                        />
                        {/* Inline One-Click Delete Handle */}
                        {onErase && (
                          <g
                            transform={`translate(${o.width / 2} ${-o.depth / 2})`}
                            style={{ cursor: "pointer" }}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              onErase(o.id);
                            }}
                          >
                            <circle
                              r={0.48}
                              fill="#dc2626"
                              stroke="#ffffff"
                              strokeWidth={0.1}
                            />
                            <text
                              textAnchor="middle"
                              dominantBaseline="central"
                              fill="white"
                              fontWeight="800"
                              fontSize={0.55}
                            >
                              ×
                            </text>
                          </g>
                        )}
                      </g>
                    )}
                  </g>
                );
              })}
            {editing &&
              tool === "place" &&
              hoverPos &&
              isPointInsideShape(
                hoverPos.x,
                hoverPos.y,
                scene.width,
                scene.depth,
                lotShape,
              ) && (
                <g
                  transform={`translate(${hoverPos.x} ${hoverPos.y})`}
                  pointerEvents="none"
                  opacity={0.75}
                >
                  {placeKind === "tree" ? (
                    <circle
                      r={1.5}
                      fill="#54864b"
                      stroke="#ffffff"
                      strokeWidth={0.14}
                      strokeDasharray="0.3 0.2"
                    />
                  ) : (
                    <rect
                      x={-1.5}
                      y={-2.75}
                      width={3}
                      height={5.5}
                      rx={0.3}
                      fill="#7c3aed"
                      stroke="#ffffff"
                      strokeWidth={0.14}
                      strokeDasharray="0.3 0.2"
                    />
                  )}
                  <text
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill="white"
                    fontSize={0.52}
                    fontWeight="700"
                  >
                    + {SCENE_LABELS[placeKind]}
                  </text>
                </g>
              )}
          </svg>
        </div>
      )}
      {mode === "list" && (
        <div className="parking-scene-object-list">
          {visible.length ? (
            visible.map((o) => (
              <button
                type="button"
                key={o.id}
                disabled={disabled}
                aria-pressed={selected.includes(o.id)}
                onClick={(e) => {
                  if (editing && tool === "erase") onErase?.(o.id);
                  else onSelect(o.id, e.shiftKey);
                }}
              >
                <strong>{o.name}</strong>
                <span>
                  {o.kind === "space"
                    ? {
                        available: "Disponível",
                        occupied: "Ocupada",
                        reserved: "Reservada",
                        blocked: "Bloqueada",
                        mine: "Sua reserva",
                      }[states[o.id]] || "Disponível"
                    : SCENE_LABELS[o.kind] || o.kind}
                </span>
              </button>
            ))
          ) : (
            <p>Nenhum elemento cadastrado.</p>
          )}
        </div>
      )}
      <div className="parking-scene-caption">
        <span>
          {editing
            ? tool === "place"
              ? `Clique em qualquer ponto livre do terreno (2D ou 3D) para criar ${SCENE_LABELS[placeKind].toLowerCase()}.`
              : tool === "erase"
                ? "Borracha ativa: clique sobre qualquer vaga, árvore ou elemento para excluí-lo imediatamente."
                : move
                  ? "Clique para editar ou arraste para mover vagas, árvores e objetos no 2D/3D (Delete exclui)."
                  : "Toque para selecionar e editar (Shift para múltiplos)."
            : "Arraste para girar/navegar. Toque em um assento/vaga disponível para selecionar."}
        </span>
        {picked && (
          <strong className="parking-scene-picked">
            {picked.name} · {SCENE_LABELS[picked.kind]}
          </strong>
        )}
      </div>
      <div className="parking-scene-legend">
        <span>🟢 Disponível</span>
        <span>🟣 Selecionada / Sua reserva</span>
        <span>🟡 Reservada</span>
        <span>● Ocupada</span>
        <span>♿ PCD / 60+ Idoso / ★ VIP</span>
        <span>× Bloqueada</span>
      </div>
    </section>
  );
}
