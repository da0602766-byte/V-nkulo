/** O que a pessoa escolheu para o menu dela. Vazio quer dizer que ainda não mexeu. */
export type MenuPrefs = { fav?: string[]; /** Grupos que ela abriu ou fechou. */ open?: Record<string, boolean> };
type Item = { id: string; g: string; n?: number; sig?: boolean };
export type MenuGroup<T> = { g: string; list: T[]; /** Áreas à vista: todas, ou só a aberta quando o grupo está recolhido. */ shown: T[]; open: boolean; fixed: boolean; n: number; sig: boolean };

const USUAL = ["inicio", "fio", "eventos", "solicitacoes", "mensagens"];
const FEW = 4;
export function readMenuPrefs(raw: string | null): MenuPrefs {
  try {
    const value = JSON.parse(raw || "{}") as MenuPrefs;
    const fav = Array.isArray(value?.fav) ? [...new Set(value.fav.filter((id): id is string => typeof id === "string"))].slice(0, 40) : undefined;
    const open = value?.open && typeof value.open === "object" && !Array.isArray(value.open) ? Object.fromEntries(Object.entries(value.open).filter(([, on]) => typeof on === "boolean")) : undefined;
    return { ...(fav ? { fav } : {}), ...(open ? { open } : {}) };
  } catch { return {}; }
}
export const favoriteIds = (areas: readonly Item[], prefs: MenuPrefs) => (prefs.fav || USUAL).filter((id) => areas.some((area) => area.id === id));

/** Favoritas primeiro; o resto em grupos que recolhem. Aviso novo nunca fica escondido sem sinal. */
export function arrangeMenu<T extends Item>(areas: readonly T[], prefs: MenuPrefs, at: string) {
  const ids = favoriteIds(areas, prefs), fav = ids.map((id) => areas.find((area) => area.id === id)!), rest = areas.filter((area) => !ids.includes(area.id));
  const groups = [...new Set(rest.map((area) => area.g))].map((g): MenuGroup<T> => {
    const list = rest.filter((area) => area.g === g), fixed = list.length === 1, open = fixed || (prefs.open?.[g] ?? rest.length <= FEW), hidden = open ? [] : list.filter((area) => area.id !== at);
    return { g, list, open, fixed, shown: open ? list : list.filter((area) => area.id === at), n: hidden.reduce((sum, area) => sum + (area.n || 0), 0), sig: hidden.some((area) => area.sig) };
  });
  return { fav, groups };
}
export const toggleFavorite = (current: string[], id: string) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
export function moveFavorite(current: string[], id: string, step: -1 | 1) {
  const from = current.indexOf(id), to = from + step;
  if (from < 0 || to < 0 || to >= current.length) return current;
  const next = [...current]; [next[from], next[to]] = [next[to], next[from]];
  return next;
}
