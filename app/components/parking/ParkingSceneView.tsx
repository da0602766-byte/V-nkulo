"use client";
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  GRAPHIC_THEME_PRESETS,
  SCENE_LABELS,
  getParkingShapePolygon,
  isPointInsideShape,
  normalizeAngle,
  type ParkingScene,
  type SceneKind,
} from "../../lib/parking-scene";
import type { Space } from "./types";
import { spaceState } from "./ParkingSpaceMap";
import type {
  MarqueeBox,
  PlacementGhost,
  SceneRenderOptions,
  mountParkingRenderer,
} from "./parking-three";
import "./parking-scene.css";

export type EditorToolMode = "cursor" | "place" | "erase";

export type ParkingSceneViewHandle = {
  reset: () => void;
  focus: (ids?: string[]) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  orbitLeft: () => void;
  orbitRight: () => void;
};

type Props = {
  scene: ParkingScene;
  spaces: Space[];
  selected: string[];
  highlightedIds?: string[];
  onSelect: (id: string, add: boolean) => void;
  onSelectMany?: (ids: string[], add: boolean) => void;
  onTerrainClick?: () => void;
  onMove?: (id: string, x: number, y: number) => void;
  onTransform?: (
    id: string,
    patch: { width?: number; depth?: number; rotation?: number },
  ) => void;
  onPlace?: (x: number, y: number) => void;
  onErase?: (id: string) => void;
  onContextMenu?: (id: string, clientX: number, clientY: number) => void;
  tool?: EditorToolMode;
  placeKind?: SceneKind;
  placementGhost?: PlacementGhost | null;
  cameraMode?: "orbit" | "pan";
  editing?: boolean;
  move?: boolean;
  snap?: boolean;
  disabled?: boolean;
  defaultMode?: "3d" | "2d" | "list";
  controlledMode?: "3d" | "2d";
  onModeChange?: (mode: "3d" | "2d") => void;
  studioMode?: boolean;
  simulatedStates?: Record<string, string>;
};

