"use client";
import { useMemo, useState } from "react";
import {
  CATALOG_CATEGORIES,
  PARKING_CATALOG_ITEMS,
  formatBrlFromCents,
  type CatalogCategoryId,
  type CatalogModelItem,
  type CatalogShapeType,
  type ParkingStoreConfig,
} from "../../lib/parking-catalog";
import {
  SCENE_KINDS,
  SCENE_LABELS,
  type ParkingScene,
} from "../../lib/parking-scene";

export function CatalogThumbnail({
  shapeType,
  color,
  accentColor,
}: {
  shapeType: CatalogShapeType;
  color: string;
  accentColor: string;
}) {
  return (
    <svg
      viewBox="0 0 64 48"
      className="pbe-thumb-svg"
      aria-hidden="true"
    >
      <rect width="64" height="48" rx="6" fill="#0d1729" />
      <polygon points="32,42 8,30 32,18 56,30" fill="#1b2b47" />
      {(shapeType === "church" || shapeType === "chapel") && (
        <>
          <rect x="20" y="16" width="24" height="18" rx="2" fill={color} />
          <polygon points="18,17 32,8 46,17" fill="#475569" />
          <rect x="29" y="11" width="6" height="23" fill={color} stroke="#94a3b8" strokeWidth="0.6" />
          <rect x="31.2" y="4" width="1.6" height="8" fill={accentColor} />
          <rect x="29" y="6.2" width="6" height="1.6" fill={accentColor} />
        </>
      )}
      {(shapeType === "hall" || shapeType === "booth" || shapeType === "kiosk") && (
        <>
          <rect x="16" y="16" width="32" height="18" rx="2" fill={color} />
          <rect x="14" y="13" width="36" height="4" rx="1" fill={accentColor} />
          <rect x="24" y="21" width="16" height="9" rx="1" fill="#1e3a5f" />
        </>
      )}
      {(shapeType === "canopy" || shapeType === "solar_canopy" || shapeType === "pergola") && (
        <>
          <line x1="18" y1="16" x2="18" y2="34" stroke="#94a3b8" strokeWidth="2" />
          <line x1="46" y1="16" x2="46" y2="34" stroke="#94a3b8" strokeWidth="2" />
          <polygon points="13,17 51,12 53,18 15,22" fill={color} />
          {shapeType === "solar_canopy" && (
            <polygon points="17,17 49,13 50,16 18,20" fill={accentColor} opacity="0.85" />
          )}
        </>
      )}
      {shapeType === "tent" && (
        <>
          <line x1="18" y1="22" x2="18" y2="34" stroke="#cbd5e1" strokeWidth="1.8" />
          <line x1="46" y1="22" x2="46" y2="34" stroke="#cbd5e1" strokeWidth="1.8" />
          <polygon points="14,22 32,9 50,22" fill={color} />
          <rect x="14" y="21" width="36" height="3" fill={accentColor} />
        </>
      )}
      {shapeType === "ramp" && (
        <>
          <polygon points="12,33 50,16 52,21 52,33" fill={color} />
          <line x1="12" y1="32" x2="50" y2="15" stroke={accentColor} strokeWidth="2.2" />
        </>
      )}
      {(shapeType === "portal" || shapeType === "gate_slide") && (
        <>
          <rect x="14" y="13" width="5" height="22" fill={color} />
          <rect x="45" y="13" width="5" height="22" fill={color} />
          <rect x="14" y="12" width="36" height="6" rx="1" fill={accentColor} />
        </>
      )}
      {shapeType === "gate_arm" && (
        <>
          <rect x="14" y="18" width="7" height="16" rx="1" fill={color} />
          <rect x="20" y="21" width="30" height="3.2" rx="1" fill="#f8fafc" />
          <rect x="26" y="21" width="7" height="3.2" fill={accentColor} />
          <rect x="39" y="21" width="7" height="3.2" fill={accentColor} />
        </>
      )}
      {(shapeType === "road_strip" || shapeType === "roundabout" || shapeType === "bump") && (
        <>
          {shapeType === "roundabout" ? (
            <>
              <ellipse cx="32" cy="27" rx="18" ry="10" fill={color} />
              <ellipse cx="32" cy="27" rx="8" ry="4.5" fill={accentColor} />
            </>
          ) : (
            <>
              <rect x="10" y="20" width="44" height="14" rx="2" fill={color} />
              <line x1="15" y1="27" x2="49" y2="27" stroke={accentColor} strokeWidth="2" strokeDasharray="5 4" />
            </>
          )}
        </>
      )}
      {shapeType === "crosswalk" && (
        <>
          {[14, 22, 30, 38, 46].map((x) => (
            <rect key={x} x={x} y="16" width="4" height="18" rx="1" fill={color} />
          ))}
        </>
      )}
      {shapeType === "arrow" && (
        <polygon points="32,10 44,23 36,23 36,36 28,36 28,23 20,23" fill={color} />
      )}
      {(shapeType === "wall_solid" || shapeType === "wall_fence" || shapeType === "hedge") && (
        <>
          <rect x="10" y="18" width="44" height="14" rx="2" fill={color} />
          {shapeType === "wall_fence" &&
            [14, 22, 30, 38, 46].map((x) => (
              <line key={x} x1={x} y1="15" x2={x} y2="32" stroke={accentColor} strokeWidth="2" />
            ))}
        </>
      )}
      {(shapeType === "bollard" || shapeType === "cone") && (
        <>
          {shapeType === "cone" ? (
            <>
              <polygon points="32,12 22,34 42,34" fill={color} />
              <rect x="26" y="22" width="12" height="3.5" fill={accentColor} />
            </>
          ) : (
            [18, 32, 46].map((x) => (
              <g key={x}>
                <rect x={x - 2.5} y="16" width="5" height="18" rx="2" fill={color} />
                <rect x={x - 2.5} y="19" width="5" height="3" fill={accentColor} />
              </g>
            ))
          )}
        </>
      )}
      {(shapeType === "tree_round" || shapeType === "tree_bloom") && (
        <>
          <rect x="29.5" y="24" width="5" height="12" fill={accentColor} />
          <circle cx="32" cy="18" r="11" fill={color} />
          <circle cx="38" cy="15" r="6" fill={color} opacity="0.85" />
        </>
      )}
      {shapeType === "tree_palm" && (
        <>
          <rect x="30" y="16" width="4" height="20" fill={accentColor} />
          <ellipse cx="22" cy="15" rx="10" ry="3.2" transform="rotate(-18 22 15)" fill={color} />
          <ellipse cx="42" cy="15" rx="10" ry="3.2" transform="rotate(18 42 15)" fill={color} />
          <ellipse cx="32" cy="12" rx="10" ry="3.2" fill={color} />
        </>
      )}
      {shapeType === "tree_cypress" && (
        <>
          <rect x="30" y="28" width="4" height="8" fill={accentColor} />
          <polygon points="32,7 22,30 42,30" fill={color} />
        </>
      )}
      {(shapeType === "planter_box" || shapeType === "fountain" || shapeType === "bench" || shapeType === "bike_rack" || shapeType === "trash_set") && (
        <>
          <rect x="14" y="22" width="36" height="11" rx="2" fill={color} />
          <rect x="17" y="16" width="30" height="7" rx="2" fill={accentColor} />
        </>
      )}
      {(shapeType === "lamp_single" || shapeType === "lamp_double" || shapeType === "lamp_tower") && (
        <>
          <rect x="30.5" y="10" width="3" height="26" fill={color} />
          <rect x="22" y="10" width="20" height="3" rx="1" fill={color} />
          <circle cx="24" cy="14" r="3" fill={accentColor} />
          {shapeType !== "lamp_single" && <circle cx="40" cy="14" r="3" fill={accentColor} />}
        </>
      )}
      {(shapeType === "ev_charger" || shapeType === "totem") && (
        <>
          <rect x="24" y="10" width="16" height="26" rx="2.5" fill={color} />
          <rect x="27" y="14" width="10" height="8" rx="1" fill={accentColor} />
        </>
      )}
      {shapeType === "sign_post" && (
        <>
          <rect x="30.5" y="20" width="3" height="16" fill="#94a3b8" />
          <rect x="20" y="10" width="24" height="12" rx="2" fill={color} stroke={accentColor} strokeWidth="1.5" />
        </>
      )}
      {(shapeType === "car" || shapeType === "van" || shapeType === "bus" || shapeType === "moto") && (
        <>
          <rect x="14" y="20" width="36" height="11" rx="3" fill={color} />
          <rect x="20" y="14" width="22" height="8" rx="2" fill={accentColor} />
          <circle cx="22" cy="32" r="3.5" fill="#0f172a" stroke="#94a3b8" strokeWidth="1.2" />
          <circle cx="42" cy="32" r="3.5" fill="#0f172a" stroke="#94a3b8" strokeWidth="1.2" />
        </>
      )}
    </svg>
  );
}

