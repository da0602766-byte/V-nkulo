import { CATALOG_CATEGORIES as studioCategories, STUDIO_MODELS, PARKING_SHOP_ITEMS, newSceneObject, type SceneObject, type CatalogModelItem as StudioItem, type CatalogShapeType } from "./parking-scene";
export type { CatalogShapeType };
export type CatalogCategoryId = StudioItem["category"] | "biblioteca";
export type CatalogModelItem = Omit<StudioItem, "category"> & { category: CatalogCategoryId };
export const CATALOG_CATEGORIES = [...studioCategories, { id: "biblioteca" as const, label: "Biblioteca original" }];
const studioKeys = new Set(STUDIO_MODELS.map(item => item.key));
const fallbackShapes: Record<SceneObject["kind"], CatalogShapeType> = {space:"road_strip",road:"road_strip",tree:"tree_round",planter:"planter_box",lamp:"lamp_single",sign:"sign_post",gate:"portal",building:"hall",wall:"wall_solid",crosswalk:"crosswalk",arrow:"arrow"};
const originalShapes: Record<string, CatalogShapeType> = { cone:"cone", banco:"bench", palmeira:"tree_palm", cancela:"gate_arm", guarita:"booth", jardineira:"planter_box" };
export const PARKING_CATALOG_ITEMS: readonly CatalogModelItem[] = [...STUDIO_MODELS, ...PARKING_SHOP_ITEMS.filter(item => !studioKeys.has(item.id)).map(item => ({
  key: item.id, name: item.name, category: "biblioteca" as const, kind: item.kind, shapeType: originalShapes[item.id] || fallbackShapes[item.kind], ...item.finish, accentColor: "#94a3b8", defaultPriceCents: item.price, tags: [item.category.toLocaleLowerCase("pt-BR")],
}))];
export const PARKING_CATALOG_BY_KEY = new Map<string, CatalogModelItem>(
  PARKING_CATALOG_ITEMS.map((item) => [item.key, item]),
);

export function getCatalogItemByKey(key?: string): CatalogModelItem | undefined {
  if (!key) return undefined;
  return PARKING_CATALOG_BY_KEY.get(key);
}

export function createSceneObjectFromCatalog(
  item: CatalogModelItem,
  x: number,
  y: number,
  existingNames: Iterable<string>,
): SceneObject {
  const used = new Set(existingNames);
  let label = item.name.slice(0, 54);
  if (used.has(label)) {
    let n = 2;
    while (used.has(`${item.name.slice(0, 48)} ${n}`)) n++;
    label = `${item.name.slice(0, 48)} ${n}`;
  }
  const base = newSceneObject(item.kind, crypto.randomUUID(), x, y);
  return {
    ...base,
    name: label,
    width: item.width,
    depth: item.depth,
    height: item.height,
    color: item.color,
    catalogId: item.key,
  };
}

export type ParkingStoreConfig = {
  salesEnabled: boolean;
  mercadoPagoConfigured: boolean;
  defaultFree: boolean;
};

export function formatBrlFromCents(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}