const ParkingSceneView = forwardRef<ParkingSceneViewHandle, Props>(
  function ParkingSceneView(
    {
      scene,
      spaces,
      selected,
      highlightedIds,
      onSelect,
      onSelectMany,
      onTerrainClick,
      onMove,
      onTransform,
      onPlace,
      onErase,
      onContextMenu,
      tool = "cursor",
      placeKind = "space",
      placementGhost = null,
      cameraMode = "orbit",
      editing = false,
      move = true,
      snap = true,
      disabled = false,
      defaultMode = "3d",
      controlledMode,
      onModeChange,
      studioMode = false,
      simulatedStates,
    },
    ref,
  ) {
    const [internalMode, setInternalMode] = useState<"3d" | "2d" | "list">(
      defaultMode,
    );
    const requestedMode = controlledMode ?? internalMode;
    const setMode = (next: "3d" | "2d" | "list") => {
      if (controlledMode && (next === "3d" || next === "2d")) {
        onModeChange?.(next);
      } else {
        setInternalMode(next);
      }
    };

    const [topView, setTopView] = useState(false);
    const [showGrid, setShowGrid] = useState(editing);
    const [failed, setFailed] = useState(false);
    const mode = failed && requestedMode === "3d" ? "2d" : requestedMode;
    const [loading, setLoading] = useState(true);
    const [zoom, setZoom] = useState(1);
    const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(
      null,
    );
    const [marquee, setMarquee] = useState<MarqueeBox | null>(null);
    const [dragPreview2d, setDragPreview2d] = useState<{
      ids: string[];
      dx: number;
      dy: number;
    } | null>(null);
    const [transformPreview2d, setTransformPreview2d] = useState<{
      id: string;
      width?: number;
      depth?: number;
      rotation?: number;
    } | null>(null);

    const host = useRef<HTMLDivElement>(null);
    const flatRef = useRef<HTMLDivElement>(null);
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

    const effectiveGhost: PlacementGhost | null = useMemo(() => {
      if (!editing || tool !== "place") return null;
      if (placementGhost) return placementGhost;
      const defaultSizes: Record<SceneKind, [number, number, number]> = {
        space: [3, 5.5, 0.2],
        road: [14, 7, 0.1],
        tree: [3, 3, 5],
        planter: [7, 2, 0.45],
        lamp: [0.5, 0.5, 6],
        sign: [2, 0.35, 2.5],
        gate: [5, 0.5, 1.5],
        building: [10, 8, 4.5],
        wall: [8, 0.45, 2],
        crosswalk: [5, 3, 0.1],
        arrow: [1.3, 3, 0.1],
      };
      const [w, d, h] = defaultSizes[placeKind];
      return {
        kind: placeKind,
        name: SCENE_LABELS[placeKind],
        width: w,
        depth: d,
        height: h,
        color: "#8b5cf6",
        rotation: 0,
      };
    }, [editing, tool, placementGhost, placeKind]);

    const focusIn2d = (targetIds?: string[]) => {
      const box = flatRef.current;
      if (!box) return;
      const ids = targetIds?.length ? targetIds : selected;
      const items = scene.objects.filter((o) => ids.includes(o.id));
      if (!items.length) {
        setZoom(1);
        box.scrollTo({ left: 0, top: 0, behavior: "smooth" });
        return;
      }
      const cx =
        items.reduce((sum, item) => sum + item.x, 0) / items.length;
      const cy =
        items.reduce((sum, item) => sum + item.y, 0) / items.length;
      const fx = cx / Math.max(1, scene.width);
      const fy = cy / Math.max(1, scene.depth);
      box.scrollTo({
        left: Math.max(0, fx * box.scrollWidth - box.clientWidth / 2),
        top: Math.max(0, fy * box.scrollHeight - box.clientHeight / 2),
        behavior: "smooth",
      });
    };

    useImperativeHandle(
      ref,
      () => ({
        reset: () => {
          if (mode === "3d") {
            engine.current?.reset();
          } else {
            setZoom(1);
            flatRef.current?.scrollTo({ left: 0, top: 0, behavior: "smooth" });
          }
        },
        focus: (ids?: string[]) => {
          if (mode === "3d") {
            engine.current?.focus(ids);
          } else {
            focusIn2d(ids);
          }
        },
        zoomIn: () => {
          if (mode === "3d") engine.current?.zoom(0.8);
          else setZoom((z) => Math.min(3.2, Number((z * 1.22).toFixed(2))));
        },
        zoomOut: () => {
          if (mode === "3d") engine.current?.zoom(1.22);
          else setZoom((z) => Math.max(0.55, Number((z / 1.22).toFixed(2))));
        },
        orbitLeft: () => {
          engine.current?.orbitBy(-25);
        },
        orbitRight: () => {
          engine.current?.orbitBy(25);
        },
      }),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [mode, scene.width, scene.depth, scene.objects, selected],
    );

    const options: SceneRenderOptions = {
      scene,
      selected,
      highlightedIds,
      states,
      editing: editing && !disabled,
      top: topView,
      move,
      snap,
      cameraMode,
      tool,
      placementGhost: effectiveGhost,
      onSelect: (id, add) => {
        if (!disabled) onSelect(id, add);
      },
      onSelectMany: (ids, add) => {
        if (!disabled) onSelectMany?.(ids, add);
      },
      onTerrainClick: () => {
        if (!disabled) onTerrainClick?.();
      },
      onMove: (id, x, y) => {
        if (!disabled) onMove?.(id, x, y);
      },
      onTransform: (id, patch) => {
        if (!disabled) onTransform?.(id, patch);
      },
      onPlace: (x, y) => {
        if (!disabled) onPlace?.(x, y);
      },
      onErase: (id) => {
        if (!disabled) onErase?.(id);
      },
      onContextMenu: (id, clientX, clientY) => {
        if (!disabled) onContextMenu?.(id, clientX, clientY);
      },
      onMarqueeChange: (box) => setMarquee(box),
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
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mode, failed]);

    // 2D SVG interaction session
    const drag2d = useRef<
      | {
          action: "move";
          pointerId: number;
          id: string;
          groupIds: string[];
          startSvgX: number;
          startSvgY: number;
          clientX: number;
          clientY: number;
          originX: number;
          originY: number;
          nextX: number;
          nextY: number;
        }
      | {
          action: "rotate" | "resize";
          pointerId: number;
          id: string;
          clientX: number;
          clientY: number;
          originX: number;
          originY: number;
          originR: number;
          nextW: number;
          nextD: number;
          nextR: number;
        }
      | {
          action: "marquee";
          pointerId: number;
          startClientX: number;
          startClientY: number;
          startSvgX: number;
          startSvgY: number;
          curSvgX: number;
          curSvgY: number;
        }
      | {
          action: "pan";
          pointerId: number;
          startClientX: number;
          startClientY: number;
          scrollLeft: number;
          scrollTop: number;
        }
      | null
    >(null);

    const svgPoint = (e: React.PointerEvent) => {
      const m = svg.current?.getScreenCTM();
      if (!m) return null;
      return new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    };
    const snap2d = (n: number) =>
      snap ? Math.round(n * 2) / 2 : Math.round(n * 10) / 10;

    const picked = scene.objects.find((o) => selected.includes(o.id));
    const visible = editing
      ? scene.objects
      : scene.objects.filter((o) => o.kind === "space");
    const highlightedSet = useMemo(
      () => new Set(highlightedIds || []),
      [highlightedIds],
    );

    const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
      if (e.button !== 0 || disabled) return;
      const pt = svgPoint(e);
      if (!pt) return;

      // Place mode click directly on SVG background
      if (editing && tool === "place") {
        onPlace?.(snap2d(pt.x), snap2d(pt.y));
        return;
      }

      // Shift + drag on empty canvas -> Marquee rectangle selection
      if (editing && e.shiftKey) {
        drag2d.current = {
          action: "marquee",
          pointerId: e.pointerId,
          startClientX: e.clientX,
          startClientY: e.clientY,
          startSvgX: pt.x,
          startSvgY: pt.y,
          curSvgX: pt.x,
          curSvgY: pt.y,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }

      // Pan mode in 2D
      if (cameraMode === "pan" && flatRef.current) {
        drag2d.current = {
          action: "pan",
          pointerId: e.pointerId,
          startClientX: e.clientX,
          startClientY: e.clientY,
          scrollLeft: flatRef.current.scrollLeft,
          scrollTop: flatRef.current.scrollTop,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }

      // Click on empty terrain selects terrain
      if (editing) {
        onTerrainClick?.();
      }
    };

    const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
      const pt = svgPoint(e);
      if (editing && tool === "place" && pt) {
        setHoverPos({ x: snap2d(pt.x), y: snap2d(pt.y) });
      }
      const d = drag2d.current;
      if (!d || d.pointerId !== e.pointerId) return;

      if (d.action === "pan" && flatRef.current) {
        flatRef.current.scrollLeft = d.scrollLeft - (e.clientX - d.startClientX);
        flatRef.current.scrollTop = d.scrollTop - (e.clientY - d.startClientY);
        return;
      }

      if (!pt) return;

      if (d.action === "marquee") {
        d.curSvgX = pt.x;
        d.curSvgY = pt.y;
        const containerRect = flatRef.current?.getBoundingClientRect();
        if (containerRect) {
          setMarquee({
            left:
              Math.min(d.startClientX, e.clientX) - containerRect.left,
            top: Math.min(d.startClientY, e.clientY) - containerRect.top,
            width: Math.abs(e.clientX - d.startClientX),
            height: Math.abs(e.clientY - d.startClientY),
          });
        }
        return;
      }

      if (d.action === "move") {
        const nx = Math.max(
          0,
          Math.min(scene.width, snap2d(d.originX + (pt.x - d.startSvgX))),
        );
        const ny = Math.max(
          0,
          Math.min(scene.depth, snap2d(d.originY + (pt.y - d.startSvgY))),
        );
        d.nextX = nx;
        d.nextY = ny;
        setDragPreview2d({
          ids: d.groupIds,
          dx: nx - d.originX,
          dy: ny - d.originY,
        });
      } else if (d.action === "rotate") {
        const raw =
          (Math.atan2(pt.x - d.originX, -(pt.y - d.originY)) * 180) / Math.PI;
        const step = e.shiftKey ? 15 : snap ? 5 : 1;
        d.nextR = normalizeAngle(Math.round(raw / step) * step);
        setTransformPreview2d({ id: d.id, rotation: d.nextR });
      } else if (d.action === "resize") {
        const rad = (-d.originR * Math.PI) / 180;
        const lx =
          (pt.x - d.originX) * Math.cos(rad) -
          (pt.y - d.originY) * Math.sin(rad);
        const ly =
          (pt.x - d.originX) * Math.sin(rad) +
          (pt.y - d.originY) * Math.cos(rad);
        d.nextW = Math.max(0.5, Math.min(120, snap2d(Math.abs(lx) * 2)));
        d.nextD = Math.max(0.5, Math.min(120, snap2d(Math.abs(ly) * 2)));
        setTransformPreview2d({ id: d.id, width: d.nextW, depth: d.nextD });
      }
    };

    const resetDrag2d = (pointerId: number) => {
      if (drag2d.current?.pointerId !== pointerId) return;
      const drag = drag2d.current;
      drag2d.current = null;
      setDragPreview2d(null);
      setTransformPreview2d(null);
      setMarquee(null);
      return drag;
    };

    const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
      const d = resetDrag2d(e.pointerId);
      if (!d) return;

      if (d.action === "pan") return;

      if (d.action === "marquee") {
        const moved =
          Math.hypot(e.clientX - d.startClientX, e.clientY - d.startClientY) >
          5;
        if (moved) {
          const minX = Math.min(d.startSvgX, d.curSvgX);
          const maxX = Math.max(d.startSvgX, d.curSvgX);
          const minY = Math.min(d.startSvgY, d.curSvgY);
          const maxY = Math.max(d.startSvgY, d.curSvgY);
          const pickedIds = scene.objects
            .filter(
              (o) =>
                o.x >= minX && o.x <= maxX && o.y >= minY && o.y <= maxY,
            )
            .map((o) => o.id);
          onSelectMany?.(pickedIds, true);
        }
        return;
      }

      const moved =
        Math.hypot(e.clientX - d.clientX, e.clientY - d.clientY) > 4;
      if (d.action === "move") {
        if (moved) {
          onMove?.(d.id, d.nextX, d.nextY);
        } else {
          onSelect(d.id, e.shiftKey);
        }
      } else if (d.action === "rotate" && moved) {
        onTransform?.(d.id, { rotation: d.nextR });
      } else if (d.action === "resize" && moved) {
        onTransform?.(d.id, { width: d.nextW, depth: d.nextD });
      }
    };

    return (
      <section
        className={`parking-scene${studioMode ? " is-studio-view" : ""}`}
        aria-label={
          editing
            ? "Editor visual do estacionamento"
            : "Mapa visual do estacionamento"
        }
      >
        {!studioMode && (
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
                2D Planta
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
                  {topView ? "Câmera 3D" : "Vista aérea 90°"}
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
                  setZoom((z) => Math.max(0.55, z / 1.2));
                }}
              >
                −
              </button>
              <button
                type="button"
                aria-label="Aumentar zoom"
                onClick={() => {
                  engine.current?.zoom(0.8);
                  setZoom((z) => Math.min(3, z * 1.2));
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
            </div>
          </div>
        )}

        {mode === "3d" && !failed && (
          <div
            className="parking-scene-stage"
            ref={host}
            data-testid="parking-3d-stage"
          >
            {loading && (
              <div className="parking-scene-loading">Carregando maquete 3D…</div>
            )}
            {marquee && (
              <div
                className="parking-marquee-rect"
                style={{
                  left: marquee.left,
                  top: marquee.top,
                  width: marquee.width,
                  height: marquee.height,
                }}
              />
            )}
          </div>
        )}

        {mode === "2d" && (
          <div
            className="parking-scene-flat"
            ref={flatRef}
            data-testid="parking-2d-stage"
          >
            <svg
              ref={svg}
              viewBox={`0 0 ${scene.width} ${scene.depth}`}
              style={{
                width: `${zoom * 100}%`,
                background: graphicPreset.sky,
                cursor:
                  editing && tool === "place"
                    ? "crosshair"
                    : cameraMode === "pan"
                      ? "move"
                      : "default",
              }}
              onPointerDown={handleSvgPointerDown}
              onPointerMove={handleSvgPointerMove}
              onPointerUp={handleSvgPointerUp}
              onPointerCancel={(event) => resetDrag2d(event.pointerId)}
              onLostPointerCapture={(event) => resetDrag2d(event.pointerId)}
              onPointerLeave={() => setHoverPos(null)}
            >
              <defs>
                <clipPath id="parking-lot-shape-clip">
                  <polygon points={polygonPoints} />
                </clipPath>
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
                      scene.graphic === "blueprint" ? "#93c5fd44" : "#ffffff24"
                    }
                    strokeWidth="0.08"
                  />
                </pattern>
              </defs>

              <polygon
                points={polygonPoints}
                fill={scene.ground}
                stroke={graphicPreset.line}
                strokeWidth={0.28}
              />
              {(showGrid || scene.graphic === "blueprint") && (
                <rect
                  width={scene.width}
                  height={scene.depth}
                  fill="url(#parking-2d-grid)"
                  clipPath="url(#parking-lot-shape-clip)"
                  pointerEvents="none"
                />
              )}

              {scene.objects.map((raw) => {
                const isDragged =
                  dragPreview2d &&
                  dragPreview2d.ids.includes(raw.id) &&
                  !raw.locked;
                const isTransformed =
                  transformPreview2d && transformPreview2d.id === raw.id;
                const o = {
                  ...raw,
                  x: raw.x + (isDragged ? dragPreview2d.dx : 0),
                  y: raw.y + (isDragged ? dragPreview2d.dy : 0),
                  width:
                    isTransformed && transformPreview2d.width !== undefined
                      ? transformPreview2d.width
                      : raw.width,
                  depth:
                    isTransformed && transformPreview2d.depth !== undefined
                      ? transformPreview2d.depth
                      : raw.depth,
                  rotation:
                    isTransformed && transformPreview2d.rotation !== undefined
                      ? transformPreview2d.rotation
                      : raw.rotation,
                };
                const st = states[o.id] || "available";
                const isSel = selected.includes(o.id);
                const isIssue = highlightedSet.has(o.id);
                const canClick = editing || o.kind === "space";
                const fill =
                  o.kind === "space"
                    ? o.spaceType === "PCD"
                      ? "#2563eb"
                      : o.spaceType === "IDOSO"
                        ? "#3b659e"
                        : o.spaceType === "RESERVADA"
                          ? "#5b34a6"
                          : st === "occupied"
                            ? "#4b5563"
                            : st === "reserved"
                              ? "#9a7428"
                              : st === "blocked"
                                ? "#474d5c"
                                : st === "mine"
                                  ? "#6d28d9"
                                  : sectorColors[o.sectorId || ""] || "#3c4554"
                    : o.color;

                return (
                  <g
                    key={o.id}
                    transform={`translate(${o.x} ${o.y}) rotate(${o.rotation})`}
                    style={{
                      cursor: canClick
                        ? editing && tool === "erase"
                          ? "pointer"
                          : editing && move && !o.locked
                            ? "grab"
                            : "pointer"
                        : "default",
                    }}
                    onContextMenu={(e) => {
                      if (!editing) return;
                      e.preventDefault();
                      e.stopPropagation();
                      onContextMenu?.(o.id, e.clientX, e.clientY);
                    }}
                    onPointerDown={(e) => {
                      if (e.button !== 0 || disabled) return;
                      if (editing && tool === "place") {
                        const pt = svgPoint(e);
                        if (pt) onPlace?.(snap2d(pt.x), snap2d(pt.y));
                        e.stopPropagation();
                        return;
                      }
                      if (!canClick) return;
                      e.stopPropagation();
                      if (editing && tool === "erase") {
                        onErase?.(o.id);
                        return;
                      }
                      if (editing && e.shiftKey) {
                        onSelect(o.id, true);
                        return;
                      }
                      const pt = svgPoint(e);
                      if (editing && move && !o.locked && pt) {
                        const groupIds = selected.includes(o.id)
                          ? selected
                          : [o.id];
                        drag2d.current = {
                          action: "move",
                          pointerId: e.pointerId,
                          id: o.id,
                          groupIds,
                          startSvgX: pt.x,
                          startSvgY: pt.y,
                          clientX: e.clientX,
                          clientY: e.clientY,
                          originX: raw.x,
                          originY: raw.y,
                          nextX: raw.x,
                          nextY: raw.y,
                        };
                        svg.current?.setPointerCapture(e.pointerId);
                      } else {
                        onSelect(o.id, e.shiftKey);
                      }
                    }}
                  >
                    {o.kind === "tree" ? (
                      <>
                        <circle
                          r={Math.max(o.width, o.depth) * 0.5}
                          fill={fill}
                          stroke={
                            isSel
                              ? "#a78bfa"
                              : isIssue
                                ? "#f97316"
                                : "#224626"
                          }
                          strokeWidth={isSel || isIssue ? 0.34 : 0.14}
                        />
                        <circle
                          r={Math.max(o.width, o.depth) * 0.18}
                          fill="#6b4f33"
                          opacity={0.7}
                        />
                      </>
                    ) : o.kind === "arrow" ? (
                      <polygon
                        points={`0,${-o.depth / 2} ${o.width / 2},0 ${o.width / 5},0 ${o.width / 5},${o.depth / 2} ${-o.width / 5},${o.depth / 2} ${-o.width / 5},0 ${-o.width / 2},0`}
                        fill={fill}
                        stroke={isSel ? "#a78bfa" : "none"}
                        strokeWidth={0.22}
                      />
                    ) : (
                      <rect
                        x={-o.width / 2}
                        y={-o.depth / 2}
                        width={o.width}
                        height={o.depth}
                        rx={o.kind === "space" ? 0.2 : 0.25}
                        fill={fill}
                        stroke={
                          isSel
                            ? "#a78bfa"
                            : isIssue
                              ? "#f97316"
                              : o.kind === "space"
                                ? "#f8fafc"
                                : "#ffffff44"
                        }
                        strokeWidth={isSel || isIssue ? 0.32 : 0.1}
                      />
                    )}

                    {o.kind === "space" && (
                      <>
                        <rect
                          x={-o.width * 0.35}
                          y={-o.depth * 0.42}
                          width={o.width * 0.7}
                          height={0.24}
                          rx={0.1}
                          fill={
                            st === "available"
                              ? "#4ade80"
                              : st === "reserved"
                                ? "#fbbf24"
                                : st === "occupied"
                                  ? "#94a3b8"
                                  : st === "mine"
                                    ? "#a78bfa"
                                    : "#ef4444"
                          }
                        />
                        <text
                          y={0.35}
                          textAnchor="middle"
                          fill="#ffffff"
                          fontSize={Math.min(1.1, o.width * 0.35)}
                          fontWeight={700}
                          pointerEvents="none"
                        >
                          {o.name}
                        </text>
                      </>
                    )}

                    {o.kind === "building" && (
                      <text
                        y={0.4}
                        textAnchor="middle"
                        fill="#0f172a"
                        fontSize={Math.min(1.6, Math.max(0.7, o.width * 0.11))}
                        fontWeight={700}
                        pointerEvents="none"
                      >
                        {o.name.slice(0, 18)}
                      </text>
                    )}

                    {/* 2D Visual Transform Handles on single unlocked selected item */}
                    {editing &&
                      isSel &&
                      selected.length === 1 &&
                      !o.locked &&
                      tool !== "place" && (
                        <>
                          <line
                            x1={0}
                            y1={-o.depth / 2}
                            x2={0}
                            y2={-o.depth / 2 - 1.9}
                            stroke="#c4b5fd"
                            strokeWidth={0.16}
                          />
                          <circle
                            cx={0}
                            cy={-o.depth / 2 - 2.0}
                            r={0.62}
                            fill="#a855f7"
                            stroke="#ffffff"
                            strokeWidth={0.16}
                            style={{ cursor: "grab" }}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              drag2d.current = {
                                action: "rotate",
                                pointerId: e.pointerId,
                                id: o.id,
                                clientX: e.clientX,
                                clientY: e.clientY,
                                originX: raw.x,
                                originY: raw.y,
                                originR: raw.rotation,
                                nextW: raw.width,
                                nextD: raw.depth,
                                nextR: raw.rotation,
                              };
                              svg.current?.setPointerCapture(e.pointerId);
                            }}
                          />
                          <rect
                            x={o.width / 2 - 0.35}
                            y={o.depth / 2 - 0.35}
                            width={0.9}
                            height={0.9}
                            rx={0.18}
                            fill="#38bdf8"
                            stroke="#ffffff"
                            strokeWidth={0.16}
                            style={{ cursor: "nwse-resize" }}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              drag2d.current = {
                                action: "resize",
                                pointerId: e.pointerId,
                                id: o.id,
                                clientX: e.clientX,
                                clientY: e.clientY,
                                originX: raw.x,
                                originY: raw.y,
                                originR: raw.rotation,
                                nextW: raw.width,
                                nextD: raw.depth,
                                nextR: raw.rotation,
                              };
                              svg.current?.setPointerCapture(e.pointerId);
                            }}
                          />
                        </>
                      )}
                  </g>
                );
              })}

              {/* 2D Cursor Placement Ghost Preview */}
              {editing && tool === "place" && hoverPos && effectiveGhost && (
                <g
                  transform={`translate(${hoverPos.x} ${hoverPos.y}) rotate(${effectiveGhost.rotation})`}
                  pointerEvents="none"
                >
                  <rect
                    x={-effectiveGhost.width / 2}
                    y={-effectiveGhost.depth / 2}
                    width={effectiveGhost.width}
                    height={effectiveGhost.depth}
                    rx={0.25}
                    fill={
                      isPointInsideShape(
                        hoverPos.x,
                        hoverPos.y,
                        scene.width,
                        scene.depth,
                        lotShape,
                      )
                        ? "#8b5cf660"
                        : "#ef444460"
                    }
                    stroke="#ddd6fe"
                    strokeDasharray="0.45 0.3"
                    strokeWidth={0.22}
                  />
                  <text
                    y={0.35}
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize={0.85}
                    fontWeight={700}
                  >
                    {effectiveGhost.name.slice(0, 14)}
                  </text>
                </g>
              )}
            </svg>
            {marquee && (
              <div
                className="parking-marquee-rect"
                style={{
                  left: marquee.left,
                  top: marquee.top,
                  width: marquee.width,
                  height: marquee.height,
                }}
              />
            )}
          </div>
        )}

        {mode === "list" && (
          <div className="parking-scene-object-list">
            {visible.map((o) => {
              const st = states[o.id] || "available";
              return (
                <button
                  key={o.id}
                  type="button"
                  aria-pressed={selected.includes(o.id)}
                  onClick={(e) => onSelect(o.id, e.shiftKey)}
                >
                  <strong>{o.name}</strong>
                  <span>
                    {o.kind === "space"
                      ? ({
                          available: "Disponível",
                          reserved: "Reservada",
                          occupied: "Ocupada",
                          blocked: "Indisponível",
                          mine: "Sua reserva",
                        }[st] || "Disponível")
                      : SCENE_LABELS[o.kind]}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {!studioMode && (
          <div className="parking-scene-caption">
            <span>
              {picked
                ? `Selecionado: ${picked.name} (${SCENE_LABELS[picked.kind]})`
                : "Clique em uma vaga no mapa para ver detalhes ou reservar."}
            </span>
            {picked && (
              <button
                type="button"
                className="parking-scene-picked"
                onClick={() => engine.current?.focus([picked.id])}
              >
                Localizar
              </button>
            )}
          </div>
        )}
      </section>
    );
  },
);

export default ParkingSceneView;
