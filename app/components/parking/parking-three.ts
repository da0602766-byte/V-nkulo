import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { magnet, metres, resizeObject, type Guide, type Handle } from "../../lib/parking-edit";
import { GRAPHIC_THEME_PRESETS, getParkingShapePolygon, isPointInsideShape, normalizeAngle, type ParkingScene, type SceneObject } from "../../lib/parking-scene";
import { formOf, ghostObject, type PlacementGhost } from "./parking-forms";
import { drawParkingSpace, drawSceneObject, type ScenePart, type SceneShape } from "./parking-objects";
import { createSolids } from "./parking-solids";

export type MarqueeBox = { left: number; top: number; width: number; height: number };
/** Etiqueta que acompanha o cursor: nome, medida, ângulo ou posição. */
export type SceneHint = { text: string; x: number; y: number };
export type TransformPatch = { x?: number; y?: number; width?: number; depth?: number; rotation?: number };
export type SceneRenderOptions = {
  scene: ParkingScene; selected: string[]; highlightedIds?: string[]; states: Record<string, string>; editing: boolean; top: boolean; move: boolean; snap: boolean; cameraMode?: "orbit" | "pan"; /** Largura coberta pelo painel da direita: o desenho se centra no que sobra. */ inset?: number; tool?: "cursor" | "place" | "erase"; placementGhost?: PlacementGhost | null;
  onSelect: (id: string, add: boolean) => void; onSelectMany?: (ids: string[], add: boolean) => void; onTerrainClick?: () => void; onMove: (id: string, x: number, y: number) => void; onTransform?: (id: string, patch: TransformPatch) => void;
  onPlace?: (x: number, y: number) => void; onErase?: (id: string) => void; onContextMenu?: (id: string, clientX: number, clientY: number) => void; onMarqueeChange?: (box: MarqueeBox | null) => void; onHint?: (hint: SceneHint | null) => void; onError: () => void;
};
type Slot = { mesh: THREE.InstancedMesh; index: number; matrix: THREE.Matrix4 };
type Point = { x: number; y: number };

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return true;
    const info = gl.getExtension("WEBGL_debug_renderer_info"), name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render|Mesa OffScreen/i.test(name);
  } catch { return true; }
}

/** Peças de vários itens reunidas por forma e cor, para o aparelho desenhar tudo de uma vez. */
export function createAssembler(solids: Record<SceneShape, THREE.BufferGeometry>, shadows: boolean) {
  const materials = new Map<string, THREE.MeshStandardMaterial>(), dummy = new THREE.Object3D(); dummy.rotation.order = "YXZ";
  let glow = 0.12;
  return {
    setGlow(value: number) { glow = value; for (const material of materials.values()) if (material.userData.light) material.emissiveIntensity = value; },
    build(objects: readonly SceneObject[], ctx: CanvasRenderingContext2D, look: (object: SceneObject) => { state: string; tint?: string; line: string }) {
      const batches = new Map<string, { shape: SceneShape; material: THREE.MeshStandardMaterial; list: THREE.Matrix4[]; ids: string[] }>();
      for (const object of objects) {
        const turn = object.rotation * Math.PI / 180, cos = Math.cos(turn), sin = Math.sin(turn);
        const part: ScenePart = (shape, color, x, h, z, w, height, d, extra = 0, rough = 0.76, metal = 0.05, light = "", tilt = 0) => {
          const key = `${color}|${rough}|${metal}|${light}`, name = `${shape}|${key}`;
          let batch = batches.get(name);
          if (!batch) {
            let material = materials.get(key);
            if (!material) { material = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...(light ? { emissive: light, emissiveIntensity: glow } : {}) }); material.userData.light = Boolean(light); materials.set(key, material); }
            batches.set(name, batch = { shape, material, list: [], ids: [] });
          }
          dummy.position.set(object.x + x * cos - z * sin, h, object.y + x * sin + z * cos); dummy.rotation.set(tilt, -(object.rotation + extra) * Math.PI / 180, 0); dummy.scale.set(Math.max(0.01, w), Math.max(0.01, height), Math.max(0.01, d)); dummy.updateMatrix();
          batch.list.push(dummy.matrix.clone()); batch.ids.push(object.id);
        };
        ctx.save(); ctx.translate(object.x, object.y); ctx.rotate(turn);
        if (object.kind === "space") drawParkingSpace(ctx, object, part, look(object)); else drawSceneObject(ctx, object, part);
        ctx.restore();
      }
      const group = new THREE.Group(), slots = new Map<string, Slot[]>();
      for (const { shape, material, list, ids } of batches.values()) {
        const mesh = new THREE.InstancedMesh(solids[shape], material, list.length);
        list.forEach((matrix, index) => { mesh.setMatrixAt(index, matrix); const own = slots.get(ids[index]); if (own) own.push({ mesh, index, matrix }); else slots.set(ids[index], [{ mesh, index, matrix }]); });
        mesh.userData.ids = ids; mesh.castShadow = mesh.receiveShadow = shadows; mesh.computeBoundingSphere(); group.add(mesh);
      }
      return { group, slots, dispose: () => { group.removeFromParent(); group.children.forEach((child) => (child as THREE.InstancedMesh).dispose()); } };
    },
    dispose() { materials.forEach((material) => material.dispose()); materials.clear(); },
  };
}

/** Largura do gramado em volta do terreno. */
const rimOf = (width: number, depth: number) => Math.max(3, Math.min(8, Math.max(width, depth) * 0.045));

