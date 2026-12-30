import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import {
  GRAPHIC_THEME_PRESETS,
  getParkingShapePolygon,
  isPointInsideShape,
  normalizeAngle,
  type ParkingScene,
  type SceneKind,
  type SceneObject,
} from "../../lib/parking-scene";
import { drawCatalogCar, drawSceneObject } from "./parking-objects";

export type PlacementGhost = {
  kind: SceneKind;
  name: string;
  width: number;
  depth: number;
  height: number;
  color: string;
  rotation: number;
  modelKey?: string;
};

export type MarqueeBox = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type SceneRenderOptions = {
  scene: ParkingScene;
  selected: string[];
  highlightedIds?: string[];
  states: Record<string, string>;
  editing: boolean;
  top: boolean;
  move: boolean;
  snap: boolean;
  cameraMode?: "orbit" | "pan";
  tool?: "cursor" | "place" | "erase";
  placementGhost?: PlacementGhost | null;
  onSelect: (id: string, add: boolean) => void;
  onSelectMany?: (ids: string[], add: boolean) => void;
  onTerrainClick?: () => void;
  onMove: (id: string, x: number, y: number) => void;
  onTransform?: (
    id: string,
    patch: { width?: number; depth?: number; rotation?: number },
  ) => void;
  onPlace?: (x: number, y: number) => void;
  onErase?: (id: string) => void;
  onContextMenu?: (id: string, clientX: number, clientY: number) => void;
  onMarqueeChange?: (box: MarqueeBox | null) => void;
  onError: () => void;
};

function detectSoftwareGl(): boolean {
  try {
    const testCanvas = document.createElement("canvas");
    const gl =
      testCanvas.getContext("webgl2") || testCanvas.getContext("webgl");
    if (!gl) return true;
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    const rendererStr = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "")
      : String(gl.getParameter(gl.RENDERER) || "");
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render|Mesa OffScreen/i.test(
      rendererStr,
    );
  } catch {
    return true;
  }
}

