/** Shared, serializable scene model. Coordinates are drawing units, not surveyed metres. */
export const SCENE_KINDS = [
  "space",
  "road",
  "tree",
  "planter",
  "lamp",
  "sign",
  "gate",
  "building",
  "wall",
  "crosswalk",
  "arrow",
] as const;
export type SceneKind = (typeof SCENE_KINDS)[number];
export const SCENE_LABELS: Record<SceneKind, string> = {
  space: "Vaga",
  road: "Piso / corredor",
  tree: "Árvore",
  planter: "Canteiro",
  lamp: "Poste",
  sign: "Placa",
  gate: "Entrada / saída",
  building: "Construção",
  wall: "Muro",
  crosswalk: "Faixa de pedestres",
  arrow: "Seta",
};
export type SceneObject = {
  id: string;
  kind: SceneKind;
  name: string;
  x: number;
  y: number;
  width: number;
  depth: number;
  height: number;
  rotation: number;
  color: string;
  locked: boolean;
  sectorId?: string;
  spaceId?: number;
  spaceType?: string;
};
export type SceneSector = {
  id: string;
  dbId?: number;
  name: string;
  color: string;
};
export const SCENE_SHAPES = [
  "rectangle",
  "l-shape",
  "u-shape",
  "t-shape",
  "arena",
  "corner-cut",
] as const;
export type ParkingShape = (typeof SCENE_SHAPES)[number];
export const SCENE_SHAPE_LABELS: Record<ParkingShape, string> = {
  rectangle: "Retangular clássico",
  "l-shape": "Formato em L",
  "u-shape": "Formato em U (Pátio)",
  "t-shape": "Formato em T",
  arena: "Arena / Cinema (Chanfrado)",
  "corner-cut": "Esquina recortada",
};

export const GRAPHIC_THEMES = [
  "asphalt",
  "concrete",
  "cinema",
  "blueprint",
  "eco",
] as const;
export type GraphicTheme = (typeof GRAPHIC_THEMES)[number];
export const GRAPHIC_THEME_PRESETS: Record<
  GraphicTheme,
  { label: string; ground: string; light: number; sky: string; line: string }
> = {
  asphalt: {
    label: "Asfalto padrão",
    ground: "#424753",
    light: 1,
    sky: "#f1f1f8",
    line: "#f2f2ee",
  },
  concrete: {
    label: "Concreto claro",
    ground: "#8c939e",
    light: 1.25,
    sky: "#f6f7fb",
    line: "#ffffff",
  },
  cinema: {
    label: "Sala de Cinema / Noite",
    ground: "#1d1b2e",
    light: 0.78,
    sky: "#141225",
    line: "#c4b5fd",
  },
  blueprint: {
    label: "Planta Técnica (CAD)",
    ground: "#16355c",
    light: 1.15,
    sky: "#0f2440",
    line: "#93c5fd",
  },
  eco: {
    label: "Pátio Arborizado",
    ground: "#4d594a",
    light: 1.15,
    sky: "#eef5ec",
    line: "#f4f7f2",
  },
};

export type ParkingScene = {
  schema: 1;
  name: string;
  width: number;
  depth: number;
  ground: string;
  light: number;
  angle: number;
  shape?: ParkingShape;
  graphic?: GraphicTheme;
  sectors: SceneSector[];
  objects: SceneObject[];
};
export type SceneSpace = {
  id: number;
  codigo: string;
  tipo: string;
  setor_id: number;
  setor_nome: string;
  setor_cor: string;
  posicao_x: number;
  posicao_y: number;
  scene_key?: string | null;
};
const color = /^#[0-9a-f]{6}$/i;
const key = /^[a-zA-Z0-9_-]{1,80}$/;