type Props = {
  open: boolean;
  onClose: () => void;
  scene: ParkingScene;
  selectedIds: string[];
  activeInsertKey: string | null;
  onStartInsert: (item: CatalogModelItem) => void;
  onCancelInsert: () => void;
  onLocateObject: (id: string) => void;
  isSystemOwner: boolean;
  storeConfig: ParkingStoreConfig;
  onToggleSales: (nextEnabled: boolean) => Promise<void>;
  owned: string[];
  ready: boolean;
  salesBusy?: boolean;
};

export default function ParkingStoreDrawer({
  open,
  onClose,
  scene,
  selectedIds,
  activeInsertKey,
  onStartInsert,
  onCancelInsert,
  onLocateObject,
  isSystemOwner,
  storeConfig,
  onToggleSales,
  salesBusy = false, owned, ready,
}: Props) {
  const [tab, setTab] = useState<"catalog" | "scene">("catalog");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<CatalogCategoryId | "todas">("todas");
  const [sceneSearch, setSceneSearch] = useState("");
  const [sceneKind, setSceneKind] = useState<string>("");

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("pt-BR");
    return PARKING_CATALOG_ITEMS.filter((item) => {
      if (category !== "todas" && item.category !== category) return false;
      if (!q) return true;
      return (
        item.name.toLocaleLowerCase("pt-BR").includes(q) ||
        item.tags.some((t) => t.includes(q)) ||
        SCENE_LABELS[item.kind].toLocaleLowerCase("pt-BR").includes(q)
      );
    });
  }, [search, category]);

  const placedObjects = useMemo(() => {
    const q = sceneSearch.trim().toLocaleLowerCase("pt-BR");
    return scene.objects.filter((o) => {
      if (sceneKind && o.kind !== sceneKind) return false;
      if (!q) return true;
      return (
        o.name.toLocaleLowerCase("pt-BR").includes(q) ||
        SCENE_LABELS[o.kind].toLocaleLowerCase("pt-BR").includes(q)
      );
    });
  }, [scene.objects, sceneSearch, sceneKind]);

  if (!open) return null;

  return (
    <section
      className="pbe-store-drawer"
      aria-label="Loja de objetos 3D"
      data-testid="parking-store-drawer"
    >
      <header className="pbe-store-header">
        <div className="pbe-store-tabs" role="tablist" aria-label="Abas da loja">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "catalog"}
            className={tab === "catalog" ? "is-active" : ""}
            onClick={() => setTab("catalog")}
          >
            Catálogo ({PARKING_CATALOG_ITEMS.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "scene"}
            className={tab === "scene" ? "is-active" : ""}
            onClick={() => setTab("scene")}
          >
            Neste cenário ({scene.objects.length})
          </button>
        </div>

        <div className="pbe-store-header-actions">
          <span className="pbe-store-pricing-badge">
            {storeConfig.salesEnabled
              ? "Vendas ativas · Mercado Pago"
              : ready ? "Catálogo gratuito" : "Consultando loja…"}
          </span>
          {activeInsertKey && (
            <button
              type="button"
              className="pbe-btn-ghost"
              onClick={onCancelInsert}
            >
              Cancelar inserção
            </button>
          )}
          <button
            type="button"
            className="pbe-btn-ghost"
            onClick={onClose}
            aria-label="Recolher loja"
          >
            Recolher
          </button>
        </div>
      </header>

      {isSystemOwner && (
        <div className="pbe-owner-sales-bar">
          <div className="pbe-owner-sales-copy">
            <strong>Controle do proprietário · Mercado Pago</strong>
            <span>
              {storeConfig.salesEnabled
                ? "Vendas habilitadas para modelos premium."
                : storeConfig.mercadoPagoConfigured
                  ? "Catálogo gratuito ativo. Você pode habilitar vendas via Mercado Pago."
                  : "Catálogo gratuito ativo. Configure o Mercado Pago no servidor para ativar vendas."}
            </span>
          </div>
          <button
            type="button"
            disabled={salesBusy || (!storeConfig.salesEnabled && !storeConfig.mercadoPagoConfigured)}
            className={storeConfig.salesEnabled ? "pbe-btn-secondary" : "pbe-btn-violet"}
            onClick={() => void onToggleSales(!storeConfig.salesEnabled)}
          >
            {salesBusy
              ? "Salvando…"
              : storeConfig.salesEnabled
                ? "Voltar para gratuito"
                : "Ativar vendas"}
          </button>
        </div>
      )}

      {tab === "catalog" ? (
        <div className="pbe-store-body">
          <div className="pbe-store-filters">
            <input
              type="search"
              className="pbe-input"
              value={search}
              placeholder="Buscar modelos (ex.: igreja, rampa, ipê, cobertura…)"
              aria-label="Buscar modelos no catálogo"
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className="pbe-store-categories" role="group" aria-label="Categorias do catálogo">
              <button
                type="button"
                aria-pressed={category === "todas"}
                onClick={() => setCategory("todas")}
              >
                Todas ({PARKING_CATALOG_ITEMS.length})
              </button>
              {CATALOG_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={category === cat.id}
                  onClick={() => setCategory(cat.id)}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="pbe-store-grid" data-testid="parking-store-grid">
            {filteredCatalog.map((item) => {
              const inserting = activeInsertKey === item.key;
              return (
                <article
                  key={item.key}
                  className={`pbe-store-card${inserting ? " is-inserting" : ""}`}
                >
                  <CatalogThumbnail
                    shapeType={item.shapeType}
                    color={item.color}
                    accentColor={item.accentColor}
                  />
                  <div className="pbe-store-card-info">
                    <strong title={item.name}>{item.name}</strong>
                    <small>
                      {item.width}×{item.depth} m ·{" "}
                      {storeConfig.salesEnabled
                        ? formatBrlFromCents(item.defaultPriceCents)
                        : "Gratuito"}
                    </small>
                  </div>
                  <button
                    type="button"
                    disabled={!ready || salesBusy}
                    className={inserting ? "pbe-btn-violet" : "pbe-btn-secondary"}
                    onClick={() =>
                      inserting ? onCancelInsert() : onStartInsert(item)
                    }
                  >
                    {inserting ? "Posicionar…" : storeConfig.salesEnabled && !owned.includes(item.key) ? "Comprar" : "Inserir"}
                  </button>
                </article>
              );
            })}
            {filteredCatalog.length === 0 && (
              <p className="pbe-empty-msg">
                Nenhum modelo encontrado para &ldquo;{search}&rdquo;.
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="pbe-store-body">
          <div className="pbe-store-filters pbe-store-scene-filters">
            <input
              type="search"
              className="pbe-input"
              value={sceneSearch}
              placeholder="Localizar elemento já colocado no cenário…"
              aria-label="Buscar neste cenário"
              onChange={(e) => setSceneSearch(e.target.value)}
            />
            <select
              className="pbe-input"
              value={sceneKind}
              aria-label="Filtrar por tipo neste cenário"
              onChange={(e) => setSceneKind(e.target.value)}
            >
              <option value="">Todos os tipos ({scene.objects.length})</option>
              {SCENE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {SCENE_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="pbe-scene-placed-list" role="list" data-testid="parking-placed-list">
            {placedObjects.map((o) => {
              const isSelected = selectedIds.includes(o.id);
              return (
                <div
                  key={o.id}
                  role="listitem"
                  className={`pbe-placed-row${isSelected ? " is-selected" : ""}`}
                >
                  <div className="pbe-placed-row-main">
                    <strong title={o.name}>{o.name}</strong>
                    <small>
                      {SCENE_LABELS[o.kind]} · {Math.round(o.x)},{Math.round(o.y)}
                      {o.locked ? " · Fixado" : ""}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="pbe-btn-secondary"
                    onClick={() => onLocateObject(o.id)}
                  >
                    Localizar
                  </button>
                </div>
              );
            })}
            {placedObjects.length === 0 && (
              <p className="pbe-empty-msg">
                Nenhum elemento colocado corresponde ao filtro.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
