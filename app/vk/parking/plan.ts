import { getCatalogItemByKey } from "../../lib/parking-catalog";
import type { ParkingScene, SceneObject } from "../../lib/parking-scene";
import type { ParkingSector, Space } from "../../components/parking/types";

/** Terreno que a maquete desenha, em metros aproximados e centrado em x = 0. */
export type Box = [x0: number, z0: number, x1: number, z1: number];
export type Bay = { id: number; code: string; x: number; z: number; /** Giro em radianos; com 0 a entrada da vaga fica em +z. */ a: number; w: number; d: number; sector: string };
export type Point = [x: number, z: number];
export type Plan = {
  key: string; box: Box; bays: Bay[]; sectors: { id: string; name: string; box: Box }[];
  /** Pontos altos que também precisam caber na tela. */
  tall: [x: number, y: number, z: number][];
  /** Mapa publicado pela gestão; sem ele, a maquete padrão. */
  scene: ParkingScene | null;
  cols: number; roads: number[];
  /** Do mais perto para o mais longe da entrada. */
  rank: (bay: Bay) => number;
  /** Só há distância quando a gestão desenhou o terreno. */
  meters: (bay: Bay) => number | null;
  route: (bay: Bay) => Point[];
};

export const SW = 2.7, SD = 5.2;
const FIRST = -9.9, STEP = 19.2, SIDE = 5.9, NORTH = -30;

export function makePlan(sectors: ParkingSector[], scene: ParkingScene | null): Plan {
  return scene && scene.objects.some((item) => item.kind === "space" && item.spaceId) ? published(sectors, scene) : standard(sectors);
}

/**
 * Maquete padrão: templo ao fundo, ruas com uma fileira de cada lado e a
 * portaria na frente. Cada setor ocupa fileiras seguidas; a largura é a que
 * deixa o terreno mais perto da proporção da tela e com menos vagas vazias.
 */
function standard(sectors: ParkingSector[]): Plan {
  const used = sectors.filter((sector) => sector.spaces.length), total = used.reduce((sum, sector) => sum + sector.spaces.length, 0);
  let cols = 6, best = Infinity;
  for (let option = 6; option <= 24; option++) {
    const rows = used.reduce((sum, sector) => sum + Math.ceil(sector.spaces.length / option), 0) || 1, streets = Math.ceil(rows / 2);
    const score = Math.abs(Math.log((51 + (streets - 2) * STEP) / (27 + (option - 6) * SW) / 1.89)) + .3 * (1 - total / (streets * 2 * option));
    if (score < best - .001) { best = score; cols = option; }
  }
  const half = cols / 2 * SW, west = -(half + 5.4), east = half + 5.4, drive = west + 2.8;
  const bays: Bay[] = [], roads: number[] = [], areas: Plan["sectors"] = [];
  let next = 0;
  for (const sector of used) {
    const first = next, count = Math.ceil(sector.spaces.length / cols);
    for (let row = 0; row < count; row++, next++) {
      const street = Math.floor(next / 2), south = next % 2 === 1, road = roads[street] = FIRST + street * STEP;
      const line = sector.spaces.slice(row * cols, (row + 1) * cols);
      line.forEach((space, at) => bays.push({ id: space.id, code: space.codigo, x: (at - (line.length - 1) / 2) * SW, z: road + (south ? SIDE : -SIDE), a: south ? Math.PI : 0, w: SW, d: SD, sector: sector.id }));
    }
    // A primeira e a última fileira do setor, com a rua de cada uma por perto.
    areas.push({ id: sector.id, name: sector.name, box: [west + .5, roads[Math.floor(first / 2)] - (first % 2 ? 3.6 : first ? 10.7 : 8.9), half + 1.1, next - 1] });
  }
  for (const area of areas) { const last = area.box[3], road = roads[Math.floor(last / 2)]; area.box[3] = road + (last % 2 ? (last < next - 1 ? 9.3 : 8.9) : 3.6); }
  const south = (roads[roads.length - 1] ?? FIRST) + 11.7;
  const rank = (bay: Bay) => Math.hypot(bay.x, bay.z + 22);
  return {
    key: `padrao:${cols}:${used.map((sector) => `${sector.id}=${sector.spaces.map((space) => `${space.id}${space.codigo}`).join()}`).join("|")}`,
    box: [west, NORTH, east, south], bays, sectors: areas, scene: null, cols, roads, rank, meters: () => null,
    tall: [[7.3, 13, -25.2], [-5.6, 5, -28]],
    route: (bay) => {
      const flip = Math.abs(bay.a) > 1, road = bay.z + (flip ? -SIDE : SIDE);
      return [[drive, south - .6], [drive, road], [bay.x, road], [bay.x, bay.z + (flip ? -1 : 1) * SD * .42]];
    },
  };
}

