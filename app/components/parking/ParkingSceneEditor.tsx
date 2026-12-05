"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  GRAPHIC_THEMES,
  GRAPHIC_THEME_PRESETS,
  SCENE_KINDS,
  SCENE_LABELS,
  SCENE_SHAPES,
  SCENE_SHAPE_LABELS,
  autoRenumberSpaces,
  fitSceneToObjects,
  generateSpaceMatrix,
  isPointInsideShape,
  newSceneObject,
  parseParkingScene,
  sceneIssues,
  type GraphicTheme,
  type ParkingScene,
  type ParkingShape,
  type SceneKind,
  type SceneObject,
} from "../../lib/parking-scene";
import type { Space } from "./types";
import ParkingSceneView, { type EditorToolMode } from "./ParkingSceneView";

type Envelope = {
  draft: ParkingScene;
  published: ParkingScene | null;
  revision: number;
  fingerprint: string;
  history: { id: number; revisao: number; criado_em: string }[];
};
export default function ParkingSceneEditor({
  spaces,
  onPublished,
  onDirtyChange,
}: {
  spaces: Space[];
  onPublished: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [data, setData] = useState<Envelope | null>(null),
    [scene, setScene] = useState<ParkingScene | null>(null),
    [saved, setSaved] = useState(""),
    [selected, setSelected] = useState<string[]>([]),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [preview, setPreview] = useState(false),
    [move, setMove] = useState(true),
    [snap, setSnap] = useState(true),
    [tool, setTool] = useState<EditorToolMode>("cursor"),
    [kind, setKind] = useState<SceneKind>("space"),
    [query, setQuery] = useState(""),
    [kindFilter, setKindFilter] = useState<string>(""),
    [simulateTraffic, setSimulateTraffic] = useState(false),
    [shapeThemeOpen, setShapeThemeOpen] = useState(true);

  // Batch Matrix Generator state
  const [matrixOpen, setMatrixOpen] = useState(false);
  const [matrixPrefix, setMatrixPrefix] = useState("A");
  const [matrixStart, setMatrixStart] = useState(1);
  const [matrixRows, setMatrixRows] = useState(2);
  const [matrixCols, setMatrixCols] = useState(6);
  const [matrixType, setMatrixType] = useState<"COMUM" | "RESERVADA" | "IDOSO" | "PCD">("COMUM");
  const [matrixAngle, setMatrixAngle] = useState<0 | 45 | 60 | 90>(0);
  const [matrixAisle, setMatrixAisle] = useState(true);
  const [renumberPrefix, setRenumberPrefix] = useState("A");
  const [renumberStart, setRenumberStart] = useState(1);

  const [past, setPast] = useState<ParkingScene[]>([]),
    [future, setFuture] = useState<ParkingScene[]>([]);
  const saving = useRef(false),
    mounted = useRef(true);
  const dirty = !!scene && JSON.stringify(scene) !== saved;
  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/pilot/estacionamento/cenario?editor=1", {
        cache: "no-store",
      });
      const body = await r.json();
      if (!r.ok)
        throw new Error(body.error || "Não foi possível abrir o editor.");
      if (!mounted.current) return;
      setData(body);
      setScene(body.draft);
      setSaved(JSON.stringify(body.draft));
      setPast([]);
      setFuture([]);
      setSelected([]);
    } catch (e) {
      if (mounted.current) setError((e as Error).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  }, []);
  useEffect(() => {
    mounted.current = true;
    const timer = setTimeout(() => void load(), 0);
    return () => {
      mounted.current = false;
      clearTimeout(timer);
    };
  }, [load]);
  useEffect(() => {
    onDirtyChange?.(dirty);
    const before = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    const navigate = (e: MouseEvent) => {
      if (!dirty || !(e.target instanceof Element)) return;
      const target = e.target.closest(
        'a[href], .parking-experience-switch button[aria-pressed="false"]',
      );
      if (
        target &&
        !window.confirm(
          "Há alterações não salvas. Sair e descartar essas alterações locais?",
        )
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", before);
    document.addEventListener("click", navigate, true);
    return () => {
      window.removeEventListener("beforeunload", before);
      document.removeEventListener("click", navigate, true);
    };
  }, [dirty, onDirtyChange]);
  const issues = useMemo(() => (scene ? sceneIssues(scene) : []), [scene]);
  const simulatedStates = useMemo(() => {
    if (!simulateTraffic || !scene) return undefined;
    const states: Record<string, string> = {};
    scene.objects
      .filter((o) => o.kind === "space")
      .forEach((o, i) => {
        states[o.id] =
          i % 4 === 0
            ? "occupied"
            : i % 4 === 1
              ? "reserved"
              : i % 7 === 0
                ? "blocked"
                : "available";
      });
    return states;
  }, [simulateTraffic, scene]);
  function change(next: ParkingScene) {
    if (!scene || busy) return;
    setPast((p) => [...p.slice(-39), scene]);
    setFuture([]);
    setScene(next);
    setMessage("");
    setError("");
  }
  function patchObject(patch: Partial<SceneObject>) {
    if (!scene) return;
    change({
      ...scene,
      objects: scene.objects.map((o) =>
        selected.includes(o.id) && (!o.locked || "locked" in patch)
          ? { ...o, ...patch }
          : o,
      ),
    });
  }
  function placeAt(x: number, y: number, targetKind: SceneKind = kind) {
    if (!scene || busy) return;
    if (targetKind === "space" && !scene.sectors.length) {
      setError("Adicione um setor antes de criar vagas.");
      return;
    }
    const used = new Set(scene.objects.map((o) => o.name));
    let name = SCENE_LABELS[targetKind];
    if (targetKind === "space") {
      let index = 1;
      while (used.has(`A${String(index).padStart(2, "0")}`)) index++;
      name = `A${String(index).padStart(2, "0")}`;
    } else {
      let n =
        scene.objects.filter((o) => o.kind === targetKind).length + 1;
      while (used.has(`${SCENE_LABELS[targetKind]} ${n}`)) n++;
      name = `${SCENE_LABELS[targetKind]} ${n}`;
    }
    const proto = newSceneObject(targetKind, crypto.randomUUID(), x, y);
    const safeX = Math.max(
      proto.width / 2 + 0.2,
      Math.min(scene.width - proto.width / 2 - 0.2, x),
    );
    const safeY = Math.max(
      proto.depth / 2 + 0.2,
      Math.min(scene.depth - proto.depth / 2 - 0.2, y),
    );
    const created: SceneObject = {
      ...proto,
      x: Math.round(safeX * 10) / 10,
      y: Math.round(safeY * 10) / 10,
      name,
      ...(targetKind === "space"
        ? {
            sectorId:
              scene.objects.find((o) => o.id === selected[0])?.sectorId ||
              scene.sectors[0].id,
          }
        : {}),
    };
    change({ ...scene, objects: [...scene.objects, created] });
    setSelected([created.id]);
  }
  function nudgeSelected(dx: number, dy: number) {
    if (!scene || busy || !selected.length) return;
    change({
      ...scene,
      objects: scene.objects.map((o) =>
        selected.includes(o.id) && !o.locked
          ? {
              ...o,
              x: Math.max(
                o.width / 2,
                Math.min(
                  scene.width - o.width / 2,
                  Math.round((o.x + dx) * 10) / 10,
                ),
              ),
              y: Math.max(
                o.depth / 2,
                Math.min(
                  scene.depth - o.depth / 2,
                  Math.round((o.y + dy) * 10) / 10,
                ),
              ),
            }
          : o,
      ),
    });
  }
  function eraseById(id: string) {
    if (!scene || busy) return;
    const target = scene.objects.find((o) => o.id === id);
    if (!target) return;
    if (target.locked) {
      setError(`O elemento "${target.name}" está fixado. Desmarque Fixar objeto antes de excluir.`);
      return;
    }
    change({
      ...scene,
      objects: scene.objects.filter((o) => o.id !== id),
    });
    setSelected((prev) => prev.filter((item) => item !== id));
  }
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (preview || busy || !scene) return;
      const el = e.target as HTMLElement | null;
      if (
        el &&
        (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) ||
          el.isContentEditable)
      )
        return;
      if (e.key === "Escape") {
        setTool("cursor");
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && selected.length > 0) {
        const unlockedIds = scene.objects
          .filter((o) => selected.includes(o.id) && !o.locked)
          .map((o) => o.id);
        if (!unlockedIds.length) return;
        e.preventDefault();
        setPast((p) => [...p.slice(-39), scene]);
        setFuture([]);
        setScene({
          ...scene,
          objects: scene.objects.filter((o) => !unlockedIds.includes(o.id)),
        });
        setSelected([]);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [preview, busy, scene, selected]);
  async function save(publish: boolean) {
    if (!scene || !data || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const checked = parseParkingScene(scene);
      const r = await fetch("/api/pilot/estacionamento/cenario", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scene: checked,
          revision: data.revision,
          fingerprint: data.fingerprint,
          publish,
        }),
      });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error || "Não foi possível salvar.");
      // A successful PUT is final even if the follow-up read fails. Keep the revision
      // to avoid replaying a publication with an obsolete version.
      setData((d) => (d ? { ...d, revision: body.revision } : d));
      setSaved(JSON.stringify(scene));
      setMessage(
        publish
          ? "Cenário publicado. As vagas foram sincronizadas."
          : "Rascunho salvo. Os usuários continuam vendo a versão publicada.",
      );
      const refreshed = await fetch(
        "/api/pilot/estacionamento/cenario?editor=1",
        { cache: "no-store" },
      );
      if (!refreshed.ok)
        throw new Error(
          "Salvo, mas não foi possível atualizar a versão. Recarregue antes de editar novamente.",
        );
      const next = await refreshed.json();
      if (mounted.current) {
        setData(next);
        setScene(next.draft);
        setSaved(JSON.stringify(next.draft));
        if (publish) {
          setPast([]);
          setFuture([]);
          onPublished();
        }
      }
    } catch (e) {
      if (mounted.current) setError((e as Error).message);
    } finally {
      saving.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  // Debounce local changes; never auto-publish or retry a conflict in a loop.
  useEffect(() => {
    if (!dirty || busy || error) return;
    const timer = setTimeout(() => void save(false), 5000);
    return () => clearTimeout(timer);
  });
  if (!scene || !data)
    return (
      <div className="parking-scene-editor">
        <p role={error ? "alert" : "status"}>{error || "Abrindo o editor…"}</p>
        {error && (
          <button type="button" onClick={() => void load()}>
            Tentar novamente
          </button>
        )}
      </div>
    );
  const object = scene.objects.find((o) => o.id === selected[0]);
  const selectedObjects = scene.objects.filter((o) => selected.includes(o.id));
  const selectedSpaces = selectedObjects.filter((o) => o.kind === "space");
  const totalSpaces = scene.objects.filter((o) => o.kind === "space").length;
  const totalTrees = scene.objects.filter((o) => o.kind === "tree").length;
  const pick = (id: string, add: boolean) => {
    setSelected((s) =>
      add ? (s.includes(id) ? s.filter((i) => i !== id) : [...s, id]) : [id],
    );
  };
  function add(count = 1) {
    if (!scene) return;
    if (kind === "space" && !scene.sectors.length) {
      setError("Adicione um setor antes de criar vagas.");
      return;
    }
    const used = new Set(
      scene.objects.filter((o) => o.kind === "space").map((o) => o.name),
    );
    let index = 1;
    const items = Array.from({ length: count }, (_, i) => {
      while (used.has(`A${String(index).padStart(2, "0")}`)) index++;
      const name = `A${String(index++).padStart(2, "0")}`;
      used.add(name);
      return {
        ...newSceneObject(
          kind,
          crypto.randomUUID(),
          Math.min(scene.width - 3, 6 + i * 3.6),
          Math.min(scene.depth - 4, 10),
        ),
        ...(kind === "space" ? { name, sectorId: scene.sectors[0].id } : {}),
      };
    });
    change({ ...scene, objects: [...scene.objects, ...items] });
    setSelected(items.map((o) => o.id));
  }
  function applyGraphicTheme(graphic: GraphicTheme) {
    if (!scene) return;
    const preset = GRAPHIC_THEME_PRESETS[graphic];
    change({
      ...scene,
      graphic,
      ground: preset.ground,
      light: preset.light,
    });
  }
  function applyLotShape(shape: ParkingShape) {
    if (!scene) return;
    change({
      ...scene,
      shape,
    });
  }
  function plantPerimeterTrees() {
    if (!scene || busy) return;
    const shape = scene.shape || "rectangle";
    const candidates: Array<[number, number]> = [];
    for (let x = 4; x <= scene.width - 4; x += 10) {
      candidates.push([x, 3.5], [x, scene.depth - 3.5]);
    }
    for (let y = 12; y <= scene.depth - 12; y += 10) {
      candidates.push([3.5, y], [scene.width - 3.5, y]);
    }
    const used = new Set(scene.objects.map((o) => o.name));
    let n = scene.objects.filter((o) => o.kind === "tree").length + 1;
    const planted: SceneObject[] = [];
    for (const [cx, cy] of candidates) {
      if (!isPointInsideShape(cx, cy, scene.width, scene.depth, shape)) continue;
      const tooClose = [...scene.objects, ...planted].some(
        (o) => Math.hypot(o.x - cx, o.y - cy) < 4.8,
      );
      if (tooClose) continue;
      while (used.has(`Árvore ${n}`)) n++;
      const name = `Árvore ${n++}`;
      used.add(name);
      planted.push({
        ...newSceneObject("tree", crypto.randomUUID(), cx, cy),
        name,
        width: 2.8,
        depth: 2.8,
      });
    }
    if (!planted.length) {
      setMessage("As bordas disponíveis já possuem elementos próximos.");
      return;
    }
    change({ ...scene, objects: [...scene.objects, ...planted] });
    setSelected(planted.map((o) => o.id));
    setMessage(`${planted.length} árvores adicionadas ao redor do pátio.`);
  }
  function createMatrix() {
    if (!scene) return;
    if (!scene.sectors.length) {
      setError("Adicione um setor antes de gerar fileiras de vagas.");
      return;
    }
    const targetSector =
      (object?.sectorId &&
        scene.sectors.find((s) => s.id === object.sectorId)?.id) ||
      scene.sectors[0].id;
    const existingBays = scene.objects.filter((o) => o.kind === "space");
    const maxY = existingBays.length
      ? Math.max(...existingBays.map((o) => o.y)) + 12
      : 10;
    const startY = Math.min(scene.depth - 6, maxY);
    const neededDepth = startY + matrixRows * 12 + 8;
    const neededWidth = 8 + matrixCols * 4 + 8;
    const expandedScene: ParkingScene = {
      ...scene,
      width: Math.min(1400, Math.max(scene.width, neededWidth)),
      depth: Math.min(1400, Math.max(scene.depth, neededDepth)),
    };
    const { scene: nextScene, addedIds } = generateSpaceMatrix(expandedScene, {
      sectorId: targetSector,
      prefix: matrixPrefix,
      startIndex: matrixStart,
      rows: matrixRows,
      cols: matrixCols,
      spaceType: matrixType,
      angle: matrixAngle,
      startX: 8,
      startY,
      gapX: 0.8,
      gapY: 6.5,
      addAisleRoad: matrixAisle,
    });
    change(nextScene);
    setSelected(addedIds);
    setMatrixOpen(false);
    setMessage(
      `${addedIds.length} vagas geradas em formato de fileira (${matrixRows}x${matrixCols}).`,
    );
  }
  function duplicate() {
    if (!scene) return;
    const codes = new Set(scene.objects.map((o) => o.name));
    const items = selectedObjects.map((o) => {
      let n = 1,
        name = o.name;
      while (codes.has(name))
        name =
          o.kind === "space"
            ? `N${String(n++).padStart(3, "0")}`
            : `${o.name.slice(0, 45)} ${n++}`;
      codes.add(name);
      const copy = { ...o };
      delete copy.spaceId;
      return {
        ...copy,
        id: crypto.randomUUID(),
        name,
        x: Math.min(scene.width - 2, o.x + 4),
        locked: false,
      };
    });
    change({ ...scene, objects: [...scene.objects, ...items] });
    setSelected(items.map((o) => o.id));
  }
  async function restore(id: string) {
    if (
      !id ||
      !window.confirm(
        "Carregar esta versão como rascunho? A publicação atual permanece igual.",
      )
    )
      return;
    setBusy(true);
    try {
      const r = await fetch(
        `/api/pilot/estacionamento/cenario?editor=1&history=${id}`,
        { cache: "no-store" },
      );
      const body = await r.json();
      if (!r.ok) throw new Error(body.error);
      setPast((p) => [...p.slice(-39), scene!]);
      setFuture([]);
      setScene(body.draft);
      setSelected([]);
      setMessage(
        "Versão carregada como rascunho. Revise e publique quando estiver pronta.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="parking-scene-editor">
      <header className="parking-scene-editor-heading">
        <div>
          <span className="parking-record-eyebrow">GESTÃO · ESTÚDIO 2D E 3D</span>
          <h2>
            {preview ? "Prévia do rascunho" : "Desenhe seu estacionamento"}
          </h2>
          <p>
            Clique para criar, selecionar, editar ou excluir vagas e árvores,
            arraste para mover, mude o formato do terreno e altere o estilo
            gráfico em 2D e 3D.
          </p>
        </div>
        <div className="parking-scene-status-badges">
          <span className="parking-scene-version">
            {totalSpaces} vagas · {totalTrees} árvores · {scene.sectors.length} setores
          </span>
          <span className="parking-scene-version">
            Versão {data.revision} ·{" "}
            {dirty
              ? "Alterações não salvas"
              : data.revision
                ? "Rascunho salvo"
                : "Modelo inicial"}
          </span>
        </div>
      </header>
      <div className="parking-scene-toolbar">
        <div>
          <button
            type="button"
            disabled={busy || !past.length}
            onClick={() => {
              setFuture((f) => [scene, ...f].slice(0, 40));
              setScene(past[past.length - 1]);
              setPast((p) => p.slice(0, -1));
            }}
          >
            Desfazer
          </button>
          <button
            type="button"
            disabled={busy || !future.length}
            onClick={() => {
              setPast((p) => [...p, scene].slice(-40));
              setScene(future[0]);
              setFuture((f) => f.slice(1));
            }}
          >
            Refazer
          </button>
          <button
            type="button"
            aria-pressed={preview}
            onClick={() => setPreview((v) => !v)}
          >
            {preview ? "Voltar à edição" : "Prévia"}
          </button>
          <button
            type="button"
            aria-pressed={simulateTraffic}
            onClick={() => setSimulateTraffic((v) => !v)}
          >
            {simulateTraffic ? "Simulação 3D ativa" : "Simular ocupação"}
          </button>
          {!preview && (
            <button
              type="button"
              aria-pressed={shapeThemeOpen}
              onClick={() => setShapeThemeOpen((v) => !v)}
            >
              Formato e Gráfico
            </button>
          )}
        </div>
        <div>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (
                !dirty ||
                window.confirm(
                  "Descartar as alterações locais e recarregar o rascunho salvo?",
                )
              )
                void load();
            }}
          >
            Recarregar
          </button>
          <button
            type="button"
            disabled={busy || !dirty}
            onClick={() => void save(false)}
          >
            Salvar rascunho
          </button>
          <button
            type="button"
            className="gestao-primary"
            disabled={busy || issues.length > 0}
            onClick={() => {
              if (
                window.confirm(
                  "Publicar este cenário para todos? Vagas removidas serão arquivadas; reservas e ocupações serão verificadas.",
                )
              )
                void save(true);
            }}
          >
            {busy ? "Salvando…" : "Publicar"}
          </button>
        </div>
      </div>
      {error && (
        <p className="parking-scene-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="parking-scene-success" role="status">
          {message}
        </p>
      )}
      {issues.length > 0 && (
        <details className="parking-scene-issues" open>
          <summary>
            {issues.length} ajustes necessários antes de publicar
          </summary>
          <ul>
            {issues.map((issue, i) => (
              <li key={i}>{issue}</li>
            ))}
          </ul>
          <div className="parking-scene-actions">
            <button
              type="button"
              onClick={() => change(fitSceneToObjects(scene, 14))}
            >
              Expandir terreno automaticamente para caber tudo
            </button>
            {(scene.shape || "rectangle") !== "rectangle" && (
              <button
                type="button"
                onClick={() => {
                  const shape = scene.shape || "rectangle";
                  change({
                    ...scene,
                    objects: scene.objects.filter(
                      (o) =>
                        o.kind === "space" ||
                        isPointInsideShape(
                          o.x,
                          o.y,
                          scene.width,
                          scene.depth,
                          shape,
                        ),
                    ),
                  });
                  setMessage(
                    `Elementos decorativos fora do formato ${SCENE_SHAPE_LABELS[shape]} removidos.`,
                  );
                }}
              >
                Limpar decorações fora do formato
              </button>
            )}
          </div>
        </details>
      )}
      {!preview && shapeThemeOpen && (
        <section
          className="parking-scene-shape-theme-bar"
          aria-label="Formato do estacionamento e estilo gráfico"
        >
          <div className="parking-scene-shape-group">
            <strong>Formato do estacionamento</strong>
            <div className="parking-scene-chip-row" role="group" aria-label="Escolher formato do terreno">
              {SCENE_SHAPES.map((sh) => (
                <button
                  key={sh}
                  type="button"
                  aria-pressed={(scene.shape || "rectangle") === sh}
                  onClick={() => applyLotShape(sh)}
                >
                  {SCENE_SHAPE_LABELS[sh]}
                </button>
              ))}
            </div>
          </div>
          <div className="parking-scene-shape-group">
            <strong>Estilo gráfico (2D e 3D)</strong>
            <div className="parking-scene-chip-row" role="group" aria-label="Escolher estilo gráfico">
              {GRAPHIC_THEMES.map((gr) => (
                <button
                  key={gr}
                  type="button"
                  aria-pressed={(scene.graphic || "asphalt") === gr}
                  onClick={() => applyGraphicTheme(gr)}
                >
                  <span
                    className="parking-scene-theme-swatch"
                    style={{ background: GRAPHIC_THEME_PRESETS[gr].ground }}
                    aria-hidden="true"
                  />
                  {GRAPHIC_THEME_PRESETS[gr].label}
                </button>
              ))}
            </div>
          </div>
        </section>
      )}
      {!preview && (
        <fieldset disabled={busy} className="parking-scene-tools">
          <div
            className="parking-scene-tool-modes"
            role="group"
            aria-label="Ferramentas de clique no mapa"
          >
            <button
              type="button"
              aria-pressed={tool === "cursor" && move}
              onClick={() => {
                setTool("cursor");
                setMove(true);
              }}
            >
              Mover / Editar
            </button>
            <button
              type="button"
              aria-pressed={tool === "place" && kind === "space"}
              onClick={() => {
                setKind("space");
                setTool(tool === "place" && kind === "space" ? "cursor" : "place");
              }}
            >
              + Vaga no clique
            </button>
            <button
              type="button"
              aria-pressed={tool === "place" && kind === "tree"}
              onClick={() => {
                setKind("tree");
                setTool(tool === "place" && kind === "tree" ? "cursor" : "place");
              }}
            >
              🌳 + Árvore no clique
            </button>
            <button
              type="button"
              aria-pressed={tool === "erase"}
              onClick={() => setTool(tool === "erase" ? "cursor" : "erase")}
            >
              🗑 Excluir no clique
            </button>
          </div>
          <label>
            Elemento
            <select
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as SceneKind);
              }}
            >
              {SCENE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {SCENE_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={() => add()}>
            + Adicionar
          </button>
          {kind === "space" && (
            <>
              <button type="button" onClick={() => add(6)}>
                + Fileira de 6 vagas
              </button>
              <button
                type="button"
                aria-pressed={matrixOpen}
                onClick={() => setMatrixOpen((v) => !v)}
              >
                + Gerador de blocos / cinema
              </button>
            </>
          )}
          {kind === "tree" && (
            <>
              <button type="button" onClick={plantPerimeterTrees}>
                🌳 + Arborizar bordas
              </button>
              {totalTrees > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const remaining = scene.objects.filter(
                      (o) => o.kind !== "tree" || o.locked,
                    );
                    if (remaining.length === scene.objects.length) return;
                    change({ ...scene, objects: remaining });
                    setSelected([]);
                    setMessage("Árvores não fixadas removidas. Use Desfazer se quiser restaurar.");
                  }}
                >
                  Limpar árvores ({totalTrees})
                </button>
              )}
            </>
          )}
          <button
            type="button"
            aria-pressed={tool === "cursor" && !move}
            onClick={() => {
              setTool("cursor");
              setMove((v) => !v);
            }}
          >
            {move ? "Modo arrastar ativo" : "Selecionar objetos"}
          </button>
          <label className="parking-scene-check">
            <input
              type="checkbox"
              checked={snap}
              onChange={(e) => setSnap(e.target.checked)}
            />
            Encaixar na grade
          </label>
        </fieldset>
      )}
      {!preview && matrixOpen && (
        <section
          className="parking-scene-matrix-generator"
          aria-label="Gerador de fileiras e blocos de vagas"
        >
          <header>
            <strong>Gerador de fileiras e assentos/vagas em lote</strong>
            <button type="button" onClick={() => setMatrixOpen(false)}>
              Fechar
            </button>
          </header>
          <div className="parking-scene-matrix-grid">
            <label>
              Prefixo da fileira
              <input
                value={matrixPrefix}
                maxLength={6}
                placeholder="Ex.: A, B, VIP"
                onChange={(e) => setMatrixPrefix(e.target.value.toUpperCase())}
              />
            </label>
            <label>
              Nº inicial
              <input
                type="number"
                min={1}
                max={999}
                value={matrixStart}
                onChange={(e) => setMatrixStart(Number(e.target.value) || 1)}
              />
            </label>
            <label>
              Fileiras (linhas)
              <input
                type="number"
                min={1}
                max={15}
                value={matrixRows}
                onChange={(e) => setMatrixRows(Number(e.target.value) || 1)}
              />
            </label>
            <label>
              Vagas por fileira
              <input
                type="number"
                min={1}
                max={25}
                value={matrixCols}
                onChange={(e) => setMatrixCols(Number(e.target.value) || 1)}
              />
            </label>
            <label>
              Tipo das vagas
              <select
                value={matrixType}
                onChange={(e) =>
                  setMatrixType(
                    e.target.value as "COMUM" | "RESERVADA" | "IDOSO" | "PCD",
                  )
                }
              >
                <option value="COMUM">Comum</option>
                <option value="PCD">PCD (Acessível)</option>
                <option value="IDOSO">Idoso (60+)</option>
                <option value="RESERVADA">Especial / VIP</option>
              </select>
            </label>
            <label>
              Ângulo de estacionamento
              <select
                value={matrixAngle}
                onChange={(e) =>
                  setMatrixAngle(Number(e.target.value) as 0 | 45 | 60 | 90)
                }
              >
                <option value={0}>90° Reto (Cinema)</option>
                <option value={45}>45° Espinha de peixe</option>
                <option value={60}>60° Diagonal</option>
                <option value={90}>Paralelo / Lateral</option>
              </select>
            </label>
          </div>
          <div className="parking-scene-matrix-footer">
            <label className="parking-scene-check">
              <input
                type="checkbox"
                checked={matrixAisle}
                onChange={(e) => setMatrixAisle(e.target.checked)}
              />
              Criar corredor asfaltado automático entre as fileiras
            </label>
            <button
              type="button"
              className="gestao-primary"
              onClick={createMatrix}
            >
              Gerar {matrixRows * matrixCols} vagas agora
            </button>
          </div>
        </section>
      )}
      <div className={`parking-scene-workbench${preview ? " is-preview" : ""}`}>
        <ParkingSceneView
          scene={scene}
          spaces={spaces}
          selected={selected}
          editing={!preview}
          move={move}
          snap={snap}
          tool={preview ? "cursor" : tool}
          placeKind={kind}
          disabled={busy}
          simulatedStates={simulatedStates}
          onSelect={pick}
          onPlace={(x, y) => placeAt(x, y, kind)}
          onErase={eraseById}
          onMove={(id, x, y) => {
            const source = scene.objects.find((o) => o.id === id);
            if (!source) return;
            const group = selected.includes(id) ? selected : [id];
            change({
              ...scene,
              objects: scene.objects.map((o) =>
                group.includes(o.id) && !o.locked
                  ? {
                      ...o,
                      x: Math.max(0, o.x + x - source.x),
                      y: Math.max(0, o.y + y - source.y),
                    }
                  : o,
              ),
            });
            setSelected(group);
          }}
          onTransform={(id, patch) => {
            const group = selected.includes(id) ? selected : [id];
            change({
              ...scene,
              objects: scene.objects.map((o) =>
                group.includes(o.id) && !o.locked ? { ...o, ...patch } : o,
              ),
            });
          }}
        />
        {!preview && (
          <aside className="parking-scene-properties">
            <fieldset disabled={busy}>
              <legend>
                {object
                  ? selected.length > 1
                    ? `${selected.length} elementos selecionados`
                    : `${object.name} (${SCENE_LABELS[object.kind]})`
                  : "Propriedades do elemento"}
              </legend>
              {object ? (
                <>
                  <label>
                    Nome / código
                    <input
                      maxLength={object.kind === "space" ? 12 : 60}
                      value={object.name}
                      disabled={selected.length > 1 || object.locked}
                      onChange={(e) =>
                        patchObject({
                          name:
                            object.kind === "space"
                              ? e.target.value.toUpperCase()
                              : e.target.value,
                        })
                      }
                    />
                  </label>
                  {selectedSpaces.length > 0 && (
                    <>
                      <div className="parking-scene-click-chips">
                        <span>Tipo rápido:</span>
                        <div className="parking-scene-chip-row" role="group" aria-label="Tipo rápido da vaga">
                          {(
                            [
                              ["COMUM", "Comum"],
                              ["PCD", "♿ PCD"],
                              ["IDOSO", "60+ Idoso"],
                              ["RESERVADA", "★ VIP"],
                            ] as const
                          ).map(([val, lbl]) => (
                            <button
                              key={val}
                              type="button"
                              disabled={object.locked}
                              aria-pressed={(object.spaceType || "COMUM") === val}
                              onClick={() => patchObject({ spaceType: val })}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>
                      {scene.sectors.length > 1 && (
                        <div className="parking-scene-click-chips">
                          <span>Setor rápido:</span>
                          <div className="parking-scene-chip-row" role="group" aria-label="Setor rápido da vaga">
                            {scene.sectors.map((s) => (
                              <button
                                key={s.id}
                                type="button"
                                disabled={object.locked}
                                aria-pressed={
                                  (object.sectorId || scene.sectors[0]?.id) === s.id
                                }
                                onClick={() => patchObject({ sectorId: s.id })}
                              >
                                <span
                                  className="parking-scene-theme-swatch"
                                  style={{ background: s.color }}
                                  aria-hidden="true"
                                />
                                {s.name}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      <label>
                        Setor
                        <select
                          value={object.sectorId || scene.sectors[0]?.id || ""}
                          disabled={object.locked}
                          onChange={(e) =>
                            patchObject({ sectorId: e.target.value })
                          }
                        >
                          {scene.sectors.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Tipo
                        <select
                          value={object.spaceType || "COMUM"}
                          disabled={object.locked}
                          onChange={(e) =>
                            patchObject({ spaceType: e.target.value })
                          }
                        >
                          {["COMUM", "RESERVADA", "IDOSO", "PCD"].map((t) => (
                            <option key={t}>{t}</option>
                          ))}
                        </select>
                      </label>
                    </>
                  )}
                  {object.kind === "tree" && (
                    <>
                      <div className="parking-scene-click-chips">
                        <span>Porte da árvore:</span>
                        <div className="parking-scene-chip-row" role="group" aria-label="Porte da árvore">
                          {(
                            [
                              ["Pequena", 2.2, 3.8],
                              ["Média", 3, 5],
                              ["Grande", 4.4, 6.8],
                            ] as const
                          ).map(([lbl, sz, ht]) => (
                            <button
                              key={lbl}
                              type="button"
                              disabled={object.locked}
                              aria-pressed={Math.abs(object.width - sz) < 0.35}
                              onClick={() =>
                                patchObject({ width: sz, depth: sz, height: ht })
                              }
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="parking-scene-click-chips">
                        <span>Folhagem:</span>
                        <div className="parking-scene-chip-row" role="group" aria-label="Cor da folhagem">
                          {(
                            [
                              ["#54864b", "Natural"],
                              ["#2e7d32", "Intensa"],
                              ["#689f38", "Oliva"],
                              ["#c27838", "Ipê / Outono"],
                            ] as const
                          ).map(([hex, lbl]) => (
                            <button
                              key={hex}
                              type="button"
                              disabled={object.locked}
                              aria-pressed={
                                object.color.toLowerCase() === hex.toLowerCase()
                              }
                              onClick={() => patchObject({ color: hex })}
                            >
                              <span
                                className="parking-scene-theme-swatch"
                                style={{ background: hex }}
                                aria-hidden="true"
                              />
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                  <div className="parking-scene-nudge-pad" role="group" aria-label="Mover com cliques">
                    <span>Mover no clique:</span>
                    <div>
                      <button
                        type="button"
                        disabled={object.locked}
                        title="Mover para a esquerda"
                        onClick={() => nudgeSelected(-1, 0)}
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        disabled={object.locked}
                        title="Mover para cima"
                        onClick={() => nudgeSelected(0, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={object.locked}
                        title="Mover para baixo"
                        onClick={() => nudgeSelected(0, 1)}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        disabled={object.locked}
                        title="Mover para a direita"
                        onClick={() => nudgeSelected(1, 0)}
                      >
                        →
                      </button>
                    </div>
                  </div>
                  <div className="parking-scene-fields">
                    {(
                      [
                        ["x", "Posição X"],
                        ["y", "Posição Y"],
                        ["width", "Largura"],
                        ["depth", "Comprimento"],
                        ["height", "Altura"],
                        ["rotation", "Rotação"],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key}>
                        {label}
                        <input
                          type="number"
                          step={key === "rotation" ? 5 : 0.1}
                          min={
                            key === "rotation" || key === "x" || key === "y"
                              ? 0
                              : 0.01
                          }
                          max={
                            key === "rotation"
                              ? 360
                              : key === "height"
                                ? 30
                                : 1400
                          }
                          value={Math.round(object[key] * 100) / 100}
                          disabled={object.locked}
                          onChange={(e) => {
                            if (e.target.value !== "")
                              patchObject({ [key]: Number(e.target.value) });
                          }}
                        />
                      </label>
                    ))}
                  </div>
                  <div className="parking-scene-quick-angles">
                    <span>Ângulo rápido:</span>
                    {([0, 45, 90, 180, 270] as const).map((ang) => (
                      <button
                        key={ang}
                        type="button"
                        disabled={object.locked}
                        aria-pressed={Math.round(object.rotation) === ang}
                        onClick={() => patchObject({ rotation: ang })}
                      >
                        {ang}°
                      </button>
                    ))}
                  </div>
                  <label>
                    Cor
                    <input
                      type="color"
                      value={object.color}
                      disabled={object.locked}
                      onChange={(e) => patchObject({ color: e.target.value })}
                    />
                  </label>
                  <label className="parking-scene-check">
                    <input
                      type="checkbox"
                      checked={object.locked}
                      onChange={(e) =>
                        patchObject({ locked: e.target.checked })
                      }
                    />
                    Fixar objeto
                  </label>
                  <div className="parking-scene-actions">
                    <button type="button" onClick={duplicate}>
                      Duplicar
                    </button>
                    <button
                      type="button"
                      disabled={selectedObjects.some((o) => o.locked)}
                      onClick={() => {
                        if (
                          selected.length <= 3 ||
                          window.confirm(
                            `Remover ${selected.length} elemento(s) do rascunho?`,
                          )
                        ) {
                          change({
                            ...scene,
                            objects: scene.objects.filter(
                              (o) => !selected.includes(o.id),
                            ),
                          });
                          setSelected([]);
                        }
                      }}
                    >
                      Excluir
                    </button>
                    {selected.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() => patchObject({ y: object.y })}
                        >
                          Alinhar horizontal
                        </button>
                        <button
                          type="button"
                          onClick={() => patchObject({ x: object.x })}
                        >
                          Alinhar vertical
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            let x = Math.min(
                              ...selectedObjects.map((o) => o.x),
                            );
                            change({
                              ...scene,
                              objects: scene.objects.map((o) => {
                                if (!selected.includes(o.id) || o.locked)
                                  return o;
                                const result = { ...o, x };
                                x += o.width + 0.6;
                                return result;
                              }),
                            });
                          }}
                        >
                          Distribuir X
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            let y = Math.min(
                              ...selectedObjects.map((o) => o.y),
                            );
                            change({
                              ...scene,
                              objects: scene.objects.map((o) => {
                                if (!selected.includes(o.id) || o.locked)
                                  return o;
                                const result = { ...o, y };
                                y += o.depth + 0.8;
                                return result;
                              }),
                            });
                          }}
                        >
                          Distribuir Y
                        </button>
                      </>
                    )}
                  </div>
                  {selectedSpaces.length > 1 && (
                    <div className="parking-scene-renumber">
                      <strong>Renumerar {selectedSpaces.length} vagas em sequência</strong>
                      <div className="parking-scene-fields">
                        <label>
                          Prefixo
                          <input
                            value={renumberPrefix}
                            maxLength={6}
                            onChange={(e) =>
                              setRenumberPrefix(e.target.value.toUpperCase())
                            }
                          />
                        </label>
                        <label>
                          Início
                          <input
                            type="number"
                            min={1}
                            max={999}
                            value={renumberStart}
                            onChange={(e) =>
                              setRenumberStart(Number(e.target.value) || 1)
                            }
                          />
                        </label>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          change(
                            autoRenumberSpaces(
                              scene,
                              selectedSpaces.map((s) => s.id),
                              renumberPrefix,
                              renumberStart,
                            ),
                          )
                        }
                      >
                        Aplicar numeração ({renumberPrefix}
                        {String(renumberStart).padStart(2, "0")}…)
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="parking-scene-empty-selection">
                  <p>
                    Clique em uma vaga ou árvore para editá-la, arraste para
                    mover ou ative <strong>+ Vaga no clique</strong> /{" "}
                    <strong>🌳 + Árvore no clique</strong> acima.
                  </p>
                  <div className="parking-scene-actions">
                    <button
                      type="button"
                      onClick={() =>
                        setSelected(
                          scene.objects
                            .filter((o) => o.kind === "space")
                            .map((o) => o.id),
                        )
                      }
                    >
                      Selecionar todas as vagas ({totalSpaces})
                    </button>
                    {totalTrees > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSelected(
                            scene.objects
                              .filter((o) => o.kind === "tree")
                              .map((o) => o.id),
                          )
                        }
                      >
                        Selecionar árvores ({totalTrees})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => change(fitSceneToObjects(scene, 8))}
                    >
                      Ajustar terreno aos objetos
                    </button>
                  </div>
                </div>
              )}
            </fieldset>
            <details>
              <summary>Terreno e apresentação</summary>
              <fieldset disabled={busy}>
                <label>
                  Nome
                  <input
                    value={scene.name}
                    maxLength={80}
                    onChange={(e) => change({ ...scene, name: e.target.value })}
                  />
                </label>
                <label>
                  Formato do estacionamento
                  <select
                    value={scene.shape || "rectangle"}
                    onChange={(e) =>
                      applyLotShape(e.target.value as ParkingShape)
                    }
                  >
                    {SCENE_SHAPES.map((sh) => (
                      <option key={sh} value={sh}>
                        {SCENE_SHAPE_LABELS[sh]}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Estilo gráfico
                  <select
                    value={scene.graphic || "asphalt"}
                    onChange={(e) =>
                      applyGraphicTheme(e.target.value as GraphicTheme)
                    }
                  >
                    {GRAPHIC_THEMES.map((gr) => (
                      <option key={gr} value={gr}>
                        {GRAPHIC_THEME_PRESETS[gr].label}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="parking-scene-fields">
                  {(
                    [
                      ["width", "Largura"],
                      ["depth", "Comprimento"],
                      ["light", "Luz"],
                      ["angle", "Câmera inicial"],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key}>
                      {label}
                      <input
                        type="number"
                        step={key === "light" ? 0.1 : 1}
                        value={scene[key]}
                        onChange={(e) => {
                          if (e.target.value !== "")
                            change({ ...scene, [key]: Number(e.target.value) });
                        }}
                      />
                    </label>
                  ))}
                </div>
                <label>
                  Cor do piso
                  <input
                    type="color"
                    value={scene.ground}
                    onChange={(e) =>
                      change({ ...scene, ground: e.target.value })
                    }
                  />
                </label>
                <button
                  type="button"
                  onClick={() => change(fitSceneToObjects(scene, 8))}
                >
                  Recalcular medidas do terreno
                </button>
              </fieldset>
            </details>
            <details>
              <summary>Setores ({scene.sectors.length})</summary>
              <fieldset disabled={busy}>
                {scene.sectors.map((s) => {
                  const sectorBays = scene.objects.filter(
                    (o) => o.kind === "space" && o.sectorId === s.id,
                  );
                  return (
                    <div key={s.id} className="parking-scene-sector">
                      <label>
                        Nome do setor
                        <input
                          value={s.name}
                          maxLength={40}
                          onChange={(e) =>
                            change({
                              ...scene,
                              sectors: scene.sectors.map((t) =>
                                t.id === s.id
                                  ? { ...t, name: e.target.value }
                                  : t,
                              ),
                            })
                          }
                        />
                      </label>
                      <label>
                        Cor
                        <input
                          type="color"
                          value={s.color}
                          onChange={(e) =>
                            change({
                              ...scene,
                              sectors: scene.sectors.map((t) =>
                                t.id === s.id
                                  ? { ...t, color: e.target.value }
                                  : t,
                              ),
                            })
                          }
                        />
                      </label>
                      <div className="parking-scene-actions">
                        <button
                          type="button"
                          onClick={() =>
                            setSelected(sectorBays.map((o) => o.id))
                          }
                        >
                          Selecionar {sectorBays.length} vaga(s)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              scene.objects.some((o) => o.sectorId === s.id)
                            ) {
                              setError(
                                "Transfira ou remova as vagas deste setor antes de excluí-lo.",
                              );
                              return;
                            }
                            change({
                              ...scene,
                              sectors: scene.sectors.filter(
                                (t) => t.id !== s.id,
                              ),
                            });
                          }}
                        >
                          Excluir setor
                        </button>
                      </div>
                    </div>
                  );
                })}
                <button
                  type="button"
                  onClick={() =>
                    change({
                      ...scene,
                      sectors: [
                        ...scene.sectors,
                        {
                          id: crypto.randomUUID(),
                          name: `Setor ${scene.sectors.length + 1}`,
                          color: "#5b2fc4",
                        },
                      ],
                    })
                  }
                >
                  + Setor
                </button>
              </fieldset>
            </details>
            <details>
              <summary>
                Localizar / selecionar elementos ({scene.objects.length})
              </summary>
              <div className="parking-scene-fields">
                <label>
                  Buscar
                  <input
                    value={query}
                    placeholder="Código ou nome"
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
                <label>
                  Categoria
                  <select
                    value={kindFilter}
                    onChange={(e) => setKindFilter(e.target.value)}
                  >
                    <option value="">Todas</option>
                    {SCENE_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {SCENE_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="parking-scene-object-picker">
                {scene.objects
                  .filter(
                    (o) =>
                      (!kindFilter || o.kind === kindFilter) &&
                      o.name.toLowerCase().includes(query.toLowerCase()),
                  )
                  .map((o) => (
                    <label className="parking-scene-check" key={o.id}>
                      <input
                        type="checkbox"
                        checked={selected.includes(o.id)}
                        onChange={() => pick(o.id, true)}
                      />
                      {o.name} · {SCENE_LABELS[o.kind]}
                    </label>
                  ))}
              </div>
            </details>
            <details>
              <summary>Versões publicadas</summary>
              <label>
                Restaurar como rascunho
                <select
                  value=""
                  disabled={busy}
                  onChange={(e) => void restore(e.target.value)}
                >
                  <option value="">Escolha uma versão</option>
                  {data.history.map((h) => (
                    <option key={h.id} value={h.id}>
                      Versão {h.revisao} · {h.criado_em}
                    </option>
                  ))}
                </select>
              </label>
              <p>
                Restaurar o desenho não desfaz entradas, saídas ou reservas.
              </p>
            </details>
          </aside>
        )}
      </div>
    </section>
  );
}
