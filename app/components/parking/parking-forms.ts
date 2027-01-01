import { getCatalogItemByKey } from "../../lib/parking-catalog";
import { newSceneObject, parkingShopItem, type CatalogShapeType, type SceneKind, type SceneObject } from "../../lib/parking-scene";

/** O desenho de cada item, igual no 3D, na planta e na miniatura da loja. */
export type Form = CatalogShapeType | "pine" | "mirror" | "station" | "table" | "flag" | "barrier" | "surface" | "dashed" | "doubleLine" | "stripes" | "turn" | "doubleArrow" | "cart";
const LEGACY: Record<string, Form> = {
  barrier: "barrier", bollard: "bollard", beacon: "bollard", fence: "wall_fence", mirror: "mirror", station: "station", pine: "pine", palm: "tree_palm", hedge: "hedge", portal: "portal", canopy: "canopy", tent: "tent",
  kiosk: "booth", lamp: "lamp_single", doubleLamp: "lamp_double", ramp: "ramp", seat: "bench", backless: "bench", table: "table", bin: "trash_set", bins: "trash_set", rack: "bike_rack", flag: "flag",
  dashed: "dashed", doubleLine: "doubleLine", stripes: "stripes", turn: "turn", doubleArrow: "doubleArrow", surface: "surface",
};
const KEYS: Record<string, Form> = {
  "cobertura-solar": "solar_canopy", "recarga-eletrica": "ev_charger", "portao-correr": "gate_slide", "ipe-rosa": "tree_bloom", "ipe-amarelo": "tree_bloom", jacaranda: "tree_bloom", cipreste: "tree_cypress",
  arrow_right: "turn", arrow_left: "turn", sign_convex_mirror: "mirror", veh_service_cart: "cart", wall_jersey: "barrier",
};
const KINDS: Record<SceneObject["kind"], Form> = { space: "surface", road: "road_strip", tree: "tree_round", planter: "planter_box", lamp: "lamp_single", sign: "sign_post", gate: "gate_arm", building: "hall", wall: "wall_solid", crosswalk: "crosswalk", arrow: "arrow" };
const ACCENTS: Partial<Record<Form, string>> = {
  tree_round: "#7a5a3e", tree_bloom: "#7a5a3e", tree_palm: "#a08b6c", tree_cypress: "#6b4f35", pine: "#74563a", planter_box: "#5c9450", hedge: "#6aa35c", gate_arm: "#e0453a", hall: "#55617a", booth: "#55617a", kiosk: "#c26d3a",
  lamp_single: "#ffe2a6", lamp_double: "#ffe2a6", lamp_tower: "#fff1cc", bollard: "#ffd257", road_strip: "#f4f3ee", sign_post: "#f8fafc", bench: "#3b4250", trash_set: "#4a9059", bike_rack: "#9aa4b2", station: "#8fd0ee", portal: "#6420e8",
};

export function formOf(object: Pick<SceneObject, "kind" | "catalogId">): { form: Form; accent: string; key: string } {
  const key = object.catalogId || "", item = getCatalogItemByKey(key), model = parkingShopItem(key)?.model;
  const form = KEYS[key] || (model && LEGACY[model]) || (item && item.category !== "biblioteca" ? item.shapeType : undefined) || KINDS[object.kind];
  return { form, key, accent: (item && item.category !== "biblioteca" ? item.accentColor : ACCENTS[form]) || "#8b93a3" };
}

const channel = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16);
/** Mistura com branco (positivo) ou com preto (negativo). */
export function tone(hex: string, amount: number) {
  const to = amount > 0 ? 255 : 12, by = Math.abs(amount);
  return `#${[1, 3, 5].map((at) => Math.round(channel(hex, at) + (to - channel(hex, at)) * by).toString(16).padStart(2, "0")).join("")}`;
}
/** Posições de `total` peças ao longo de um comprimento. */
export const along = (total: number, size: number) => Array.from({ length: total }, (_, index) => total === 1 ? 0 : -size / 2 + size * index / (total - 1));
export const amount = (value: number, low: number, high: number) => Math.max(low, Math.min(high, Math.round(value)));
/** Número fixo por item, para variar cor e giro sem mudar a cada desenho. */
export const dice = (text: string) => { let sum = 7; for (let index = 0; index < text.length; index++) sum = (sum * 31 + text.charCodeAt(index)) >>> 0; return sum; };
export const CAR_PAINTS = ["#d5d8de", "#2c313c", "#8e2433", "#f2f2ef", "#2b548f", "#68707c", "#c9c2b2", "#235549"];

export type PlacementGhost = { kind: SceneKind; name: string; width: number; depth: number; height: number; color: string; rotation: number; modelKey?: string; spaceType?: string };
/** Item provisório com as medidas do que vai ser inserido. */
export const ghostObject = (ghost: PlacementGhost, x = 0, y = 0): SceneObject => ({ ...newSceneObject(ghost.kind, "novo", x, y), name: ghost.kind === "space" ? "NOVA" : ghost.name, width: ghost.width, depth: ghost.depth, height: ghost.height, color: ghost.color, rotation: ghost.rotation, ...(ghost.modelKey ? { catalogId: ghost.modelKey } : {}), ...(ghost.spaceType ? { spaceType: ghost.spaceType } : {}) });
