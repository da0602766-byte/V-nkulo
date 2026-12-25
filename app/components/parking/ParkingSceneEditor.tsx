"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  SCENE_LABELS,
  generateSpaceMatrix,
  newSceneObject,
  normalizeAngle,
  parseParkingScene,
  sceneIssueDetails, parkingGroupOffset, type ParkingShopStatus,
  type ParkingScene,
  type SceneIssueDetail,
  type SceneObject,
} from "../../lib/parking-scene";
import {
  createSceneObjectFromCatalog,
  type CatalogModelItem,
  type ParkingStoreConfig,
} from "../../lib/parking-catalog";
import type { Space } from "./types";
import ParkingSceneView, {
  type EditorToolMode,
  type ParkingSceneViewHandle,
} from "./ParkingSceneView";
import type { PlacementGhost } from "./parking-three";
import ParkingStoreDrawer from "./ParkingStoreDrawer";
import ParkingInspectorPanel, {
  type DockSection,
  type SpaceGeneratorDraft,
} from "./ParkingInspectorPanel";

type Envelope = {
  draft: ParkingScene;
  published: ParkingScene | null;
  revision: number;
  fingerprint: string;
  history: { id: number; revisao: number; criado_em: string }[];
};

type PendingPlacement =
  | { kind: "catalog"; item: CatalogModelItem }
  | {
      kind: "space";
      sectorId: string;
      spaceType: "COMUM" | "RESERVADA" | "IDOSO" | "PCD";
      width: number;
      depth: number;
      rotation: number;
    };

type ContextMenuState = {
  objectId: string;
  x: number;
  y: number;
};

type ConfirmDialogState = {
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
};

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

