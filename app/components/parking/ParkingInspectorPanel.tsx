"use client";
import { useState } from "react";
import {
  GRAPHIC_THEMES,
  GRAPHIC_THEME_PRESETS,
  SCENE_LABELS,
  SCENE_SHAPES,
  SCENE_SHAPE_LABELS,
  autoRenumberSpaces,
  fitSceneToObjects,
  normalizeAngle,
  type GraphicTheme,
  type ParkingScene,
  type ParkingShape,
  type SceneIssueDetail,
  type SceneObject,
} from "../../lib/parking-scene";
import {
  PARKING_CATALOG_ITEMS,
  type CatalogModelItem,
} from "../../lib/parking-catalog";

export type DockSection =
  | "selecionar"
  | "vagas"
  | "terreno"
  | "construcoes"
  | "objetos"
  | "loja";

const QUICK_ANGLES: ReadonlyArray<{ label: string; deg: number }> = [
  { label: "-90°", deg: 270 },
  { label: "-60°", deg: 300 },
  { label: "-45°", deg: 315 },
  { label: "-30°", deg: 330 },
  { label: "0°", deg: 0 },
  { label: "+30°", deg: 30 },
  { label: "+45°", deg: 45 },
  { label: "+60°", deg: 60 },
  { label: "+90°", deg: 90 },
];

export type SpaceGeneratorDraft = {
  prefix: string;
  startIndex: number;
  rows: number;
  cols: number;
  spaceType: "COMUM" | "RESERVADA" | "IDOSO" | "PCD";
  sectorId: string;
  angle: number;
  spaceWidth: number;
  spaceDepth: number;
  gapX: number;
  gapY: number;
  addAisleRoad: boolean;
};

type Props = {
  open: boolean;
  onClose: () => void;
  dockSection: DockSection;
  scene: ParkingScene;
  selectedIds: string[];
  issues: SceneIssueDetail[];
  snap: boolean;
  busy: boolean;
  history: { id: number; revisao: number; criado_em: string }[];
  onSnapChange: (next: boolean) => void;
  onChangeScene: (next: ParkingScene) => void;
  onPatchSelected: (patch: Partial<SceneObject>) => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onSelectIds: (ids: string[]) => void;
  onLocateIssue: (issue: SceneIssueDetail) => void;
  onStartPlaceSingleSpace: (config: {
    sectorId: string;
    spaceType: "COMUM" | "RESERVADA" | "IDOSO" | "PCD";
    width: number;
    depth: number;
    rotation: number;
  }) => void;
  onGenerateSpaces: (config: SpaceGeneratorDraft) => void;
  onStartPlaceCatalogItem: (item: CatalogModelItem) => void;
  onOpenStore: () => void;
  onRestoreHistory: (id: string) => void;
  onError: (msg: string) => void;
};

