"use client";
import { useMemo, useState } from "react";
import {
  CATALOG_CATEGORIES,
  PARKING_CATALOG_ITEMS,
  formatBrlFromCents,
  type CatalogCategoryId,
  type CatalogModelItem,
  type ParkingStoreConfig,
} from "../../lib/parking-catalog";
import {
  SCENE_KINDS,
  SCENE_LABELS,
  type ParkingScene,
} from "../../lib/parking-scene";
import ParkingThumb from "./ParkingThumb";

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
          <span className={`pbe-store-pricing-badge${storeConfig.salesEnabled ? "" : " pbe-wide"}`}>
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
            Fechar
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
                  <ParkingThumb item={item} />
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