export function mountParkingRenderer(
  host: HTMLElement,
  initial: SceneRenderOptions,
) {
  let options = initial;
  let signature = "";
  let frame = 0;
  let afterDrawTimer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;
  let sceneGroup = new THREE.Group();
  const selectionGroup = new THREE.Group();
  const gizmoGroup = new THREE.Group();
  const ghostGroup = new THREE.Group();
  let surface: THREE.CanvasTexture | null = null;

  const isSoftwareGl = detectSoftwareGl();

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(
    isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
  );
  renderer.shadowMap.enabled = !isSoftwareGl;
  if (!isSoftwareGl) {
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.setClearColor("#d9e4f2", 1);

  host.appendChild(renderer.domElement);
  renderer.domElement.setAttribute(
    "aria-label",
    "Maquete 3D interativa do estacionamento.",
  );

  const world = new THREE.Scene();
  world.fog = new THREE.Fog("#d9e4f2", 180, 950);

  let pmremGen: THREE.PMREMGenerator | null = null;
  let envRT: THREE.WebGLRenderTarget | null = null;
  if (!isSoftwareGl) {
    try {
      pmremGen = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      envRT = pmremGen.fromScene(roomEnv, 0.04);
      world.environment = envRT.texture;
      roomEnv.dispose();
    } catch {
      /* Fallback to direct lights only */
    }
  }

  world.add(sceneGroup);
  world.add(selectionGroup);
  world.add(gizmoGroup);
  world.add(ghostGroup);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.2, 6000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = false;
  controls.maxPolarAngle = Math.PI / 2 - 0.06;
  controls.minDistance = 8;
  controls.maxDistance = 2000;
  controls.enablePan = true;
  controls.screenSpacePanning = false;

  const hemi = new THREE.HemisphereLight("#eef4ff", "#64748b", 1.35);
  world.add(hemi);

  const sun = new THREE.DirectionalLight("#fff5e0", 2.2);
  sun.position.set(-35, 95, 45);
  if (!isSoftwareGl) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.03;
  }
  world.add(sun);
  world.add(sun.target);

  const rim = new THREE.DirectionalLight("#a5b4fc", 0.55);
  rim.position.set(60, 45, -50);
  world.add(rim);

  const geometries = {
    box: new RoundedBoxGeometry(1, 1, 1, 2, 0.06),
    sharpBox: new THREE.BoxGeometry(1, 1, 1),
    sphere: new THREE.IcosahedronGeometry(1, 2),
    cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 12),
    cone: new THREE.ConeGeometry(0.5, 1, 10),
    prism: new THREE.CylinderGeometry(0.01, 0.72, 1, 4),
  };

  const materialCache = new Map<string, THREE.MeshStandardMaterial>();
  const getMaterial = (
    color: string,
    roughness = 0.78,
    metalness = 0.08,
    emissive?: string,
  ) => {
    const cacheKey = `${color}|${roughness}|${metalness}|${emissive || ""}`;
    let m = materialCache.get(cacheKey);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness,
        ...(emissive ? { emissive, emissiveIntensity: 0.35 } : {}),
      });
      materialCache.set(cacheKey, m);
    }
    return m;
  };

  // Shared materials for gizmo & selection overlays
  const violetFillMat = new THREE.MeshBasicMaterial({
    color: "#8b5cf6",
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const violetBorderMat = new THREE.MeshBasicMaterial({
    color: "#a78bfa",
  });
  const issueBorderMat = new THREE.MeshBasicMaterial({
    color: "#f97316",
  });
  const gizmoRotateMat = new THREE.MeshBasicMaterial({ color: "#a855f7" });
  const gizmoResizeMat = new THREE.MeshBasicMaterial({ color: "#38bdf8" });
  const gizmoStemMat = new THREE.MeshBasicMaterial({ color: "#c4b5fd" });
  const ghostOkMat = new THREE.MeshBasicMaterial({
    color: "#8b5cf6",
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const ghostBadMat = new THREE.MeshBasicMaterial({
    color: "#ef4444",
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });

  // Ghost mesh pair
  const ghostBoxMesh = new THREE.Mesh(geometries.sharpBox, ghostOkMat);
  const ghostOutline = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometries.sharpBox),
    new THREE.LineBasicMaterial({ color: "#ddd6fe" }),
  );
  ghostGroup.add(ghostBoxMesh);
  ghostGroup.add(ghostOutline);
  ghostGroup.visible = false;

  // Gizmo meshes (rotation orb + resize corner cube + connector stems)
  const gizmoRotateHandle = new THREE.Mesh(
    new THREE.SphereGeometry(0.45, 12, 12),
    gizmoRotateMat,
  );
  const gizmoRotateStem = new THREE.Mesh(geometries.sharpBox, gizmoStemMat);
  const gizmoResizeHandle = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.7, 0.7),
    gizmoResizeMat,
  );
  gizmoGroup.add(gizmoRotateStem, gizmoRotateHandle, gizmoResizeHandle);
  gizmoGroup.visible = false;

  let gizmoState: {
    objectId: string;
    rotPos: { x: number; y: number };
    resizePos: { x: number; y: number };
    canResize: boolean;
  } | null = null;

  let cameraMotion: {
    start: number;
    from: THREE.Vector3;
    to: THREE.Vector3;
    targetFrom: THREE.Vector3;
    targetTo: THREE.Vector3;
  } | null = null;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const scheduleRender = () => {
    if (disposed || frame || afterDrawTimer || document.visibilityState !== "visible") {
      return;
    }
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (disposed) return;
      const now = performance.now();
      if (cameraMotion) {
        const t = Math.min(1, (now - cameraMotion.start) / 260);
        const ease = 1 - (1 - t) ** 3;
        camera.position.lerpVectors(cameraMotion.from, cameraMotion.to, ease);
        controls.target.lerpVectors(
          cameraMotion.targetFrom,
          cameraMotion.targetTo,
          ease,
        );
        controls.update();
        if (t >= 1) cameraMotion = null;
      }
      renderer.render(world, camera);
      if (cameraMotion) {
        if (isSoftwareGl) {
          afterDrawTimer = setTimeout(() => {
            afterDrawTimer = null;
            scheduleRender();
          }, 16);
        } else {
          scheduleRender();
        }
      }
    });
  };

  controls.addEventListener("change", scheduleRender);

  const resize = () => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    scheduleRender();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);

  function syncCameraControlMode() {
    if (options.top) {
      controls.enableRotate = false;
      controls.mouseButtons = {
        LEFT: THREE.MOUSE.PAN,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN,
      };
    } else if (options.cameraMode === "pan") {
      controls.enableRotate = true;
      controls.mouseButtons = {
        LEFT: THREE.MOUSE.PAN,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.ROTATE,
      };
    } else {
      controls.enableRotate = true;
      controls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN,
      };
    }
  }

  function reset() {
    cameraMotion = null;
    const s = options.scene;
    resize();
    const radius = Math.hypot(s.width, s.depth) / 2;
    const distance = Math.max(
      26,
      (radius /
        Math.sin((camera.fov * Math.PI) / 360) /
        Math.min(1, camera.aspect)) *
        1.08,
    );
    const a = ((s.angle || 35) * Math.PI) / 180;
    controls.target.set(s.width / 2, 0, s.depth / 2);
    const direction = options.top
      ? new THREE.Vector3(0, 1, 0.008).normalize()
      : new THREE.Vector3(
          Math.sin(a) * 0.68,
          0.95,
          Math.cos(a) * 0.68,
        ).normalize();
    camera.position.copy(controls.target).addScaledVector(direction, distance);
    syncCameraControlMode();
    controls.update();
    scheduleRender();
  }

  function focusObjects(targetIds?: string[]) {
    const ids = targetIds?.length ? targetIds : options.selected;
    const targets = options.scene.objects.filter((o) => ids.includes(o.id));
    if (!targets.length) {
      reset();
      return;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const o of targets) {
      minX = Math.min(minX, o.x - o.width / 2);
      maxX = Math.max(maxX, o.x + o.width / 2);
      minY = Math.min(minY, o.y - o.depth / 2);
      maxY = Math.max(maxY, o.y + o.depth / 2);
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const span = Math.max(12, Math.hypot(maxX - minX, maxY - minY));
    const targetTo = new THREE.Vector3(cx, 0, cy);
    const dir = camera.position.clone().sub(controls.target);
    if (dir.lengthSq() < 0.01) dir.set(0.5, 1, 0.7);
    dir.normalize();
    const to = targetTo
      .clone()
      .addScaledVector(dir, Math.max(20, Math.min(180, span * 1.9)));
    if (reduced) {
      controls.target.copy(targetTo);
      camera.position.copy(to);
      controls.update();
    } else {
      cameraMotion = {
        start: performance.now(),
        from: camera.position.clone(),
        to,
        targetFrom: controls.target.clone(),
        targetTo,
      };
    }
    scheduleRender();
  }

  function rebuildSelectionOverlays(dragDelta?: { dx: number; dy: number }) {
    while (selectionGroup.children.length > 0) {
      selectionGroup.remove(selectionGroup.children[0]);
    }
    const s = options.scene;
    const selectedSet = new Set(options.selected);
    const highlightedSet = new Set(options.highlightedIds || []);

    const selectedList: SceneObject[] = [];
    for (const o of s.objects) {
      const isSel = selectedSet.has(o.id);
      const isIssue = highlightedSet.has(o.id);
      if (!isSel && !isIssue) continue;
      if (isSel) selectedList.push(o);

      const dx = isSel && dragDelta && !o.locked ? dragDelta.dx : 0;
      const dy = isSel && dragDelta && !o.locked ? dragDelta.dy : 0;
      const ox = o.x + dx;
      const oy = o.y + dy;
      const rotY = (-o.rotation * Math.PI) / 180;

      const pad = isSel ? 0.28 : 0.42;
      const frameY = isSel ? 0.14 : 0.18;
      const frame = new THREE.Mesh(
        geometries.sharpBox,
        isSel ? violetFillMat : issueBorderMat,
      );
      frame.position.set(ox, frameY, oy);
      frame.scale.set(o.width + pad, 0.12, o.depth + pad);
      frame.rotation.y = rotY;
      selectionGroup.add(frame);

      // Crisp violet perimeter outline bars
      const borderMat = isSel ? violetBorderMat : issueBorderMat;
      const thick = 0.14;
      const bw = o.width + pad;
      const bd = o.depth + pad;
      const holder = new THREE.Group();
      holder.position.set(ox, frameY + 0.08, oy);
      holder.rotation.y = rotY;
      const edges: Array<[number, number, number, number]> = [
        [0, -bd / 2, bw, thick],
        [0, bd / 2, bw, thick],
        [-bw / 2, 0, thick, bd],
        [bw / 2, 0, thick, bd],
      ];
      for (const [ex, ez, ew, ed] of edges) {
        const bar = new THREE.Mesh(geometries.sharpBox, borderMat);
        bar.position.set(ex, 0, ez);
        bar.scale.set(ew, 0.1, ed);
        holder.add(bar);
      }
      selectionGroup.add(holder);
    }

    // Transform gizmos when editing & unlocked selection
    const primary = selectedList.length === 1 ? selectedList[0] : null;
    if (
      options.editing &&
      options.tool !== "place" &&
      options.tool !== "erase" &&
      primary &&
      !primary.locked
    ) {
      const dx = dragDelta ? dragDelta.dx : 0;
      const dy = dragDelta ? dragDelta.dy : 0;
      const ox = primary.x + dx;
      const oy = primary.y + dy;
      const rad = (primary.rotation * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);

      const handleDist = primary.depth / 2 + 1.8;
      const rotX = ox + sin * handleDist;
      const rotY = oy - cos * handleDist;
      const stemMidDist = primary.depth / 2 + 0.9;
      const stemX = ox + sin * stemMidDist;
      const stemY = oy - cos * stemMidDist;

      gizmoRotateHandle.position.set(rotX, 0.55, rotY);
      gizmoRotateStem.position.set(stemX, 0.35, stemY);
      gizmoRotateStem.scale.set(0.14, 0.1, 1.8);
      gizmoRotateStem.rotation.y = -rad;

      const canResize = primary.kind !== "lamp";
      gizmoResizeHandle.visible = canResize;
      const cornerLocalX = primary.width / 2 + 0.35;
      const cornerLocalY = primary.depth / 2 + 0.35;
      const resizeX = ox + cornerLocalX * cos - cornerLocalY * sin;
      const resizeY = oy + cornerLocalX * sin + cornerLocalY * cos;
      gizmoResizeHandle.position.set(resizeX, 0.45, resizeY);
      gizmoResizeHandle.rotation.y = -rad;

      gizmoGroup.visible = true;
      gizmoState = {
        objectId: primary.id,
        rotPos: { x: rotX, y: rotY },
        resizePos: { x: resizeX, y: resizeY },
        canResize,
      };
    } else {
      gizmoGroup.visible = false;
      gizmoState = null;
    }
  }

  function rebuild() {
    world.remove(sceneGroup);
    sceneGroup.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) {
        o.dispose();
      } else if (o instanceof THREE.Mesh) {
        if (!Object.values(geometries).includes(o.geometry as never)) {
          o.geometry.dispose();
        }
        if (Array.isArray(o.material)) {
          o.material.forEach((m) => {
            if (![...materialCache.values()].includes(m as never)) m.dispose();
          });
        } else if (![...materialCache.values()].includes(o.material as never)) {
          o.material.dispose();
        }
      }
    });
    sceneGroup = new THREE.Group();
    world.add(sceneGroup);
    surface?.dispose();

    const s = options.scene;
    const graphicTheme = GRAPHIC_THEME_PRESETS[s.graphic || "asphalt"];
    const lotShape = s.shape || "rectangle";
    const poly = getParkingShapePolygon(s.width, s.depth, lotShape);

    const skyHex =
      s.graphic === "cinema"
        ? "#10162b"
        : s.graphic === "blueprint"
          ? "#0d213d"
          : s.graphic === "eco"
            ? "#dbead8"
            : "#d7e3f3";
    renderer.setClearColor(skyHex, 1);
    world.fog = new THREE.Fog(
      skyHex,
      Math.max(140, Math.max(s.width, s.depth) * 1.9),
      Math.max(520, Math.max(s.width, s.depth) * 6.5),
    );

    // Subtle landscaped surround apron so the lot reads like a real site maquette
    const apronSize = Math.max(s.width, s.depth) * 5.2;
    const apronColor =
      s.graphic === "cinema"
        ? "#151d33"
        : s.graphic === "blueprint"
          ? "#0f294a"
          : s.graphic === "eco"
            ? "#7aa06e"
            : "#8ca87e";
    const apron = new THREE.Mesh(
      new THREE.PlaneGeometry(apronSize, apronSize),
      new THREE.MeshStandardMaterial({
        color: apronColor,
        roughness: 0.96,
        metalness: 0.0,
      }),
    );
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(s.width / 2, -0.52, s.depth / 2);
    apron.receiveShadow = !isSoftwareGl;
    sceneGroup.add(apron);

    // 2D ground texture canvas
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = isSoftwareGl ? 1024 : 2048;
    const ctx = canvas.getContext("2d")!;
    const sx = canvas.width / s.width;
    const sy = canvas.height / s.depth;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.scale(sx, sy);

    ctx.save();
    ctx.beginPath();
    poly.forEach(([px, py], idx) => {
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.clip();

    ctx.fillStyle = s.ground;
    ctx.fillRect(0, 0, s.width, s.depth);

    if (s.graphic === "blueprint" || options.editing) {
      ctx.strokeStyle =
        s.graphic === "blueprint" ? "#93c5fd38" : "#ffffff12";
      ctx.lineWidth = 0.06;
      const gridStep = s.width > 120 ? 8 : 4;
      for (let gx = 0; gx <= s.width; gx += gridStep) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, s.depth);
        ctx.stroke();
      }
      for (let gy = 0; gy <= s.depth; gy += gridStep) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(s.width, gy);
        ctx.stroke();
      }
    }

    if (s.graphic !== "blueprint") {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const speckCount = isSoftwareGl ? 4000 : 12000;
      for (let i = 0; i < speckCount; i++) {
        ctx.fillStyle = i % 2 ? "#ffffff08" : "#00000009";
        ctx.fillRect(
          (i * 173) % canvas.width,
          (i * 467) % canvas.height,
          2,
          2,
        );
      }
      ctx.restore();
    }

    type BatchKey = string;
    const batches = new Map<
      BatchKey,
      {
        geometry: keyof typeof geometries;
        color: string;
        roughness: number;
        metalness: number;
        emissive?: string;
        matrices: THREE.Matrix4[];
      }
    >();
    const temp = new THREE.Object3D();
    const add = (
      geometry: keyof typeof geometries,
      color: string,
      x: number,
      h: number,
      y: number,
      w: number,
      height: number,
      d: number,
      r = 0,
      roughness = 0.78,
      metalness = 0.08,
      emissive?: string,
      tiltX = 0,
    ) => {
      const k = `${geometry}|${color}|${roughness}|${metalness}|${emissive || ""}`;
      let batch = batches.get(k);
      if (!batch) {
        batch = { geometry, color, roughness, metalness, emissive, matrices: [] };
        batches.set(k, batch);
      }
      temp.position.set(x, h, y);
      temp.rotation.order = "YXZ";
      temp.rotation.set(tiltX, (-r * Math.PI) / 180, 0);
      temp.scale.set(
        Math.max(0.02, w),
        Math.max(0.02, height),
        Math.max(0.02, d),
      );
      temp.updateMatrix();
      batch.matrices.push(temp.matrix.clone());
    };

    // Helper for placing rotated local sub-parts relative to an object center
    const makeLocalAdder = (o: SceneObject) => {
      const r = (o.rotation * Math.PI) / 180;
      const cos = Math.cos(r);
      const sin = Math.sin(r);
      return (
        geometry: keyof typeof geometries,
        color: string,
        dx: number,
        h: number,
        dz: number,
        pw: number,
        ph: number,
        pd: number,
        extraRot = 0,
        roughness = 0.76,
        metalness = 0.08,
        emissive?: string,
        tiltX = 0,
      ) => {
        const wx = o.x + dx * cos - dz * sin;
        const wz = o.y + dx * sin + dz * cos;
        add(
          geometry,
          color,
          wx,
          h,
          wz,
          pw,
          ph,
          pd,
          o.rotation + extraRot,
          roughness,
          metalness,
          emissive,
          tiltX,
        );
      };
    };

    // Lot curb slab
    const curbColor =
      s.graphic === "cinema"
        ? "#262b4d"
        : s.graphic === "blueprint"
          ? "#1e40af"
          : "#c5cbd6";
    if (lotShape === "rectangle") {
      add(
        "box",
        curbColor,
        s.width / 2,
        -0.28,
        s.depth / 2,
        s.width + 1.0,
        0.52,
        s.depth + 1.0,
        0,
        0.88,
        0.04,
      );
    } else {
      const shape2d = new THREE.Shape();
      poly.forEach(([px, py], idx) => {
        if (idx === 0) shape2d.moveTo(px, -py);
        else shape2d.lineTo(px, -py);
      });
      shape2d.closePath();
      const slabGeo = new THREE.ExtrudeGeometry(shape2d, {
        depth: 0.48,
        bevelEnabled: false,
      });
      const slabMesh = new THREE.Mesh(
        slabGeo,
        getMaterial(curbColor, 0.88, 0.04),
      );
      slabMesh.rotation.x = -Math.PI / 2;
      slabMesh.position.set(0, -0.5, 0);
      slabMesh.receiveShadow = !isSoftwareGl;
      sceneGroup.add(slabMesh);
    }

    const sectorColorMap = new Map(s.sectors.map((sec) => [sec.id, sec.color]));

    const renderCar = (o: SceneObject, paint: string, w: number, d: number) => drawCatalogCar(makeLocalAdder(o), paint, w, d);

    const sortedObjects = [...s.objects].sort(
      (a, b) => Number(a.kind === "space") - Number(b.kind === "space"),
    );

    for (const o of sortedObjects) {
      ctx.save();
      ctx.translate(o.x, o.y);
      ctx.rotate((o.rotation * Math.PI) / 180);
      const w = o.width;
      const d = o.depth;
      const part = makeLocalAdder(o);

      if (o.kind === "space") {
        const state = options.states[o.id] || "available";
        const isSelected = options.selected.includes(o.id);
        const sectorTint = o.sectorId ? sectorColorMap.get(o.sectorId) : undefined;
        ctx.fillStyle =
          o.spaceType === "PCD"
            ? "#2563eb"
            : o.spaceType === "IDOSO"
              ? "#3b659e"
              : o.spaceType === "RESERVADA"
                ? "#5b34a6"
                : state === "reserved"
                  ? "#8f6b24"
                  : state === "blocked"
                    ? "#474d5c"
                    : state === "mine"
                      ? "#5b21b6"
                      : "#3c4554";
        ctx.fillRect(-w / 2, -d / 2, w, d);
        if (sectorTint && o.spaceType === "COMUM") {
          ctx.fillStyle = `${sectorTint}30`;
          ctx.fillRect(-w / 2, -d / 2, w, 0.45);
        }
        ctx.strokeStyle = isSelected
          ? "#a78bfa"
          : state === "available"
            ? "#e2e8f0"
            : "#f8fafc";
        ctx.lineWidth = isSelected ? 0.16 : 0.09;
        ctx.strokeRect(-w / 2, -d / 2, w, d);

        // Wheel stop bumper
        const stopColor =
          state === "available"
            ? "#4ade80"
            : state === "reserved"
              ? "#fbbf24"
              : state === "occupied"
                ? "#94a3b8"
                : state === "mine"
                  ? "#a78bfa"
                  : "#ef4444";
        part("box", stopColor, 0, 0.09, -d * 0.39, w * 0.72, 0.15, 0.22, 0, 0.65, 0.1);

        ctx.fillStyle = "#ffffff";
        ctx.font = "bold .58px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(o.name, 0, d / 2 - 0.36, w - 0.2);
        if (o.spaceType === "PCD") {
          ctx.fillText("PCD", 0, -d / 2 + 0.9, w - 0.2);
        } else if (o.spaceType === "IDOSO") {
          ctx.fillText("60+", 0, -d / 2 + 0.9, w - 0.2);
        } else if (o.spaceType === "RESERVADA") {
          ctx.fillText("VIP", 0, -d / 2 + 0.9, w - 0.2);
        }

        if (state === "reserved" || state === "mine") {
          add(
            "cylinder",
            state === "mine" ? "#8b5cf6" : "#f59e0b",
            o.x,
            0.38,
            o.y,
            0.4,
            0.76,
            0.4,
            0,
            0.5,
            0.2,
          );
        } else if (state === "blocked") {
          add("cone", "#ef4444", o.x, 0.4, o.y, 0.55, 0.8, 0.55, 0, 0.55, 0.1);
        } else if (state === "occupied") {
          ctx.fillStyle = "#00000038";
          ctx.beginPath();
          ctx.ellipse(0.18, 0.12, w * 0.46, d * 0.42, 0, 0, Math.PI * 2);
          ctx.fill();
          const palette = ["#e2e8f0", "#64748b", "#3b82f6", "#cbd5e1", "#475569"];
          const paint =
            o.color === "#e4e7ee"
              ? palette[o.id.charCodeAt(o.id.length - 1) % palette.length]
              : o.color;
          renderCar(o, paint, w, d);
        }
      } else drawSceneObject(ctx, o, add, part);
      ctx.restore();
    }

    ctx.restore(); // End lot clip

    // Lot outer border
    ctx.save();
    ctx.beginPath();
    poly.forEach(([px, py], idx) => {
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.strokeStyle = graphicTheme.line;
    ctx.lineWidth = 0.2;
    ctx.stroke();
    ctx.restore();

    surface = new THREE.CanvasTexture(canvas);
    surface.colorSpace = THREE.SRGBColorSpace;
    surface.anisotropy = isSoftwareGl
      ? 1
      : Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(s.width, s.depth),
      new THREE.MeshStandardMaterial({
        map: surface,
        roughness: 0.95,
        metalness: 0.02,
        transparent: lotShape !== "rectangle",
        alphaTest: lotShape !== "rectangle" ? 0.1 : 0,
      }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(s.width / 2, 0.008, s.depth / 2);
    ground.receiveShadow = !isSoftwareGl;
    sceneGroup.add(ground);

    for (const batch of batches.values()) {
      const mesh = new THREE.InstancedMesh(
        geometries[batch.geometry],
        getMaterial(batch.color, batch.roughness, batch.metalness, batch.emissive),
        batch.matrices.length,
      );
      batch.matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.castShadow = !isSoftwareGl;
      mesh.receiveShadow = !isSoftwareGl;
      sceneGroup.add(mesh);
    }

    hemi.intensity = s.light * 1.25;
    sun.intensity = s.light * 2.0;
    sun.position.set(s.width / 2 - 42, 110, s.depth / 2 + 38);
    sun.target.position.set(s.width / 2, 0, s.depth / 2);
    if (!isSoftwareGl) {
      const bound = Math.max(s.width, s.depth) * 0.9;
      sun.shadow.camera.left = -bound;
      sun.shadow.camera.right = bound;
      sun.shadow.camera.top = bound;
      sun.shadow.camera.bottom = -bound;
      sun.shadow.camera.far = 2000;
      sun.shadow.camera.updateProjectionMatrix();
      renderer.shadowMap.needsUpdate = true;
    }

    rebuildSelectionOverlays();
  }

  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPoint = new THREE.Vector3();

  function groundPoint(clientX: number, clientY: number) {
    camera.updateMatrixWorld();
    const rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    pointer.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      (-(clientY - rect.top) / rect.height) * 2 + 1,
    );
    ray.setFromCamera(pointer, camera);
    return ray.ray.intersectPlane(groundPlane, hitPoint)
      ? { x: hitPoint.x, y: hitPoint.z }
      : null;
  }

  function snapCoord(n: number) {
    return options.snap ? Math.round(n * 2) / 2 : Math.round(n * 10) / 10;
  }

  function hitObject(p: { x: number; y: number }): SceneObject | undefined {
    return [...options.scene.objects].reverse().find((o) => {
      if (!options.editing && o.kind !== "space") return false;
      const r = (-o.rotation * Math.PI) / 180;
      const x = p.x - o.x;
      const y = p.y - o.y;
      return (
        Math.abs(x * Math.cos(r) - y * Math.sin(r)) <= Math.max(0.6, o.width / 2) &&
        Math.abs(x * Math.sin(r) + y * Math.cos(r)) <= Math.max(0.6, o.depth / 2)
      );
    });
  }

  function hitGizmo(p: { x: number; y: number }): "rotate" | "resize" | null {
    if (!gizmoState || !options.editing) return null;
    const tol = 1.05;
    if (
      Math.hypot(p.x - gizmoState.rotPos.x, p.y - gizmoState.rotPos.y) <= tol
    ) {
      return "rotate";
    }
    if (
      gizmoState.canResize &&
      Math.hypot(p.x - gizmoState.resizePos.x, p.y - gizmoState.resizePos.y) <=
        tol
    ) {
      return "resize";
    }
    return null;
  }

  function updateGhostAt(p: { x: number; y: number } | null) {
    const ghost = options.placementGhost;
    if (!options.editing || options.tool !== "place" || !ghost || !p) {
      ghostGroup.visible = false;
      return;
    }
    const gx = snapCoord(p.x);
    const gy = snapCoord(p.y);
    const inside = isPointInsideShape(
      gx,
      gy,
      options.scene.width,
      options.scene.depth,
      options.scene.shape || "rectangle",
    );
    const gh = Math.max(0.25, ghost.height);
    ghostGroup.visible = true;
    ghostGroup.position.set(gx, gh / 2, gy);
    ghostGroup.rotation.y = (-ghost.rotation * Math.PI) / 180;
    ghostBoxMesh.scale.set(ghost.width, gh, ghost.depth);
    ghostBoxMesh.material = inside ? ghostOkMat : ghostBadMat;
    ghostOutline.scale.set(ghost.width, gh, ghost.depth);
    scheduleRender();
  }

  type DragSession =
    | {
        mode: "move";
        pointerId: number;
        id: string;
        startClientX: number;
        startClientY: number;
        originX: number;
        originY: number;
        offsetX: number;
        offsetY: number;
        x: number;
        y: number;
      }
    | {
        mode: "rotate" | "resize";
        pointerId: number;
        id: string;
        startClientX: number;
        startClientY: number;
        originX: number;
        originY: number;
        originR: number;
        nextW: number;
        nextD: number;
        nextR: number;
      }
    | {
        mode: "marquee";
        pointerId: number;
        startClientX: number;
        startClientY: number;
        curClientX: number;
        curClientY: number;
      }
    | {
        mode: "tap";
        pointerId: number;
        id: string | null;
        startClientX: number;
        startClientY: number;
        groundX: number;
        groundY: number;
      };

  let drag: DragSession | null = null;

  const onPointerDown = (e: PointerEvent) => {
    cameraMotion = null;
    if (!e.isPrimary) return;
    if (e.button !== 0) return;

    const p = groundPoint(e.clientX, e.clientY);
    if (!p) return;

    // 1. Check 3D gizmo handles first
    if (options.editing && options.tool !== "place" && options.tool !== "erase") {
      const gizmoHit = hitGizmo(p);
      if (gizmoHit && gizmoState) {
        const obj = options.scene.objects.find((o) => o.id === gizmoState!.objectId);
        if (obj && !obj.locked) {
          drag = {
            mode: gizmoHit,
            pointerId: e.pointerId,
            id: obj.id,
            startClientX: e.clientX,
            startClientY: e.clientY,
            originX: obj.x,
            originY: obj.y,
            originR: obj.rotation,
            nextW: obj.width,
            nextD: obj.depth,
            nextR: obj.rotation,
          };
          controls.enabled = false;
          renderer.domElement.setPointerCapture(e.pointerId);
          e.stopImmediatePropagation();
          return;
        }
      }
    }

    const rawHit = hitObject(p);
    const hitItem =
      options.editing &&
      options.tool === "place" &&
      rawHit &&
      (rawHit.kind === "road" || rawHit.kind === "planter")
        ? undefined
        : rawHit;

    // 2. Shift + drag on empty area -> Marquee rectangle selection!
    if (
      options.editing &&
      options.tool !== "place" &&
      e.shiftKey &&
      !hitItem
    ) {
      drag = {
        mode: "marquee",
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        curClientX: e.clientX,
        curClientY: e.clientY,
      };
      controls.enabled = false;
      renderer.domElement.setPointerCapture(e.pointerId);
      e.stopImmediatePropagation();
      return;
    }

    // 3. Place mode tap
    if (options.editing && options.tool === "place") {
      drag = {
        mode: "tap",
        pointerId: e.pointerId,
        id: null,
        startClientX: e.clientX,
        startClientY: e.clientY,
        groundX: p.x,
        groundY: p.y,
      };
      e.stopImmediatePropagation();
      return;
    }

    // 4. Empty terrain click (let OrbitControls handle drag, fire terrain click if stationary tap)
    if (!hitItem) {
      drag = {
        mode: "tap",
        pointerId: e.pointerId,
        id: null,
        startClientX: e.clientX,
        startClientY: e.clientY,
        groundX: p.x,
        groundY: p.y,
      };
      return;
    }

    // 5. Erase mode tap
    if (options.editing && options.tool === "erase") {
      drag = {
        mode: "tap",
        pointerId: e.pointerId,
        id: hitItem.id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        groundX: p.x,
        groundY: p.y,
      };
      e.stopImmediatePropagation();
      return;
    }

    // 6. Shift + click on an element -> toggle selection cleanly without moving
    if (options.editing && e.shiftKey) {
      drag = {
        mode: "tap",
        pointerId: e.pointerId,
        id: hitItem.id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        groundX: p.x,
        groundY: p.y,
      };
      e.stopImmediatePropagation();
      return;
    }

    // 7. Drag unlocked element (or selected group!)
    if (options.editing && options.move && !hitItem.locked) {
      drag = {
        mode: "move",
        pointerId: e.pointerId,
        id: hitItem.id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        originX: hitItem.x,
        originY: hitItem.y,
        offsetX: p.x - hitItem.x,
        offsetY: p.y - hitItem.y,
        x: hitItem.x,
        y: hitItem.y,
      };
      controls.enabled = false;
      renderer.domElement.setPointerCapture(e.pointerId);
      e.stopImmediatePropagation();
      return;
    }

    // Otherwise, simple select tap
    drag = {
      mode: "tap",
      pointerId: e.pointerId,
      id: hitItem.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      groundX: p.x,
      groundY: p.y,
    };
  };

  const onPointerMove = (e: PointerEvent) => {
    const p = groundPoint(e.clientX, e.clientY);

    if (options.editing && options.tool === "place" && !drag) {
      updateGhostAt(p);
      renderer.domElement.style.cursor = "crosshair";
      return;
    }

    if (!drag) {
      const gizmoHit = p ? hitGizmo(p) : null;
      if (gizmoHit) {
        renderer.domElement.style.cursor =
          gizmoHit === "rotate" ? "grab" : "nwse-resize";
        return;
      }
      const o = p ? hitObject(p) : undefined;
      renderer.domElement.title = o ? o.name : "";
      renderer.domElement.style.cursor =
        options.editing && options.tool === "erase"
          ? o
            ? "pointer"
            : "default"
          : o && options.editing && options.move && !o.locked
            ? "grab"
            : o
              ? "pointer"
              : options.cameraMode === "pan"
                ? "move"
                : "default";
      return;
    }

    if (drag.pointerId !== e.pointerId) return;

    if (drag.mode === "marquee") {
      drag.curClientX = e.clientX;
      drag.curClientY = e.clientY;
      const rect = renderer.domElement.getBoundingClientRect();
      const left = Math.min(drag.startClientX, drag.curClientX) - rect.left;
      const top = Math.min(drag.startClientY, drag.curClientY) - rect.top;
      const width = Math.abs(drag.curClientX - drag.startClientX);
      const height = Math.abs(drag.curClientY - drag.startClientY);
      options.onMarqueeChange?.({ left, top, width, height });
      return;
    }

    if (!p) return;

    if (drag.mode === "move") {
      const d = drag;
      const nx = Math.max(
        0,
        Math.min(options.scene.width, snapCoord(p.x - d.offsetX)),
      );
      const ny = Math.max(
        0,
        Math.min(options.scene.depth, snapCoord(p.y - d.offsetY)),
      );
      d.x = nx;
      d.y = ny;
      const dx = nx - d.originX;
      const dy = ny - d.originY;
      if (!options.selected.includes(d.id)) {
        options = { ...options, selected: [d.id] };
      }
      rebuildSelectionOverlays({ dx, dy });
      scheduleRender();
    } else if (drag.mode === "rotate") {
      const d = drag;
      const rawDeg =
        (Math.atan2(p.x - d.originX, -(p.y - d.originY)) * 180) / Math.PI;
      const step = e.shiftKey ? 15 : options.snap ? 5 : 1;
      d.nextR = normalizeAngle(Math.round(rawDeg / step) * step);
      const target = options.scene.objects.find((o) => o.id === d.id);
      if (target) {
        const previewScene = {
          ...options.scene,
          objects: options.scene.objects.map((o) =>
            o.id === d.id ? { ...o, rotation: d.nextR } : o,
          ),
        };
        options = { ...options, scene: previewScene };
        rebuildSelectionOverlays();
        scheduleRender();
      }
    } else if (drag.mode === "resize") {
      const d = drag;
      const rad = (-d.originR * Math.PI) / 180;
      const lx =
        (p.x - d.originX) * Math.cos(rad) - (p.y - d.originY) * Math.sin(rad);
      const ly =
        (p.x - d.originX) * Math.sin(rad) + (p.y - d.originY) * Math.cos(rad);
      d.nextW = Math.max(0.5, Math.min(120, snapCoord(Math.abs(lx) * 2)));
      d.nextD = Math.max(0.5, Math.min(120, snapCoord(Math.abs(ly) * 2)));
      const previewScene = {
        ...options.scene,
        objects: options.scene.objects.map((o) =>
          o.id === d.id ? { ...o, width: d.nextW, depth: d.nextD } : o,
        ),
      };
      options = { ...options, scene: previewScene };
      rebuildSelectionOverlays();
      scheduleRender();
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    if (!drag || drag.pointerId !== e.pointerId) return;
    const active = drag;
    drag = null;
    controls.enabled = true;
    try {
      renderer.domElement.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore if not captured */
    }

    const dist = Math.hypot(
      e.clientX - active.startClientX,
      e.clientY - active.startClientY,
    );
    const moved = dist > 5;

    if (active.mode === "marquee") {
      options.onMarqueeChange?.(null);
      if (moved) {
        const rect = renderer.domElement.getBoundingClientRect();
        const minX = Math.min(active.startClientX, e.clientX);
        const maxX = Math.max(active.startClientX, e.clientX);
        const minY = Math.min(active.startClientY, e.clientY);
        const maxY = Math.max(active.startClientY, e.clientY);
        const projected = new THREE.Vector3();
        const pickedIds: string[] = [];
        camera.updateMatrixWorld();
        for (const o of options.scene.objects) {
          projected.set(o.x, Math.min(1, o.height / 2), o.y).project(camera);
          const sx = rect.left + ((projected.x + 1) / 2) * rect.width;
          const sy = rect.top + ((-projected.y + 1) / 2) * rect.height;
          if (sx >= minX && sx <= maxX && sy >= minY && sy <= maxY) {
            pickedIds.push(o.id);
          }
        }
        options.onSelectMany?.(pickedIds, true);
      }
      scheduleRender();
      return;
    }

    if (active.mode === "move") {
      if (moved) {
        options.onMove(active.id, active.x, active.y);
      } else {
        options.onSelect(active.id, e.shiftKey);
      }
      rebuildSelectionOverlays();
      scheduleRender();
      return;
    }

    if (active.mode === "rotate") {
      if (moved) {
        options.onTransform?.(active.id, { rotation: active.nextR });
      }
      scheduleRender();
      return;
    }

    if (active.mode === "resize") {
      if (moved) {
        options.onTransform?.(active.id, {
          width: active.nextW,
          depth: active.nextD,
        });
      }
      scheduleRender();
      return;
    }

    // Tap mode
    if (active.mode === "tap" && !moved) {
      if (options.editing && options.tool === "place") {
        options.onPlace?.(snapCoord(active.groundX), snapCoord(active.groundY));
      } else if (active.id) {
        if (options.editing && options.tool === "erase") {
          options.onErase?.(active.id);
        } else {
          options.onSelect(active.id, e.shiftKey);
        }
      } else if (options.editing) {
        options.onTerrainClick?.();
      }
    }
    scheduleRender();
  };

  const onPointerCancel = (e: PointerEvent) => {
    if (drag && drag.pointerId !== e.pointerId) return;
    if (drag?.mode === "marquee") options.onMarqueeChange?.(null);
    drag = null;
    controls.enabled = true;
    rebuildSelectionOverlays();
    scheduleRender();
  };

  const onPointerLeave = () => {
    ghostGroup.visible = false;
    scheduleRender();
  };

  const onContextMenuDom = (e: MouseEvent) => {
    if (!options.editing) return;
    const p = groundPoint(e.clientX, e.clientY);
    const o = p ? hitObject(p) : undefined;
    if (o) {
      e.preventDefault();
      options.onContextMenu?.(o.id, e.clientX, e.clientY);
    }
  };

  const onContextLost = (e: Event) => {
    e.preventDefault();
    options.onError();
  };

  renderer.domElement.addEventListener("pointerdown", onPointerDown, true);
  renderer.domElement.addEventListener("pointermove", onPointerMove);
  renderer.domElement.addEventListener("pointerup", onPointerUp);
  renderer.domElement.addEventListener("pointercancel", onPointerCancel);
  renderer.domElement.addEventListener("pointerleave", onPointerLeave);
  renderer.domElement.addEventListener("contextmenu", onContextMenuDom);
  renderer.domElement.addEventListener("webglcontextlost", onContextLost);
  document.addEventListener("visibilitychange", scheduleRender);

  function update(next: SceneRenderOptions) {
    const resetCamera =
      options.top !== next.top ||
      options.scene.width !== next.scene.width ||
      options.scene.depth !== next.scene.depth ||
      options.scene.angle !== next.scene.angle;
    options = next;
    syncCameraControlMode();
    if (!next.editing || next.tool !== "place" || !next.placementGhost) {
      ghostGroup.visible = false;
    }

    const sig = JSON.stringify([next.scene, next.states, next.editing]);
    if (sig !== signature) {
      signature = sig;
      rebuild();
    } else {
      rebuildSelectionOverlays();
    }
    if (resetCamera) reset();
    scheduleRender();
  }

  update(initial);
  reset();

  return {
    update,
    reset,
    focus: focusObjects,
    zoom: (factor: number) => {
      const offset = camera.position.clone().sub(controls.target);
      const nextLen = Math.max(8, Math.min(1800, offset.length() * factor));
      offset.normalize().multiplyScalar(nextLen);
      camera.position.copy(controls.target).add(offset);
      controls.update();
      scheduleRender();
    },
    orbitBy: (deltaDeg: number) => {
      const rad = (deltaDeg * Math.PI) / 180;
      const offset = camera.position.clone().sub(controls.target);
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const nx = offset.x * cos - offset.z * sin;
      const nz = offset.x * sin + offset.z * cos;
      offset.x = nx;
      offset.z = nz;
      camera.position.copy(controls.target).add(offset);
      controls.update();
      scheduleRender();
    },
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(frame);
      if (afterDrawTimer) clearTimeout(afterDrawTimer);
      observer.disconnect();
      document.removeEventListener("visibilitychange", scheduleRender);
      controls.dispose();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown, true);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("pointercancel", onPointerCancel);
      renderer.domElement.removeEventListener("pointerleave", onPointerLeave);
      renderer.domElement.removeEventListener("contextmenu", onContextMenuDom);
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      sceneGroup.traverse((o) => {
        if (o instanceof THREE.InstancedMesh) o.dispose();
        else if (o instanceof THREE.Mesh) {
          if (!Object.values(geometries).includes(o.geometry as never)) {
            o.geometry.dispose();
          }
          if (!Array.isArray(o.material)) {
            if (![...materialCache.values()].includes(o.material as never)) {
              o.material.dispose();
            }
          }
        }
      });
      Object.values(geometries).forEach((g) => g.dispose());
      materialCache.forEach((m) => m.dispose());
      violetFillMat.dispose();
      violetBorderMat.dispose();
      issueBorderMat.dispose();
      gizmoRotateMat.dispose();
      gizmoResizeMat.dispose();
      gizmoStemMat.dispose();
      ghostOkMat.dispose();
      ghostBadMat.dispose();
      (ghostOutline.geometry as THREE.BufferGeometry).dispose();
      (ghostOutline.material as THREE.Material).dispose();
      (gizmoRotateHandle.geometry as THREE.BufferGeometry).dispose();
      (gizmoResizeHandle.geometry as THREE.BufferGeometry).dispose();
      surface?.dispose();
      envRT?.dispose();
      pmremGen?.dispose();
      sun.shadow.map?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