export function getParkingShapePolygon(
  width: number,
  depth: number,
  shape: ParkingShape = "rectangle",
): Array<[number, number]> {
  const w = width;
  const d = depth;
  switch (shape) {
    case "l-shape":
      return [
        [0, 0],
        [w * 0.62, 0],
        [w * 0.62, d * 0.42],
        [w, d * 0.42],
        [w, d],
        [0, d],
      ];
    case "u-shape":
      return [
        [0, 0],
        [w * 0.32, 0],
        [w * 0.32, d * 0.4],
        [w * 0.68, d * 0.4],
        [w * 0.68, 0],
        [w, 0],
        [w, d],
        [0, d],
      ];
    case "t-shape":
      return [
        [0, 0],
        [w, 0],
        [w, d * 0.46],
        [w * 0.76, d * 0.46],
        [w * 0.76, d],
        [w * 0.24, d],
        [w * 0.24, d * 0.46],
        [0, d * 0.46],
      ];
    case "arena": {
      const c = Math.min(w, d) * 0.18;
      return [
        [c, 0],
        [w - c, 0],
        [w, c],
        [w, d - c * 0.5],
        [w - c * 0.5, d],
        [c * 0.5, d],
        [0, d - c * 0.5],
        [0, c],
      ];
    }
    case "corner-cut": {
      const c = Math.min(w, d) * 0.3;
      return [
        [0, 0],
        [w - c, 0],
        [w, c],
        [w, d],
        [0, d],
      ];
    }
    default:
      return [
        [0, 0],
        [w, 0],
        [w, d],
        [0, d],
      ];
  }
}

export function isPointInsideShape(
  x: number,
  y: number,
  width: number,
  depth: number,
  shape: ParkingShape = "rectangle",
): boolean {
  if (x < 0 || y < 0 || x > width || y > depth) return false;
  if (shape === "rectangle") return true;
  const poly = getParkingShapePolygon(width, depth, shape);
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect =
      yi > y !== yj > y &&
      x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}
export function newSceneObject(
  kind: SceneKind,
  id: string,
  x = 12,
  y = 12,
): SceneObject {
  const sizes: Record<SceneKind, number[]> = {
    space: [3, 5.5, 0.04],
    road: [14, 7, 0.03],
    tree: [3, 3, 5],
    planter: [7, 2, 0.4],
    lamp: [0.35, 0.35, 6],
    sign: [2, 0.25, 2.5],
    gate: [5, 0.3, 1.5],
    building: [9, 7, 4],
    wall: [8, 0.4, 1.5],
    crosswalk: [5, 3, 0.05],
    arrow: [1.2, 3, 0.06],
  };
  const [width, depth, height] = sizes[kind];
  return {
    id,
    kind,
    name: SCENE_LABELS[kind],
    x,
    y,
    width,
    depth,
    height,
    rotation: 0,
    color:
      kind === "tree" || kind === "planter"
        ? "#54864b"
        : kind === "road"
          ? "#454a55"
          : "#e4e7ee",
    locked: false,
    ...(kind === "space" ? { spaceType: "COMUM" } : {}),
  };
}
export function seedParkingScene(
  spaces: SceneSpace[],
  sectors: { id: number; nome: string; cor: string }[] = [],
): ParkingScene {
  const groups = new Map<number, SceneSector>();
  sectors.forEach((s) =>
    groups.set(s.id, {
      id: `s${s.id}`,
      dbId: s.id,
      name: s.nome,
      color: s.cor,
    }),
  );
  spaces.forEach((s) =>
    groups.set(s.setor_id, {
      id: `s${s.setor_id}`,
      dbId: s.setor_id,
      name: s.setor_nome,
      color: s.setor_cor || "#5b2fc4",
    }),
  );
  const objects: SceneObject[] = [];
  let offset = 8,
    extent = 40;
  for (const sector of groups.values()) {
    const rows = spaces.filter((s) => s.setor_id === sector.dbId);
    const custom =
      new Set(rows.map((s) => `${s.posicao_x},${s.posicao_y}`)).size ===
      rows.length;
    let bottom = offset + 12;
    rows.forEach((s, i) => {
      const x = custom ? s.posicao_x * 0.1 + 8 : 8 + (i % 8) * 4;
      const y = custom
        ? s.posicao_y * 0.1 + offset
        : offset + Math.floor(i / 8) * 13;
      objects.push({
        ...newSceneObject("space", `v${s.id}`, x, y),
        name: s.codigo,
        spaceId: s.id,
        sectorId: sector.id,
        spaceType: s.tipo,
      });
      bottom = Math.max(bottom, y + 8);
      extent = Math.max(extent, x + 8);
    });
    offset = bottom + 8;
  }
  const width = Math.min(1400, extent),
    depth = Math.min(1400, Math.max(32, offset));
  // A light, editable perimeter gives imported layouts context without moving bays.
  for (let y = 6; y < depth - 5; y += 12)
    for (const x of [2.5, width - 2.5]) {
      objects.push({
        ...newSceneObject("planter", `garden-${objects.length}`, x, y),
        width: 3,
        depth: 7,
        color: "#b8c0b8",
      });
      objects.push({
        ...newSceneObject("tree", `tree-${objects.length}`, x, y),
        width: 2.8,
        depth: 2.8,
      });
    }
  objects.push(
    {
      ...newSceneObject("gate", "entry", width / 2, depth - 2),
      name: "ENTRADA",
      color: "#ece6cf",
    },
    {
      ...newSceneObject("crosswalk", "walk", width / 2, depth - 6),
      width: 6,
      depth: 2,
    },
  );
  for (const x of [6, width - 6])
    objects.push({
      ...newSceneObject("lamp", `lamp-${objects.length}`, x, depth - 5),
      color: "#596477",
    });
  return {
    schema: 1,
    name: "Estacionamento",
    width,
    depth,
    ground: "#424753",
    light: 1,
    angle: 35,
    sectors: [...groups.values()],
    objects,
  };
}
export function sceneBounds(o: SceneObject) {
  const r = (o.rotation * Math.PI) / 180;
  return {
    x:
      (Math.abs(Math.cos(r)) * o.width) / 2 +
      (Math.abs(Math.sin(r)) * o.depth) / 2,
    y:
      (Math.abs(Math.sin(r)) * o.width) / 2 +
      (Math.abs(Math.cos(r)) * o.depth) / 2,
  };
}
function overlaps(a: SceneObject, b: SceneObject) {
  // Separating-axis test: rotated bays may touch, but must not overlap.
  const axes = [a.rotation, a.rotation + 90, b.rotation, b.rotation + 90].map(
    (d) => ({
      x: Math.cos((d * Math.PI) / 180),
      y: Math.sin((d * Math.PI) / 180),
    }),
  );
  const radius = (o: SceneObject, v: { x: number; y: number }) => {
    const r = (o.rotation * Math.PI) / 180;
    return (
      (Math.abs(v.x * Math.cos(r) + v.y * Math.sin(r)) * o.width) / 2 +
      (Math.abs(-v.x * Math.sin(r) + v.y * Math.cos(r)) * o.depth) / 2
    );
  };
  return axes.every(
    (v) =>
      Math.abs((a.x - b.x) * v.x + (a.y - b.y) * v.y) <
      radius(a, v) + radius(b, v) - 0.02,
  );
}
export function sceneIssues(scene: ParkingScene): string[] {
  const errors: string[] = [];
  const bays = scene.objects.filter((o) => o.kind === "space");
  const shape = scene.shape || "rectangle";
  for (const o of scene.objects) {
    const b = sceneBounds(o);
    if (
      o.x - b.x < 0 ||
      o.y - b.y < 0 ||
      o.x + b.x > scene.width ||
      o.y + b.y > scene.depth ||
      (shape !== "rectangle" &&
        !isPointInsideShape(o.x, o.y, scene.width, scene.depth, shape))
    )
      errors.push(`${o.name}: fora dos limites do formato do terreno.`);
  }
  for (let i = 0; i < bays.length; i++)
    for (let j = i + 1; j < bays.length; j++)
      if (overlaps(bays[i], bays[j]))
        errors.push(`Vagas ${bays[i].name} e ${bays[j].name} sobrepostas.`);
  return errors.slice(0, 30);
}