function DockIcon({ name }: { name: DockSection }) {
  switch (name) {
    case "selecionar":
      return (
        <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M4 3l11 6.5-5 1.4-2.1 5.1L4 3z" strokeLinejoin="round" />
        </svg>
      );
    case "vagas":
      return (
        <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <rect x="3" y="4" width="14" height="12" rx="2" />
          <path d="M8 13V7h2.6a2 2 0 0 1 0 4H8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "terreno":
      return (
        <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M3 14l7-4 7 4-7 4-7-4z" strokeLinejoin="round" />
          <path d="M3 9.5l7-4 7 4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "construcoes":
      return (
        <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M4 17V9l6-4.5L16 9v8H4z" strokeLinejoin="round" />
          <path d="M10 2v4M8.5 3.5h3" strokeLinecap="round" />
        </svg>
      );
    case "objetos":
      return (
        <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <circle cx="10" cy="8" r="4.5" />
          <path d="M10 12.5V17M7.5 17h5" strokeLinecap="round" />
        </svg>
      );
    case "loja":
      return (
        <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M3.5 7.5L5 4h10l1.5 3.5M4 7.5h12v8.5H4V7.5z" strokeLinejoin="round" />
          <path d="M8 11.5h4" strokeLinecap="round" />
        </svg>
      );
  }
}

export default function ParkingSceneEditor({
  spaces,
  onPublished,
  onDirtyChange,
  onBack, fromParkingCheckout = false,
}: {
  spaces: Space[];
  onPublished: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  fromParkingCheckout?: boolean;
  onBack?: () => void;
}) {
  const [data, setData] = useState<Envelope | null>(null);
  const [scene, setScene] = useState<ParkingScene | null>(null);
  const [saved, setSaved] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [highlightedIds, setHighlightedIds] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [salesBusy, setSalesBusy] = useState(false);

  // Studio UI states
  const [preview, setPreview] = useState(false);
  const [viewMode, setViewMode] = useState<"3d" | "2d">("3d");
  const [cameraMode, setCameraMode] = useState<"orbit" | "pan">("orbit");
  const [snap, setSnap] = useState(true);
  const [dockSection, setDockSection] = useState<DockSection>("selecionar");
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [storeOpen, setStoreOpen] = useState(fromParkingCheckout);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pendingPlacement, setPendingPlacement] =
    useState<PendingPlacement | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [renameTarget, setRenameTarget] = useState<{
    id: string;
    value: string;
    isSpace: boolean;
  } | null>(null);
  const [confirmDialog, setConfirmDialog] =
    useState<ConfirmDialogState | null>(null);

  // History & clipboard
  const [past, setPast] = useState<ParkingScene[]>([]);
  const [future, setFuture] = useState<ParkingScene[]>([]);
  const clipboardRef = useRef<SceneObject[]>([]);

  const studioRef = useRef<HTMLElement>(null);
  const stageRef = useRef<ParkingSceneViewHandle>(null);
  const saving = useRef(false);
  const mounted = useRef(true);

  const [shop, setShop] = useState<ParkingShopStatus | null>(null);
  const dirty = Boolean(scene && JSON.stringify(scene) !== saved);

  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/pilot/estacionamento/cenario?editor=1", {
        cache: "no-store",
      });
      const body = await r.json();
      if (!r.ok) {
        throw new Error(body.error || "Não foi possível abrir o editor.");
      }
      if (!mounted.current) return;
      setData(body);
      setScene(body.draft);
      setSaved(JSON.stringify(body.draft));
      setPast([]);
      setFuture([]);
      setSelected([]);
      setHighlightedIds([]);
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
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [dirty, onDirtyChange]);

  // Sync native browser fullscreen exit
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Close context menu on any outside click
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [contextMenu]);

  const issues = useMemo(
    () => (scene ? sceneIssueDetails(scene) : []),
    [scene],
  );

  const commitChange = useCallback(
    (next: ParkingScene, statusText = "") => {
      if (!scene || busy || saving.current) return;
      setPast(p => [...p.slice(-49), scene]);
      setFuture([]);
      setScene(next);
      setMessage(statusText);
      setError("");
    },
    [scene, busy],
  );

  const undo = useCallback(() => {
    if (busy || !scene || past.length === 0) return;
    const previous = past[past.length - 1];
    setFuture((f) => [scene, ...f].slice(0, 50));
    setPast((p) => p.slice(0, -1));
    setScene(previous);
    setMessage("Ação desfeita.");
    setError("");
  }, [busy, scene, past]);

  const redo = useCallback(() => {
    if (busy || !scene || future.length === 0) return;
    const next = future[0];
    setPast((p) => [...p, scene].slice(-50));
    setFuture((f) => f.slice(1));
    setScene(next);
    setMessage("Ação refeita.");
    setError("");
  }, [busy, scene, future]);

  const patchObjects = useCallback(
    (ids: string[], patch: Partial<SceneObject>) => {
      if (!scene || !ids.length) return;
      commitChange({
        ...scene,
        objects: scene.objects.map((o) =>
          ids.includes(o.id) && (!o.locked || "locked" in patch)
            ? { ...o, ...patch }
            : o,
        ),
      });
    },
    [scene, commitChange],
  );

  const cloneObjects = useCallback(
    (sourceList: SceneObject[], offset = 3.5) => {
      if (!scene || !sourceList.length) return;
      const usedNames = new Set(scene.objects.map((o) => o.name));
      let spaceCounter = 1;
      const clones: SceneObject[] = sourceList.map((o) => {
        let name = o.name;
        if (o.kind === "space") {
          const prefixMatch = o.name.match(/^([A-Z-]+)/);
          const prefix = prefixMatch ? prefixMatch[1].slice(0, 6) : "V";
          while (
            usedNames.has(
              `${prefix}${String(spaceCounter).padStart(2, "0")}`.slice(0, 12),
            )
          ) {
            spaceCounter++;
          }
          name = `${prefix}${String(spaceCounter++).padStart(2, "0")}`.slice(
            0,
            12,
          );
        } else {
          let n = 2;
          const base = o.name.replace(/\s+\d+$/, "").slice(0, 48);
          while (usedNames.has(name)) {
            name = `${base} ${n++}`;
          }
        }
        usedNames.add(name);
        const copy: SceneObject = {
          ...o,
          id: crypto.randomUUID(),
          name,
          x: Math.min(scene.width - o.width / 2 - 0.5, Math.round((o.x + offset) * 10) / 10),
          y: Math.min(scene.depth - o.depth / 2 - 0.5, Math.round((o.y + offset) * 10) / 10),
          locked: false,
        };
        delete copy.spaceId;
        return copy;
      });
      commitChange(
        { ...scene, objects: [...scene.objects, ...clones] },
        clones.length === 1
          ? `${clones[0].name} duplicado.`
          : `${clones.length} elementos colados.`,
      );
      setSelected(clones.map((c) => c.id));
      setInspectorOpen(true);
    },
    [scene, commitChange],
  );

  const deleteByIds = useCallback(
    (ids: string[]) => {
      if (!scene || !ids.length) return;
      const targets = scene.objects.filter((o) => ids.includes(o.id));
      const unlockedIds = targets.filter((o) => !o.locked).map((o) => o.id);
      if (!unlockedIds.length) {
        setError("Os elementos selecionados estão fixados. Destrave antes de excluir.");
        return;
      }
      commitChange(
        {
          ...scene,
          objects: scene.objects.filter((o) => !unlockedIds.includes(o.id)),
        },
        unlockedIds.length === 1
          ? "Elemento removido do rascunho."
          : `${unlockedIds.length} elementos removidos do rascunho.`,
      );
      setSelected((prev) => prev.filter((id) => !unlockedIds.includes(id)));
      setHighlightedIds((prev) =>
        prev.filter((id) => !unlockedIds.includes(id)),
      );
    },
    [scene, commitChange],
  );

  // Keyboard shortcuts: Ctrl+Z, Ctrl+Y, Ctrl+C, Ctrl+V, Delete, Escape (strictly preserving text inputs!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (preview || busy || !scene) return;
      if (isEditableElement(e.target) || !studioRef.current?.contains(e.target as Node) || renameTarget || confirmDialog) return;

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (key === "escape") {
        setPendingPlacement(null);
        setContextMenu(null);
        setRenameTarget(null);
        setConfirmDialog(null);
        return;
      }

      if (mod && key === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
        return;
      }

      if ((mod && key === "y") || (mod && e.shiftKey && key === "z")) {
        e.preventDefault();
        redo();
        return;
      }

      if (mod && key === "c" && selected.length > 0) {
        e.preventDefault();
        clipboardRef.current = scene.objects
          .filter((o) => selected.includes(o.id))
          .map((o) => ({ ...o }));
        setMessage(
          clipboardRef.current.length === 1
            ? `${clipboardRef.current[0].name} copiado (Ctrl+V para colar).`
            : `${clipboardRef.current.length} elementos copiados (Ctrl+V para colar).`,
        );
        return;
      }

      if (mod && key === "v" && clipboardRef.current.length > 0) {
        e.preventDefault();
        cloneObjects(clipboardRef.current, 3.5);
        return;
      }

      if ((e.key === "Delete" || e.key === "Backspace") && selected.length > 0) {
        e.preventDefault();
        deleteByIds(selected);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [preview, busy, scene, selected, undo, redo, cloneObjects, deleteByIds, renameTarget, confirmDialog]);

  const save = useCallback(
    async (publish: boolean) => {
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
        setData((d) => (d ? { ...d, revision: body.revision } : d));
        setSaved(JSON.stringify(scene));
        setMessage(
          publish
            ? "Cenário publicado! O mapa dos membros foi atualizado."
            : "Rascunho salvo com sucesso.",
        );
        const refreshed = await fetch(
          "/api/pilot/estacionamento/cenario?editor=1",
          { cache: "no-store" },
        );
        if (!refreshed.ok) {
          throw new Error(
            "Salvo, mas não foi possível atualizar a revisão. Recarregue antes de continuar.",
          );
        }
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
    },
    [scene, data, onPublished],
  );

  const toggleFullscreen = async () => {
    const el = studioRef.current;
    if (!el) return;
    if (isFullscreen) {
      setIsFullscreen(false);
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      }
    } else {
      setIsFullscreen(true);
      if (el.requestFullscreen) {
        await el.requestFullscreen().catch(() => {
          /* CSS fixed fullscreen fallback remains active */
        });
      }
    }
  };

  const requestShop = useCallback(async (payload?: Record<string, unknown>) => {
    const response = await fetch("/api/pilot/estacionamento/loja", payload ? {
      method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify(payload),
    } : {cache:"no-store"});
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "Não foi possível consultar a loja.");
    return body;
  }, []);
  useEffect(() => {
    let active = true;
    requestShop(fromParkingCheckout ? {action:"refresh"} : undefined).then(body => {
      if (active) setShop(body);
    }).catch(e => {if (active) setError(e.message);});
    return () => {active = false;};
  }, [requestShop, fromParkingCheckout, storeOpen]);
  const handleToggleSales = async (paid: boolean) => {
    setSalesBusy(true);
    try { setShop(await requestShop({action:"pricing", paid})); }
    catch (e) { setError((e as Error).message); }
    finally { setSalesBusy(false); }
  };
  const selectModel = async (item: CatalogModelItem) => {
    if (!shop) { setError("Abra a loja para consultar a disponibilidade do modelo."); return; }
    if (salesBusy) return;
    if (shop.mode === "free" || shop.owned.includes(item.key)) {
      setPendingPlacement({kind:"catalog", item});
      setMessage(`Clique no terreno para inserir ${item.name}.`);
      if (window.innerWidth < 900) setStoreOpen(false);
      return;
    }
    if (!storeOpen) {setStoreOpen(true); return;}
    if (dirty) {setError("Salve o rascunho antes de abrir o pagamento."); return;}
    setSalesBusy(true);
    try {
      const body = await requestShop({action:"buy",itemId:item.key});
      if (body.owned) setShop(await requestShop());
      else {
        const url = new URL(body.checkoutUrl);
        if (url.protocol !== "https:" || url.username || url.password || !["www.mercadopago.com.br","www.mercadopago.com"].includes(url.hostname)) throw new Error("Endereço de pagamento inválido.");
        window.location.assign(url.href);
      }
    } catch (e) {setError((e as Error).message);}
    finally {setSalesBusy(false);}
  };
  const handleRestoreHistory = async (historyId: string) => {
    if (!historyId || !scene) return;
    setBusy(true);
    try {
      const r = await fetch(
        `/api/pilot/estacionamento/cenario?editor=1&history=${historyId}`,
        { cache: "no-store" },
      );
      const body = await r.json();
      if (!r.ok) throw new Error(body.error);
      commitChange(
        body.draft,
        "Versão carregada como rascunho. Revise e publique quando desejar.",
      );
      setSelected([]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const placementGhost: PlacementGhost | null = useMemo(() => {
    if (!pendingPlacement) return null;
    if (pendingPlacement.kind === "catalog") {
      const item = pendingPlacement.item;
      return {
        kind: item.kind,
        name: item.name,
        width: item.width,
        depth: item.depth,
        height: item.height,
        color: item.color,
        rotation: 0,
        modelKey: item.key,
      };
    }
    return {
      kind: "space",
      name: "Nova vaga",
      width: pendingPlacement.width,
      depth: pendingPlacement.depth,
      height: 0.2,
      color: "#8b5cf6",
      rotation: pendingPlacement.rotation,
    };
  }, [pendingPlacement]);

  const handlePlaceAt = (x: number, y: number) => {
    if (!scene || !pendingPlacement || busy) return;
    if (pendingPlacement.kind === "space") {
      if (!scene.sectors.length) {
        setError("Adicione um setor antes de criar vagas.");
        return;
      }
      const used = new Set(
        scene.objects.filter((o) => o.kind === "space").map((o) => o.name),
      );
      let idx = 1;
      while (used.has(`A${String(idx).padStart(2, "0")}`)) idx++;
      const code = `A${String(idx).padStart(2, "0")}`;
      const created: SceneObject = {
        ...newSceneObject("space", crypto.randomUUID(), x, y),
        name: code,
        width: pendingPlacement.width,
        depth: pendingPlacement.depth,
        rotation: pendingPlacement.rotation,
        sectorId: pendingPlacement.sectorId || scene.sectors[0].id,
        spaceType: pendingPlacement.spaceType,
      };
      commitChange(
        { ...scene, objects: [...scene.objects, created] },
        `Vaga ${code} inserida.`,
      );
      setSelected([created.id]);
      return;
    }

    const item = pendingPlacement.item;
    const safeX = Math.max(
      item.width / 2 + 0.2,
      Math.min(scene.width - item.width / 2 - 0.2, x),
    );
    const safeY = Math.max(
      item.depth / 2 + 0.2,
      Math.min(scene.depth - item.depth / 2 - 0.2, y),
    );
    const created = createSceneObjectFromCatalog(
      item,
      Math.round(safeX * 10) / 10,
      Math.round(safeY * 10) / 10,
      scene.objects.map((o) => o.name),
    );
    commitChange(
      { ...scene, objects: [...scene.objects, created] },
      `${created.name} inserido no cenário.`,
    );
    setSelected([created.id]);
    setPendingPlacement(null);
    setDockSection("selecionar");
    setInspectorOpen(true);
  };

  const handleGenerateSpaces = (cfg: SpaceGeneratorDraft) => {
    if (!scene) return;
    if (!scene.sectors.length) {
      setError("Adicione um setor antes de criar fileiras.");
      return;
    }
    const targetSector =
      cfg.sectorId && scene.sectors.some((s) => s.id === cfg.sectorId)
        ? cfg.sectorId
        : scene.sectors[0].id;
    const existingBays = scene.objects.filter((o) => o.kind === "space");
    const maxY = existingBays.length
      ? Math.max(...existingBays.map((o) => o.y)) + 10
      : 9;
    const startY = Math.max(8, Math.min(scene.depth - 8, maxY));
    const rad = (cfg.angle * Math.PI) / 180;
    const absCos = Math.abs(Math.cos(rad));
    const absSin = Math.abs(Math.sin(rad));
    const pitchX = Math.min(
      absCos > 0.05 ? cfg.spaceWidth / absCos : Infinity,
      absSin > 0.05 ? cfg.spaceDepth / absSin : Infinity,
    ) + cfg.gapX;
    const boundY = (absSin * cfg.spaceWidth) / 2 + (absCos * cfg.spaceDepth) / 2;
    const neededW = 8 + cfg.cols * pitchX + 8;
    const neededD = startY + cfg.rows * (boundY * 2 + cfg.gapY) + 8;

    const expanded: ParkingScene = {
      ...scene,
      width: Math.min(1400, Math.max(scene.width, Math.ceil(neededW))),
      depth: Math.min(1400, Math.max(scene.depth, Math.ceil(neededD))),
    };
    const { scene: nextScene, addedIds } = generateSpaceMatrix(expanded, {
      sectorId: targetSector,
      prefix: cfg.prefix,
      startIndex: cfg.startIndex,
      rows: cfg.rows,
      cols: cfg.cols,
      spaceType: cfg.spaceType,
      angle: cfg.angle,
      startX: 8,
      startY,
      gapX: cfg.gapX,
      gapY: cfg.gapY,
      spaceWidth: cfg.spaceWidth,
      spaceDepth: cfg.spaceDepth,
      addAisleRoad: cfg.addAisleRoad,
    });
    commitChange(
      nextScene,
      `${addedIds.length} vaga(s) criada(s) a ${cfg.angle}°.`,
    );
    setSelected(addedIds);
    setDockSection("selecionar");
    setInspectorOpen(true);
    setTimeout(() => stageRef.current?.focus(addedIds), 60);
  };

  const handleDockClick = (section: DockSection) => {
    setContextMenu(null);
    if (section === "loja") {
      setStoreOpen((open) => !open);
      setDockSection("loja");
      return;
    }
    setPendingPlacement(null);
    if (section === "selecionar") {
      setDockSection("selecionar");
      return;
    }
    setDockSection(section);
    setInspectorOpen(true);
    setStoreOpen(false);
  };

  if (!scene || !data) {
    return (
      <div className="pbe-loading-shell">
        <p role={error ? "alert" : "status"}>
          {error || "Abrindo estúdio 3D do estacionamento…"}
        </p>
        {error && (
          <button type="button" className="pbe-btn-violet" onClick={() => void load()}>
            Tentar novamente
          </button>
        )}
      </div>
    );
  }

  const activeTool: EditorToolMode = pendingPlacement ? "place" : "cursor";
  const storeConfig: ParkingStoreConfig = {salesEnabled: shop?.mode === "paid", mercadoPagoConfigured: !!shop?.available, defaultFree: shop?.mode === "free"};
  const totalSpaces = scene.objects.filter((o) => o.kind === "space").length;
  const ctxObject = contextMenu
    ? scene.objects.find((o) => o.id === contextMenu.objectId)
    : null;

  return (
    <section
      ref={studioRef}
      tabIndex={-1}
      onPointerDownCapture={event => {
        if (!(event.target instanceof Element)) return;
        if (!event.target.closest("button,input,textarea,select,a,[contenteditable=true]")) {
          studioRef.current?.focus({preventScroll:true});
        }
      }}
      className={`pbe-studio${isFullscreen ? " is-fullscreen" : ""}${preview ? " is-preview" : ""}`}
      aria-label="Construtor 3D do estacionamento"
      data-testid="parking-3d-builder"
    >
      {/* COMPACT NAVY TOP BAR */}
      <header className="pbe-topbar">
        <div className="pbe-topbar-left">
          {onBack && (
            <button
              type="button"
              className="pbe-btn-ghost"
              onClick={() => {
                if (dirty) {
                  setConfirmDialog({
                    title: "Sair do editor?",
                    body: "Há alterações não salvas no rascunho. Deseja sair sem salvar?",
                    confirmLabel: "Sair sem salvar",
                    onConfirm: () => {
                      setConfirmDialog(null);
                      onBack();
                    },
                  });
                } else {
                  onBack();
                }
              }}
            >
              ← Voltar
            </button>
          )}
          <div className="pbe-brand-meta">
            <strong title={scene.name}>{scene.name}</strong>
            <span>
              {totalSpaces} vagas · v{data.revision}
              {dirty ? " · Não salvo" : " · Salvo"}
            </span>
          </div>
        </div>

        <div className="pbe-topbar-actions">
          {!preview ? (
            <>
              <button
                type="button"
                className="pbe-btn-ghost"
                disabled={busy || past.length === 0}
                title="Desfazer (Ctrl+Z)"
                onClick={undo}
              >
                Desfazer
              </button>
              <button
                type="button"
                className="pbe-btn-ghost"
                disabled={busy || future.length === 0}
                title="Refazer (Ctrl+Y)"
                onClick={redo}
              >
                Refazer
              </button>
              <button
                type="button"
                className="pbe-btn-secondary"
                disabled={busy || !dirty}
                onClick={() => void save(false)}
              >
                Salvar rascunho
              </button>
              <button
                type="button"
                className="pbe-btn-secondary"
                onClick={() => {
                  setPendingPlacement(null);
                  setContextMenu(null);
                  setPreview(true);
                }}
              >
                Prévia
              </button>
              <button
                type="button"
                className="pbe-btn-violet"
                disabled={busy || issues.length > 0}
                title={
                  issues.length > 0
                    ? "Resolva as pendências antes de publicar"
                    : "Publicar para os membros"
                }
                onClick={() =>
                  setConfirmDialog({
                    title: "Publicar mapa para a comunidade?",
                    body: "O mapa publicado será exibido para todos os membros. Vagas removidas serão arquivadas e vínculos com reservas e ocupações serão validados.",
                    confirmLabel: "Publicar agora",
                    onConfirm: () => {
                      setConfirmDialog(null);
                      void save(true);
                    },
                  })
                }
              >
                {busy ? "Salvando…" : "Publicar"}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="pbe-btn-violet"
              onClick={() => setPreview(false)}
            >
              ← Voltar à edição
            </button>
          )}
          <button
            type="button"
            className="pbe-btn-ghost pbe-desktop-only"
            aria-pressed={isFullscreen}
            onClick={() => void toggleFullscreen()}
          >
            {isFullscreen ? "Sair da tela cheia" : "Tela cheia"}
          </button>
        </div>
      </header>

      {/* MAIN VIEWPORT CANVAS + OVERLAYS */}
      <div className={`pbe-viewport${!preview && inspectorOpen ? " has-inspector" : ""}`}>
        <ParkingSceneView
          ref={stageRef}
          studioMode
          scene={scene}
          spaces={spaces}
          selected={selected}
          highlightedIds={highlightedIds}
          editing={!preview}
          move={!pendingPlacement}
          snap={snap}
          cameraMode={cameraMode}
          tool={preview ? "cursor" : activeTool}
          placementGhost={placementGhost}
          controlledMode={viewMode}
          onModeChange={setViewMode}
          disabled={busy}
          onSelect={(id, add) => {
            setContextMenu(null);
            setHighlightedIds([]);
            setSelected((prev) =>
              add
                ? prev.includes(id)
                  ? prev.filter((item) => item !== id)
                  : [...prev, id]
                : [id],
            );
            setDockSection("selecionar");
            setInspectorOpen(true);
          }}
          onSelectMany={(ids, add) => {
            setContextMenu(null);
            setHighlightedIds([]);
            if (!ids.length) return;
            setSelected((prev) =>
              add ? Array.from(new Set([...prev, ...ids])) : ids,
            );
            setDockSection("selecionar");
            setInspectorOpen(true);
          }}
          onTerrainClick={() => {
            setContextMenu(null);
            setHighlightedIds([]);
            setSelected([]);
            setDockSection("terreno");
            setInspectorOpen(true);
          }}
          onPlace={handlePlaceAt}
          onMove={(id, x, y) => {
            const source = scene.objects.find((o) => o.id === id);
            if (!source) return;
            const group = selected.includes(id) ? selected : [id];
            const {x:dx, y:dy} = parkingGroupOffset(scene, scene.objects.filter(o => group.includes(o.id) && !o.locked), x-source.x, y-source.y);
            commitChange({
              ...scene,
              objects: scene.objects.map((o) =>
                group.includes(o.id) && !o.locked
                  ? {
                      ...o,
                      x: Math.max(
                        0,
                        Math.min(scene.width, Math.round((o.x + dx) * 10) / 10),
                      ),
                      y: Math.max(
                        0,
                        Math.min(scene.depth, Math.round((o.y + dy) * 10) / 10),
                      ),
                    }
                  : o,
              ),
            });
            setSelected(group);
          }}
          onTransform={(id, patch) => {
            const group = selected.includes(id) ? selected : [id];
            patchObjects(group, patch);
          }}
          onErase={(id) => deleteByIds([id])}
          onContextMenu={(id, clientX, clientY) => {
            const box = studioRef.current?.getBoundingClientRect();
            const relX = box ? clientX - box.left : clientX;
            const relY = box ? clientY - box.top : clientY;
            if (!selected.includes(id)) setSelected([id]);
            setContextMenu({
              objectId: id,
              x: Math.max(8, Math.min((box?.width || 900) - 210, relX)),
              y: Math.max(56, Math.min((box?.height || 640) - 260, relY)),
            });
          }}
        />

        {/* FLOATING FEEDBACK & PLACEMENT BANNER */}
        {(error || message || pendingPlacement) && (
          <div className="pbe-toast-stack" role="status">
            {pendingPlacement && (
              <div className="pbe-toast is-placement">
                <span>
                  Posicionando{" "}
                  <strong>
                    {pendingPlacement.kind === "catalog"
                      ? pendingPlacement.item.name
                      : "nova vaga"}
                  </strong>
                  : clique no terreno para confirmar (Esc cancela).
                </span>
                <button
                  type="button"
                  className="pbe-btn-xs"
                  onClick={() => setPendingPlacement(null)}
                >
                  Cancelar
                </button>
              </div>
            )}
            {error && <div className="pbe-toast is-error" role="alert">{error}</div>}
            {message && !error && <div className="pbe-toast is-success">{message}</div>}
          </div>
        )}

        {/* FLOATING CAMERA & VIEW CONTROLS */}
        <div
          className="pbe-camera-bar"
          role="group"
          aria-label="Controles de câmera e visualização"
          data-testid="parking-camera-bar"
        >
          <div className="pbe-camera-group">
            <button
              type="button"
              aria-pressed={viewMode === "3d"}
              onClick={() => setViewMode("3d")}
            >
              3D
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "2d"}
              onClick={() => setViewMode("2d")}
            >
              Planta 2D
            </button>
          </div>
          <div className="pbe-camera-group">
            <button
              type="button"
              aria-pressed={cameraMode === "orbit"}
              title="Orbitar câmera"
              onClick={() => setCameraMode("orbit")}
            >
              Orbitar
            </button>
            <button
              type="button"
              aria-pressed={cameraMode === "pan"}
              title="Mover câmera (pan)"
              onClick={() => setCameraMode("pan")}
            >
              Mover
            </button>
          </div>
          <div className="pbe-camera-group">
            {viewMode === "3d" && (
              <>
                <button
                  type="button"
                  aria-label="Girar câmera à esquerda"
                  title="Girar câmera à esquerda"
                  onClick={() => stageRef.current?.orbitLeft()}
                >
                  ⟲
                </button>
                <button
                  type="button"
                  aria-label="Girar câmera à direita"
                  title="Girar câmera à direita"
                  onClick={() => stageRef.current?.orbitRight()}
                >
                  ⟳
                </button>
              </>
            )}
            <button
              type="button"
              aria-label="Diminuir zoom"
              onClick={() => stageRef.current?.zoomOut()}
            >
              −
            </button>
            <button
              type="button"
              aria-label="Aumentar zoom"
              onClick={() => stageRef.current?.zoomIn()}
            >
              +
            </button>
            <button
              type="button"
              onClick={() => stageRef.current?.reset()}
            >
              Centralizar
            </button>
          </div>
        </div>

        {/* REOPEN INSPECTOR / ISSUES QUICK BUTTON WHEN COLLAPSED */}
        {!preview && !inspectorOpen && (
          <div className="pbe-reopen-bar">
            {issues.length > 0 && (
              <button
                type="button"
                className="pbe-btn-issue-pill"
                onClick={() => setInspectorOpen(true)}
              >
                {issues.length} pendência{issues.length > 1 ? "s" : ""}
              </button>
            )}
            <button
              type="button"
              className="pbe-btn-navy"
              onClick={() => setInspectorOpen(true)}
            >
              Propriedades
            </button>
          </div>
        )}

        {/* COLLAPSIBLE RIGHT PROPERTIES PANEL */}
        {!preview && (
          <ParkingInspectorPanel
            open={inspectorOpen}
            onClose={() => setInspectorOpen(false)}
            dockSection={dockSection}
            scene={scene}
            selectedIds={selected}
            issues={issues}
            snap={snap}
            busy={busy}
            history={data.history}
            onSnapChange={setSnap}
            onChangeScene={(next) => commitChange(next)}
            onPatchSelected={(patch) => patchObjects(selected, patch)}
            onDuplicateSelected={() =>
              cloneObjects(
                scene.objects.filter((o) => selected.includes(o.id)),
                3.5,
              )
            }
            onDeleteSelected={() => deleteByIds(selected)}
            onSelectIds={(ids) => {
              setSelected(ids);
              if (ids.length) stageRef.current?.focus(ids);
            }}
            onLocateIssue={(issue: SceneIssueDetail) => {
              setSelected(issue.objectIds);
              setHighlightedIds(issue.objectIds);
              setDockSection("selecionar");
              setInspectorOpen(true);
              stageRef.current?.focus(issue.objectIds);
            }}
            onStartPlaceSingleSpace={(cfg) => {
              setPendingPlacement({ kind: "space", ...cfg });
              setMessage("Clique no terreno para posicionar a vaga.");
            }}
            onGenerateSpaces={handleGenerateSpaces}
            onStartPlaceCatalogItem={selectModel}
            onOpenStore={() => {
              setStoreOpen(true);
              setDockSection("loja");
            }}
            onRestoreHistory={(id) => void handleRestoreHistory(id)}
            onError={setError}
          />
        )}

        {/* FLOATING BUILD DOCK */}
        {!preview && (
          <nav
            className="pbe-dock"
            aria-label="Ferramentas de construção"
            data-testid="parking-build-dock"
          >
            {(
              [
                ["selecionar", "Selecionar"],
                ["vagas", "Vagas"],
                ["terreno", "Terreno"],
                ["construcoes", "Construções"],
                ["objetos", "Objetos"],
                ["loja", "Loja"],
              ] as const
            ).map(([id, label]) => {
              const active =
                id === "loja" ? storeOpen : dockSection === id && !storeOpen;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  className={`pbe-dock-btn${active ? " is-active" : ""}`}
                  onClick={() => handleDockClick(id)}
                >
                  <DockIcon name={id} />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>
        )}

        {/* COLLAPSIBLE OBJECT STORE DRAWER */}
        {!preview && (
          <ParkingStoreDrawer
            open={storeOpen}
            onClose={() => {
              setStoreOpen(false);
              if (dockSection === "loja") setDockSection("selecionar");
            }}
            scene={scene}
            selectedIds={selected}
            activeInsertKey={
              pendingPlacement?.kind === "catalog"
                ? pendingPlacement.item.key
                : null
            }
            onStartInsert={selectModel}
            onCancelInsert={() => setPendingPlacement(null)}
            onLocateObject={(id) => {
              setSelected([id]);
              setHighlightedIds([id]);
              setDockSection("selecionar");
              setInspectorOpen(true);
              stageRef.current?.focus([id]);
              if (window.innerWidth < 900) setStoreOpen(false);
            }}
            isSystemOwner={!!shop?.canManagePricing} owned={shop?.owned || []} ready={!!shop}
            storeConfig={storeConfig}
            onToggleSales={handleToggleSales}
            salesBusy={salesBusy}
          />
        )}

        {/* RIGHT-CLICK CONTEXT MENU */}
        {!preview && contextMenu && ctxObject && (
          <div
            className="pbe-context-menu"
            style={{ left: contextMenu.x, top: contextMenu.y }}
            role="menu"
            aria-label={`Ações para ${ctxObject.name}`}
            data-testid="parking-context-menu"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pbe-context-title" title={ctxObject.name}>
              {ctxObject.name} · {SCENE_LABELS[ctxObject.kind]}
            </div>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setSelected([ctxObject.id]);
                setDockSection("selecionar");
                setInspectorOpen(true);
                setContextMenu(null);
              }}
            >
              Editar propriedades
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={ctxObject.locked}
              onClick={() => {
                setRenameTarget({
                  id: ctxObject.id,
                  value: ctxObject.name,
                  isSpace: ctxObject.kind === "space",
                });
                setContextMenu(null);
              }}
            >
              Renomear
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={ctxObject.locked}
              onClick={() => {
                patchObjects([ctxObject.id], {
                  rotation: normalizeAngle(ctxObject.rotation + 45),
                });
                setContextMenu(null);
              }}
            >
              Girar +45°
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={ctxObject.locked}
              onClick={() => {
                patchObjects([ctxObject.id], {
                  rotation: normalizeAngle(ctxObject.rotation + 90),
                });
                setContextMenu(null);
              }}
            >
              Girar +90°
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                cloneObjects([ctxObject], 3.5);
                setContextMenu(null);
              }}
            >
              Duplicar
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                patchObjects([ctxObject.id], { locked: !ctxObject.locked });
                setContextMenu(null);
              }}
            >
              {ctxObject.locked ? "Destravar elemento" : "Fixar elemento"}
            </button>
            <button
              type="button"
              role="menuitem"
              className="is-danger"
              disabled={ctxObject.locked}
              onClick={() => {
                deleteByIds([ctxObject.id]);
                setContextMenu(null);
              }}
            >
              Excluir
            </button>
          </div>
        )}

        {/* INLINE RENAME DIALOG */}
        {renameTarget && (
          <div className="pbe-modal-backdrop" role="dialog" aria-modal="true" aria-label="Renomear elemento">
            <form
              className="pbe-modal"
              onSubmit={(e) => {
                e.preventDefault();
                const cleaned = renameTarget.isSpace
                  ? renameTarget.value
                      .toUpperCase()
                      .replace(/[^A-Z0-9-]/g, "")
                      .slice(0, 12)
                  : renameTarget.value.trim().slice(0, 60);
                if (!cleaned) return;
                patchObjects([renameTarget.id], { name: cleaned });
                setRenameTarget(null);
              }}
            >
              <strong>Renomear elemento</strong>
              <input
                className="pbe-input"
                autoFocus
                maxLength={renameTarget.isSpace ? 12 : 60}
                value={renameTarget.value}
                onChange={(e) =>
                  setRenameTarget({
                    ...renameTarget,
                    value: renameTarget.isSpace
                      ? e.target.value.toUpperCase()
                      : e.target.value,
                  })
                }
              />
              <div className="pbe-modal-actions">
                <button
                  type="button"
                  className="pbe-btn-ghost"
                  onClick={() => setRenameTarget(null)}
                >
                  Cancelar
                </button>
                <button type="submit" className="pbe-btn-violet">
                  Salvar nome
                </button>
              </div>
            </form>
          </div>
        )}

        {/* IN-APP CONFIRMATION DIALOG */}
        {confirmDialog && (
          <div className="pbe-modal-backdrop" role="dialog" aria-modal="true" aria-label={confirmDialog.title}>
            <div className="pbe-modal">
              <strong>{confirmDialog.title}</strong>
              <p>{confirmDialog.body}</p>
              <div className="pbe-modal-actions">
                <button
                  type="button"
                  className="pbe-btn-ghost"
                  onClick={() => setConfirmDialog(null)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="pbe-btn-violet"
                  onClick={confirmDialog.onConfirm}
                >
                  {confirmDialog.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
