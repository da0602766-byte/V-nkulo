import { sceneBounds, sceneObjectsOverlap, type ParkingScene, type SceneObject } from "./parking-scene";

/** Contas do editor do mapa, sem tela: ímã, redimensionar, alinhar, distribuir e repetir. */
export type Guide = { axis: "x" | "y"; at: number; from: number; to: number };
export type Handle = "side" | "end" | "corner";
export type Align = "left" | "center" | "right" | "top" | "middle" | "bottom";

const round = (value: number) => Math.round(value * 10) / 10 || 0;
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(Math.max(low, high), value));

export type Box = { left: number; right: number; top: number; bottom: number };
export function groupBox(objects: readonly SceneObject[]): Box {
  const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  for (const object of objects) {
    const { x, y } = sceneBounds(object);
    box.left = Math.min(box.left, object.x - x); box.right = Math.max(box.right, object.x + x);
    box.top = Math.min(box.top, object.y - y); box.bottom = Math.max(box.bottom, object.y + y);
  }
  return box;
}

/** Ímã: encosta ou alinha o grupo com o vizinho mais próximo e devolve as linhas de guia. */
export function magnet(scene: ParkingScene, ids: readonly string[], dx: number, dy: number, reach = 0.6): { dx: number; dy: number; guides: Guide[] } {
  const moving = new Set(ids), group = scene.objects.filter((object) => moving.has(object.id) && !object.locked);
  if (!group.length) return { dx, dy, guides: [] };
  const box = groupBox(group), others = scene.objects.filter((object) => !moving.has(object.id) && object.kind !== "road").map((object) => groupBox([object]));
  const guides: Guide[] = [];
  const solve = (axis: "x" | "y", delta: number, cross: number) => {
    const [low, high, near, far] = axis === "x" ? (["left", "right", "top", "bottom"] as const) : (["top", "bottom", "left", "right"] as const);
    const start = box[low] + delta, end = box[high] + delta, middle = (start + end) / 2, from = box[near] + cross, to = box[far] + cross;
    let best = reach, shift = 0, hit: Box | null = null, at = 0;
    for (const other of others) {
      // Só conta quem está por perto: alinhar com algo do outro lado do terreno atrapalha mais do que ajuda.
      if (Math.max(other[near] - to, from - other[far]) > 14) continue;
      const centre = (other[low] + other[high]) / 2;
      for (const [mine, theirs] of [[middle, centre], [start, other[low]], [end, other[high]], [start, other[high]], [end, other[low]]]) {
        const gap = Math.abs(theirs - mine);
        if (gap < best - 1e-6) { best = gap; shift = theirs - mine; hit = other; at = theirs; }
      }
    }
    if (hit) guides.push({ axis, at, from: Math.min(from, hit[near]), to: Math.max(to, hit[far]) });
    return delta + shift;
  };
  const x = solve("x", dx, dy), y = solve("y", dy, x);
  return { dx: x, dy: y, guides };
}

/** Redimensiona segurando o lado oposto no lugar. `px` e `py` são o ponto do cursor no terreno. */
export function resizeObject(object: SceneObject, handle: Handle, px: number, py: number, step: number) {
  const turn = object.rotation * Math.PI / 180, cos = Math.cos(turn), sin = Math.sin(turn), lx = (px - object.x) * cos + (py - object.y) * sin, ly = -(px - object.x) * sin + (py - object.y) * cos;
  const size = (value: number) => round(clamp(Math.round(value / step) * step, 0.5, 120));
  const width = handle === "end" ? object.width : size(lx + object.width / 2), depth = handle === "side" ? object.depth : size(ly + object.depth / 2);
  const mx = (width - object.width) / 2, my = (depth - object.depth) / 2;
  return { width, depth, x: round(object.x + mx * cos - my * sin), y: round(object.y + mx * sin + my * cos) };
}

const replace = (scene: ParkingScene, next: Map<string, Partial<SceneObject>>): ParkingScene => ({ ...scene, objects: scene.objects.map((object) => next.has(object.id) && !object.locked ? { ...object, ...next.get(object.id) } : object) });

