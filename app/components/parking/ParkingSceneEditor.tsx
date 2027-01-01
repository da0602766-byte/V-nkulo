"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  SCENE_LABELS,
  generateSpaceMatrix,
  newSceneObject,
  normalizeAngle,
  parseParkingScene,
  isPointInsideShape,
  sceneBounds,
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
import { alignObjects, distributeObjects, repeatOffset, turnObjects } from "../../lib/parking-edit";
import { dice, ghostObject, type PlacementGhost } from "./parking-forms";
import { ParkingSelectionBar, ParkingShortcuts } from "./ParkingSelectionBar";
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
  | { kind: "catalog"; item: CatalogModelItem; rotation: number }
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

  const [cars, setCars] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const nudge = useRef({ at: 0, key: "" });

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

  // O recado some sozinho; o erro fica mais tempo na tela.
  useEffect(() => {
    if (!message && !error) return;
    const timer = setTimeout(() => { setMessage(""); setError(""); }, error ? 9000 : 4200);
    return () => clearTimeout(timer);
  }, [message, error]);

  const issues = useMemo(
    () => (scene ? sceneIssueDetails(scene) : []),
    [scene],
  );

  const commitChange = useCallback(
    (next: ParkingScene, statusText = "", merge = false) => {
      if (!scene || busy || saving.current || next === scene) return;
      if (!merge) setPast(p => [...p.slice(-49), scene]);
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
    (sourceList: SceneObject[]) => {
      if (!scene || !sourceList.length) return;
      const used = new Set(scene.objects.map((o) => o.name)), { dx, dy } = repeatOffset(scene, sourceList);
      const clones: SceneObject[] = sourceList.map((o) => {
        // A vaga copiada segue a contagem: A12 vira A13 (ou o próximo número livre).
        const space = o.kind === "space", [, prefix, number] = o.name.match(space ? /^(.*?)(\d*)$/ : /^(.*?)(?:\s+(\d+))?$/) || ["", o.name, ""];
        const base = space ? prefix.slice(0, 8) || "V" : prefix.slice(0, 48); let count = (Number(number) || (space ? 0 : 1)) + 1, name = "";
        do { name = space ? `${base}${String(count++).padStart(2, "0")}`.slice(0, 12) : `${base} ${count++}`; } while (used.has(name) && count < 9999);
        used.add(name);
        const copy: SceneObject = { ...o, id: crypto.randomUUID(), name, x: Math.round(Math.max(0, Math.min(scene.width, o.x + dx)) * 10) / 10, y: Math.round(Math.max(0, Math.min(scene.depth, o.y + dy)) * 10) / 10, locked: false };
        delete copy.spaceId;
        return copy;
      });
      commitChange({ ...scene, objects: [...scene.objects, ...clones] }, clones.length === 1 ? `${clones[0].name} criado.` : `${clones.length} cópias criadas.`);
      setSelected(clones.map((c) => c.id));
      return clones;
    },
    [scene, commitChange],
  );

  const selectOnly = useCallback((ids: string[]) => { setContextMenu(null); setHighlightedIds([]); setSelected(ids); }, []);
  /** Gira a seleção em volta do centro; posicionando um item novo, gira o item da mão. */
  const turn = useCallback((degrees: number) => {
    if (pendingPlacement) { setPendingPlacement({ ...pendingPlacement, rotation: normalizeAngle(pendingPlacement.rotation + degrees) }); return; }
    if (scene && selected.length) commitChange(turnObjects(scene, selected, degrees));
  }, [pendingPlacement, scene, selected, commitChange]);
  const toggleLock = useCallback(() => {
    if (!scene) return; const group = scene.objects.filter((o) => selected.includes(o.id)), lock = group.some((o) => !o.locked);
    patchObjects(selected, { locked: lock }); setMessage(lock ? "Fixado no lugar." : "Liberado para mover.");
  }, [scene, selected, patchObjects]);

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

  // Atalhos do teclado. Nunca valem enquanto a pessoa escreve em um campo.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (busy || !scene || isEditableElement(e.target) || renameTarget || confirmDialog) return;
      if (e.target !== document.body && !studioRef.current?.contains(e.target as Node)) return;
      const mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase(), run = (action: () => void) => { e.preventDefault(); action(); };
      // O Esc do editor não chega ao resto do site: lá ele fecharia a tela e perderia o que não foi salvo.
      if (key === "escape") { e.stopImmediatePropagation(); if (keysOpen) setKeysOpen(false); else if (contextMenu) setContextMenu(null); else if (pendingPlacement) setPendingPlacement(null); else if (selected.length) selectOnly([]); else if (preview) setPreview(false); else setIsFullscreen(false); return; }
      if (keysOpen || e.altKey) return;
      if (!mod && key === "1") return run(() => setViewMode("3d"));
      if (!mod && key === "2") return run(() => setViewMode("2d"));
      if (!mod && key === "f") return run(() => { if (selected.length) stageRef.current?.focus(selected); else stageRef.current?.reset(); });
      if (preview) return;
      if (mod) {
        if (key === "z") run(e.shiftKey ? redo : undo);
        else if (key === "y") run(redo);
        else if (key === "s") run(() => { if (dirty) void save(false); });
        else if (key === "a") run(() => selectOnly(scene.objects.map((o) => o.id)));
        else if (key === "d" && selected.length) run(() => cloneObjects(scene.objects.filter((o) => selected.includes(o.id))));
        else if (key === "c" && selected.length) run(() => { clipboardRef.current = scene.objects.filter((o) => selected.includes(o.id)).map((o) => ({ ...o })); setMessage(`${clipboardRef.current.length === 1 ? clipboardRef.current[0].name : `${clipboardRef.current.length} itens`} na memória. Ctrl+V cola.`); });
        else if (key === "v" && clipboardRef.current.length) run(() => { clipboardRef.current = cloneObjects(clipboardRef.current) || clipboardRef.current; });
        return;
      }
      if (key === "?") run(() => setKeysOpen(true));
      else if (key === "r") run(() => turn(e.shiftKey ? -45 : 45));
      else if (key === "g") run(() => { setSnap((on) => !on); setMessage(snap ? "Grade e ímã desligados." : "Grade e ímã ligados."); });
      else if ((key === "delete" || key === "backspace") && selected.length) run(() => deleteByIds(selected));
      else if (key.startsWith("arrow") && selected.length) run(() => {
        const step = e.shiftKey ? 2 : 0.5, moving = scene.objects.filter((o) => selected.includes(o.id) && !o.locked); if (!moving.length) return;
        const { x, y } = parkingGroupOffset(scene, moving, key === "arrowleft" ? -step : key === "arrowright" ? step : 0, key === "arrowup" ? -step : key === "arrowdown" ? step : 0), ids = new Set(moving.map((o) => o.id));
        // Toques seguidos contam como um passo só no Desfazer.
        const mark = selected.join(), merge = nudge.current.key === mark && Date.now() - nudge.current.at < 900; nudge.current = { key: mark, at: Date.now() };
        commitChange({ ...scene, objects: scene.objects.map((o) => ids.has(o.id) ? { ...o, x: Math.round((o.x + x) * 10) / 10, y: Math.round((o.y + y) * 10) / 10 } : o) }, "", merge);
      });
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [preview, busy, scene, selected, dirty, snap, keysOpen, contextMenu, pendingPlacement, undo, redo, save, turn, selectOnly, cloneObjects, commitChange, deleteByIds, renameTarget, confirmDialog]);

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
      setPendingPlacement({kind:"catalog", item, rotation: 0});
      if (window.innerWidth < 900) { setStoreOpen(false); setInspectorOpen(false); }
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
        rotation: pendingPlacement.rotation,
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
      spaceType: pendingPlacement.spaceType,
    };
  }, [pendingPlacement]);

  const handlePlaceAt = (x: number, y: number) => {
    if (!scene || !pendingPlacement || busy) return;
    if (!isPointInsideShape(x, y, scene.width, scene.depth, scene.shape || "rectangle")) { setError("Toque dentro do terreno para colocar."); return; }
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
    const reach = sceneBounds(ghostObject(placementGhost!)), inside = (value: number, half: number, size: number) => size < half * 2 ? size / 2 : Math.max(Math.ceil(half * 10), Math.min(Math.floor((size - half) * 10), Math.round(value * 10))) / 10;
    const created: SceneObject = { ...createSceneObjectFromCatalog(item, inside(x, reach.x, scene.width), inside(y, reach.y, scene.depth), scene.objects.map((o) => o.name)), rotation: pendingPlacement.rotation };
    commitChange(
      { ...scene, objects: [...scene.objects, created] },
      `${created.name} inserido no cenário.`,
    );
    setSelected([created.id]);
    if (repeat) return;
    setPendingPlacement(null);
    setDockSection("selecionar");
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
    setInspectorOpen(!(inspectorOpen && dockSection === section));
    setDockSection(section);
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

  const chosen = scene.objects.filter((o) => selected.includes(o.id));
  /** Prévia com movimento: uma parte das vagas aparece ocupada só na tela. */
  const pretend = preview && cars ? Object.fromEntries(scene.objects.filter((o) => o.kind === "space").map((o) => [o.id, ["occupied", "available", "occupied", "reserved", "occupied", "available"][dice(o.id) % 6]])) : null;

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
                aria-label="Desfazer"
                title="Desfazer (Ctrl+Z)"
                onClick={undo}
              >
                <svg viewBox="0 0 20 20" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 5v5h5M4.6 9.6A7 7 0 1 1 4 13" /></svg>
              </button>
              <button
                type="button"
                className="pbe-btn-ghost"
                disabled={busy || future.length === 0}
                aria-label="Refazer"
                title="Refazer (Ctrl+Y)"
                onClick={redo}
              >
                <svg viewBox="0 0 20 20" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 5v5h-5M15.4 9.6A7 7 0 1 0 16 13" /></svg>
              </button>
              <button
                type="button"
                className="pbe-btn-secondary"
                disabled={busy || !dirty}
                onClick={() => void save(false)}
              >
                <span>Salvar<span className="pbe-wide"> rascunho</span></span>
              </button>
              <button
                type="button"
                className="pbe-btn-secondary"
                onClick={() => {
                  setPendingPlacement(null);
                  setStoreOpen(false);
                  selectOnly([]);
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
            <>
              <button type="button" className="pbe-btn-secondary" aria-pressed={cars} onClick={() => setCars(!cars)}>Ver com carros</button>
              <button type="button" className="pbe-btn-violet" onClick={() => setPreview(false)}>← Voltar à edição</button>
            </>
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
          mode={viewMode}
          simulatedStates={pretend}
          inset={!preview && inspectorOpen ? 324 : 0}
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
            if (!storeOpen) setDockSection("selecionar");
          }}
          onSelectMany={(ids, add) => {
            setContextMenu(null);
            setHighlightedIds([]);
            if (!ids.length) return;
            setSelected((prev) =>
              add ? Array.from(new Set([...prev, ...ids])) : ids,
            );
            if (!storeOpen) setDockSection("selecionar");
          }}
          onTerrainClick={() => {
            selectOnly([]);
            if (!storeOpen) setDockSection("selecionar");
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
          onTransform={(id, patch) => patchObjects([id], patch)}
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
                  Toque no mapa para colocar <strong>{pendingPlacement.kind === "catalog" ? pendingPlacement.item.name : "a vaga"}</strong>
                </span>
                <span className="pbe-toast-actions">
                  <button type="button" className="pbe-btn-xs" title="Girar 45° (R)" onClick={() => turn(45)}>Girar</button>
                  {pendingPlacement.kind === "catalog" && <button type="button" className="pbe-btn-xs" aria-pressed={repeat} title="Continua com o item na mão depois de colocar" onClick={() => setRepeat(!repeat)}>Vários</button>}
                <button
                  type="button"
                  className="pbe-btn-xs"
                  onClick={() => setPendingPlacement(null)}
                >
                  Cancelar
                </button>
                </span>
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
          {viewMode === "3d" && <div className="pbe-camera-group pbe-wide">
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
          </div>}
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
              className="pbe-wide"
              aria-label="Diminuir zoom"
              onClick={() => stageRef.current?.zoomOut()}
            >
              −
            </button>
            <button
              type="button"
              className="pbe-wide"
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
            {!preview && <button type="button" className="pbe-desktop-only" aria-label="Atalhos do teclado" title="Atalhos do teclado (?)" onClick={() => setKeysOpen(true)}>?</button>}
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
            onDuplicateSelected={() => cloneObjects(chosen)}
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
              if (window.innerWidth < 900) setInspectorOpen(false);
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

        {/* AÇÕES DO QUE ESTÁ SELECIONADO, LOGO ACIMA DO MENU */}
        {!preview && !pendingPlacement && !storeOpen && chosen.length > 0 && (
          <ParkingSelectionBar items={chosen} busy={busy} onTurn={turn} onCopy={() => cloneObjects(chosen)} onLock={toggleLock} onRemove={() => deleteByIds(selected)}
            onAlign={(to) => commitChange(alignObjects(scene, selected, to))} onSpread={(axis) => commitChange(distributeObjects(scene, selected, axis))}
            detailsOpen={inspectorOpen} onDetails={() => { setDockSection("selecionar"); setInspectorOpen(!inspectorOpen || dockSection !== "selecionar"); }} />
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
                cloneObjects([ctxObject]);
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

        {keysOpen && <ParkingShortcuts onClose={() => setKeysOpen(false)} />}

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