const TEMPLE = ["church", "chapel", "hall"];
const spin = (item: SceneObject) => item.rotation * Math.PI / 180;
/** O mapa que a gestão desenhou no editor, com os objetos dela. */
function published(sectors: ParkingSector[], scene: ParkingScene): Plan {
  const dx = scene.width / 2, dz = scene.depth / 2;
  const known = new Map<number, Space>(sectors.flatMap((sector) => sector.spaces.map((space) => [space.id, space] as const)));
  const home = new Map(sectors.flatMap((sector) => sector.spaces.map((space) => [space.id, sector.id] as const)));
  const bays = scene.objects.flatMap((item): Bay[] => {
    const space = item.kind === "space" ? known.get(Number(item.spaceId)) : undefined;
    return space ? [{ id: space.id, code: space.codigo, x: item.x - dx, z: item.y - dz, a: -spin(item), w: item.width, d: item.depth, sector: home.get(space.id)! }] : [];
  });
  const areas = sectors.flatMap((sector): Plan["sectors"] => {
    const own = bays.filter((bay) => bay.sector === sector.id);
    if (!own.length) return [];
    const reach = 4;
    return [{ id: sector.id, name: sector.name, box: [Math.min(...own.map((bay) => bay.x)) - reach, Math.min(...own.map((bay) => bay.z)) - reach, Math.max(...own.map((bay) => bay.x)) + reach, Math.max(...own.map((bay) => bay.z)) + reach] }];
  });
  const gate = scene.objects.filter((item) => item.kind === "gate").sort((a, b) => edge(a, scene) - edge(b, scene))[0];
  const temple = scene.objects.filter((item) => item.kind === "building")
    .sort((a, b) => Number(TEMPLE.includes(getCatalogItemByKey(b.catalogId)?.shapeType || "")) - Number(TEMPLE.includes(getCatalogItemByKey(a.catalogId)?.shapeType || "")) || b.width * b.depth - a.width * a.depth)[0];
  const door: Point | null = temple ? [temple.x - dx - Math.sin(spin(temple)) * temple.depth / 2, temple.y - dz + Math.cos(spin(temple)) * temple.depth / 2] : gate ? [gate.x - dx, gate.y - dz] : null;
  const start: Point = gate ? [gate.x - dx, gate.y - dz] : [0, dz - 1];
  const rank = (bay: Bay) => door ? Math.hypot(bay.x - door[0], bay.z - door[1]) : 0;
  return {
    key: `cena:${JSON.stringify(scene)}:${bays.map((bay) => `${bay.id}${bay.code}`).join()}`,
    box: [-dx, -dz, dx, dz], bays, sectors: areas, scene, cols: 6, roads: [], rank,
    meters: (bay) => door ? Math.max(1, Math.round(rank(bay))) : null,
    tall: scene.objects.filter((item) => item.height > 2.6).sort((a, b) => b.height - a.height).slice(0, 60).map((item) => [item.x - dx, item.height, item.y - dz]),
    route: (bay) => walk(scene, bay, start),
  };
}
const edge = (item: SceneObject, scene: ParkingScene) => Math.min(item.x, item.y, scene.width - item.x, scene.depth - item.y);