export default function ParkingInspectorPanel({
  open,
  onClose,
  dockSection,
  scene,
  selectedIds,
  issues,
  snap,
  busy,
  history,
  onSnapChange,
  onChangeScene,
  onPatchSelected,
  onDuplicateSelected,
  onDeleteSelected,
  onSelectIds,
  onLocateIssue,
  onStartPlaceSingleSpace,
  onGenerateSpaces,
  onStartPlaceCatalogItem,
  onOpenStore,
  onRestoreHistory,
  onError,
}: Props) {
  const [prefix, setPrefix] = useState("A");
  const [startIndex, setStartIndex] = useState(1);
  const [rows, setRows] = useState(1);
  const [cols, setCols] = useState(6);
  const [spaceType, setSpaceType] = useState<
    "COMUM" | "RESERVADA" | "IDOSO" | "PCD"
  >("COMUM");
  const [sectorId, setSectorId] = useState("");
  const [angle, setAngle] = useState(0);
  const [spaceWidth, setSpaceWidth] = useState(3);
  const [spaceDepth, setSpaceDepth] = useState(5.5);
  const [gapX, setGapX] = useState(0.4);
  const [gapY, setGapY] = useState(6.2);
  const [addAisleRoad, setAddAisleRoad] = useState(true);
  const [renumberPrefix, setRenumberPrefix] = useState("A");
  const [renumberStart, setRenumberStart] = useState(1);

  if (!open) return null;

  const selectedObjects = scene.objects.filter((o) =>
    selectedIds.includes(o.id),
  );
  const primary = selectedObjects[0] || null;
  const selectedSpaces = selectedObjects.filter((o) => o.kind === "space");
  const activeSectorId =
    (sectorId && scene.sectors.some((s) => s.id === sectorId)
      ? sectorId
      : scene.sectors[0]?.id) || "";

  const constructionItems = PARKING_CATALOG_ITEMS.filter(
    (item) =>
      item.category === "igreja" ||
      item.category === "coberturas" ||
      item.category === "circulacao" ||
      item.category === "muros",
  ).slice(0, 16);

  const objectItems = PARKING_CATALOG_ITEMS.filter(
    (item) =>
      item.category === "paisagismo" ||
      item.category === "iluminacao" ||
      item.category === "sinalizacao",
  ).slice(0, 16);

  const showSelectionView =
    selectedObjects.length > 0 &&
    dockSection !== "vagas" &&
    dockSection !== "terreno" &&
    dockSection !== "construcoes" &&
    dockSection !== "objetos";

  const panelTitle = showSelectionView
    ? selectedObjects.length > 1
      ? `${selectedObjects.length} selecionados`
      : primary?.name || "Elemento"
    : dockSection === "vagas"
      ? "Criar vagas"
      : dockSection === "terreno"
        ? "Terreno e setores"
        : dockSection === "construcoes"
          ? "Construções e acessos"
          : dockSection === "objetos"
            ? "Objetos e paisagismo"
            : "Terreno e propriedades";

  const applyGraphicTheme = (graphic: GraphicTheme) => {
    const preset = GRAPHIC_THEME_PRESETS[graphic];
    onChangeScene({
      ...scene,
      graphic,
      ground: preset.ground,
      light: preset.light,
    });
  };

  return (
    <aside
      className="pbe-inspector"
      aria-label="Painel de propriedades"
      data-testid="parking-inspector"
    >
      <header className="pbe-inspector-header">
        <div className="pbe-inspector-title-wrap">
          <strong title={panelTitle}>{panelTitle}</strong>
          {showSelectionView && primary && selectedObjects.length === 1 && (
            <small>{SCENE_LABELS[primary.kind]}</small>
          )}
        </div>
        <button
          type="button"
          className="pbe-btn-ghost"
          onClick={onClose}
          aria-label="Recolher propriedades"
        >
          Recolher
        </button>
      </header>

      <div className="pbe-inspector-scroll">
        {/* Compact Issues List */}
        {issues.length > 0 && (
          <section
            className="pbe-issues-card"
            aria-label="Pendências do cenário"
            data-testid="parking-issues-panel"
          >
            <div className="pbe-issues-head">
              <strong>
                {issues.length} pendência{issues.length > 1 ? "s" : ""}
              </strong>
              <button
                type="button"
                className="pbe-btn-xs"
                onClick={() => onChangeScene(fitSceneToObjects(scene, 10))}
              >
                Ajustar terreno
              </button>
            </div>
            <ul className="pbe-issues-list">
              {issues.map((issue) => (
                <li key={issue.id}>
                  <button
                    type="button"
                    className="pbe-issue-btn"
                    onClick={() => onLocateIssue(issue)}
                  >
                    <span className="pbe-issue-dot" aria-hidden="true" />
                    <span className="pbe-issue-text" title={issue.message}>
                      {issue.message}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* SELECTED ELEMENT(S) INSPECTOR */}
        {showSelectionView && primary && (
          <fieldset disabled={busy} className="pbe-section">
            {selectedObjects.length === 1 && (
              <label className="pbe-field">
                <span>Nome / código</span>
                <input
                  className="pbe-input"
                  maxLength={primary.kind === "space" ? 12 : 60}
                  value={primary.name}
                  disabled={primary.locked}
                  onChange={(e) =>
                    onPatchSelected({
                      name:
                        primary.kind === "space"
                          ? e.target.value.toUpperCase()
                          : e.target.value,
                    })
                  }
                />
              </label>
            )}

            {selectedSpaces.length > 0 && (
              <>
                <div className="pbe-field">
                  <span>Tipo de vaga</span>
                  <div className="pbe-chip-grid" role="group" aria-label="Tipo de vaga">
                    {(
                      [
                        ["COMUM", "Comum"],
                        ["PCD", "PCD"],
                        ["IDOSO", "Idoso 60+"],
                        ["RESERVADA", "VIP"],
                      ] as const
                    ).map(([val, lbl]) => (
                      <button
                        key={val}
                        type="button"
                        disabled={primary.locked}
                        aria-pressed={(primary.spaceType || "COMUM") === val}
                        onClick={() => onPatchSelected({ spaceType: val })}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="pbe-field">
                  <span>Setor</span>
                  <select
                    className="pbe-input"
                    value={primary.sectorId || scene.sectors[0]?.id || ""}
                    disabled={primary.locked}
                    onChange={(e) =>
                      onPatchSelected({ sectorId: e.target.value })
                    }
                  >
                    {scene.sectors.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}

            <div className="pbe-grid-2">
              <label className="pbe-field">
                <span>Largura (m)</span>
                <input
                  type="number"
                  className="pbe-input"
                  step={0.1}
                  min={0.2}
                  max={400}
                  disabled={primary.locked}
                  value={Math.round(primary.width * 100) / 100}
                  onChange={(e) => {
                    if (e.target.value !== "") {
                      onPatchSelected({ width: Math.max(0.2, Number(e.target.value)) });
                    }
                  }}
                />
              </label>
              <label className="pbe-field">
                <span>Comp. (m)</span>
                <input
                  type="number"
                  className="pbe-input"
                  step={0.1}
                  min={0.2}
                  max={400}
                  disabled={primary.locked}
                  value={Math.round(primary.depth * 100) / 100}
                  onChange={(e) => {
                    if (e.target.value !== "") {
                      onPatchSelected({ depth: Math.max(0.2, Number(e.target.value)) });
                    }
                  }}
                />
              </label>
              <label className="pbe-field">
                <span>Posição X</span>
                <input
                  type="number"
                  className="pbe-input"
                  step={0.5}
                  min={0}
                  max={scene.width}
                  disabled={primary.locked || selectedObjects.length > 1}
                  value={Math.round(primary.x * 10) / 10}
                  onChange={(e) => {
                    if (e.target.value !== "") {
                      onPatchSelected({ x: Number(e.target.value) });
                    }
                  }}
                />
              </label>
              <label className="pbe-field">
                <span>Posição Y</span>
                <input
                  type="number"
                  className="pbe-input"
                  step={0.5}
                  min={0}
                  max={scene.depth}
                  disabled={primary.locked || selectedObjects.length > 1}
                  value={Math.round(primary.y * 10) / 10}
                  onChange={(e) => {
                    if (e.target.value !== "") {
                      onPatchSelected({ y: Number(e.target.value) });
                    }
                  }}
                />
              </label>
              <label className="pbe-field">
                <span>Altura (m)</span>
                <input
                  type="number"
                  className="pbe-input"
                  step={0.2}
                  min={0.04}
                  max={30}
                  disabled={primary.locked}
                  value={Math.round(primary.height * 100) / 100}
                  onChange={(e) => {
                    if (e.target.value !== "") {
                      onPatchSelected({
                        height: Math.max(0.04, Math.min(30, Number(e.target.value))),
                      });
                    }
                  }}
                />
              </label>
              <label className="pbe-field">
                <span>Ângulo exato (°)</span>
                <input
                  type="number"
                  className="pbe-input"
                  step={1}
                  min={-360}
                  max={360}
                  disabled={primary.locked}
                  value={Math.round(primary.rotation * 10) / 10}
                  onChange={(e) => {
                    if (e.target.value !== "") {
                      onPatchSelected({
                        rotation: normalizeAngle(Number(e.target.value)),
                      });
                    }
                  }}
                />
              </label>
            </div>

            <div className="pbe-field">
              <span>Atalhos de ângulo (dois sentidos)</span>
              <div className="pbe-angle-grid" role="group" aria-label="Atalhos de ângulo">
                {QUICK_ANGLES.map((a) => (
                  <button
                    key={a.label}
                    type="button"
                    disabled={primary.locked}
                    aria-pressed={Math.round(primary.rotation) === a.deg}
                    onClick={() => onPatchSelected({ rotation: a.deg })}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pbe-row-inline">
              <label className="pbe-field pbe-color-field">
                <span>Cor</span>
                <input
                  type="color"
                  className="pbe-input"
                  value={primary.color}
                  disabled={primary.locked}
                  onChange={(e) => onPatchSelected({ color: e.target.value })}
                />
              </label>
              <label className="pbe-check">
                <input
                  type="checkbox"
                  checked={primary.locked}
                  onChange={(e) => onPatchSelected({ locked: e.target.checked })}
                />
                <span>Fixar</span>
              </label>
            </div>

            <div className="pbe-action-row">
              <button
                type="button"
                className="pbe-btn-secondary"
                onClick={onDuplicateSelected}
              >
                Duplicar
              </button>
              <button
                type="button"
                className="pbe-btn-danger"
                disabled={selectedObjects.some((o) => o.locked)}
                onClick={onDeleteSelected}
              >
                Excluir
              </button>
            </div>

            {selectedObjects.length > 1 && (
              <div className="pbe-subsection">
                <span>Alinhamento em grupo</span>
                <div className="pbe-chip-grid">
                  <button
                    type="button"
                    onClick={() => onPatchSelected({ y: primary.y })}
                  >
                    Alinhar H
                  </button>
                  <button
                    type="button"
                    onClick={() => onPatchSelected({ x: primary.x })}
                  >
                    Alinhar V
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const sorted = [...selectedObjects].sort((a, b) => a.x - b.x);
                      let cx = sorted[0].x;
                      const nextX = new Map<string, number>();
                      for (const item of sorted) {
                        nextX.set(item.id, Math.round(cx * 10) / 10);
                        cx += item.width + 0.5;
                      }
                      onChangeScene({
                        ...scene,
                        objects: scene.objects.map((o) =>
                          nextX.has(o.id) && !o.locked
                            ? { ...o, x: nextX.get(o.id)! }
                            : o,
                        ),
                      });
                    }}
                  >
                    Distribuir X
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const sorted = [...selectedObjects].sort((a, b) => a.y - b.y);
                      let cy = sorted[0].y;
                      const nextY = new Map<string, number>();
                      for (const item of sorted) {
                        nextY.set(item.id, Math.round(cy * 10) / 10);
                        cy += item.depth + 0.8;
                      }
                      onChangeScene({
                        ...scene,
                        objects: scene.objects.map((o) =>
                          nextY.has(o.id) && !o.locked
                            ? { ...o, y: nextY.get(o.id)! }
                            : o,
                        ),
                      });
                    }}
                  >
                    Distribuir Y
                  </button>
                </div>
              </div>
            )}

            {selectedSpaces.length > 1 && (
              <div className="pbe-subsection">
                <span>Renumerar {selectedSpaces.length} vagas</span>
                <div className="pbe-grid-2">
                  <label className="pbe-field">
                    <span>Prefixo</span>
                    <input
                      className="pbe-input"
                      maxLength={6}
                      value={renumberPrefix}
                      onChange={(e) =>
                        setRenumberPrefix(e.target.value.toUpperCase())
                      }
                    />
                  </label>
                  <label className="pbe-field">
                    <span>Início</span>
                    <input
                      type="number"
                      className="pbe-input"
                      min={1}
                      max={999}
                      value={renumberStart}
                      onChange={(e) =>
                        setRenumberStart(Number(e.target.value) || 1)
                      }
                    />
                  </label>
                </div>
                <button
                  type="button"
                  className="pbe-btn-secondary"
                  onClick={() =>
                    onChangeScene(
                      autoRenumberSpaces(
                        scene,
                        selectedSpaces.map((s) => s.id),
                        renumberPrefix,
                        renumberStart,
                      ),
                    )
                  }
                >
                  Aplicar sequência ({renumberPrefix}
                  {String(renumberStart).padStart(2, "0")}…)
                </button>
              </div>
            )}
          </fieldset>
        )}

        {/* VAGAS BUILDER PANEL */}
        {dockSection === "vagas" && (
          <fieldset disabled={busy} className="pbe-section" data-testid="parking-spaces-builder">
            <div className="pbe-field">
              <span>Setor das novas vagas</span>
              <select
                className="pbe-input"
                value={activeSectorId}
                onChange={(e) => setSectorId(e.target.value)}
              >
                {scene.sectors.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="pbe-field">
              <span>Tipo de vaga</span>
              <div className="pbe-chip-grid">
                {(
                  [
                    ["COMUM", "Comum"],
                    ["PCD", "PCD"],
                    ["IDOSO", "Idoso 60+"],
                    ["RESERVADA", "VIP"],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={spaceType === val}
                    onClick={() => setSpaceType(val)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="pbe-field">
              <span>Ângulo das vagas (30°, 45°, 60°, 90° nos dois sentidos)</span>
              <div className="pbe-angle-grid">
                {QUICK_ANGLES.map((a) => (
                  <button
                    key={a.label}
                    type="button"
                    aria-pressed={Math.round(angle) === a.deg}
                    onClick={() => setAngle(a.deg)}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
              <input
                type="number"
                className="pbe-input"
                aria-label="Ângulo exato das novas vagas"
                value={angle}
                min={0}
                max={360}
                onChange={(e) =>
                  setAngle(normalizeAngle(Number(e.target.value) || 0))
                }
              />
            </div>

            <div className="pbe-grid-2">
              <label className="pbe-field">
                <span>Largura (m)</span>
                <input
                  type="number"
                  className="pbe-input"
                  step={0.1}
                  min={2}
                  max={8}
                  value={spaceWidth}
                  onChange={(e) =>
                    setSpaceWidth(Math.max(2, Number(e.target.value) || 3))
                  }
                />
              </label>
              <label className="pbe-field">
                <span>Comp. (m)</span>
                <input
                  type="number"
                  className="pbe-input"
                  step={0.1}
                  min={3.5}
                  max={14}
                  value={spaceDepth}
                  onChange={(e) =>
                    setSpaceDepth(Math.max(3.5, Number(e.target.value) || 5.5))
                  }
                />
              </label>
            </div>

            <button
              type="button"
              className="pbe-btn-secondary"
              onClick={() =>
                onStartPlaceSingleSpace({
                  sectorId: activeSectorId,
                  spaceType,
                  width: spaceWidth,
                  depth: spaceDepth,
                  rotation: angle,
                })
              }
            >
              + Inserir vaga individual no clique
            </button>

            <div className="pbe-subsection">
              <strong>Gerar fileira ou bloco de vagas</strong>
              <div className="pbe-grid-2">
                <label className="pbe-field">
                  <span>Prefixo</span>
                  <input
                    className="pbe-input"
                    maxLength={6}
                    value={prefix}
                    onChange={(e) => setPrefix(e.target.value.toUpperCase())}
                  />
                </label>
                <label className="pbe-field">
                  <span>Nº inicial</span>
                  <input
                    type="number"
                    className="pbe-input"
                    min={1}
                    max={999}
                    value={startIndex}
                    onChange={(e) => setStartIndex(Number(e.target.value) || 1)}
                  />
                </label>
                <label className="pbe-field">
                  <span>Fileiras</span>
                  <input
                    type="number"
                    className="pbe-input"
                    min={1}
                    max={15}
                    value={rows}
                    onChange={(e) => setRows(Number(e.target.value) || 1)}
                  />
                </label>
                <label className="pbe-field">
                  <span>Vagas / fileira</span>
                  <input
                    type="number"
                    className="pbe-input"
                    min={1}
                    max={25}
                    value={cols}
                    onChange={(e) => setCols(Number(e.target.value) || 1)}
                  />
                </label>
                <label className="pbe-field">
                  <span>Espaço X (m)</span>
                  <input
                    type="number"
                    className="pbe-input"
                    step={0.1}
                    min={0.1}
                    max={8}
                    value={gapX}
                    onChange={(e) => setGapX(Number(e.target.value) || 0.4)}
                  />
                </label>
                <label className="pbe-field">
                  <span>Corredor Y (m)</span>
                  <input
                    type="number"
                    className="pbe-input"
                    step={0.2}
                    min={2}
                    max={20}
                    value={gapY}
                    onChange={(e) => setGapY(Number(e.target.value) || 6.2)}
                  />
                </label>
              </div>
              <label className="pbe-check">
                <input
                  type="checkbox"
                  checked={addAisleRoad}
                  onChange={(e) => setAddAisleRoad(e.target.checked)}
                />
                <span>Criar corredor entre fileiras</span>
              </label>
              <button
                type="button"
                className="pbe-btn-violet"
                onClick={() =>
                  onGenerateSpaces({
                    prefix,
                    startIndex,
                    rows,
                    cols,
                    spaceType,
                    sectorId: activeSectorId,
                    angle,
                    spaceWidth,
                    spaceDepth,
                    gapX,
                    gapY,
                    addAisleRoad,
                  })
                }
              >
                Criar {rows * cols} vaga{rows * cols > 1 ? "s" : ""} ({angle}°)
              </button>
            </div>
          </fieldset>
        )}

        {/* CONSTRUÇÕES / OBJETOS QUICK PALETTE */}
        {(dockSection === "construcoes" || dockSection === "objetos") && (
          <div className="pbe-section">
            <p className="pbe-hint">
              Clique em um item para ativar a prévia no cursor e confirmar no
              terreno com um clique.
            </p>
            <div className="pbe-quick-catalog">
              {(dockSection === "construcoes"
                ? constructionItems
                : objectItems
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className="pbe-quick-item"
                  onClick={() => onStartPlaceCatalogItem(item)}
                >
                  <span
                    className="pbe-swatch"
                    style={{ background: item.color }}
                    aria-hidden="true"
                  />
                  <span className="pbe-quick-item-text" title={item.name}>
                    {item.name}
                  </span>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="pbe-btn-violet"
              onClick={onOpenStore}
            >
              Abrir todos os modelos na Loja
            </button>
          </div>
        )}

        {/* TERRAIN & SECTORS PANEL */}
        {(dockSection === "terreno" ||
          (!showSelectionView && dockSection === "selecionar")) && (
          <fieldset disabled={busy} className="pbe-section" data-testid="parking-terrain-panel">
            <label className="pbe-field">
              <span>Nome do cenário</span>
              <input
                className="pbe-input"
                maxLength={80}
                value={scene.name}
                onChange={(e) =>
                  onChangeScene({ ...scene, name: e.target.value })
                }
              />
            </label>

            <div className="pbe-field">
              <span>Formato do terreno</span>
              <div className="pbe-chip-grid">
                {SCENE_SHAPES.map((sh) => (
                  <button
                    key={sh}
                    type="button"
                    aria-pressed={(scene.shape || "rectangle") === sh}
                    onClick={() =>
                      onChangeScene({ ...scene, shape: sh as ParkingShape })
                    }
                  >
                    {SCENE_SHAPE_LABELS[sh].replace(" (Pátio)", "").replace(" (Chanfrado)", "")}
                  </button>
                ))}
              </div>
            </div>

            <div className="pbe-grid-2">
              <label className="pbe-field">
                <span>Largura (m)</span>
                <input
                  type="number"
                  className="pbe-input"
                  min={10}
                  max={1400}
                  value={scene.width}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (v >= 10 && v <= 1400) {
                      onChangeScene({ ...scene, width: v });
                    }
                  }}
                />
              </label>
              <label className="pbe-field">
                <span>Comp. (m)</span>
                <input
                  type="number"
                  className="pbe-input"
                  min={10}
                  max={1400}
                  value={scene.depth}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (v >= 10 && v <= 1400) {
                      onChangeScene({ ...scene, depth: v });
                    }
                  }}
                />
              </label>
            </div>

            <div className="pbe-field">
              <span>Estilo do piso</span>
              <div className="pbe-chip-grid">
                {GRAPHIC_THEMES.map((gr) => (
                  <button
                    key={gr}
                    type="button"
                    aria-pressed={(scene.graphic || "asphalt") === gr}
                    onClick={() => applyGraphicTheme(gr)}
                  >
                    <span
                      className="pbe-swatch"
                      style={{ background: GRAPHIC_THEME_PRESETS[gr].ground }}
                      aria-hidden="true"
                    />
                    {GRAPHIC_THEME_PRESETS[gr].label.split(" ")[0]}
                  </button>
                ))}
              </div>
            </div>

            <div className="pbe-row-inline">
              <label className="pbe-field pbe-color-field">
                <span>Cor do piso</span>
                <input
                  type="color"
                  className="pbe-input"
                  value={scene.ground}
                  onChange={(e) =>
                    onChangeScene({ ...scene, ground: e.target.value })
                  }
                />
              </label>
              <label className="pbe-check">
                <input
                  type="checkbox"
                  checked={snap}
                  onChange={(e) => onSnapChange(e.target.checked)}
                />
                <span>Encaixar na grade</span>
              </label>
            </div>

            <button
              type="button"
              className="pbe-btn-secondary"
              onClick={() => onChangeScene(fitSceneToObjects(scene, 8))}
            >
              Ajustar medidas aos elementos
            </button>

            <div className="pbe-subsection">
              <div className="pbe-subsection-head">
                <strong>Setores ({scene.sectors.length})</strong>
                <button
                  type="button"
                  className="pbe-btn-xs"
                  onClick={() =>
                    onChangeScene({
                      ...scene,
                      sectors: [
                        ...scene.sectors,
                        {
                          id: crypto.randomUUID(),
                          name: `Setor ${scene.sectors.length + 1}`,
                          color: "#7c3aed",
                        },
                      ],
                    })
                  }
                >
                  + Setor
                </button>
              </div>

              <div className="pbe-sector-list">
                {scene.sectors.map((s) => {
                  const sectorBays = scene.objects.filter(
                    (o) => o.kind === "space" && o.sectorId === s.id,
                  );
                  return (
                    <div key={s.id} className="pbe-sector-row">
                      <input
                        type="color"
                        className="pbe-sector-color"
                        aria-label={`Cor do setor ${s.name}`}
                        value={s.color}
                        onChange={(e) =>
                          onChangeScene({
                            ...scene,
                            sectors: scene.sectors.map((t) =>
                              t.id === s.id
                                ? { ...t, color: e.target.value }
                                : t,
                            ),
                          })
                        }
                      />
                      <input
                        className="pbe-input pbe-sector-name"
                        maxLength={40}
                        value={s.name}
                        aria-label="Nome do setor"
                        onChange={(e) =>
                          onChangeScene({
                            ...scene,
                            sectors: scene.sectors.map((t) =>
                              t.id === s.id
                                ? { ...t, name: e.target.value }
                                : t,
                            ),
                          })
                        }
                      />
                      <button
                        type="button"
                        className="pbe-btn-xs"
                        title={`Selecionar ${sectorBays.length} vagas`}
                        onClick={() =>
                          onSelectIds(sectorBays.map((b) => b.id))
                        }
                      >
                        {sectorBays.length}
                      </button>
                      <button
                        type="button"
                        className="pbe-btn-xs"
                        aria-label={`Excluir ${s.name}`}
                        onClick={() => {
                          if (scene.objects.some((o) => o.sectorId === s.id)) {
                            onError(
                              "Mova ou remova as vagas deste setor antes de excluí-lo.",
                            );
                            return;
                          }
                          onChangeScene({
                            ...scene,
                            sectors: scene.sectors.filter((t) => t.id !== s.id),
                          });
                        }}
                      >
                        ×
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {history.length > 0 && (
              <div className="pbe-subsection">
                <label className="pbe-field">
                  <span>Restaurar versão publicada</span>
                  <select
                    className="pbe-input"
                    value=""
                    disabled={busy}
                    onChange={(e) => {
                      if (e.target.value) onRestoreHistory(e.target.value);
                    }}
                  >
                    <option value="">Escolher revisão…</option>
                    {history.map((h) => (
                      <option key={h.id} value={h.id}>
                        Versão {h.revisao} · {h.criado_em}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </fieldset>
        )}
      </div>
    </aside>
  );
}
