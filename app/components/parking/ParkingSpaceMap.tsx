"use client";

import { useMemo, useRef, useState } from "react";
import ParkingPublishedScene from "./ParkingPublishedScene";
import { hasCustomParkingLayout, isSpaceAvailable, parkingLabel } from "./format";
import PublicIcon from "../PublicIcon";
import type { Space } from "./types";

export function spaceState(space: Space) {
  if (space.status === "OCUPADA") return { label: "Ocupada", className: "occupied", mark: "●" };
  if (space.status !== "LIVRE") return { label: "Indisponível", className: "blocked", mark: "×" };
  if (space.reservada) return { label: "Reservada", className: "reserved", mark: "R" };
  return { label: "Disponível", className: "available", mark: "○" };
}

function extractRowKey(codigo: string, index: number): string {
  const match = codigo.trim().toUpperCase().match(/^([A-Z]+)/);
  if (match && match[1]) return match[1].slice(0, 3);
  return `F${Math.floor(index / 8) + 1}`;
}

function CinemaParkingSeatMap({
  spaces,
  selectedId,
  onSelect,
  busy = false,
  has3dScene = false,
  onSwitchTo3d,
}: {
  spaces: Space[];
  selectedId: number | null;
  onSelect: (space: Space) => void;
  busy?: boolean;
  has3dScene?: boolean;
  onSwitchTo3d?: () => void;
}) {
  const [mode, setMode] = useState<"cinema" | "map" | "list">("cinema");
  const [query, setQuery] = useState("");
  const code = query.trim().toLocaleUpperCase("pt-BR");
  const [typeFilter, setTypeFilter] = useState<string>("");
  const [onlyFree, setOnlyFree] = useState(false);
  const [zoom, setZoom] = useState(1);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const positioned = hasCustomParkingLayout(spaces);
  const list = mode === "list";
  const width = Math.max(280, ...spaces.map((s) => s.posicao_x + 72));
  const height = Math.max(160, ...spaces.map((s) => s.posicao_y + 64));

  const visibleSpaces = useMemo(
    () =>
      spaces.filter(
        (s) =>
          s.codigo.toLocaleUpperCase("pt-BR").includes(code) &&
          (!typeFilter || s.tipo === typeFilter) &&
          (!onlyFree || isSpaceAvailable(s) || Boolean(s.minha_reserva) || s.id === selectedId),
      ),
    [spaces, code, typeFilter, onlyFree, selectedId],
  );

  const cinemaRows = useMemo(() => {
    const map = new Map<string, Space[]>();
    const sorted = [...visibleSpaces].sort((a, b) =>
      a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }),
    );
    sorted.forEach((sp, i) => {
      const rowKey = extractRowKey(sp.codigo, i);
      const list = map.get(rowKey) || [];
      list.push(sp);
      map.set(rowKey, list);
    });
    return [...map.entries()];
  }, [visibleSpaces]);

  const freeCount = visibleSpaces.filter(isSpaceAvailable).length;
  return (
    <section className="parking-v2-map parking-cinema-experience" aria-label="Mapa de vagas estilo cinema">
      <label className="parking-code-search">
        <span>Consultar vaga no setor</span>
        <input type="search" value={query} onChange={event => setQuery(event.target.value)}
          placeholder="Digite o código da vaga" maxLength={50} />
        <small role="status">{visibleSpaces.length} de {spaces.length} vagas · {freeCount} {freeCount === 1 ? "livre" : "livres"}</small>
      </label>
      <div className="parking-v2-map-tools">
        <div role="group" aria-label="Visualização das vagas">
          <button
            type="button"
            aria-pressed={mode === "cinema"}
            onClick={() => setMode("cinema")}
          >
            <PublicIcon name="community" size={17} />
            Assentos (Cinema)
          </button>
          {has3dScene && onSwitchTo3d && (
            <button type="button" onClick={onSwitchTo3d}>
              <PublicIcon name="layers" size={17} />
              Maquete 3D / 2D
            </button>
          )}
          <button
            type="button"
            aria-pressed={mode === "map"}
            disabled={!positioned}
            onClick={() => setMode("map")}
          >
            <PublicIcon name="pin" size={17} />
            Mapa
          </button>
          <button
            type="button"
            aria-pressed={list}
            onClick={() => setMode("list")}
          >
            <PublicIcon name="layers" size={17} />
            Lista de vagas
          </button>
        </div>
        <div className="parking-cinema-filters" role="group" aria-label="Filtros rápidos de assentos">
          {(
            [
              ["", "Todas"],
              ["COMUM", "Comum"],
              ["PCD", "♿ PCD"],
              ["IDOSO", "60+ Idoso"],
              ["RESERVADA", "★ Especial"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              aria-pressed={typeFilter === val}
              onClick={() => setTypeFilter(val)}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={onlyFree}
            onClick={() => setOnlyFree((v) => !v)}
          >
            Só livres
          </button>
        </div>
        {mode === "map" && positioned && (
          <div role="group" aria-label="Zoom do mapa">
            <button
              type="button"
              aria-label="Reduzir mapa"
              disabled={zoom <= 1}
              onClick={() => setZoom((z) => Math.max(1, z - 0.25))}
            >
              −
            </button>
            <span>{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              aria-label="Ampliar mapa"
              disabled={zoom >= 2}
              onClick={() => setZoom((z) => Math.min(2, z + 0.25))}
            >
              +
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                viewport.current?.scrollTo({ left: 0, top: 0 });
              }}
            >
              Voltar ao início
            </button>
          </div>
        )}
      </div>

      <div className="parking-v2-legend" aria-label="Legenda">
        <span className="available">○ Disponível</span>
        <span className="selected">✓ Selecionada</span>
        <span className="own">★ Minha reserva</span>
        <span className="reserved">R Reservada</span>
        <span className="occupied">● Ocupada</span>
        <span className="blocked">× Indisponível</span>
        <span>♿ PCD / 60+ Idoso / ★ Especial</span>
      </div>

      {mode === "cinema" ? (
        <div className="parking-cinema-hall" role="region" aria-label="Plateia de vagas do estacionamento">
          <div className="parking-cinema-screen" aria-hidden="true">
            <div className="parking-cinema-screen-arc" />
            <span>FRENTE · ACESSO AO TEMPLO E PORTARIA PRINCIPAL</span>
          </div>

          {cinemaRows.length ? (
            <div className="parking-cinema-rows">
              {cinemaRows.map(([rowLabel, rowSpaces]) => (
                <div key={rowLabel} className="parking-cinema-row">
                  <span className="parking-cinema-row-badge" aria-label={`Fileira ${rowLabel}`}>
                    {rowLabel}
                  </span>
                  <div className="parking-cinema-row-seats">
                    {rowSpaces.map((space) => {
                      const status = spaceState(space);
                      const selected = selectedId === space.id;
                      const own = Boolean(space.minha_reserva);
                      const selectable = isSpaceAvailable(space) && !busy;
                      const label = `Vaga ${space.codigo}, Fileira ${rowLabel}, ${space.setor_nome}, ${parkingLabel(space.tipo)}, ${own ? "sua reserva" : status.label}${selected ? ", selecionada" : ""}`;
                      return (
                        <button
                          key={space.id}
                          type="button"
                          className={`parking-cinema-seat ${status.className}${selected ? " selected" : ""}${own ? " own" : ""} type-${space.tipo.toLowerCase()}`}
                          aria-label={label}
                          aria-pressed={selected}
                          aria-disabled={!selectable && !own}
                          onClick={() => {
                            if (selectable || own) onSelect(space);
                          }}
                        >
                          <span className="parking-cinema-seat-backrest" aria-hidden="true" />
                          <strong className="parking-cinema-seat-code">{space.codigo}</strong>
                          <small className="parking-cinema-seat-meta">
                            {selected
                              ? "✓ Escolhida"
                              : own
                                ? "★ Minha"
                                : space.tipo === "PCD"
                                  ? "♿ PCD"
                                  : space.tipo === "IDOSO"
                                    ? "60+ Idoso"
                                    : space.tipo === "RESERVADA"
                                      ? "★ VIP"
                                      : status.label}
                          </small>
                        </button>
                      );
                    })}
                  </div>
                  <span className="parking-cinema-row-badge" aria-hidden="true">
                    {rowLabel}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="gestao-empty">
              Nenhuma vaga corresponde aos filtros selecionados nesta fileira.
            </p>
          )}

          <div className="parking-cinema-aisle-footer" aria-hidden="true">
            <span>⬆ CORREDOR DE CIRCULAÇÃO E ENTRADA DE VEÍCULOS ⬆</span>
          </div>
        </div>
      ) : (
        <>
          {!positioned && spaces.length > 0 && !list && (
            <p className="parking-v2-note">
              As posições deste setor precisam ser configuradas ou revisadas pela gestão. A lista mostra as vagas cadastradas.
            </p>
          )}
          {!list && (
            <p className="parking-v2-map-hint">
              Arraste para navegar. No celular, deslize para os lados. No teclado, use Tab e Enter.
            </p>
          )}
          <div
            ref={viewport}
            className={list ? "parking-v2-space-list" : "parking-v2-map-viewport"}
            onPointerDown={(event) => {
              if (list || event.pointerType !== "mouse") return;
              const node = event.currentTarget;
              drag.current = {
                x: event.clientX,
                y: event.clientY,
                left: node.scrollLeft,
                top: node.scrollTop,
                moved: false,
              };
              suppressClick.current = false;
            }}
            onPointerMove={(event) => {
              const state = drag.current;
              if (!state || !event.buttons) return;
              const dx = event.clientX - state.x,
                dy = event.clientY - state.y;
              if (Math.abs(dx) + Math.abs(dy) > 6) {
                state.moved = true;
                suppressClick.current = true;
                event.currentTarget.scrollLeft = state.left - dx;
                event.currentTarget.scrollTop = state.top - dy;
              }
            }}
            onPointerUp={() => {
              drag.current = null;
            }}
            onPointerCancel={() => {
              drag.current = null;
            }}
            onClickCapture={(event) => {
              if (suppressClick.current) {
                event.preventDefault();
                event.stopPropagation();
                suppressClick.current = false;
              }
            }}
          >
            <div
              className={list ? "parking-space-lines" : "parking-v2-map-extent"}
              style={list ? undefined : { width: width * zoom, height: height * zoom }}
            >
              <div
                className={list ? "parking-space-lines" : "parking-v2-map-canvas"}
                style={list ? undefined : { width, height, transform: `scale(${zoom})` }}
              >
                {visibleSpaces.map((space) => {
                  const status = spaceState(space),
                    selected = selectedId === space.id,
                    own = Boolean(space.minha_reserva);
                  const selectable = isSpaceAvailable(space) && !busy;
                  const label = `Vaga ${space.codigo}, ${space.setor_nome}, ${parkingLabel(space.tipo)}, ${own ? "sua reserva" : status.label}${selected ? ", selecionada" : ""}`;
                  return (
                    <button
                      key={space.id}
                      type="button"
                      className={`parking-v2-space ${status.className}${selected ? " selected" : ""}${own ? " own" : ""}`}
                      style={list ? undefined : {left:space.posicao_x,top:space.posicao_y}}
                      aria-label={label}
                      aria-pressed={selected}
                      aria-disabled={!selectable && !own}
                      onClick={() => {
                        if (selectable || own) onSelect(space);
                      }}
                    >
                      <strong>{space.codigo}</strong>
                      <span>{selected ? "✓" : own ? "Minha" : status.mark}</span>
                      {list && <span>{status.label}</span>}
                      {space.tipo !== "COMUM" && <small>{parkingLabel(space.tipo)}</small>}
                    </button>
                  );
                })}
              </div>
            </div>
            {!visibleSpaces.length && (
              <p className="gestao-empty">
                {spaces.length
                  ? "Nenhuma vaga corresponde ao filtro selecionado."
                  : "O mapa deste estacionamento ainda não foi configurado."}
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}

export default function ParkingSpaceMap(props: {
  spaces: Space[];
  selectedId: number | null;
  onSelect: (space: Space) => void;
  busy?: boolean;
}) {
  const [preferCinema, setPreferCinema] = useState(true);
  if (preferCinema) {
    return (
      <CinemaParkingSeatMap
        {...props}
        has3dScene
        onSwitchTo3d={() => setPreferCinema(false)}
      />
    );
  }
  return (
    <div className="parking-scene-with-cinema-toggle">
      <div className="parking-cinema-mode-banner">
        <span>Explorando a maquete interativa 3D / 2D</span>
        <button type="button" onClick={() => setPreferCinema(true)}>
          <PublicIcon name="community" size={16} />
          Voltar para Visão de Assentos (Cinema)
        </button>
      </div>
      <ParkingPublishedScene
        {...props}
        onSelect={(space) => {
          if (!props.busy && (isSpaceAvailable(space) || space.minha_reserva))
            props.onSelect(space);
        }}
        fallback={
          <CinemaParkingSeatMap
            {...props}
            has3dScene={false}
          />
        }
      />
    </div>
  );
}
