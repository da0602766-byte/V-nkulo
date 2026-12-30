import {
  ACESFilmicToneMapping, BoxGeometry, BufferGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, ExtrudeGeometry,
  Group, HemisphereLight, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, PCFSoftShadowMap,
  PerspectiveCamera, PlaneGeometry, PMREMGenerator, PointLight, Raycaster, Scene, Shape, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry, Vector2, Vector3,
  WebGLRenderer, type Material,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { drawSceneObject, type SceneAdd, type ScenePart, type SceneShape } from "../../components/parking/parking-objects";
import { getParkingShapePolygon } from "../../lib/parking-scene";
import { SD, SW, type Bay, type Plan } from "./plan";

/** Situação de uma vaga na maquete. */
export type Mark = { taken: boolean; closed: boolean; special: boolean; bike: boolean; /** Reservada, o veículo ainda não chegou. */ held?: boolean };
export type View = {
  plan: Plan; marks: Map<number, Mark>; sel: number; focus: string;
  full: boolean; card: boolean; night: boolean; motion: boolean; quiet: boolean; onPick: (id: number) => void;
};
export type Engine = { attach: (host: HTMLElement, view: View) => void; topo: () => void; zoom: (by: number) => void; reset: () => void; dispose: () => void };

const PAINTS = ["#C9CDD6", "#2B2F3A", "#8E1F2F", "#F2F2F0", "#27508A", "#5C6470", "#D8D3C6", "#1E4D45"];
const ease = (t: number) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const between = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** Estacionamento em 3D. Enquadra o terreno inteiro em qualquer proporção de tela. */
export function createEngine(): Engine | null {
  let renderer: WebGLRenderer;
  try { renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" }); } catch { return null; }
  const debug = renderer.getContext().getExtension("WEBGL_debug_renderer_info");
  // Sem placa de vídeo, a maquete abre sem sombras para não travar o aparelho.
  const plain = Boolean(debug && /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(String(renderer.getContext().getParameter(debug.UNMASKED_RENDERER_WEBGL) || "")));
  renderer.setPixelRatio(plain ? 1 : Math.min(devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !plain; renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.toneMapping = ACESFilmicToneMapping; renderer.outputColorSpace = SRGBColorSpace;
  const canvas = renderer.domElement, scene = new Scene(), camera = new PerspectiveCamera(30, 1, 1, 400), ray = new Raycaster();
  const room = new RoomEnvironment(), pmrem = new PMREMGenerator(renderer), air = pmrem.fromScene(room, .04);
  scene.environment = air.texture; pmrem.dispose(); room.dispose();
  canvas.setAttribute("aria-hidden", "true");

  let view: View | null = null, host: HTMLElement | null = null, frame = 0, steps: { from: number; ms: number; run: (t: number) => void }[] = [];
  const bin: { dispose: () => void }[] = [air];
  const keep = <T extends { dispose: () => void }>(item: T) => { bin.push(item); return item; };
  const std = (color: string, options: ConstructorParameters<typeof MeshStandardMaterial>[0] = {}) => keep(new MeshStandardMaterial({ color, roughness: .85, ...options }));

  /* luz */
  const sky = new HemisphereLight("#fff", "#8d88a0", 1), sun = new DirectionalLight("#fff4e2", 2.4), lamps = Array.from({ length: 4 }, () => new PointLight("#FFDCA0", 0, 20, 1.6));
  sun.castShadow = !plain; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .05;
  scene.add(sky, sun, sun.target, ...lamps);

  /* materiais da maquete padrão */
  const slabPaint = std("#fff", { roughness: .95 }), wall = std("#F8F6FC"), roof = std("#5B22C9", { roughness: .55 });
  const glow = std("#8B6BE8", { roughness: .18, metalness: .25, emissive: "#7C4DFF", emissiveIntensity: 0 });
  const trunk = std("#8A6B52"), leaves = [std("#5FA061"), std("#79B56F"), std("#4C8B58")], pole = std("#8C879C", { metalness: .5, roughness: .4 });
  const bulb = std("#fff", { emissive: "#FFE2A8", emissiveIntensity: 0 }), arm = std("#fff", { emissive: "#C026F2", emissiveIntensity: .12 });
  const leaf = keep(new IcosahedronGeometry(1, 1)), stem = keep(new CylinderGeometry(.13, .18, 1.3, 6));

  /* carros: cada peça é desenhada de uma vez para todas as vagas */
  const flat = (geometry: BufferGeometry, x = 0, y = 0, z = 0) => { const copy = geometry.index ? geometry.toNonIndexed() : geometry; copy.translate(x, y, z); return copy; };
  const join = (parts: BufferGeometry[]) => { const merged = mergeGeometries(parts.map((part) => part.index ? part.toNonIndexed() : part))!; parts.forEach((part) => part.dispose()); merged.rotateY(-Math.PI / 2); return keep(merged); };
  const each = (xs: number[], zs: number[], make: () => BufferGeometry, y: number) => xs.flatMap((x) => zs.map((z) => flat(make(), x, y, z)));
  const profile = (draw: (shape: Shape) => void, depth: number, bevel: number, thick: number, segments: number, curves = 12) => {
    const shape = new Shape(); draw(shape); shape.closePath();
    const geometry = new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: thick, bevelSegments: segments, curveSegments: curves });
    geometry.translate(0, 0, -depth / 2); return geometry;
  };
  const wheel = (radius: number, width: number, sides: number) => () => { const geometry = new CylinderGeometry(radius, radius, width, sides); geometry.rotateX(Math.PI / 2); return geometry; };
  const shapes = {
    body: join([
      profile((s) => { s.moveTo(-2.05, .38); s.lineTo(2, .38); s.quadraticCurveTo(2.14, .4, 2.12, .62); s.quadraticCurveTo(2.08, .82, 1.75, .88); s.lineTo(.95, .98); s.lineTo(-1.75, 1); s.quadraticCurveTo(-2.1, .98, -2.12, .75); }, 1.56, .09, .09, 3, 8),
      profile((s) => { s.moveTo(.3, 1.47); s.quadraticCurveTo(-.3, 1.56, -1, 1.49); s.lineTo(-1, 1.44); s.lineTo(.3, 1.42); }, 1.2, .05, .05, 2),
    ]),
    glass: join([profile((s) => { s.moveTo(1.02, .96); s.quadraticCurveTo(.62, 1.4, .25, 1.47); s.lineTo(-.95, 1.48); s.quadraticCurveTo(-1.42, 1.42, -1.72, .96); }, 1.28, .05, .06, 2, 8)]),
    tyre: join(each([-1.3, 1.32], [-.8, .8], wheel(.34, .24, 20), .34)), rim: join(each([-1.3, 1.32], [-.8, .8], wheel(.19, .26, 12), .34)),
    head: join(each([2.19], [-.56, .56], () => new BoxGeometry(.06, .12, .36), .68)), tail: join(each([-2.19], [-.56, .56], () => new BoxGeometry(.06, .12, .34), .8)),
    tank: join([flat(new BoxGeometry(1.05, .3, .26), 0, .66)]), handle: join([(() => { const bar = new CylinderGeometry(.03, .03, .72, 6); bar.rotateX(Math.PI / 2); return flat(bar, .45, 1.02); })()]),
    dark: join([...each([-.68, .68], [0], () => new TorusGeometry(.27, .09, 8, 18), .36), flat(new BoxGeometry(.62, .12, .24), -.3, .88)]),
    cone: join([flat(new ConeGeometry(.42, 1.15, 14), 0, .68), flat(new BoxGeometry(1, .12, 1), 0, .06)]),
  };
  const paint = keep(new MeshPhysicalMaterial({ color: "#fff", roughness: .32, metalness: .35, clearcoat: .9, clearcoatRoughness: .12 }));
  const tyrePaint = std("#16151B", { roughness: .7 }), rimPaint = std("#C8CBD2", { metalness: .7, roughness: .35 }), headPaint = std("#fff", { emissive: "#FFF3D6", emissiveIntensity: .3 });
  const parts: [BufferGeometry, Material, "car" | "bike" | "cone"][] = [
    [shapes.body, paint, "car"], [shapes.glass, std("#171923", { roughness: .12, metalness: .5 }), "car"], [shapes.tyre, tyrePaint, "car"], [shapes.rim, rimPaint, "car"],
    [shapes.head, headPaint, "car"], [shapes.tail, std("#B3122B", { emissive: "#FF2646", emissiveIntensity: .35 }), "car"],
    [shapes.tank, paint, "bike"], [shapes.dark, tyrePaint, "bike"], [shapes.handle, rimPaint, "bike"], [shapes.cone, std("#EE6A1F", { roughness: .6 }), "cone"],
  ];
  const shade = document.createElement("canvas"); shade.width = shade.height = 128;
  { const pen = shade.getContext("2d")!, fill = pen.createRadialGradient(64, 64, 8, 64, 64, 62); fill.addColorStop(0, "rgba(0,0,0,.55)"); fill.addColorStop(.6, "rgba(0,0,0,.28)"); fill.addColorStop(1, "rgba(0,0,0,0)"); pen.fillStyle = fill; pen.fillRect(0, 0, 128, 128); }
  const blobPaint = keep(new MeshBasicMaterial({ map: keep(new CanvasTexture(shade)), transparent: true, depthWrite: false })), blobShape = keep(new PlaneGeometry(SW, 5.3).rotateX(-Math.PI / 2));
  const tileShape = keep(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), tilePaint = std("#8C86A3", { roughness: .8, transparent: true, opacity: .38 }), pickPaint = std("#7A3BF2", { roughness: .8, transparent: true, opacity: .95, emissive: "#6420E8", emissiveIntensity: .35 });
  const dotShape = keep(new CircleGeometry(.24, 16).rotateX(-Math.PI / 2)), dotPaint = keep(new MeshBasicMaterial({ color: "#8B4DFF", transparent: true }));

  /* rótulos das vagas */
  const labels = new Map<string, CanvasTexture>();
  function label(text: string, tone: "on" | "special" | "held" | "", night: boolean) {
    const key = `${text}|${tone}|${night}`, ready = labels.get(key);
    if (ready) return ready;
    const board = document.createElement("canvas"); board.width = 192; board.height = 132;
    const pen = board.getContext("2d")!;
    pen.fillStyle = tone === "on" ? "#6420E8" : tone === "held" ? "#9A5B00" : tone ? "#0B6FB8" : night ? "#2C2739" : "#fff"; pen.shadowColor = "rgba(14,11,22,.35)"; pen.shadowBlur = 10; pen.shadowOffsetY = 3;
    pen.beginPath(); pen.roundRect(8, 18, 176, 94, 32); pen.fill(); pen.shadowColor = "transparent";
    pen.fillStyle = tone || night ? "#fff" : "#0E0B16"; pen.textAlign = "center"; pen.textBaseline = "middle";
    for (let size = 68; size >= 26; size -= 6) { pen.font = `700 ${size}px Instrument,system-ui,sans-serif`; if (pen.measureText(text).width <= 156) break; }
    pen.fillText(text, 96, 67, 160);
    const texture = new CanvasTexture(board); texture.colorSpace = SRGBColorSpace; texture.anisotropy = 4;
    labels.set(key, texture);
    return texture;
  }

  /* terreno montado a partir do plano */
  type Spot = { bay: Bay; index: number; board: Sprite; key: string; lift: number };
  let world = new Group(), spots = new Map<number, Spot>(), fleet: { mesh: InstancedMesh; kind: "car" | "bike" | "cone" }[] = [], tiles: InstancedMesh | null = null, blobs: InstancedMesh | null = null, dots: InstancedMesh | null = null;
  let ground: { pen: CanvasRenderingContext2D; texture: CanvasTexture; scale: number } | null = null, local: { dispose: () => void }[] = [], bulbs: MeshStandardMaterial[] = [], pieces: InstancedMesh[] = [];
  const pick = new Mesh(tileShape, pickPaint); pick.receiveShadow = true; pick.visible = false; pick.renderOrder = -1; scene.add(world, pick);
  const hold = <T extends { dispose: () => void }>(item: T) => { local.push(item); return item; };
  const block = (parent: Object3D, w: number, h: number, d: number, material: Material, x: number, y: number, z: number, cast = true) => {
    const mesh = new Mesh(hold(new BoxGeometry(w, h, d)), material); mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = cast; parent.add(mesh); return mesh;
  };
  const rounded = (x: number, z: number, w: number, d: number, r: number) => { const s = new Shape(); s.moveTo(x + r, z); s.lineTo(x + w - r, z); s.quadraticCurveTo(x + w, z, x + w, z + r); s.lineTo(x + w, z + d - r); s.quadraticCurveTo(x + w, z + d, x + w - r, z + d); s.lineTo(x + r, z + d); s.quadraticCurveTo(x, z + d, x, z + d - r); s.lineTo(x, z + r); s.quadraticCurveTo(x, z, x + r, z); return s; };

  function build(plan: Plan) {
    for (const spot of spots.values()) spot.board.material.dispose();
    for (const { mesh } of fleet) mesh.dispose();
    pieces.forEach((mesh) => mesh.dispose()); pieces = [];
    tiles?.dispose(); blobs?.dispose(); dots?.dispose(); dots = null;
    local.forEach((item) => item.dispose()); local = []; bulbs = []; labels.forEach((texture) => texture.dispose()); labels.clear();
    scene.remove(world); world = new Group(); scene.add(world); spots = new Map(); fleet = [];
    const [x0, z0, x1, z1] = plan.box, wide = x1 - x0, deep = z1 - z0, big = Math.max(1, Math.max(wide, deep) / 51), mid = (z0 + z1) / 2;
    sun.position.set(-26 * big, 38 * big, mid + 18.5 * big); sun.target.position.set(0, 0, mid);
    Object.assign(sun.shadow.camera, { left: -34 * big, right: 34 * big, top: 34 * big, bottom: -34 * big, near: 5, far: 110 * big }); sun.shadow.camera.updateProjectionMatrix();
    camera.far = 400 * big; lamps.forEach((lamp) => lamp.position.set(0, -50, 0));

    /* base da maquete e piso pintado */
    const outline = plan.scene && plan.scene.shape && plan.scene.shape !== "rectangle" ? getParkingShapePolygon(plan.scene.width, plan.scene.depth, plan.scene.shape) : null;
    const edge = outline ? new Shape(outline.map(([x, z]) => new Vector2(x + x0, z + z0))) : rounded(x0, z0, wide, deep, 2.6);
    const slab = new Mesh(hold(new ExtrudeGeometry(edge, { depth: .9, bevelEnabled: true, bevelSize: plan.scene ? .7 : .16, bevelThickness: .16, bevelSegments: 3, curveSegments: 10 })), slabPaint);
    slab.rotation.x = Math.PI / 2; slab.position.y = -.2; slab.receiveShadow = true; world.add(slab);
    const board = document.createElement("canvas"), scale = Math.min(44, (plain ? 1536 : 3072) / Math.max(wide, deep));
    board.width = Math.round(wide * scale); board.height = Math.round(deep * scale);
    const texture = hold(new CanvasTexture(board)); texture.colorSpace = SRGBColorSpace; texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    ground = { pen: board.getContext("2d")!, texture, scale };
    const floor = new Mesh(hold(new PlaneGeometry(wide, deep)), hold(new MeshStandardMaterial({ map: texture, transparent: true, roughness: .92 })));
    floor.rotation.x = -Math.PI / 2; floor.position.set((x0 + x1) / 2, 0, mid); floor.receiveShadow = true; floor.renderOrder = -2; world.add(floor);
    if (!plan.scene) template(plan);

    /* vagas */
    const total = Math.max(1, plan.bays.length), gone = new Matrix4().makeScale(0, 0, 0);
    const batch = (shape: BufferGeometry, material: Material, cast: boolean) => {
      const mesh = new InstancedMesh(shape, material, total); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = cast;
      for (let index = 0; index < total; index++) mesh.setMatrixAt(index, gone);
      world.add(mesh); return mesh;
    };
    tiles = batch(tileShape, tilePaint, false); tiles.receiveShadow = true; tiles.renderOrder = -1; blobs = batch(blobShape, blobPaint, false);
    fleet = parts.map(([shape, material, kind]) => { const mesh = batch(shape, material, true); if (material === paint) for (let index = 0; index < total; index++) mesh.setColorAt(index, new Color(PAINTS[(index * 5 + 3) % 8])); return { mesh, kind }; });
    plan.bays.forEach((bay, index) => {
      const sprite = new Sprite(new SpriteMaterial({ transparent: true, depthTest: false }));
      sprite.scale.set(2.8, 1.92, 1); sprite.position.set(bay.x, .9, bay.z); sprite.renderOrder = 5; sprite.userData.id = bay.id; world.add(sprite);
      spots.set(bay.id, { bay, index, board: sprite, key: "", lift: 0 });
    });
  }

  /** Templo, árvores, postes e portaria da maquete padrão. */
  function template({ box: [x0, , x1, z1], roads }: Plan) {
    const temple = new Group(); temple.position.set(0, 0, -25.6); world.add(temple);
    const front = new Shape(); front.moveTo(-5.6, 0); front.lineTo(5.6, 0); front.lineTo(5.6, 3.3); front.lineTo(0, 6.2); front.lineTo(-5.6, 3.3);
    const nave = new Mesh(hold(new ExtrudeGeometry(front, { depth: 6.4, bevelEnabled: false })), wall); nave.position.z = -3.6; nave.castShadow = nave.receiveShadow = true; temple.add(nave);
    for (const side of [-1, 1]) { const slope = new Mesh(hold(new BoxGeometry(6.75, .22, 7)), roof); slope.position.set(side * 2.95, 4.88, -.4); slope.rotation.z = -side * Math.atan2(2.9, 5.6); slope.castShadow = true; temple.add(slope); }
    const door = new Shape(); door.moveTo(-1.5, 0); door.lineTo(1.5, 0); door.lineTo(1.5, 2.7); door.quadraticCurveTo(1.5, 4.4, 0, 4.6); door.quadraticCurveTo(-1.5, 4.4, -1.5, 2.7);
    const pane = new Mesh(hold(new ExtrudeGeometry(door, { depth: .12, bevelEnabled: false })), glow); pane.position.z = 2.8; temple.add(pane);
    for (const x of [-3.9, 3.9]) block(temple, 1, 1.9, .12, glow, x, 1.65, 2.84, false);
    block(temple, 2.5, 9.2, 2.5, wall, 7.3, 4.6, .4);
    const top = new Mesh(hold(new CylinderGeometry(0, 1.9, 2.3, 4)), roof); top.rotation.y = Math.PI / 4; top.position.set(7.3, 10.35, .4); top.castShadow = true; temple.add(top);
    block(temple, .16, 1.7, .16, wall, 7.3, 12.2, .4); block(temple, .9, .16, .16, wall, 7.3, 12.35, .4); block(temple, .9, 1.7, .12, glow, 7.3, 6.6, 1.68, false);

    const tree = (x: number, z: number, size: number, tone: number) => {
      const group = new Group(); group.position.set(x, 0, z); group.scale.setScalar(size);
      const base = new Mesh(stem, trunk); base.position.y = .65; base.castShadow = true; group.add(base);
      for (const [dx, dy, dz, radius] of [[0, 2, 0, 1.05], [.55, 1.65, .25, .72], [-.5, 1.75, -.2, .76]]) { const top = new Mesh(leaf, leaves[tone % 3]); top.position.set(dx, dy, dz); top.scale.setScalar(radius); top.castShadow = true; group.add(top); }
      world.add(group);
    };
    tree(x0 + 3.1, -26, 1.25, 0); tree(x0 + 1.9, -22.6, .95, 1); tree(x1 - 2.9, -22.4, 1.05, 2); tree(x1 - 1.7, -26.8, 1.3, 0);
    roads.slice(1).forEach((road) => { tree(-6, road - 9.6, .8, 1); tree(6, road - 9.6, .8, 2); });
    roads.forEach((road, index) => { tree(x1 - 2.6, road - 4.2, index % 2 ? 1 : 1.05, index % 2 ? 2 : 1); tree(x1 - 2.35, road + 4.8, 1.2, index % 2 ? 1 : 0); });
    const posts: [number, number][] = [...roads.slice(1).flatMap((road): [number, number][] => [[-2.7, road - 9.5], [2.7, road - 9.5]]), ...roads.map((road): [number, number] => [x1 - 3.9, road + .1])];
    const gap = Math.max(1, Math.ceil(posts.length / 4));
    posts.forEach(([x, z], index) => {
      const post = new Mesh(hold(new CylinderGeometry(.07, .1, 5, 8)), pole); post.position.set(x, 2.5, z); post.castShadow = true; world.add(post);
      block(world, 1.5, .12, .34, bulb, x, 5, z, false);
      if (index % gap === 0) lamps[index / gap].position.set(x, 4.7, z);
    });
    const booth = z1 - 1.7;
    block(world, 1.9, 2.3, 1.9, wall, x0 + 6.2, 1.15, booth); block(world, 2.3, .18, 2.3, roof, x0 + 6.2, 2.4, booth); block(world, 1.3, .9, .06, glow, x0 + 6.2, 1.5, booth + .98, false); block(world, .06, .9, 1.3, glow, x0 + 5.22, 1.5, booth, false);
    block(world, .3, 1.1, .3, roof, x0 + 5.05, .55, z1 - 3.4); block(world, 3.7, .13, .13, arm, x0 + 3.2, 1.05, z1 - 3.4);
  }

  /** Pinta o chão nas cores do tema. */
  function paintGround({ box: [x0, z0, x1, z1], roads, cols, bays, scene: map }: Plan, night: boolean) {
    if (!ground) return;
    const { pen, texture, scale } = ground, line = night ? "#A9A3BC" : "#fff";
    pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, pen.canvas.width, pen.canvas.height); pen.setTransform(scale, 0, 0, scale, -x0 * scale, -z0 * scale);
    const area = (x: number, z: number, w: number, d: number, r: number) => { pen.beginPath(); pen.roundRect(x, z, w, d, r); pen.fill(); };
    const stroke = (...points: [number, number][]) => { pen.beginPath(); points.forEach(([x, z], index) => index ? pen.lineTo(x, z) : pen.moveTo(x, z)); pen.stroke(); };
    pen.lineCap = "round";
    if (map) { paintScene(map, night, area); texture.needsUpdate = true; return; }
    const half = cols / 2 * SW, drive = x0 + 2.8, end = roads[roads.length - 1];
    const lawn = night ? "#1F3A2C" : "#B9D8AE", tar = night ? "#17151F" : "#4B4858";
    pen.fillStyle = night ? "#24202F" : "#E8E5EE"; area(x0, z0, x1 - x0, z1 - z0, 2.6);
    pen.fillStyle = lawn; area(x0 + .7, z0 + .7, 5.4, 9.4, 1.4); area(x1 - 6.1, z0 + .7, 5.4, 9.4, 1.4); area(half + 1.1, -18.3, 3.5, end + 26.9, 1.2);
    pen.fillStyle = tar; area(x0 + .8, -18.5, half * 2 + 5, end + 27.1, 1.3); area(x0 + .8, end + 2.7, 4.1, 9, 0);
    pen.fillStyle = lawn; roads.slice(1).forEach((road) => area(-half - .1, road - 10.55, half * 2 + .2, 2, .8));
    pen.strokeStyle = line; pen.lineWidth = .11;
    for (const road of roads) for (const side of [-1, 1]) {
      const row = bays.filter((bay) => Math.abs(bay.z - road - side * 5.9) < .1);
      if (!row.length) continue;
      const z = road + side * 5.9, from = row[0].x - SW / 2, to = row[row.length - 1].x + SW / 2;
      for (let x = from; x <= to + .1; x += SW) stroke([x, z - SD / 2 + .15], [x, z + SD / 2 - .15]);
      stroke([from, z + side * (SD / 2 - .15)], [to, z + side * (SD / 2 - .15)]);
    }
    pen.setLineDash([1.1, 1.1]); pen.globalAlpha = .55; roads.forEach((road) => stroke([-half + .3, road], [half - .3, road])); stroke([drive, -14], [drive, z1 - 4]); pen.setLineDash([]); pen.globalAlpha = .8;
    const arrow = (x: number, z: number, turn: number) => { pen.save(); pen.translate(x, z); pen.rotate(turn); pen.fillStyle = line; pen.beginPath(); ([[0, -1.1], [.55, -.1], [.16, -.1], [.16, 1], [-.16, 1], [-.16, -.1], [-.55, -.1]] as const).forEach(([a, b], index) => index ? pen.lineTo(a, b) : pen.moveTo(a, b)); pen.fill(); pen.restore(); };
    roads.forEach((road, index) => { arrow(drive - 1.05, road + (index % 2 ? -3.3 : 3.9), 0); if (index) arrow(drive + 1.05, road - 7.3, Math.PI); arrow(-5, road - 1.4, Math.PI / 2); arrow(5, road + 1.4, -Math.PI / 2); });
    pen.globalAlpha = 1; pen.fillStyle = line; for (let index = 0; index < 6; index++) pen.fillRect(-2.1 + index * .75, -20.6, .42, 2);
    pen.fillStyle = night ? "#3A3548" : "#D6D2DF"; area(-2.6, -23.4, 5.2, 3, .3); texture.needsUpdate = true;
  }

  /* mapa publicado: os objetos da gestão, com a luz e os carros da maquete */
  function paintScene(map: NonNullable<Plan["scene"]>, night: boolean, area: (x: number, z: number, w: number, d: number, r: number) => void) {
    if (!ground || !view) return;
    const { pen } = ground, dx = map.width / 2, dz = map.depth / 2, line = night ? "#A9A3BC" : "#fff";
    pieces.forEach((mesh) => { world.remove(mesh); mesh.dispose(); }); pieces = [];
    pen.save();
    const outline = map.shape && map.shape !== "rectangle" ? getParkingShapePolygon(map.width, map.depth, map.shape) : null;
    if (outline) { pen.beginPath(); outline.forEach(([x, z], index) => index ? pen.lineTo(x - dx, z - dz) : pen.moveTo(x - dx, z - dz)); pen.closePath(); pen.clip(); pen.fillStyle = map.ground; pen.fillRect(-dx, -dz, map.width, map.depth); }
    else { pen.fillStyle = map.ground; area(-dx, -dz, map.width, map.depth, 2.6); pen.globalCompositeOperation = "source-atop"; }
    if (map.graphic === "blueprint") { pen.strokeStyle = "#93c5fd38"; pen.lineWidth = .06; for (let x = -dx; x < dx; x += 4) { pen.beginPath(); pen.moveTo(x, -dz); pen.lineTo(x, dz); pen.stroke(); } for (let z = -dz; z < dz; z += 4) { pen.beginPath(); pen.moveTo(-dx, z); pen.lineTo(dx, z); pen.stroke(); } }
    type Batch = { shape: SceneShape; material: string; color: string; rough: number; metal: number; light?: string; list: Matrix4[] };
    const batches = new Map<string, Batch>(), dummy = new Object3D(); dummy.rotation.order = "YXZ";
    const add: SceneAdd = (shape, color, x, h, y, w, height, d, turn = 0, rough = .78, metal = .08, light, tilt = 0) => {
      const key = [shape, color, rough, metal, light].join("|");
      let batch = batches.get(key);
      if (!batch) batches.set(key, batch = { shape, material: key, color, rough, metal, light, list: [] });
      dummy.position.set(x - dx, h, y - dz); dummy.rotation.set(tilt, -turn * Math.PI / 180, 0); dummy.scale.set(Math.max(.02, w), Math.max(.02, height), Math.max(.02, d)); dummy.updateMatrix(); batch.list.push(dummy.matrix.clone());
    };
    const tints = new Map(map.sectors.map((sector) => [sector.id, sector.color]));
    for (const item of [...map.objects].sort((a, b) => Number(a.kind === "space") - Number(b.kind === "space"))) {
      const turn = item.rotation * Math.PI / 180, cos = Math.cos(turn), sin = Math.sin(turn);
      const part: ScenePart = (shape, color, x, h, z, w, height, d, extra = 0, rough = .76, metal = .08, light, tilt = 0) => add(shape, color, item.x + x * cos - z * sin, h, item.y + x * sin + z * cos, w, height, d, item.rotation + extra, rough, metal, light, tilt);
      pen.save(); pen.translate(item.x - dx, item.y - dz); pen.rotate(turn);
      if (item.kind !== "space") drawSceneObject(pen, item, add, part);
      else if (spots.has(Number(item.spaceId))) {
        const w = item.width / 2, d = item.depth / 2, tint = tints.get(item.sectorId || "");
        if (tint) { pen.fillStyle = `${tint}66`; pen.fillRect(-w, -d, w * 2, .4); }
        pen.strokeStyle = line; pen.lineWidth = .11; pen.lineCap = "round"; pen.beginPath(); pen.moveTo(-w, d - .15); pen.lineTo(-w, -d); pen.lineTo(w, -d); pen.lineTo(w, d - .15); pen.stroke();
      }
      pen.restore();
    }
    if (night) { pen.fillStyle = "rgba(9,7,17,.5)"; pen.fillRect(-dx, -dz, map.width, map.depth); }
    pen.restore();
    for (const { shape, color, rough, metal, light, list } of batches.values()) {
      const material = hold(new MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...(light ? { emissive: light, emissiveIntensity: night ? 1.4 : .35 } : {}) }));
      if (light) bulbs.push(material);
      const mesh = new InstancedMesh(solids[shape], material, list.length); list.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
      mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; world.add(mesh); pieces.push(mesh);
    }
    map.objects.filter((item) => item.kind === "lamp").slice(0, 4).forEach((item, index) => lamps[index].position.set(item.x - dx, Math.max(2, item.height - .3), item.y - dz));
  }
  const solids: Record<SceneShape, BufferGeometry> = {
    box: keep(new RoundedBoxGeometry(1, 1, 1, 2, .06)), sharpBox: keep(new BoxGeometry(1, 1, 1)), sphere: keep(new IcosahedronGeometry(1, 2)),
    cylinder: keep(new CylinderGeometry(.5, .5, 1, 12)), cone: keep(new ConeGeometry(.5, 1, 10)), prism: keep(new CylinderGeometry(.01, .72, 1, 4)),
  };

  /* situação das vagas */
  const place = new Object3D(), hidden = new Matrix4().makeScale(0, 0, 0);
  function park(spot: Spot, kind: "car" | "bike" | "cone" | "", lift: number) {
    const { bay, index } = spot, size = Math.min(1.12, bay.w / SW, bay.d / 4.9);
    place.position.set(bay.x, lift, bay.z); place.rotation.set(0, bay.a, 0); place.scale.setScalar(kind ? size : 0); place.updateMatrix();
    for (const item of fleet) { item.mesh.setMatrixAt(index, item.kind === kind ? place.matrix : hidden); item.mesh.instanceMatrix.needsUpdate = true; }
    if (!blobs) return;
    place.position.y = .03; if (kind) place.scale.set(size * (kind === "bike" ? .5 : kind === "cone" ? .4 : 1), 1, size * (kind === "bike" ? .5 : kind === "cone" ? .22 : 1)); place.updateMatrix();
    blobs.setMatrixAt(index, kind ? place.matrix : hidden); blobs.instanceMatrix.needsUpdate = true;
  }
  const colour = new Color();
  function sync() {
    if (!view || !tiles) return;
    const { marks, sel, night, motion, focus } = view, crowded = spots.size > 170 && focus === "all";
    pick.visible = false;
    for (const [id, spot] of spots) {
      const mark = marks.get(id), mine = id === sel, taken = Boolean(mark?.taken || mark?.closed), { bay, index, board } = spot;
      const key = [taken, mark?.closed, mark?.held, mark?.bike, mark?.special, mine, night, crowded].join();
      if (mine) { pick.visible = true; pick.position.set(bay.x, .027, bay.z); pick.rotation.set(0, bay.a, 0); pick.scale.set(bay.w - .22, 1, bay.d - .3); }
      if (spot.key === key) continue;
      const before = spot.key, had = spot.lift; spot.key = key;
      place.position.set(bay.x, .025, bay.z); place.rotation.set(0, bay.a, 0); place.scale.set(taken || mine ? 0 : bay.w - .22, 1, taken || mine ? 0 : bay.d - .3); place.updateMatrix();
      tiles.setMatrixAt(index, place.matrix); tiles.instanceMatrix.needsUpdate = true;
      board.visible = mine || (!taken && !crowded); board.material.map = label(bay.code, mine ? "on" : mark?.held ? "held" : mark?.special ? "special" : "", night); board.material.needsUpdate = true; board.position.y = mine ? 2.7 : .9;
      const kind = mark?.closed && !mine ? "cone" : taken || mine ? mark?.bike ? "bike" : "car" : "";
      for (const item of fleet) if (item.mesh.instanceColor) { item.mesh.setColorAt(index, colour.set(mine ? "#7430F0" : PAINTS[(index * 5 + 3) % 8])); item.mesh.instanceColor.needsUpdate = true; }
      spot.lift = kind ? 1 : 0;
      if (kind && before && !had && motion) play(620, (t) => { const u = t < .6 ? 1 - (t / .6) ** 2 : Math.sin((t - .6) / .4 * Math.PI) * .07; if (spots.get(id) === spot && spot.lift) park(spot, kind, u * 7); });
      else park(spot, kind, 0);
    }
    trail(sel);
  }
  let trailed = 0;
  function trail(id: number) {
    if (trailed === id && dots) return;
    trailed = id;
    if (dots) { world.remove(dots); dots.dispose(); dots = null; }
    const spot = spots.get(id);
    if (!spot || !view) return;
    const points = view.plan.route(spot.bay), marks: [number, number][] = [];
    let rest = 0;
    for (let index = 0; index < points.length - 1; index++) {
      const [a, b] = points[index], [x, z] = points[index + 1], length = Math.hypot(x - a, z - b);
      let at = rest;
      for (; at < length; at += .95) marks.push([a + (x - a) * at / length, b + (z - b) * at / length]);
      rest = at - length;
    }
    if (!marks.length) return;
    const mesh = dots = new InstancedMesh(dotShape, dotPaint, marks.length); mesh.frustumCulled = false; world.add(mesh);
    const show = (index: number, size: number) => { place.position.set(marks[index][0], .06, marks[index][1]); place.rotation.set(0, 0, 0); place.scale.setScalar(Math.max(.001, size)); place.updateMatrix(); mesh.setMatrixAt(index, place.matrix); };
    const total = 240 + marks.length * 22, moving = view.motion;
    marks.forEach((_, index) => show(index, moving ? .001 : 1));
    if (moving) play(total, (t) => { marks.forEach((_, index) => show(index, ease(between((t * total - index * 22) / 240, 0, 1)))); mesh.instanceMatrix.needsUpdate = true; });
  }

  /* câmera: calcula a distância exata para todos os cantos caberem */
  const hand = { az: 0, el: 0, z: 1, px: 0, pz: 0 }, eye = { x: 0, y: 0, z: 0, d: 80, az: 0, el: .8 };
  const relax = () => Object.assign(hand, { az: 0, el: 0, z: 1, px: 0, pz: 0 });
  function aim() {
    const { plan, focus, full, card } = view!, w = host!.clientWidth || 1, h = host!.clientHeight || 1, wide = w / h > 1.12, all = plan.sectors.find((sector) => sector.id === focus)?.box, box = all || plan.box;
    const long = plan.box[3] - plan.box[1] >= (plan.box[2] - plan.box[0]) * .95, turned = wide === long;
    const top = wide ? .05 : full ? .1 : .06, low = card ? 84 / h : full && !wide ? .09 : .075, left = .03, right = wide ? 54 / w : all ? .13 : .03, ratio = h * (1 - top - low) / w, tall = between((ratio - 1.05) / .7, 0, 1);
    const az = (turned ? Math.PI / 2 - .24 : .26 - tall * .13) + hand.az, el = between((wide ? between(.62 + (ratio - .45) * .95, .6, 1) : between(.62 + (ratio - .73) * .52, .6, 1.13)) + hand.el, .42, 1.5);
    const f = new Vector3(-Math.sin(az) * Math.cos(el), -Math.sin(el), -Math.cos(az) * Math.cos(el)), r = new Vector3().crossVectors(f, new Vector3(0, 1, 0)).normalize(), u = new Vector3().crossVectors(r, f);
    const tv = Math.tan(camera.fov * Math.PI / 360), th = tv * w / h, points: Vector3[] = [];
    for (const x of [box[0], box[2]]) for (const z of [box[1], box[3]]) { points.push(new Vector3(x, all ? 0 : -1, z)); if (all) points.push(new Vector3(x, 2.6, z)); }
    if (!all) plan.tall.forEach((point) => points.push(new Vector3(...point)));
    const t = new Vector3((box[0] + box[2]) / 2, 0, (box[1] + box[3]) / 2);
    let d = 60;
    for (let round = 0; round < 7; round++) {
      let west = 1e9, east = -1e9, up = -1e9, down = 1e9;
      d = 0;
      const seen = points.map((point) => { const q = point.clone().sub(t); return [q.dot(r), q.dot(u), q.dot(f)]; });
      seen.forEach(([x, y, z]) => { d = Math.max(d, Math.abs(x) / (th * (1 - left - right)) - z, Math.abs(y) / (tv * (1 - top - low)) - z); });
      seen.forEach(([x, y, z]) => { const far = d + z; west = Math.min(west, x / far / th); east = Math.max(east, x / far / th); up = Math.max(up, y / far / tv); down = Math.min(down, y / far / tv); });
      t.addScaledVector(r, ((west + east) / 2 + (right - left)) * th * d).addScaledVector(u, ((up + down) / 2 - (low - top)) * tv * d);
    }
    return { x: t.x + hand.px, y: t.y, z: t.z + hand.pz, d: d / hand.z, az, el };
  }
  function look() { camera.position.set(eye.x, eye.y, eye.z).addScaledVector(new Vector3(Math.sin(eye.az) * Math.cos(eye.el), Math.sin(eye.el), Math.cos(eye.az) * Math.cos(eye.el)), eye.d); camera.lookAt(eye.x, eye.y, eye.z); }
  let flight = 0;
  function move(smooth = true) {
    if (!host || !view) return;
    const goal = aim();
    if (!smooth || !view.motion) { flight++; Object.assign(eye, goal); look(); tick(); return; }
    const from = { ...eye }, id = ++flight;
    play(760, (t) => { if (id !== flight) return; const by = ease(t); for (const name of Object.keys(goal) as (keyof typeof goal)[]) eye[name] = from[name] + (goal[name] - from[name]) * by; look(); });
  }
  const tick = () => { if (!frame) frame = requestAnimationFrame(loop); };
  function play(ms: number, run: (t: number) => void) { steps.push({ from: performance.now(), ms, run }); tick(); }
  function loop(now: number) {
    frame = 0;
    steps = steps.filter((step) => { const t = between((now - step.from) / step.ms, 0, 1); step.run(t); return t < 1; });
    if (host?.isConnected) renderer.render(scene, camera);
    if (steps.length) tick();
  }
  function theme() {
    const { plan, night } = view!;
    paintGround(plan, night);
    slabPaint.color.set(night ? "#2B2638" : "#F4F2F8"); sky.intensity = night ? .35 : .9; sky.color.set(night ? "#8C7BD0" : "#ffffff"); sun.intensity = night ? .5 : 2.5; sun.color.set(night ? "#9C8CFF" : "#FFF3DF");
    scene.environmentIntensity = night ? .22 : .5; lamps.forEach((lamp) => { lamp.intensity = night && lamp.position.y > 0 ? 46 : 0; }); bulb.emissiveIntensity = night ? 2.4 : 0; bulbs.forEach((item) => { item.emissiveIntensity = night ? 1.4 : .35; });
    glow.emissiveIntensity = night ? 1.1 : .05; wall.color.set(night ? "#A79FC0" : "#F8F6FC"); headPaint.emissiveIntensity = night ? .9 : .3; renderer.toneMappingExposure = night ? 1.15 : 1.02; blobPaint.opacity = night ? .8 : .6; tilePaint.color.set(night ? "#3A3350" : "#8C86A3");
  }

  /* gestos: um dedo gira, dois dedos aproximam; a página continua rolando fora da tela cheia */
  const fingers = new Map<number, [number, number]>();
  let moved = 0, spread = 0, centre: [number, number] = [0, 0], last = 0;
  function find(event: PointerEvent) {
    const box = canvas.getBoundingClientRect();
    ray.setFromCamera(new Vector2((event.clientX - box.left) / box.width * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1), camera);
    const board = ray.intersectObjects([...spots.values()].map((spot) => spot.board).filter((item) => item.visible), false)[0];
    if (board) return Number(board.object.userData.id);
    const { origin, direction } = ray.ray, reach = (.2 - origin.y) / direction.y, x = origin.x + direction.x * reach, z = origin.z + direction.z * reach;
    for (const [id, { bay }] of spots) { const dx = x - bay.x, dz = z - bay.z, cos = Math.cos(bay.a), sin = Math.sin(bay.a); if (Math.abs(dx * cos - dz * sin) <= bay.w / 2 && Math.abs(dx * sin + dz * cos) <= bay.d / 2) return id; }
    return 0;
  }
  const down = (event: PointerEvent) => { fingers.set(event.pointerId, [event.clientX, event.clientY]); moved = 0; spread = 0; try { canvas.setPointerCapture(event.pointerId); } catch { /* O ponteiro já saiu. */ } };
  const drag = (event: PointerEvent) => {
    const from = fingers.get(event.pointerId);
    if (!view || !host) return;
    if (!from) { if (event.pointerType === "mouse") canvas.style.cursor = !view.quiet && find(event) ? "pointer" : "grab"; return; }
    const dx = event.clientX - from[0], dy = event.clientY - from[1];
    moved += Math.abs(dx) + Math.abs(dy); fingers.set(event.pointerId, [event.clientX, event.clientY]);
    if (moved < 7) return;
    if (fingers.size === 1) { hand.az = between(hand.az - dx * .006, -.95, .95); if (view.full || event.pointerType === "mouse") hand.el = between(hand.el + dy * .004, -.4, .62); }
    else {
      const [a, b] = [...fingers.values()], gap = Math.hypot(a[0] - b[0], a[1] - b[1]), here: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], [x0, z0, x1, z1] = view.plan.box;
      if (spread) {
        hand.z = between(hand.z * gap / spread, .9, 6);
        const speed = eye.d * .0011, mx = here[0] - centre[0], my = here[1] - centre[1], sin = Math.sin(eye.az), cos = Math.cos(eye.az);
        hand.px = between(hand.px - (cos * mx + sin * my) * speed, -(x1 - x0) * .44, (x1 - x0) * .44); hand.pz = between(hand.pz - (-sin * mx + cos * my) * speed, -(z1 - z0) * .43, (z1 - z0) * .43);
      }
      spread = gap; centre = here;
    }
    move(false);
  };
  const up = (event: PointerEvent) => {
    const held = fingers.delete(event.pointerId);
    spread = 0;
    if (!held || event.type !== "pointerup" || moved >= 7 || !view) return;
    const id = find(event);
    if (id) { if (!view.quiet) view.onPick(id); return; }
    const now = performance.now();
    if (now - last < 320) { if (hand.z > 1.2) reset(); else zoom(1.7); }
    last = now;
  };
  const wheelTurn = (event: WheelEvent) => { if (!view?.full && !event.ctrlKey) return; event.preventDefault(); hand.z = between(hand.z * Math.exp(-event.deltaY * .0012), .9, 6); move(false); };
  canvas.addEventListener("pointerdown", down); canvas.addEventListener("pointermove", drag); canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up); canvas.addEventListener("wheel", wheelTurn, { passive: false });
  const reset = () => { relax(); move(); }, zoom = (by: number) => { hand.z = between(hand.z * by, .9, 6); move(); };

  let width = 0, height = 0, first = true;
  const watch = new ResizeObserver(() => measure());
  function measure() {
    if (!host?.isConnected) return;
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h || (w === width && h === height)) return;
    width = w; height = h; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); move(false);
  }
  return {
    reset, zoom,
    topo() { hand.el = hand.el > .4 ? 0 : .62; hand.az = 0; move(); },
    attach(next, now) {
      const before = view, fresh = before?.plan.key !== now.plan.key; view = now;
      if (fresh) { build(now.plan); trailed = 0; relax(); }
      if (fresh || before?.night !== now.night) theme();
      if (first && now.motion) canvas.animate([{ opacity: 0, transform: "scale(1.06)" }, { opacity: 1, transform: "none" }], { duration: 700, easing: "cubic-bezier(.2,.8,.2,1)" });
      first = false; canvas.style.cssText = `width:100%;height:100%;display:block;outline:0;cursor:grab;touch-action:${now.full ? "none" : "pan-y"}`;
      if (host !== next) { watch.disconnect(); host = next; next.prepend(canvas); watch.observe(next); width = 0; }
      sync();
      const measured = width; measure();
      const turned = before?.focus !== now.focus;
      if (turned) relax();
      if (measured || turned || before?.card !== now.card) move(!fresh && (turned || before?.card !== now.card));
      tick();
    },
    dispose() {
      cancelAnimationFrame(frame); frame = 0; steps = []; watch.disconnect(); canvas.remove(); host = null; view = null;
      for (const spot of spots.values()) spot.board.material.dispose();
      [...fleet.map((item) => item.mesh), ...pieces, tiles, blobs, dots, ...local, ...labels.values(), ...bin].forEach((item) => item?.dispose());
      renderer.dispose(); renderer.forceContextLoss();
    },
  };
}