/** Caminho da entrada até a vaga, pelas ruas e sem atravessar vagas, muros ou canteiros. */
function walk(scene: ParkingScene, bay: Bay, start: Point): Point[] {
  const size = Math.max(1, Math.max(scene.width, scene.depth) / 96), cols = Math.ceil(scene.width / size), rows = Math.ceil(scene.depth / size);
  const dx = scene.width / 2, dz = scene.depth / 2, cost = new Float32Array(cols * rows).fill(2.2);
  const fill = (item: SceneObject, value: number) => {
    const cos = Math.cos(spin(item)), sin = Math.sin(spin(item)), reach = Math.hypot(item.width, item.depth) / 2;
    for (let row = Math.max(0, Math.floor((item.y - reach) / size)); row <= Math.min(rows - 1, Math.floor((item.y + reach) / size)); row++)
      for (let col = Math.max(0, Math.floor((item.x - reach) / size)); col <= Math.min(cols - 1, Math.floor((item.x + reach) / size)); col++) {
        const x = (col + .5) * size - item.x, y = (row + .5) * size - item.y;
        if (Math.abs(x * cos + y * sin) <= item.width / 2 && Math.abs(y * cos - x * sin) <= item.depth / 2) cost[row * cols + col] = value;
      }
  };
  scene.objects.filter((item) => item.kind === "road").forEach((item) => fill(item, 1));
  for (const item of scene.objects) {
    if (["road", "crosswalk", "arrow", "gate", "lamp", "sign"].includes(item.kind) || item.spaceId === bay.id) continue;
    if (/canopy|pergola|tent|portal|bump|ramp|gate/.test(getCatalogItemByKey(item.catalogId)?.shapeType || "")) continue;
    fill(item, 0);
  }
  const cell = ([x, z]: Point) => Math.max(0, Math.min(rows - 1, Math.floor((z + dz) / size))) * cols + Math.max(0, Math.min(cols - 1, Math.floor((x + dx) / size)));
  const mouth: Point = [bay.x + Math.sin(bay.a) * bay.d * .42, bay.z + Math.cos(bay.a) * bay.d * .42];
  const from = cell(start), to = cell(mouth);
  cost[from] ||= 1; cost[to] ||= 1;
  const seen = new Float32Array(cols * rows).fill(Infinity), back = new Int32Array(cols * rows).fill(-1), heap: [number, number][] = [[0, from]];
  seen[from] = 0;
  while (heap.length) {
    const [spent, at] = take(heap);
    if (at === to) break;
    if (spent > seen[at]) continue;
    const row = Math.floor(at / cols), col = at % cols;
    for (let r = -1; r <= 1; r++) for (let c = -1; c <= 1; c++) {
      if ((!r && !c) || row + r < 0 || row + r >= rows || col + c < 0 || col + c >= cols) continue;
      const next = at + r * cols + c;
      // Na diagonal, os dois vizinhos precisam estar livres para não cortar quina.
      if (!cost[next] || (r && c && (!cost[at + r * cols] || !cost[at + c]))) continue;
      const total = spent + cost[next] * (r && c ? 1.414 : 1);
      if (total < seen[next]) { seen[next] = total; back[next] = at; put(heap, [total, next]); }
    }
  }
  if (from !== to && back[to] < 0) return [];
  const cells: number[] = [];
  for (let at = to; at >= 0 && cells.length < cols * rows; at = back[at]) cells.unshift(at);
  const points = cells.map((at): Point => [(at % cols + .5) * size - dx, (Math.floor(at / cols) + .5) * size - dz]);
  points[0] = start; points[points.length - 1] = mouth;
  return points.filter((point, index) => {
    const before = points[index - 1], after = points[index + 1];
    return !before || !after || Math.abs((point[0] - before[0]) * (after[1] - point[1]) - (point[1] - before[1]) * (after[0] - point[0])) > .001;
  });
}
function put(heap: [number, number][], item: [number, number]) {
  heap.push(item);
  for (let at = heap.length - 1; at > 0;) {
    const up = (at - 1) >> 1;
    if (heap[up][0] <= heap[at][0]) break;
    [heap[up], heap[at]] = [heap[at], heap[up]]; at = up;
  }
}
function take(heap: [number, number][]) {
  const top = heap[0], last = heap.pop()!;
  if (heap.length) {
    heap[0] = last;
    for (let at = 0; ;) {
      let low = at;
      for (const child of [at * 2 + 1, at * 2 + 2]) if (child < heap.length && heap[child][0] < heap[low][0]) low = child;
      if (low === at) break;
      [heap[low], heap[at]] = [heap[at], heap[low]]; at = low;
    }
  }
  return top;
}