export function mountParkingRenderer(host: HTMLElement, initial: SceneRenderOptions) {
  let options = initial, frame = 0, disposed = false, built: { scene: ParkingScene; states: Record<string, string>; editing: boolean } | null = null, signature = "";
  const plain = detectSoftwareGl(), calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches && document.documentElement.dataset.vinkuloMotion !== "full";
  const renderer = new THREE.WebGLRenderer({ antialias: !plain, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(plain ? 1 : Math.min(window.devicePixelRatio || 1, 2)); renderer.setClearColor("#000", 0);
  renderer.shadowMap.enabled = !plain; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NeutralToneMapping;
  const canvas = renderer.domElement; host.appendChild(canvas); canvas.setAttribute("aria-label", "Maquete 3D interativa do estacionamento."); canvas.setAttribute("role", "img");

  const world = new THREE.Scene(), camera = new THREE.PerspectiveCamera(34, 1, 1, 5000), controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: false, maxPolarAngle: Math.PI / 2 - 0.08, minDistance: 8, maxDistance: 2400, screenSpacePanning: false, zoomToCursor: true, zoomSpeed: 1.1 });
  let air: THREE.WebGLRenderTarget | null = null;
  if (!plain) { const maker = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment(); air = maker.fromScene(room, 0.04); world.environment = air.texture; world.environmentIntensity = 0.42; maker.dispose(); room.dispose(); }
  const sky = new THREE.HemisphereLight("#eef2ff", "#8a8f78", 1), sun = new THREE.DirectionalLight("#fff3dd", 2.4);
  if (!plain) { sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.05; sun.shadow.radius = 3; }
  world.add(sky, sun, sun.target);

  const solids = createSolids(plain), assembler = createAssembler(solids, !plain);
  const flat = (color: string, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity === 1, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -8 });
  const paint = { fill: flat("#7c3aed", 0.22), edge: flat("#8b4dff"), hover: flat("#a78bfa", 0.9), issue: flat("#f97316"), bad: flat("#ef4444", 0.34), guide: flat("#ff3fa4"), knob: flat("#fff"), ring: flat("#6420e8") };
  const marks = new THREE.Group(), handles = new THREE.Group(), hover = new THREE.Group(), lines = new THREE.Group(); world.add(marks, handles, hover, lines);

  /* ---- desenhar só quando algo muda ---- */
  let glide: { start: number; ms: number; from: THREE.Vector3; to: THREE.Vector3; aimFrom: THREE.Vector3; aimTo: THREE.Vector3 } | null = null;
  const draw = () => {
    if (disposed || frame || document.visibilityState !== "visible") return;
    frame = requestAnimationFrame((now) => {
      frame = 0; if (disposed) return;
      if (glide) { const t = Math.min(1, (now - glide.start) / glide.ms), ease = 1 - (1 - t) ** 3; camera.position.lerpVectors(glide.from, glide.to, ease); controls.target.lerpVectors(glide.aimFrom, glide.aimTo, ease); controls.update(); if (t >= 1) glide = null; }
      const near = Math.max(0.5, camera.position.distanceTo(controls.target) * 0.05); if (Math.abs(near - camera.near) > camera.near * 0.15) { camera.near = near; camera.updateProjectionMatrix(); }
      if (handles.visible) { const size = camera.position.distanceTo(handles.position) * 0.0078; for (const knob of handles.children) if (knob.userData.knob) knob.scale.setScalar(size); }
      renderer.render(world, camera); if (glide) draw();
    });
  };
  controls.addEventListener("change", draw);
  const go = (to: THREE.Vector3, aim: THREE.Vector3, ms = 320) => {
    if (calm || !ms) { glide = null; camera.position.copy(to); controls.target.copy(aim); controls.update(); }
    else glide = { start: performance.now(), ms, from: camera.position.clone(), to, aimFrom: controls.target.clone(), aimTo: aim };
    draw();
  };
  const measure = () => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h); camera.aspect = w / h; const side = w > 760 ? options.inset || 0 : 0; if (side) camera.setViewOffset(w, h, side / 2, 0, w, h); else camera.clearViewOffset(); camera.updateProjectionMatrix(); draw(); };
  const observer = new ResizeObserver(measure); observer.observe(host);

  function cameraMode() {
    const pan = options.top || options.cameraMode === "pan"; controls.enableRotate = !options.top;
    controls.mouseButtons = { LEFT: pan ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: pan && !options.top ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN };
    controls.touches = { ONE: pan ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE, TWO: pan ? THREE.TOUCH.DOLLY_PAN : THREE.TOUCH.DOLLY_ROTATE };
  }

  /** Afasta a câmera até a área caber inteira, descontando as barras de cima e de baixo. */
  function frameArea(box: { left: number; right: number; top: number; bottom: number; tall: number }, direction: THREE.Vector3, least = 14) {
    const probe = camera.clone(); probe.clearViewOffset(); const aim = new THREE.Vector3((box.left + box.right) / 2, 0, (box.top + box.bottom) / 2), corners = [box.left, box.right].flatMap((x) => [box.top, box.bottom].flatMap((z) => [0, box.tall].map((y) => new THREE.Vector3(x, y, z)))), spot = new THREE.Vector3();
    const up = Math.min(0.3, 132 / Math.max(300, host.clientHeight)), down = Math.min(0.36, 168 / Math.max(300, host.clientHeight)), high = 1 - up, low = -1 + down;
    let far = Math.max(least, Math.hypot(box.right - box.left, box.bottom - box.top) * 1.6);
    const right = new THREE.Vector3(), ahead = new THREE.Vector3();
    for (let turn = 0; turn < 7; turn++) {
      probe.position.copy(aim).addScaledVector(direction, far); probe.lookAt(aim); probe.updateMatrixWorld(); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const corner of corners) { spot.copy(corner).project(probe); x0 = Math.min(x0, spot.x); x1 = Math.max(x1, spot.x); y0 = Math.min(y0, spot.y); y1 = Math.max(y1, spot.y); }
      const half = far * Math.tan(camera.fov * Math.PI / 360); right.setFromMatrixColumn(probe.matrixWorld, 0); ahead.set(-right.z, 0, right.x).multiplyScalar(-1);
      aim.addScaledVector(right, (x0 + x1) / 2 * half * camera.aspect).addScaledVector(ahead, ((y0 + y1) / 2 - (high + low) / 2) * half / Math.max(0.35, direction.y)); aim.y = 0;
      far = Math.max(least, far * Math.max((x1 - x0) / 1.88, (y1 - y0) / (high - low)));
    }
    return { aim, position: aim.clone().addScaledVector(direction, far) };
  }
  function reset(ms = 420) {
    measure(); const { width, depth, angle } = options.scene, /* em tela em pé, o lado comprido do terreno fica na vertical */ turn = (camera.aspect < 0.8 && width > depth ? Math.max(62, angle || 35) : angle || 35) * Math.PI / 180, tall = Math.min(12, Math.max(1, ...options.scene.objects.map((object) => object.height)));
    const direction = options.top ? new THREE.Vector3(0, 1, 0.004).normalize() : new THREE.Vector3(Math.sin(turn) * 0.78, 0.82, Math.cos(turn) * 0.78).normalize();
    const edge = rimOf(width, depth) + 1, { aim, position } = frameArea({ left: -edge, right: width + edge, top: -edge, bottom: depth + edge, tall }, direction, 26); cameraMode(); go(position, aim, ms);
  }
  function focus(ids?: string[]) {
    const list = options.scene.objects.filter((object) => (ids?.length ? ids : options.selected).includes(object.id)); if (!list.length) { reset(); return; }
    const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity, tall: 1 };
    for (const { x, y, width, depth, height } of list) { const reach = Math.hypot(width, depth) / 2 + 3; box.left = Math.min(box.left, x - reach); box.right = Math.max(box.right, x + reach); box.top = Math.min(box.top, y - reach); box.bottom = Math.max(box.bottom, y + reach); box.tall = Math.max(box.tall, height); }
    const direction = camera.position.clone().sub(controls.target).normalize(); if (direction.y < 0.35) direction.setY(0.35).normalize(); const { aim, position } = frameArea(box, direction, 20); go(position, aim);
  }

  /* ---- terreno ---- */
  let site = new THREE.Group(), floor: { ctx: CanvasRenderingContext2D; texture: THREE.CanvasTexture } | null = null, objects: ReturnType<typeof assembler.build> | null = null; world.add(site);
  const siteBin: { dispose: () => void }[] = [], blank = document.createElement("canvas").getContext("2d")!; blank.canvas.width = blank.canvas.height = 1;
  const grain = document.createElement("canvas"); grain.width = grain.height = 256;
  { const pen = grain.getContext("2d")!; for (let index = 0; index < 5200; index++) { const roll = (index * 9301 + 49297) % 233280, spot = (roll * 7919) % 65536; pen.fillStyle = index % 2 ? "rgba(255,255,255,.055)" : "rgba(0,0,0,.075)"; pen.fillRect(spot % 256, spot >> 8, 1 + index % 2, 1 + index % 3 / 2); } }
  const look = (object: SceneObject) => ({ state: options.states[object.id] || "available", tint: options.scene.sectors.find((sector) => sector.id === object.sectorId)?.color, line: options.scene.graphic === "blueprint" ? "#a9cdfb" : options.scene.graphic === "cinema" ? "#cfc3f5" : "#fbfaf6" });
  const order = (list: readonly SceneObject[]) => [...list].sort((a, b) => Number(b.kind === "road") - Number(a.kind === "road") || Number(a.kind === "space") - Number(b.kind === "space"));

  /** Pinta o chão; `skip` deixa de fora o que está sendo arrastado. Devolve as peças com volume. */
  function paintFloor(skip?: Set<string>) {
    if (!floor) return null;
    const { ctx, texture } = floor, { scene } = options, size = ctx.canvas, night = scene.graphic === "cinema", outline = getParkingShapePolygon(scene.width, scene.depth, scene.shape || "rectangle");
    const trace = () => { ctx.beginPath(); outline.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); };
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, size.width, size.height); ctx.setTransform(size.width / scene.width, 0, 0, size.height / scene.depth, 0, 0); ctx.save(); trace(); ctx.clip();
    ctx.fillStyle = scene.ground; ctx.fillRect(0, 0, scene.width, scene.depth);
    if (scene.graphic !== "blueprint") { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = ctx.createPattern(grain, "repeat")!; ctx.fillRect(0, 0, size.width, size.height); ctx.restore(); }
    if (scene.graphic === "blueprint" || options.editing) {
      const step = scene.width > 120 ? 10 : 5; ctx.lineWidth = 0.05; ctx.strokeStyle = scene.graphic === "blueprint" ? "#93c5fd4d" : "#ffffff17"; ctx.beginPath();
      for (let x = step; x < scene.width; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, scene.depth); } for (let y = step; y < scene.depth; y += step) { ctx.moveTo(0, y); ctx.lineTo(scene.width, y); } ctx.stroke();
    }
    const result = assembler.build(order(skip ? scene.objects.filter((object) => !skip.has(object.id)) : scene.objects), ctx, look);
    if (night) { ctx.globalCompositeOperation = "lighter"; for (const lamp of scene.objects) { const { form } = formOf(lamp); if (!form.startsWith("lamp")) continue; const reach = Math.max(4, lamp.height * 1.5), light = ctx.createRadialGradient(lamp.x, lamp.y, 0, lamp.x, lamp.y, reach); light.addColorStop(0, "#ffdb9a8c"); light.addColorStop(0.5, "#ffcf8230"); light.addColorStop(1, "#ffcf8200"); ctx.fillStyle = light; ctx.fillRect(lamp.x - reach, lamp.y - reach, reach * 2, reach * 2); } ctx.globalCompositeOperation = "source-over"; }
    ctx.restore(); trace(); ctx.strokeStyle = GRAPHIC_THEME_PRESETS[scene.graphic || "asphalt"].line; ctx.globalAlpha = 0.75; ctx.lineWidth = 0.16; ctx.stroke(); ctx.globalAlpha = 1; texture.needsUpdate = true; return result;
  }
  function build() {
    endLive(); objects?.dispose(); site.removeFromParent(); siteBin.splice(0).forEach((item) => item.dispose()); site = new THREE.Group(); world.add(site);
    const { scene } = options, { width, depth, graphic = "asphalt", shape = "rectangle" } = scene, hold = <T extends { dispose: () => void }>(item: T) => { siteBin.push(item); return item; }, dark = graphic === "cinema" || graphic === "blueprint";
    host.dataset.graphic = graphic;
    const slab = (edge: THREE.Shape, tall: number, y: number, color: string, bevel: number) => { const mesh = new THREE.Mesh(hold(new THREE.ExtrudeGeometry(edge, { depth: tall, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: Math.min(bevel, 0.12), bevelSegments: 2, curveSegments: 8 })), hold(new THREE.MeshStandardMaterial({ color, roughness: 0.96 }))); mesh.rotation.x = Math.PI / 2; mesh.position.y = y; mesh.receiveShadow = mesh.castShadow = !plain; site.add(mesh); };
    /* gramado, calçada e piso, um degrau acima do outro */
    const rim = rimOf(width, depth), r = rim * 0.9, x0 = -rim, z0 = -rim, x1 = width + rim, z1 = depth + rim, lawn = new THREE.Shape();
    lawn.moveTo(x0 + r, z0); lawn.lineTo(x1 - r, z0); lawn.quadraticCurveTo(x1, z0, x1, z0 + r); lawn.lineTo(x1, z1 - r); lawn.quadraticCurveTo(x1, z1, x1 - r, z1); lawn.lineTo(x0 + r, z1); lawn.quadraticCurveTo(x0, z1, x0, z1 - r); lawn.lineTo(x0, z0 + r); lawn.quadraticCurveTo(x0, z0, x0 + r, z0);
    slab(lawn, 1.1, -0.44, graphic === "cinema" ? "#22263f" : graphic === "blueprint" ? "#12294a" : graphic === "concrete" ? "#a9b48f" : "#86a374", 0.3);
    slab(new THREE.Shape(getParkingShapePolygon(width, depth, shape).map(([x, y]) => new THREE.Vector2(x, y))), 0.4, -0.2, graphic === "cinema" ? "#3a3f63" : graphic === "blueprint" ? "#2c5591" : "#d5d8dd", 1);
    const board = document.createElement("canvas"), scale = Math.min(plain ? 16 : 34, (plain ? 1280 : Math.min(4096, renderer.capabilities.maxTextureSize)) / Math.max(width, depth)); board.width = Math.max(2, Math.round(width * scale)); board.height = Math.max(2, Math.round(depth * scale));
    const texture = hold(new THREE.CanvasTexture(board)); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = plain ? 1 : Math.min(8, renderer.capabilities.getMaxAnisotropy()); floor = { ctx: board.getContext("2d")!, texture };
    const ground = new THREE.Mesh(hold(new THREE.PlaneGeometry(width, depth)), hold(new THREE.MeshStandardMaterial({ map: texture, roughness: 0.94, metalness: 0, alphaTest: shape === "rectangle" ? 0 : 0.5, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -2 }))); ground.rotation.x = -Math.PI / 2; ground.position.set(width / 2, 0.012, depth / 2); ground.receiveShadow = !plain; site.add(ground);
    assembler.setGlow(dark ? 1.5 : 0.1); objects = paintFloor(); if (objects) world.add(objects.group);
    const power = scene.light || 1; sky.intensity = power * (dark ? 0.75 : plain ? 1.9 : 1.05); sky.color.set(dark ? "#9aa6ff" : "#f2f5ff"); sun.intensity = power * (graphic === "cinema" ? 0.75 : 2.5); sun.color.set(graphic === "cinema" ? "#a9b4ff" : "#fff1d8");
    const reach = Math.hypot(width, depth) / 2 + rim; sun.position.set(width / 2 - reach * 0.75, reach * 1.5 + 20, depth / 2 + reach * 0.6); sun.target.position.set(width / 2, 0, depth / 2);
    if (!plain) { Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 4 + 60 }); sun.shadow.camera.updateProjectionMatrix(); renderer.shadowMap.needsUpdate = true; }
  }

  /* ---- itens em movimento: saem do chão e acompanham o cursor ---- */
  type Live = { ids: Set<string>; parts: ReturnType<typeof assembler.build>; plate: THREE.Mesh; group: THREE.Group };
  let live: Live | null = null, ghost: { key: string; live: Live } | null = null;
  function assemble(list: readonly SceneObject[]): Live {
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity; for (const item of list) { const reach = Math.hypot(item.width, item.depth) / 2 + 0.4; left = Math.min(left, item.x - reach); right = Math.max(right, item.x + reach); top = Math.min(top, item.y - reach); bottom = Math.max(bottom, item.y + reach); }
    const board = document.createElement("canvas"), scale = Math.min(44, 2048 / Math.max(right - left, bottom - top)); board.width = Math.ceil((right - left) * scale); board.height = Math.ceil((bottom - top) * scale); const pen = board.getContext("2d")!; pen.scale(scale, scale); pen.translate(-left, -top);
    const parts = assembler.build(order(list), pen, look), texture = new THREE.CanvasTexture(board); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(right - left, bottom - top), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -6 })); plate.rotation.x = -Math.PI / 2; plate.position.set((left + right) / 2, 0.05, (top + bottom) / 2); plate.renderOrder = 1;
    const group = new THREE.Group(); group.add(plate, parts.group); world.add(group); return { ids: new Set(list.map((item) => item.id)), parts, plate, group };
  }
  const drop = (item: Live) => { item.group.removeFromParent(); item.parts.dispose(); item.plate.geometry.dispose(); const material = item.plate.material as THREE.MeshBasicMaterial; material.map?.dispose(); material.dispose(); };
  const nothing = new THREE.Matrix4().makeScale(0, 0, 0), place = (ids: Set<string>, hide: boolean) => { const touched = new Set<THREE.InstancedMesh>(); for (const id of ids) for (const { mesh, index, matrix } of objects?.slots.get(id) || []) { mesh.setMatrixAt(index, hide ? nothing : matrix); touched.add(mesh); } touched.forEach((mesh) => { mesh.instanceMatrix.needsUpdate = true; }); };
  function startLive(list: readonly SceneObject[]) { endLive(); const ids = new Set(list.map((item) => item.id)); place(ids, true); paintFloor(ids)?.dispose(); live = assemble(list); renderer.shadowMap.needsUpdate = true; }
  function swapLive(list: readonly SceneObject[]) { if (live) drop(live); live = assemble(list); renderer.shadowMap.needsUpdate = true; }
  function endLive(restore = false) { if (!live) return; const { ids } = live; drop(live); live = null; if (restore) { place(ids, false); paintFloor()?.dispose(); renderer.shadowMap.needsUpdate = true; } }
  const clearGhost = () => { if (ghost) { drop(ghost.live); ghost = null; } };

  /* ---- molduras, alças e guias ---- */
  const ring = (group: THREE.Group, { x, y, width, depth, rotation }: Pick<SceneObject, "x" | "y" | "width" | "depth" | "rotation">, edge: THREE.Material, fill?: THREE.Material, pad = 0.3) => {
    const holder = new THREE.Group(), w = width + pad, d = depth + pad, thick = Math.max(0.1, Math.min(0.5, camera.position.distanceTo(controls.target) * 0.0024)); holder.position.set(x, 0.1, y); holder.rotation.y = -rotation * Math.PI / 180;
    for (const [ex, ez, ew, ed] of [[0, -d / 2, w + thick, thick], [0, d / 2, w + thick, thick], [-w / 2, 0, thick, d], [w / 2, 0, thick, d]]) { const bar = new THREE.Mesh(solids.sharpBox, edge); bar.position.set(ex, 0, ez); bar.scale.set(ew, 0.05, ed); bar.renderOrder = 3; holder.add(bar); }
    if (fill) { const sheet = new THREE.Mesh(solids.sharpBox, fill); sheet.position.y = -0.03; sheet.scale.set(w, 0.02, d); sheet.renderOrder = 2; holder.add(sheet); } group.add(holder);
  };
  let spots: { kind: Handle | "rotate"; x: number; y: number }[] = [];
  const knobShape = new THREE.SphereGeometry(1, 16, 12), coreShape = new THREE.SphereGeometry(0.68, 16, 12);
  function decorate(shift: Point = { x: 0, y: 0 }, replaced?: SceneObject) {
    marks.clear(); handles.clear(); spots = []; handles.visible = false;
    const chosen = new Set(options.selected), flagged = new Set(options.highlightedIds || []), own: SceneObject[] = [];
    for (const raw of options.scene.objects) {
      const mine = chosen.has(raw.id); if (!mine && !flagged.has(raw.id)) continue; const item = replaced?.id === raw.id ? replaced : mine && !raw.locked ? { ...raw, x: raw.x + shift.x, y: raw.y + shift.y } : raw; if (mine) own.push(item);
      ring(marks, item, mine ? paint.edge : paint.issue, mine ? isPointInsideShape(item.x, item.y, options.scene.width, options.scene.depth, options.scene.shape || "rectangle") ? paint.fill : paint.bad : undefined);
    }
    const one = own.length === 1 ? own[0] : null; if (!one || one.locked || !options.editing || options.tool === "place" || options.tool === "erase") return;
    const turn = one.rotation * Math.PI / 180, cos = Math.cos(turn), sin = Math.sin(turn), reach = Math.max(1.6, camera.position.distanceTo(controls.target) * 0.03), at = (x: number, y: number) => ({ x: one.x + x * cos - y * sin, y: one.y + x * sin + y * cos }), w = one.width / 2 + 0.15, d = one.depth / 2 + 0.15, out = reach * 0.34;
    spots = [{ kind: "rotate", ...at(0, -d - reach) }, ...(one.kind === "lamp" ? [] : ([["corner", w + out * 0.7, d + out * 0.7], ["side", w + out, 0], ["end", 0, d + out]] as const).map(([kind, x, y]) => ({ kind, ...at(x, y) })))];
    const stem = new THREE.Mesh(solids.sharpBox, paint.edge), middle = at(0, -d - reach / 2); stem.position.set(middle.x - one.x, 0.1, middle.y - one.y); stem.scale.set(reach * 0.035, 0.05, reach); stem.rotation.y = -turn; handles.position.set(one.x, 0, one.y); handles.add(stem);
    for (const { kind, x, y } of spots) { const knob = new THREE.Group(); knob.userData.knob = true; knob.add(new THREE.Mesh(knobShape, kind === "rotate" ? paint.knob : paint.ring), new THREE.Mesh(coreShape, kind === "rotate" ? paint.ring : paint.knob)); knob.children[1].position.y = 0.55; knob.position.set(x - one.x, 0.25, y - one.y); handles.add(knob); } handles.visible = true;
  }
  const showGuides = (list: Guide[]) => { lines.clear(); const thick = Math.max(0.06, camera.position.distanceTo(controls.target) * 0.0016); for (const { axis, at, from, to } of list) { const line = new THREE.Mesh(solids.sharpBox, paint.guide), long = to - from + 2, middle = (from + to) / 2; line.position.set(axis === "x" ? at : middle, 0.14, axis === "x" ? middle : at); line.scale.set(axis === "x" ? thick : long, 0.03, axis === "x" ? long : thick); line.renderOrder = 4; lines.add(line); } };

  /* ---- apontar ---- */
  const ray = new THREE.Raycaster(), cursor = new THREE.Vector2(), level = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), touch = new THREE.Vector3();
  const sight = (x: number, y: number) => { const box = canvas.getBoundingClientRect(); if (!box.width || !box.height) return false; camera.updateMatrixWorld(); cursor.set((x - box.left) / box.width * 2 - 1, -(y - box.top) / box.height * 2 + 1); ray.setFromCamera(cursor, camera); return true; };
  const groundAt = (x: number, y: number, height = 0): Point | null => { if (!sight(x, y)) return null; level.constant = -height; return ray.ray.intersectPlane(level, touch) ? { x: touch.x, y: touch.z } : null; };
  /** O que está debaixo do cursor: primeiro o volume que se vê, depois a pintura do chão. */
  function hit(x: number, y: number): { item: SceneObject; height: number } | null {
    if (!sight(x, y)) return null; const { scene, editing } = options;
    if (objects) { const first = ray.intersectObjects(objects.group.children, false)[0], id = first && first.instanceId !== undefined ? (first.object.userData.ids as string[])[first.instanceId] : "", item = id ? scene.objects.find((object) => object.id === id) : undefined; if (item && (editing || item.kind === "space")) return { item, height: Math.max(0, first.point.y) }; }
    const spot = groundAt(x, y); if (!spot) return null; let best: SceneObject | null = null;
    for (const item of scene.objects) { if (!editing && item.kind !== "space") continue; const turn = item.rotation * Math.PI / 180, dx = spot.x - item.x, dy = spot.y - item.y; if (Math.abs(dx * Math.cos(turn) + dy * Math.sin(turn)) <= Math.max(0.5, item.width / 2) && Math.abs(-dx * Math.sin(turn) + dy * Math.cos(turn)) <= Math.max(0.5, item.depth / 2) && (!best || item.width * item.depth <= best.width * best.depth)) best = item; }
    return best ? { item: best, height: 0 } : null;
  }
  const grip = (x: number, y: number, reach: number): Handle | "rotate" | null => { if (!handles.visible) return null; const box = canvas.getBoundingClientRect(), point = new THREE.Vector3(); let best = reach, kind: Handle | "rotate" | null = null; for (const spot of spots) { point.set(spot.x, 0.25, spot.y).project(camera); const far = Math.hypot(box.left + (point.x + 1) / 2 * box.width - x, box.top + (1 - point.y) / 2 * box.height - y); if (far < best) { best = far; kind = spot.kind; } } return kind; };
  const snap = (value: number) => options.snap ? Math.round(value * 2) / 2 : Math.round(value * 10) / 10;
  const hint = (text: string, event?: PointerEvent) => { if (!text || !event) { options.onHint?.(null); return; } const box = canvas.getBoundingClientRect(); options.onHint?.({ text, x: event.clientX - box.left, y: event.clientY - box.top }); };
  const describe = (item: SceneObject) => `${item.name} · ${metres(item.width).replace(" m", "")} × ${metres(item.depth)}${item.locked ? " · fixado" : ""}`;

  let hovered = "";
  function pointAt(item: SceneObject | null, event?: PointerEvent) { const id = item?.id || ""; if (id !== hovered) { hovered = id; hover.clear(); if (item && !options.selected.includes(item.id)) ring(hover, item, paint.hover); draw(); } hint(item && event?.pointerType === "mouse" ? describe(item) : "", event); }
  function moveGhost(spot: Point | null) {
    const next = options.placementGhost; if (!next || !spot || options.tool !== "place") { clearGhost(); marks.clear(); draw(); return; } const key = JSON.stringify(next);
    if (ghost?.key !== key) { clearGhost(); ghost = { key, live: assemble([ghostObject(next)]) }; }
    const x = snap(spot.x), y = snap(spot.y), { scene } = options, inside = isPointInsideShape(x, y, scene.width, scene.depth, scene.shape || "rectangle"); ghost.live.group.position.set(x, 0.02, y); marks.clear(); ring(marks, { x, y, width: next.width, depth: next.depth, rotation: next.rotation }, inside ? paint.edge : paint.bad, inside ? paint.fill : paint.bad); draw();
  }

  type Drag = { mode: "move" | "rotate" | Handle | "marquee" | "tap"; pointer: number; x: number; y: number; item: SceneObject | null; spot: Point; height: number; ids: string[]; patch: TransformPatch; started: boolean };
  let drag: Drag | null = null, waiting: PointerEvent | null = null, tick = 0;
  const onDown = (event: PointerEvent) => {
    glide = null; if (!event.isPrimary || event.button !== 0) return; const ground = groundAt(event.clientX, event.clientY); if (!ground) return; const { editing, tool } = options; pointAt(null); hint("");
    const base = { pointer: event.pointerId, x: event.clientX, y: event.clientY, item: null, spot: ground, height: 0, ids: [], patch: {}, started: false };
    const own = () => { controls.enabled = false; canvas.setPointerCapture(event.pointerId); event.stopImmediatePropagation(); };
    if (editing && tool === "place") { drag = { ...base, mode: "tap" }; if (event.pointerType !== "mouse") moveGhost(ground); return; }
    const handle = editing && tool !== "erase" ? grip(event.clientX, event.clientY, event.pointerType === "mouse" ? 14 : 26) : null, chosen = handle ? options.scene.objects.find((item) => item.id === options.selected[0]) : null;
    if (handle && chosen && !chosen.locked) { drag = { ...base, mode: handle, item: chosen }; own(); return; }
    const found = hit(event.clientX, event.clientY);
    if (editing && event.shiftKey && !found) { drag = { ...base, mode: "marquee" }; own(); return; }
    /* No toque, só arrasta o que já está selecionado: assim o dedo gira o mapa sem tirar nada do lugar. */
    if (found && editing && options.move && tool !== "erase" && !found.item.locked && !event.shiftKey && (event.pointerType === "mouse" || options.selected.includes(found.item.id))) { const spot = groundAt(event.clientX, event.clientY, found.height) || ground; drag = { ...base, mode: "move", item: found.item, spot, height: found.height, ids: options.selected.includes(found.item.id) ? options.selected : [found.item.id] }; own(); return; }
    drag = { ...base, mode: "tap", item: found?.item || null }; if (editing && found && (event.shiftKey || tool === "erase")) own();
  };
  const onMoveEvent = (event: PointerEvent) => { if (drag && drag.pointer !== event.pointerId) return; waiting = event; if (!tick) tick = requestAnimationFrame(() => { tick = 0; const next = waiting; waiting = null; if (next && !disposed) track(next); }); };
  function track(event: PointerEvent) {
    const { editing, tool } = options;
    if (!drag) {
      if (editing && tool === "place") { canvas.style.cursor = "crosshair"; if (event.pointerType === "mouse") moveGhost(groundAt(event.clientX, event.clientY)); return; }
      if (event.pointerType !== "mouse" || event.buttons) return; const handle = editing ? grip(event.clientX, event.clientY, 14) : null; if (handle) { canvas.style.cursor = handle === "rotate" ? "grab" : "nwse-resize"; pointAt(null); hint(handle === "rotate" ? "Arraste para girar" : "Arraste para mudar o tamanho", event); return; }
      const found = hit(event.clientX, event.clientY)?.item || null; canvas.style.cursor = !found ? options.cameraMode === "pan" ? "move" : "default" : editing && options.move && !found.locked && tool !== "erase" ? "grab" : "pointer"; pointAt(found, event); return;
    }
    const far = Math.hypot(event.clientX - drag.x, event.clientY - drag.y); if (drag.mode === "tap") return; if (!drag.started && far <= (event.pointerType === "mouse" ? 4 : 9)) return;
    if (drag.mode === "marquee") { drag.started = true; const box = canvas.getBoundingClientRect(); options.onMarqueeChange?.({ left: Math.min(drag.x, event.clientX) - box.left, top: Math.min(drag.y, event.clientY) - box.top, width: Math.abs(event.clientX - drag.x), height: Math.abs(event.clientY - drag.y) }); return; }
    const item = drag.item!, { scene } = options;
    if (drag.mode === "move") {
      const spot = groundAt(event.clientX, event.clientY, drag.height); if (!spot) return;
      if (!drag.started) { drag.started = true; if (!options.selected.includes(item.id)) options = { ...options, selected: [item.id] }; startLive(scene.objects.filter((object) => drag!.ids.includes(object.id) && !object.locked)); canvas.style.cursor = "grabbing"; }
      let dx = snap(item.x + spot.x - drag.spot.x) - item.x, dy = snap(item.y + spot.y - drag.spot.y) - item.y, guides: Guide[] = []; if (options.snap && !event.altKey) ({ dx, dy, guides } = magnet(scene, drag.ids, dx, dy));
      const x = Math.max(0, Math.min(scene.width, item.x + dx)), y = Math.max(0, Math.min(scene.depth, item.y + dy)); drag.patch = { x, y }; live?.group.position.set(x - item.x, 0.06, y - item.y); renderer.shadowMap.needsUpdate = true; decorate({ x: x - item.x, y: y - item.y }); handles.visible = false; showGuides(guides); hint(`${metres(x).replace(" m", "")} ; ${metres(y)}`, event);
    } else {
      const spot = groundAt(event.clientX, event.clientY); if (!spot) return; if (!drag.started) { drag.started = true; startLive([item]); }
      if (drag.mode === "rotate") { const step = event.shiftKey ? 45 : options.snap ? 15 : 1; drag.patch = { rotation: normalizeAngle(Math.round(Math.atan2(spot.x - item.x, item.y - spot.y) * 180 / Math.PI / step) * step) }; hint(`${drag.patch.rotation}°`, event); }
      else { const size = resizeObject(item, drag.mode, spot.x, spot.y, options.snap ? 0.5 : 0.1); drag.patch = size; hint(`${metres(size.width).replace(" m", "")} × ${metres(size.depth)}`, event); }
      const next = { ...item, ...drag.patch }; swapLive([next]); decorate(undefined, next);
    }
    draw();
  }
  const finish = () => { const active = drag; drag = null; waiting = null; controls.enabled = true; lines.clear(); hint(""); return active; };
  const onUp = (event: PointerEvent) => {
    if (!drag || drag.pointer !== event.pointerId) return; if (waiting && drag.mode !== "tap") { const last = waiting; waiting = null; track(last); } const active = finish()!; if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    const { scene, editing, tool } = options, still = Math.hypot(event.clientX - active.x, event.clientY - active.y) <= (event.pointerType === "mouse" ? 5 : 10);
    if (active.mode === "marquee") {
      options.onMarqueeChange?.(null); if (!active.started) { draw(); return; } const box = canvas.getBoundingClientRect(), [x0, x1] = [active.x, event.clientX].sort((a, b) => a - b), [y0, y1] = [active.y, event.clientY].sort((a, b) => a - b), point = new THREE.Vector3();
      options.onSelectMany?.(scene.objects.filter((item) => { point.set(item.x, Math.min(1, item.height / 2), item.y).project(camera); const x = box.left + (point.x + 1) / 2 * box.width, y = box.top + (1 - point.y) / 2 * box.height; return x >= x0 && x <= x1 && y >= y0 && y <= y1; }).map((item) => item.id), true); draw(); return;
    }
    if (active.mode === "tap") { if (!still) return; if (editing && tool === "place") options.onPlace?.(snap(active.spot.x), snap(active.spot.y)); else if (active.item) { if (editing && tool === "erase") options.onErase?.(active.item.id); else options.onSelect(active.item.id, event.shiftKey); } else if (editing) options.onTerrainClick?.(); draw(); return; }
    if (!active.started) { if (active.mode === "move") options.onSelect(active.item!.id, event.shiftKey); decorate(); draw(); return; }
    endLive(true); decorate(); if (active.mode === "move") options.onMove(active.item!.id, active.patch.x!, active.patch.y!); else options.onTransform?.(active.item!.id, active.patch); draw();
  };
  const onCancel = (event: PointerEvent) => { if (!drag || drag.pointer !== event.pointerId) return; if (drag.mode === "marquee") options.onMarqueeChange?.(null); finish(); endLive(true); decorate(); draw(); };
  const onLeave = () => { if (drag) return; pointAt(null); if (ghost) moveGhost(null); };
  const onMenu = (event: MouseEvent) => { if (!options.editing) return; const found = hit(event.clientX, event.clientY); if (found) { event.preventDefault(); options.onContextMenu?.(found.item.id, event.clientX, event.clientY); } };
  const onLost = (event: Event) => { event.preventDefault(); if (!disposed) options.onError(); };
  const wires: [string, EventListener, boolean?][] = [["pointerdown", onDown as EventListener, true], ["pointermove", onMoveEvent as EventListener], ["pointerup", onUp as EventListener], ["pointercancel", onCancel as EventListener], ["pointerleave", onLeave], ["contextmenu", onMenu as EventListener], ["webglcontextlost", onLost]];
  wires.forEach(([name, run, early]) => canvas.addEventListener(name, run, early)); document.addEventListener("visibilitychange", draw);

  function update(next: SceneRenderOptions) {
    const before = options, recenter = before.top !== next.top || before.scene.width !== next.scene.width || before.scene.depth !== next.scene.depth || before.scene.angle !== next.scene.angle; options = next; cameraMode(); if ((before.inset || 0) !== (next.inset || 0)) measure();
    if (!built || built.scene !== next.scene || built.states !== next.states || built.editing !== next.editing) {
      const mark = JSON.stringify([next.scene, next.states, next.editing]); built = { scene: next.scene, states: next.states, editing: next.editing };
      if (mark !== signature) { signature = mark; if (drag && drag.mode !== "tap") finish(); hovered = ""; hover.clear(); build(); }
    }
    if (next.tool !== "place") clearGhost(); if (!drag || drag.mode === "tap") { if (!ghost) decorate(); if (hovered && next.selected.includes(hovered)) hover.clear(); }
    if (recenter) reset(); draw();
  }
  measure(); update(initial); reset(0);

  return {
    update, reset: () => reset(), focus,
    zoom: (factor: number) => { const aim = (glide?.aimTo || controls.target).clone(), offset = (glide?.to || camera.position).clone().sub(aim); go(aim.clone().add(offset.setLength(Math.max(8, Math.min(2200, offset.length() * factor)))), aim, 200); },
    orbitBy: (degrees: number) => { const aim = (glide?.aimTo || controls.target).clone(), offset = (glide?.to || camera.position).clone().sub(aim).applyAxisAngle(new THREE.Vector3(0, 1, 0), degrees * Math.PI / 180); go(aim.clone().add(offset), aim, 240); },
    dispose: () => {
      disposed = true; cancelAnimationFrame(frame); cancelAnimationFrame(tick); observer.disconnect(); document.removeEventListener("visibilitychange", draw); wires.forEach(([name, run, early]) => canvas.removeEventListener(name, run, early)); controls.dispose();
      if (live) drop(live); clearGhost(); objects?.dispose(); siteBin.forEach((item) => item.dispose()); assembler.dispose(); Object.values(solids).forEach((geometry) => geometry.dispose()); Object.values(paint).forEach((material) => material.dispose()); knobShape.dispose(); coreShape.dispose(); air?.dispose(); sun.shadow.map?.dispose(); renderer.dispose(); renderer.forceContextLoss(); canvas.remove();
    },
  };
}