/** Alinha pelas bordas reais, já contando o giro de cada item. */
export function alignObjects(scene: ParkingScene, ids: readonly string[], to: Align): ParkingScene {
  const group = scene.objects.filter((object) => ids.includes(object.id));
  if (group.length < 2) return scene;
  const box = groupBox(group), next = new Map<string, Partial<SceneObject>>();
  for (const object of group) {
    const { x, y } = sceneBounds(object);
    next.set(object.id, to === "left" ? { x: round(box.left + x) } : to === "right" ? { x: round(box.right - x) } : to === "center" ? { x: round((box.left + box.right) / 2) }
      : to === "top" ? { y: round(box.top + y) } : to === "bottom" ? { y: round(box.bottom - y) } : { y: round((box.top + box.bottom) / 2) });
  }
  return replace(scene, next);
}

/** Deixa o mesmo vão entre os itens. Sem espaço, encosta um no outro a partir do primeiro. */
export function distributeObjects(scene: ParkingScene, ids: readonly string[], axis: "x" | "y"): ParkingScene {
  const group = scene.objects.filter((object) => ids.includes(object.id)).sort((a, b) => a[axis] - b[axis]);
  if (group.length < 3) return scene;
  const half = (object: SceneObject) => sceneBounds(object)[axis], first = group[0], last = group[group.length - 1];
  const start = first[axis] - half(first), room = last[axis] + half(last) - start, used = group.reduce((sum, object) => sum + half(object) * 2, 0), gap = Math.max(0, (room - used) / (group.length - 1));
  const next = new Map<string, Partial<SceneObject>>();
  let at = start;
  for (const object of group) { next.set(object.id, { [axis]: round(clamp(at + half(object), half(object), (axis === "x" ? scene.width : scene.depth) - half(object))) }); at += half(object) * 2 + gap; }
  return replace(scene, next);
}

/** Onde cai a cópia: o primeiro lugar livre seguindo a fileira e, sem espaço nela, ao lado. */
export function repeatOffset(scene: ParkingScene, objects: readonly SceneObject[]): { dx: number; dy: number } {
  const box = groupBox(objects), one = objects.length === 1 ? objects[0] : null, turn = one ? one.rotation * Math.PI / 180 : 0, others = scene.objects.filter((object) => object.kind === "space" || (object.kind !== "road" && object.height > 0.1));
  const reach = one ? one.width : box.right - box.left, deep = one ? one.depth : box.bottom - box.top, along = [reach * Math.cos(turn), reach * Math.sin(turn)], across = [-deep * Math.sin(turn), deep * Math.cos(turn)];
  const fits = (dx: number, dy: number) => box.left + dx >= -0.05 && box.right + dx <= scene.width + 0.05 && box.top + dy >= -0.05 && box.bottom + dy <= scene.depth + 0.05;
  for (const [x, y] of [along, along.map((value) => -value), across, across.map((value) => -value)]) for (let turns = 1; turns <= 40; turns++) {
    const dx = round(x * turns), dy = round(y * turns); if (!fits(dx, dy)) break;
    if (!objects.some((object) => others.some((other) => sceneObjectsOverlap({ ...object, x: object.x + dx, y: object.y + dy }, other)))) return { dx, dy };
  }
  return { dx: 0, dy: 0 };
}

/** Gira o grupo inteiro em volta do próprio centro. */
export function turnObjects(scene: ParkingScene, ids: readonly string[], degrees: number): ParkingScene {
  const group = scene.objects.filter((object) => ids.includes(object.id) && !object.locked);
  if (!group.length) return scene;
  const box = groupBox(group), cx = (box.left + box.right) / 2, cy = (box.top + box.bottom) / 2, turn = degrees * Math.PI / 180, cos = Math.cos(turn), sin = Math.sin(turn);
  return replace(scene, new Map(group.map((object) => {
    const x = object.x - cx, y = object.y - cy;
    return [object.id, { rotation: ((Math.round(object.rotation + degrees) % 360) + 360) % 360, ...(group.length > 1 ? { x: round(clamp(cx + x * cos - y * sin, 0, scene.width)), y: round(clamp(cy + x * sin + y * cos, 0, scene.depth)) } : {}) }];
  })));
}

export const metres = (value: number) => `${(Math.round(value * 10) / 10).toLocaleString("pt-BR")} m`;