export type MatrixGeneratorConfig = {
  sectorId: string;
  prefix: string;
  startIndex: number;
  rows: number;
  cols: number;
  spaceType: "COMUM" | "RESERVADA" | "IDOSO" | "PCD";
  angle: 0 | 45 | 60 | 90;
  startX: number;
  startY: number;
  gapX: number;
  gapY: number;
  addAisleRoad?: boolean;
};

export function generateSpaceMatrix(
  scene: ParkingScene,
  config: MatrixGeneratorConfig,
): { scene: ParkingScene; addedIds: string[] } {
  const used = new Set(
    scene.objects.filter((o) => o.kind === "space").map((o) => o.name),
  );
  const cleanPrefix =
    config.prefix
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, "")
      .slice(0, 8) || "A";
  let num = Math.max(1, Math.floor(config.startIndex || 1));
  const rows = Math.max(1, Math.min(20, Math.floor(config.rows || 1)));
  const cols = Math.max(1, Math.min(30, Math.floor(config.cols || 1)));
  const added: SceneObject[] = [];
  const addedIds: string[] = [];
  const stepX = Math.max(3.2, 3 + (config.gapX ?? 0.6));
  const stepY = Math.max(6, 5.5 + (config.gapY ?? 6.5));

  for (let r = 0; r < rows; r++) {
    const y = Math.min(scene.depth - 3.5, Math.max(3.5, config.startY + r * stepY));
    if (config.addAisleRoad && r > 0) {
      const roadY = config.startY + (r - 0.5) * stepY;
      const roadW = Math.min(scene.width - 4, cols * stepX + 2);
      const roadX = Math.min(
        scene.width - roadW / 2 - 1,
        Math.max(roadW / 2 + 1, config.startX + ((cols - 1) * stepX) / 2),
      );
      added.push({
        ...newSceneObject("road", crypto.randomUUID(), roadX, roadY),
        name: `Corredor ${cleanPrefix}${r}`,
        width: Math.round(roadW * 10) / 10,
        depth: Math.max(4, Math.round((stepY - 5.8) * 10) / 10),
      });
    }
    for (let c = 0; c < cols; c++) {
      while (used.has(`${cleanPrefix}${String(num).padStart(2, "0")}`)) num++;
      const code = `${cleanPrefix}${String(num++).padStart(2, "0")}`.slice(0, 12);
      used.add(code);
      const x = Math.min(scene.width - 2.5, Math.max(2.5, config.startX + c * stepX));
      const id = crypto.randomUUID();
      addedIds.push(id);
      added.push({
        ...newSceneObject("space", id, Math.round(x * 10) / 10, Math.round(y * 10) / 10),
        name: code,
        sectorId: config.sectorId,
        spaceType: config.spaceType,
        rotation: config.angle,
      });
    }
  }
  return {
    scene: { ...scene, objects: [...scene.objects, ...added] },
    addedIds,
  };
}

export function autoRenumberSpaces(
  scene: ParkingScene,
  targetIds: string[],
  prefix: string,
  startIndex = 1,
): ParkingScene {
  const cleanPrefix =
    prefix
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, "")
      .slice(0, 8) || "A";
  const targetSet = new Set(targetIds);
  const used = new Set(
    scene.objects
      .filter((o) => o.kind === "space" && !targetSet.has(o.id))
      .map((o) => o.name),
  );
  const targets = scene.objects
    .filter((o) => o.kind === "space" && targetSet.has(o.id) && !o.locked)
    .sort((a, b) => (Math.abs(a.y - b.y) > 2 ? a.y - b.y : a.x - b.x));
  let num = Math.max(1, Math.floor(startIndex));
  const nextNames = new Map<string, string>();
  for (const t of targets) {
    while (used.has(`${cleanPrefix}${String(num).padStart(2, "0")}`)) num++;
    const code = `${cleanPrefix}${String(num++).padStart(2, "0")}`.slice(0, 12);
    used.add(code);
    nextNames.set(t.id, code);
  }
  return {
    ...scene,
    objects: scene.objects.map((o) =>
      nextNames.has(o.id) ? { ...o, name: nextNames.get(o.id)! } : o,
    ),
  };
}

export function fitSceneToObjects(scene: ParkingScene, margin = 6): ParkingScene {
  if (!scene.objects.length) return scene;
  const shape = scene.shape || "rectangle";
  let maxX = 24,
    maxY = 24;
  for (const o of scene.objects) {
    const b = sceneBounds(o);
    maxX = Math.max(maxX, Math.ceil(o.x + b.x + margin));
    maxY = Math.max(maxY, Math.ceil(o.y + b.y + margin));
  }
  const width = Math.min(1400, Math.max(20, maxX));
  const depth = Math.min(1400, Math.max(20, maxY));
  const targetX = width * 0.45;
  const targetY = depth * 0.68;
  const objects = scene.objects.map((o) => {
    const b = sceneBounds(o);
    let nx = Math.max(b.x + 0.5, Math.min(width - b.x - 0.5, o.x));
    let ny = Math.max(b.y + 0.5, Math.min(depth - b.y - 0.5, o.y));
    if (shape !== "rectangle") {
      for (let step = 0; step < 30; step++) {
        if (isPointInsideShape(nx, ny, width, depth, shape)) break;
        nx = Math.round((nx + (targetX - nx) * 0.18) * 10) / 10;
        ny = Math.round((ny + (targetY - ny) * 0.18) * 10) / 10;
      }
    }
    return nx === o.x && ny === o.y ? o : { ...o, x: nx, y: ny };
  });
  return {
    ...scene,
    width,
    depth,
    objects,
  };
}
export function parseParkingScene(value: unknown): ParkingScene {
  if (!value || typeof value !== "object") throw new Error("Cenário inválido.");
  const s = value as ParkingScene;
  const number = (v: unknown, min: number, max: number) =>
    typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
  const text = (v: unknown, max: number) =>
    typeof v === "string" && v.trim().length > 0 && v.length <= max;
  if (
    s.schema !== 1 ||
    !text(s.name, 80) ||
    !number(s.width, 10, 1400) ||
    !number(s.depth, 10, 1400) ||
    !color.test(s.ground) ||
    !number(s.light, 0.4, 2) ||
    !number(s.angle, 0, 360) ||
    (s.shape !== undefined && !SCENE_SHAPES.includes(s.shape)) ||
    (s.graphic !== undefined && !GRAPHIC_THEMES.includes(s.graphic)) ||
    !Array.isArray(s.sectors) ||
    s.sectors.length > 100 ||
    !Array.isArray(s.objects) ||
    s.objects.length > 1500
  )
    throw new Error(
      "Revise o terreno e o limite de 1.500 elementos / 100 setores.",
    );
  const sectors = new Set<string>(),
    dbSectors = new Set<number>();
  for (const t of s.sectors) {
    if (
      !key.test(t.id) ||
      sectors.has(t.id) ||
      !text(t.name, 40) ||
      !color.test(t.color) ||
      (t.dbId !== undefined &&
        (!Number.isSafeInteger(t.dbId) || t.dbId <= 0 || dbSectors.has(t.dbId)))
    )
      throw new Error("Setor inválido ou repetido.");
    sectors.add(t.id);
    if (t.dbId) dbSectors.add(t.dbId);
  }
  if (
    new Set(s.sectors.map((t) => t.name.trim().toLocaleLowerCase())).size !==
    s.sectors.length
  )
    throw new Error("Os nomes dos setores devem ser únicos.");
  const ids = new Set<string>(),
    codes = new Set<string>(),
    dbIds = new Set<number>();
  let count = 0;
  for (const o of s.objects) {
    if (
      !key.test(o.id) ||
      ids.has(o.id) ||
      !SCENE_KINDS.includes(o.kind) ||
      !text(o.name, 60) ||
      !number(o.x, 0, 1400) ||
      !number(o.y, 0, 1400) ||
      !number(o.width, 0.1, 1400) ||
      !number(o.depth, 0.1, 1400) ||
      !number(o.height, 0.01, 30) ||
      !number(o.rotation, 0, 360) ||
      !color.test(o.color) ||
      typeof o.locked !== "boolean"
    )
      throw new Error("Elemento inválido ou repetido.");
    ids.add(o.id);
    if (o.kind === "space") {
      count++;
      if (
        !o.sectorId ||
        !sectors.has(o.sectorId) ||
        !["COMUM", "RESERVADA", "IDOSO", "PCD"].includes(o.spaceType || "") ||
        !/^[A-Z0-9-]{1,12}$/.test(o.name) ||
        codes.has(o.name) ||
        (o.spaceId !== undefined &&
          (!Number.isSafeInteger(o.spaceId) ||
            o.spaceId <= 0 ||
            dbIds.has(o.spaceId)))
      )
        throw new Error("Revise código único, tipo e setor das vagas.");
      codes.add(o.name);
      if (o.spaceId) dbIds.add(o.spaceId);
    }
  }
  if (count > 500) throw new Error("Use até 500 vagas por cenário.");
  // Copy only supported properties; never persist arbitrary user input.
  return {
    schema: 1,
    name: s.name.trim(),
    width: s.width,
    depth: s.depth,
    ground: s.ground,
    light: s.light,
    angle: s.angle,
    ...(s.shape && s.shape !== "rectangle" ? { shape: s.shape } : {}),
    ...(s.graphic && s.graphic !== "asphalt" ? { graphic: s.graphic } : {}),
    sectors: s.sectors.map((t) => ({
      id: t.id,
      ...(t.dbId ? { dbId: t.dbId } : {}),
      name: t.name.trim(),
      color: t.color,
    })),
    objects: s.objects.map((o) => ({
      id: o.id,
      kind: o.kind,
      name: o.name.trim(),
      x: o.x,
      y: o.y,
      width: o.width,
      depth: o.depth,
      height: o.height,
      rotation: o.rotation,
      color: o.color,
      locked: o.locked,
      ...(o.kind === "space"
        ? {
            sectorId: o.sectorId,
            spaceType: o.spaceType,
            ...(o.spaceId ? { spaceId: o.spaceId } : {}),
          }
        : {}),
    })),
  };
}
