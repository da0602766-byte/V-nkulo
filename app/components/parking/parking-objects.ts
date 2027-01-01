import type { SceneObject } from "../../lib/parking-scene";
import { along, amount, CAR_PAINTS, dice, formOf, tone } from "./parking-forms";

type Vehicle = "car" | "suv" | "pickup" | "van" | "bus";
export type SceneShape = "box" | "sharpBox" | "sphere" | "cylinder" | "cone" | "prism" | "trunk" | "gable" | "wedge" | "arch" | "leaf" | "frond" | "ring" | "wheel" | `${Vehicle}${"Body" | "Glass" | "Tyre" | "Rim"}`;
/** Peça em coordenadas do terreno. */
export type SceneAdd = (geometry: SceneShape, color: string, x: number, h: number, y: number, w: number, height: number, d: number, r?: number, roughness?: number, metalness?: number, emissive?: string, tiltX?: number) => void;
/** Peça em coordenadas do próprio objeto, já girada com ele. A frente do objeto é +z; a dos veículos é -z. */
export type ScenePart = (geometry: SceneShape, color: string, dx: number, h: number, dz: number, pw: number, ph: number, pd: number, extraRot?: number, roughness?: number, metalness?: number, emissive?: string, tiltX?: number) => void;

const GLASS = "#27425e", METAL = "#838d9b", DARK = "#2a2f3a", CONCRETE = "#c8ccd3", WOOD = "#8a5f3c", LAMP = "#ffe2a6", FLAT = Math.PI / 2;

/** Veículo de catálogo. Serve para decoração e para as vagas ocupadas no editor. */
export function drawCatalogCar(part: ScenePart, paint: string, w: number, d: number, h = 1.5, kind: Vehicle = "car") {
  part(`${kind}Body`, paint, 0, h / 2, 0, w, h, d, 0, 0.34, 0.3); part(`${kind}Glass`, "#161b26", 0, h / 2, 0, w, h, d, 0, 0.12, 0.5);
  part(`${kind}Tyre`, "#17171c", 0, h / 2, 0, w, h, d, 0, 0.75, 0); part(`${kind}Rim`, "#c5c9d1", 0, h / 2, 0, w, h, d, 0, 0.35, 0.7);
  const low = kind === "bus" ? 0.27 : kind === "van" ? 0.38 : 0.42;
  for (const side of [-1, 1]) { part("box", "#fff", side * w * 0.31, h * low, -d * 0.492, w * 0.2, h * 0.075, d * 0.016, 0, 0.3, 0.1, "#fff0c9"); part("box", "#b3122b", side * w * 0.33, h * (low + 0.06), d * 0.485, w * 0.17, h * 0.07, d * 0.016, 0, 0.3, 0.1, "#ff2646"); }
}

function drawMoto(part: ScenePart, paint: string, w: number, d: number, h: number) {
  for (const end of [-1, 1]) { part("wheel", "#17171c", 0, h * 0.27, end * d * 0.34, w * 0.14, h * 0.54, h * 0.54, 0, 0.8, 0); part("wheel", "#c5c9d1", 0, h * 0.27, end * d * 0.34, w * 0.17, h * 0.3, h * 0.3, 0, 0.35, 0.7); }
  part("box", DARK, 0, h * 0.4, 0, w * 0.24, h * 0.26, d * 0.34, 0, 0.5, 0.5); part("leaf", paint, 0, h * 0.66, -d * 0.1, w * 0.17, h * 0.13, d * 0.16, 0, 0.3, 0.35); part("box", "#1b1d25", 0, h * 0.68, d * 0.17, w * 0.24, h * 0.1, d * 0.34, 0, 0.8, 0);
  part("cylinder", METAL, 0, h * 0.55, -d * 0.3, w * 0.07, h * 0.72, w * 0.07, 0, 0.35, 0.7, undefined, 0.38); part("box", DARK, 0, h * 0.9, -d * 0.22, w * 0.82, h * 0.045, d * 0.03, 0, 0.6, 0.3); part("box", "#fff", 0, h * 0.74, -d * 0.35, w * 0.2, h * 0.12, d * 0.05, 0, 0.3, 0.1, "#fff0c9");
}

const wheelchair = (ctx: CanvasRenderingContext2D, size: number) => {
  ctx.save(); ctx.scale(size, size); ctx.strokeStyle = ctx.fillStyle = "#fff"; ctx.lineWidth = 0.13; ctx.lineCap = ctx.lineJoin = "round";
  ctx.beginPath(); ctx.arc(-0.06, -0.62, 0.13, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-0.06, -0.4); ctx.lineTo(-0.04, 0.06); ctx.lineTo(0.3, 0.08); ctx.lineTo(0.46, 0.5); ctx.lineTo(0.58, 0.46); ctx.moveTo(-0.04, -0.2); ctx.lineTo(0.26, -0.2); ctx.stroke();
  ctx.beginPath(); ctx.arc(-0.06, 0.26, 0.36, -2.2, 0.75, true); ctx.stroke(); ctx.restore();
};

export type BayLook = { state: string; tint?: string; line: string };
/** Vaga do editor: pintura aberta na entrada, número grande e a situação na barra de parada. */
export function drawParkingSpace(ctx: CanvasRenderingContext2D, o: SceneObject, part: ScenePart, { state, tint, line }: BayLook) {
  const w = o.width, d = o.depth, type = o.spaceType || "COMUM", blue = type === "PCD" || type === "IDOSO";
  ctx.fillStyle = blue ? "#2563c9" : type === "RESERVADA" ? "#5a35ad" : state === "blocked" ? "#7f1d2d55" : state === "mine" ? "#6420e888" : "#00000024"; ctx.fillRect(-w / 2, -d / 2, w, d);
  if (tint) { ctx.fillStyle = tint; ctx.fillRect(-w / 2, d / 2 - 0.26, w, 0.26); }
  ctx.strokeStyle = line; ctx.lineWidth = 0.13; ctx.lineCap = "butt"; ctx.beginPath(); ctx.moveTo(-w / 2, d / 2); ctx.lineTo(-w / 2, -d / 2); ctx.lineTo(w / 2, -d / 2); ctx.lineTo(w / 2, d / 2); ctx.stroke();
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#fff"; const size = Math.min(1.05, w * 0.36);
  ctx.font = `700 ${size}px Instrument,system-ui,sans-serif`; ctx.fillText(o.name, 0, d / 2 - 0.32 - size * 0.62, w - 0.36);
  ctx.save(); ctx.translate(0, -d * 0.1); const mark = Math.min(w * 0.42, d * 0.22);
  if (type === "PCD") wheelchair(ctx, mark); else if (type === "IDOSO") { ctx.font = `700 ${mark}px Instrument,system-ui,sans-serif`; ctx.fillText("60+", 0, 0, w - 0.4); }
  else if (type === "RESERVADA") { ctx.beginPath(); for (let index = 0; index < 10; index++) { const reach = index % 2 ? mark * 0.3 : mark * 0.7, turn = index * Math.PI / 5; ctx.lineTo(Math.sin(turn) * reach, -Math.cos(turn) * reach); } ctx.fill(); }
  ctx.restore();
  part("box", state === "reserved" ? "#f2a91f" : state === "blocked" ? "#e5484d" : state === "mine" ? "#8b4dff" : state === "occupied" ? "#8b93a3" : "#38c172", 0, 0.08, -d * 0.4, w * 0.62, 0.15, 0.2, 0, 0.6, 0.05);
  if (state === "blocked") for (const x of [-0.24, 0.24]) drawCone(part, "#f26b21", x * w, d * 0.08, 0.5, 0.8);
  if (state === "occupied") { const roll = dice(o.id); drawCatalogCar(part, CAR_PAINTS[roll % CAR_PAINTS.length], Math.min(1.9, w * 0.72), Math.min(4.6, d * 0.86), roll % 3 ? 1.5 : 1.78, roll % 3 ? "car" : roll % 2 ? "suv" : "pickup"); }
}

function drawCone(part: ScenePart, color: string, x: number, z: number, w: number, h: number) {
  part("box", DARK, x, h * 0.035, z, w, h * 0.07, w, 0, 0.8, 0); part("cone", color, x, h * 0.53, z, w * 0.72, h * 0.94, w * 0.72, 0, 0.55, 0);
  for (const at of [0.36, 0.6]) part("trunk", "#f8fafc", x, h * at, z, w * 0.72 * (1.05 - at) * 1.16, h * 0.12, w * 0.72 * (1.05 - at) * 1.16, 0, 0.5, 0);
}

/** Pintura feita só no chão. Devolve falso quando o item tem volume. */
function paintMarking(ctx: CanvasRenderingContext2D, form: string, o: SceneObject, accent: string, key: string) {
  const w = o.width, d = o.depth; ctx.fillStyle = ctx.strokeStyle = o.color; ctx.lineCap = "butt"; ctx.lineJoin = "round";
  if (form === "crosswalk") { const bars = amount(w / 0.9, 3, 40), step = w / bars; for (let index = 0; index < bars; index++) ctx.fillRect(-w / 2 + step * (index + 0.22), -d / 2, step * 0.56, d); return true; }
  if (form === "arrow") { ctx.beginPath(); for (const [x, y] of [[0, -0.5], [0.5, -0.12], [0.17, -0.12], [0.17, 0.5], [-0.17, 0.5], [-0.17, -0.12], [-0.5, -0.12]]) ctx.lineTo(x * w, y * d); ctx.fill(); return true; }
  if (form === "turn") {
    ctx.save(); if (key === "arrow_left") ctx.scale(-1, 1); ctx.lineWidth = w * 0.2; ctx.beginPath(); ctx.moveTo(-w * 0.26, d / 2); ctx.lineTo(-w * 0.26, 0); ctx.quadraticCurveTo(-w * 0.26, -d * 0.22, 0, -d * 0.22); ctx.lineTo(w * 0.16, -d * 0.22); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(w / 2, -d * 0.22); ctx.lineTo(w * 0.12, -d * 0.44); ctx.lineTo(w * 0.12, 0); ctx.fill(); ctx.restore(); return true;
  }
  if (form === "doubleArrow") { for (const side of [-1, 1]) { ctx.save(); ctx.translate(side * w / 4, 0); ctx.scale(1, side); ctx.fillRect(-w * 0.05, -d * 0.23, w * 0.1, d * 0.7); ctx.beginPath(); ctx.moveTo(0, -d * 0.48); ctx.lineTo(w * 0.18, -d * 0.15); ctx.lineTo(-w * 0.18, -d * 0.15); ctx.fill(); ctx.restore(); } return true; }
  if (form === "dashed") { for (let index = 0; index < 6; index++) ctx.fillRect(-w / 2, -d / 2 + d * index / 6, w, d / 11); return true; }
  if (form === "doubleLine") { for (const side of [-0.45, 0.2]) ctx.fillRect(w * side, -d / 2, w / 4, d); return true; }
  const hatch = (color: string, gap: number, thick: number) => { ctx.save(); ctx.beginPath(); ctx.rect(-w / 2, -d / 2, w, d); ctx.clip(); ctx.rotate(Math.PI / 5); ctx.fillStyle = color; for (let y = -w - d; y < w + d; y += gap) ctx.fillRect(-w - d, y, 2 * (w + d), thick); ctx.restore(); };
  if (form === "stripes") { hatch(o.color, 0.65, 0.24); ctx.lineWidth = 0.12; ctx.strokeRect(-w / 2 + 0.06, -d / 2 + 0.06, w - 0.12, d - 0.12); return true; }
  if (form === "surface") { ctx.beginPath(); ctx.roundRect(-w / 2, -d / 2, w, d, Math.min(0.5, w / 5)); ctx.fill(); ctx.strokeStyle = "#ffffffb0"; ctx.lineWidth = 0.1; ctx.stroke(); return true; }
  if (form !== "road_strip") return false;
  ctx.beginPath(); ctx.roundRect(-w / 2, -d / 2, w, d, Math.min(0.6, d / 8)); ctx.fill();
  const word = key === "bay_dropoff" ? "EMBARQUE" : key === "bay_bus" ? "ÔNIBUS" : key === "bay_loading" ? "CARGA" : "", wide = w >= d;
  if (word) { hatch(`${accent}2e`, 1.1, 0.4); ctx.strokeStyle = accent; ctx.lineWidth = 0.15; ctx.strokeRect(-w / 2 + 0.16, -d / 2 + 0.16, w - 0.32, d - 0.32); ctx.fillStyle = accent; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = `700 ${Math.min(1.5, d * 0.34)}px Instrument,system-ui,sans-serif`; ctx.fillText(word, 0, 0, w - 1.2); return true; }
  if (key === "road_turn_pad") { ctx.strokeStyle = `${accent}99`; ctx.lineWidth = 0.14; ctx.setLineDash([0.9, 0.8]); ctx.beginPath(); ctx.arc(0, 0, Math.min(w, d) * 0.36, 0, 7); ctx.stroke(); ctx.setLineDash([]); return true; }
  const long = wide ? w : d, short = wide ? d : w; if (!wide) ctx.rotate(FLAT);
  ctx.fillStyle = "#f4f3ee66"; for (const side of [-1, 1]) ctx.fillRect(-long / 2 + 0.3, side * (short / 2 - 0.3) - 0.06, long - 0.6, 0.12);
  ctx.strokeStyle = key === "road_double_lane" ? accent : "#f4f3eeb0"; ctx.lineWidth = 0.15; const rails = key === "road_double_lane" ? [-0.16, 0.16] : [0]; if (rails.length === 1) ctx.setLineDash([1.4, 1.2]);
  for (const at of rails) { ctx.beginPath(); ctx.moveTo(-long / 2 + 0.8, at); ctx.lineTo(long / 2 - 0.8, at); ctx.stroke(); } ctx.setLineDash([]); return true;
}

/**
 * Desenha um item que não é vaga. O que tem volume sai por `part`; o que é
 * pintura vai direto para `ctx`, já posicionado no centro do item.
 */
export function drawSceneObject(ctx: CanvasRenderingContext2D, o: SceneObject, part: ScenePart) {
  const { form, accent, key } = formOf(o), w = o.width, d = o.depth, h = o.height, c = o.color, small = Math.min(w, d);
  if (paintMarking(ctx, form, o, accent, key)) return;
  const shade = (grow = 0.25) => { ctx.fillStyle = "#0000001f"; ctx.beginPath(); ctx.roundRect(-w / 2 - grow, -d / 2 - grow, w + grow * 2, d + grow * 2, 0.4); ctx.fill(); };
  const posts = (xs: number[], zs: number[], tall: number, thick: number, color: string, round = false) => { for (const x of xs) for (const z of zs) part(round ? "cylinder" : "box", color, x, tall / 2, z, thick, tall, thick, 0, 0.45, 0.45); };
  const trunk = (tall: number, thick: number) => part("trunk", accent, 0, tall / 2, 0, thick, tall, thick, dice(o.id) % 360, 0.95, 0);
  const crown = (x: number, y: number, z: number, reach: number, tall: number, color: string) => part("leaf", color, x, y, z, reach, tall, reach, (dice(o.id) + x * 97 + y * 31) % 360, 0.92, 0);
  /** Fileira de janelas em arco ou retas nas duas laterais. */
  const windows = (shape: "arch" | "box", total: number, x: number, y: number, long: number, wide: number, tall: number) => { for (const z of along(total, long)) for (const side of [-1, 1]) { part(shape, tone(c, 0.35), side * x, y, z, wide + 0.24, tall + 0.24, 0.1, 90, 0.8, 0); part(shape, GLASS, side * (x + 0.03), y, z, wide, tall, 0.1, 90, 0.18, 0.35, "#f0c27a"); } };

  switch (form) {
    case "church": case "chapel": {
      shade(0.9);
      if (key === "church_modern") {
        part("box", CONCRETE, 0, 0.15, 0, w, 0.3, d, 0, 0.9, 0); part("box", c, 0, h * 0.33, -d * 0.06, w * 0.94, h * 0.62, d * 0.84, 0, 0.8, 0); part("box", tone(c, -0.18), -w * 0.3, h * 0.42, -d * 0.05, w * 0.32, h * 0.8, d * 0.9, 0, 0.82, 0);
        part("box", GLASS, w * 0.14, h * 0.32, d * 0.365, w * 0.56, h * 0.52, 0.16, 0, 0.14, 0.45, "#f0c27a"); for (const x of along(7, w * 0.56)) part("box", "#eef1f5", w * 0.14 + x, h * 0.32, d * 0.375, 0.12, h * 0.54, 0.2, 0, 0.5, 0.3);
        part("box", DARK, w * 0.1, h * 0.67, 0, w * 0.86, 0.34, d * 0.98, 0, 0.6, 0.2); part("box", "#fff", -w * 0.3, h * 0.55, d * 0.405, 0.34, h * 0.42, 0.14, 0, 0.4, 0.1, accent); part("box", "#fff", -w * 0.3, h * 0.62, d * 0.405, w * 0.13, 0.34, 0.14, 0, 0.4, 0.1, accent);
        part("box", CONCRETE, w * 0.14, 0.12, d * 0.46, w * 0.5, 0.24, d * 0.1, 0, 0.9, 0); return;
      }
      const wall = h * 0.46, pitch = h * 0.24, tower = Math.min(w * 0.3, 4.4), top = h * (form === "chapel" ? 0.74 : 0.7), front = d * 0.36, slate = form === "chapel" ? "#8a4b36" : "#4b5270", gold = "#d8a93a";
      part("box", CONCRETE, 0, 0.16, 0, w, 0.32, d, 0, 0.92, 0); part("sharpBox", c, 0, 0.3 + wall / 2, -d * 0.05, w * 0.86, wall, d * 0.84, 0, 0.85, 0);
      part("gable", slate, 0, 0.3 + wall + pitch / 2, -d * 0.05, w * 0.98, pitch, d * 0.88, 0, 0.7, 0.05); part("gable", c, 0, 0.3 + wall + pitch * 0.44, -d * 0.045, w * 0.84, pitch * 0.9, d * 0.9, 0, 0.85, 0);
      windows("arch", amount(d / 4.4, 2, 7), w * 0.43, 0.3 + wall * 0.54, d * 0.58, Math.min(1.3, w * 0.1), wall * 0.6);
      part("sharpBox", tone(c, 0.18), 0, 0.3 + top / 2, front, tower, top, tower, 0, 0.84, 0); part("box", tone(c, 0.4), 0, 0.3 + top, front, tower + 0.4, 0.28, tower + 0.4, 0, 0.8, 0); part("box", tone(c, 0.4), 0, 0.3 + wall, front, tower + 0.22, 0.2, tower + 0.22, 0, 0.8, 0);
      part("prism", slate, 0, 0.44 + top + h * 0.09, front, tower * 1.04, h * 0.18, tower * 1.04, 0, 0.65, 0.05); const peak = 0.44 + top + h * 0.18;
      part("box", gold, 0, peak + 0.5, front, 0.16, 1.4, 0.16, 0, 0.3, 0.6, "#a8791c"); part("box", gold, 0, peak + 0.72, front, 0.8, 0.16, 0.16, 0, 0.3, 0.6, "#a8791c");
      for (const turn of [0, 90]) part("arch", DARK, 0, 0.3 + top * 0.84, front, tower * 0.42, top * 0.18, tower + 0.06, turn, 0.9, 0);
      const face = front + tower / 2; part("arch", tone(c, 0.5), 0, 0.3 + wall * 0.34, face, tower * 0.64, wall * 0.68, 0.24, 0, 0.8, 0); part("arch", "#6f4527", 0, 0.3 + wall * 0.31, face + 0.08, tower * 0.48, wall * 0.6, 0.2, 0, 0.7, 0); part("box", "#4d2f1a", 0, 0.3 + wall * 0.25, face + 0.14, 0.07, wall * 0.48, 0.14, 0, 0.8, 0);
      part("cylinder", tone(c, 0.5), 0, 0.3 + top * 0.6, face, tower * 0.48, 0.18, tower * 0.48, 0, 0.8, 0, undefined, FLAT); part("cylinder", "#6f55c9", 0, 0.3 + top * 0.6, face + 0.04, tower * 0.36, 0.2, tower * 0.36, 0, 0.2, 0.3, "#8b6be8", FLAT);
      for (const step of [0, 1]) part("box", tone(CONCRETE, -0.06 * step), 0, 0.12 - step * 0.06, face + 0.3 + step * 0.34, tower * (1 + step * 0.2), 0.24 - step * 0.12, 0.5, 0, 0.92, 0);
      return;
    }
    case "hall": {
      shade(); const home = /pastoral|kids|storage/.test(key), wall = home ? h * 0.66 : h * 0.9;
      part("box", CONCRETE, 0, 0.1, 0, w, 0.2, d, 0, 0.92, 0); part("sharpBox", c, 0, wall / 2, 0, w * 0.94, wall, d * 0.92, 0, 0.84, 0);
      if (home) { part("gable", key.includes("kids") ? tone(accent, -0.28) : "#9a5138", 0, wall + h * 0.17, 0, w, h * 0.34, d, 0, 0.75, 0); part("gable", c, 0, wall + h * 0.14, 0, w * 0.86, h * 0.29, d * 1.005, 0, 0.84, 0); }
      else { part("box", accent, 0, wall, 0, w, h * 0.11, d, 0, 0.6, 0.1); part("box", tone(accent, 0.45), 0, wall + h * 0.05, 0, w * 0.93, 0.1, d * 0.9, 0, 0.9, 0); if (small > 5) for (const x of [-0.22, -0.06]) { part("box", "#dfe3e8", x * w, wall + h * 0.05 + 0.36, -d * 0.18, 1.1, 0.7, 1, 0, 0.7, 0.2); part("cylinder", DARK, x * w, wall + h * 0.05 + 0.72, -d * 0.18, 0.7, 0.05, 0.7, 0, 0.6, 0.2); } }
      const panes = amount(w / 2.6, 2, 9), pane = Math.min(1.5, w / panes * 0.62), line = wall * 0.56;
      for (const x of along(panes, w * 0.94 - pane * 1.7)) for (const side of [-1, 1]) { if (side > 0 && Math.abs(x) < Math.min(1.5, w * 0.16)) continue; part("box", tone(c, 0.4), x, line, side * d * 0.462, pane + 0.2, wall * 0.4 + 0.2, 0.1, 0, 0.8, 0); part("box", GLASS, x, line, side * d * 0.466, pane, wall * 0.4, 0.12, 0, 0.16, 0.4, "#f0c27a"); }
      windows("box", amount(d / 3, 1, 7), w * 0.47, line, d * 0.66, Math.min(1.4, d * 0.16), wall * 0.4);
      const door = Math.min(2.2, w * 0.24); part("box", "#1f3247", 0, wall * 0.35 + 0.1, d * 0.468, door, wall * 0.7, 0.14, 0, 0.18, 0.4, "#f0c27a"); part("box", tone(c, 0.5), 0, wall * 0.35 + 0.1, d * 0.475, 0.09, wall * 0.7, 0.16, 0, 0.7, 0.1); part("box", accent, 0, wall * 0.76, d * 0.5, door + 0.9, 0.14, d * 0.1, 0, 0.55, 0.1);
      return;
    }
    case "booth": {
      shade(); if (small < 1.5) { part("box", c, 0, h / 2, 0, w, h, d, 0, 0.55, 0.3); part("box", tone(c, 0.16), 0, h * 0.52, d * 0.5, w * 0.82, h * 0.8, 0.05, 0, 0.5, 0.3); part("box", accent, 0, h * 0.68, d * 0.53, w * 0.3, h * 0.14, 0.04, 0, 0.5, 0, accent); part("box", DARK, w * 0.3, h * 0.45, d * 0.53, 0.06, h * 0.12, 0.05, 0, 0.4, 0.5); return; }
      const sill = h * 0.4, pane = h * 0.38, long = w > d * 1.9; part("box", CONCRETE, 0, 0.08, 0, w, 0.16, d, 0, 0.92, 0); part("sharpBox", c, 0, h * 0.44, 0, w * 0.88, h * 0.86, d * 0.88, 0, 0.8, 0.02);
      for (const side of [-1, 1]) { part("box", GLASS, 0, sill + pane / 2, side * d * 0.442, w * (long ? 0.5 : 0.7), pane, 0.06, 0, 0.14, 0.45, "#f0c27a"); part("box", GLASS, side * w * 0.442, sill + pane / 2, 0, 0.06, pane, d * 0.66, 0, 0.14, 0.45, "#f0c27a"); }
      for (const z of [-1, 1]) for (const x of long ? [-0.25, 0, 0.25] : [-0.35, 0, 0.35]) part("box", tone(c, -0.3), x * w, sill + pane / 2, z * d * 0.45, 0.07, pane + 0.1, 0.08, 0, 0.6, 0.2);
      part("box", accent, 0, sill * 0.52, d * 0.447, w * 0.88, 0.14, 0.05, 0, 0.5, 0, accent); part("box", tone(accent, -0.15), 0, h * 0.9, 0, w, h * 0.08, d, 0, 0.55, 0.1); part("box", tone(accent, 0.3), 0, h * 0.955, 0, w * 0.86, h * 0.05, d * 0.86, 0, 0.6, 0.1); return;
    }
    case "kiosk": {
      shade(); part("box", CONCRETE, 0, 0.08, 0, w, 0.16, d, 0, 0.92, 0); part("sharpBox", c, 0, h * 0.42, -d * 0.06, w * 0.88, h * 0.82, d * 0.72, 0, 0.82, 0); part("box", "#20242f", 0, h * 0.53, d * 0.302, w * 0.72, h * 0.34, 0.06, 0, 0.9, 0, "#d99b4a");
      part("box", WOOD, 0, h * 0.35, d * 0.34, w * 0.82, 0.12, d * 0.16, 0, 0.6, 0); part("box", tone(c, -0.14), 0, h * 0.18, d * 0.305, w * 0.8, h * 0.28, 0.08, 0, 0.8, 0); part("box", tone(accent, -0.2), 0, h * 0.88, -d * 0.04, w * 0.98, h * 0.1, d * 0.84, 0, 0.6, 0.05);
      const bands = amount(w / 0.6, 5, 16) | 1, band = w * 0.96 / bands; for (const [index, x] of along(bands, w * 0.96 - band).entries()) part("box", index % 2 ? "#fbfaf7" : accent, x, h * 0.755, d * 0.41, band, 0.07, d * 0.26, 0, 0.75, 0, undefined, 0.42);
      part("box", "#fff", 0, h * 0.89, d * 0.385, w * 0.46, h * 0.1, 0.06, 0, 0.5, 0, accent); return;
    }
    case "canopy": case "solar_canopy": {
      const solar = form === "solar_canopy", ground = h < 2.2, lean = ground ? 0.42 : solar ? 0.09 : 0.05, bays = amount(w / 5, 1, 6) + 1, high = h - Math.sin(lean) * d / 2 - 0.08;
      const edges = along(bays, w * 0.9); posts(edges, ground ? [0] : [-d * 0.38, ...(d > 7 ? [0] : []), d * 0.38], high, ground ? 0.16 : 0.2, tone(c, solar ? -0.1 : -0.2)); for (const x of edges) { part("box", CONCRETE, x, 0.07, ground ? 0 : -d * 0.38, 0.5, 0.14, 0.5, 0, 0.9, 0); part("box", tone(c, -0.2), x, high, 0, 0.14, 0.18, d * 0.96, 0, 0.45, 0.45, undefined, lean); }
      if (!solar) { part("box", c, 0, high + 0.16, 0, w, 0.1, d, 0, 0.45, 0.35, undefined, lean); for (const x of along(amount(w / 0.8, 4, 24), w * 0.96)) part("box", tone(c, 0.22), x, high + 0.225, 0, 0.09, 0.07, d, 0, 0.45, 0.35, undefined, lean); part("box", accent, 0, high + 0.16 - Math.sin(lean) * d / 2, d / 2, w, 0.24, 0.1, 0, 0.4, 0.3); part("box", "#fff", 0, high + 0.06, 0, w * 0.5, 0.05, 0.12, 0, 0.5, 0, LAMP); return; }
      part("box", "#dfe5ec", 0, high + 0.15, 0, w, 0.07, d, 0, 0.4, 0.5, undefined, lean); const across = amount(w / 1.25, 2, 14), rows = amount(d / 1.9, 1, 8), pw = w / across, pd = d / rows;
      for (const z of along(rows, d - pd)) for (const x of along(across, w - pw)) { const y = high + 0.2 - Math.sin(lean) * z; part("sharpBox", "#173a6b", x, y, z * Math.cos(lean), pw * 0.92, 0.05, pd * 0.94, 0, 0.14, 0.55, undefined, lean); part("sharpBox", "#5f8fc4", x, y + 0.006, z * Math.cos(lean), pw * 0.9, 0.05, 0.03, 0, 0.3, 0.5, undefined, lean); }
      return;
    }
    case "pergola": {
      posts([-w * 0.44, w * 0.44], along(d > 6 ? 3 : 2, d * 0.86), h, 0.26, c); for (const x of [-1, 1]) part("box", tone(c, -0.1), x * w * 0.44, h, 0, 0.2, 0.24, d, 0, 0.85, 0);
      const beams = amount(d / 0.55, 5, 18); for (const z of along(beams, d * 0.94)) part("box", tone(c, 0.12), 0, h + 0.17, z, w, 0.15, 0.1, 0, 0.85, 0);
      for (const [index, x] of along(amount(w / 1.3, 3, 8), w * 0.84).entries()) { crown(x, h + 0.3, (index % 2 ? 0.3 : -0.3) * d, 0.62, 0.26, tone(accent, index % 2 ? 0.12 : -0.08)); } part("trunk", WOOD, -w * 0.4, h / 2, d * 0.38, 0.14, h, 0.14, 0, 0.9, 0); return;
    }
    case "tent": {
      const eave = h * 0.6; posts([-w * 0.46, w * 0.46], along(d > 8 ? 3 : 2, d * 0.92), eave, 0.12, "#dfe3e8", true); for (const x of [-1, 1]) for (const z of [-1, 1]) part("box", "#9aa1ac", x * w * 0.46, 0.05, z * d * 0.46, 0.4, 0.1, 0.4, 0, 0.6, 0.4);
      part("prism", c, 0, eave + h * 0.2, 0, w, h * 0.4, d, 0, 0.85, 0); part("box", c, 0, eave - 0.02, 0, w, 0.06, d, 0, 0.9, 0);
      for (const side of [-1, 1]) { const across = amount(w / 0.7, 4, 20), deep = amount(d / 0.7, 4, 20); for (const [index, x] of along(across, w - w / across).entries()) part("sharpBox", index % 2 ? c : accent, x, eave - 0.18, side * d / 2, w / across, 0.34, 0.04, 0, 0.85, 0); for (const [index, z] of along(deep, d - d / deep).entries()) part("sharpBox", index % 2 ? c : accent, side * w / 2, eave - 0.18, z, 0.04, 0.34, d / deep, 0, 0.85, 0); }
      part("sphere", accent, 0, h, 0, 0.12, 0.12, 0.12, 0, 0.5, 0.1); return;
    }
    case "ramp": {
      const tall = Math.max(0.18, h); part("wedge", c, 0, tall / 2, 0, w * 0.9, tall, d, 0, 0.88, 0); const slope = Math.hypot(d, tall), lean = Math.atan2(tall, d);
      for (const z of along(amount(d / 0.7, 3, 22), d * 0.9)) part("sharpBox", tone(c, 0.2), 0, tall * (0.5 - z / d) + 0.015, z, w * 0.78, 0.03, 0.08, 0, 0.9, 0, undefined, lean);
      for (const side of [-1, 1]) { part("sharpBox", accent, side * w * 0.47, tall / 2 + 0.1, 0, Math.min(0.22, w * 0.07), 0.2, slope, 0, 0.6, 0.1, undefined, lean); if (w < 3 || tall > 1.3) { for (const z of along(amount(d / 1.7, 2, 9), d * 0.94)) part("cylinder", METAL, side * w * 0.47, tall * (0.5 - z / d) + 0.5, z, 0.07, 1, 0.07, 0, 0.35, 0.6); for (const y of [0.55, 0.98]) part("box", METAL, side * w * 0.47, tall / 2 + y, 0, 0.07, 0.06, slope * 0.95, 0, 0.35, 0.6, undefined, lean); } }
      return;
    }
    case "portal": {
      for (const side of [-1, 1]) { part("box", CONCRETE, side * w * 0.44, 0.22, 0, w * 0.13, 0.44, d, 0, 0.9, 0); part("box", c, side * w * 0.44, h / 2, 0, Math.min(0.8, w * 0.1), h, d * 0.62, 0, 0.5, 0.25); part("box", "#fff", side * w * 0.44, h * 0.44, d * 0.32, 0.12, h * 0.5, 0.05, 0, 0.4, 0, accent); }
      part("box", c, 0, h - h * 0.12, 0, w, h * 0.24, d * 0.8, 0, 0.5, 0.25); part("box", tone(c, 0.3), 0, h + 0.05, 0, w * 1.02, 0.12, d * 0.92, 0, 0.5, 0.25); for (const side of [-1, 1]) { part("box", accent, 0, h * 0.88, side * d * 0.41, w * 0.66, h * 0.15, 0.06, 0, 0.4, 0, accent); part("box", "#fff", 0, h * 0.88, side * (d * 0.41 + 0.03), w * 0.42, h * 0.035, 0.05, 0, 0.4, 0, "#fff"); }
      return;
    }
    case "gate_arm": {
      const tall = Math.max(1.15, h), from = -w * 0.44, reach = w * 0.84, parts = amount(reach / 0.55, 4, 12); part("box", CONCRETE, from, 0.06, 0, 0.9, 0.12, 0.8, 0, 0.9, 0); part("box", c, from, tall * 0.48, 0, 0.55, tall * 0.9, 0.5, 0, 0.45, 0.25); part("box", DARK, from, tall * 0.95, 0, 0.62, 0.1, 0.57, 0, 0.5, 0.3); part("sphere", "#ffb02e", from, tall * 1.06, 0, 0.1, 0.1, 0.1, 0, 0.3, 0, "#ff9500");
      for (let index = 0; index < parts; index++) part("box", index % 2 ? "#fff" : accent === "#f8fafc" ? "#e0453a" : accent, from + 0.34 + reach * (index + 0.5) / parts, tall * 0.8, 0.08, reach / parts, 0.13, 0.09, 0, 0.45, 0.05);
      part("box", METAL, w * 0.47, tall * 0.38, 0, 0.13, tall * 0.76, 0.13, 0, 0.4, 0.5); part("box", DARK, from, tall * 0.62, 0.26, 0.28, 0.2, 0.03, 0, 0.3, 0.2, "#4fb0ff"); return;
    }
    case "gate_slide": {
      part("sharpBox", "#6b7280", 0, 0.02, 0, w, 0.04, 0.16, 0, 0.5, 0.5); for (const side of [-1, 1]) { part("box", CONCRETE, side * w * 0.485, h * 0.52, 0, Math.max(0.3, w * 0.04), h * 1.04, Math.max(0.35, d), 0, 0.85, 0); part("box", tone(CONCRETE, -0.2), side * w * 0.485, h * 1.06, 0, Math.max(0.4, w * 0.052), 0.1, Math.max(0.45, d * 1.2), 0, 0.85, 0); }
      for (const y of [0.16, h * 0.5, h * 0.93]) part("box", c, 0, y, 0, w * 0.94, 0.1, 0.1, 0, 0.45, 0.45); for (const x of along(amount(w / 0.26, 6, 34), w * 0.92)) part("box", c, x, h * 0.54, 0, 0.05, h * 0.78, 0.05, 0, 0.45, 0.45);
      if (key.includes("double")) part("box", tone(c, 0.3), 0, h * 0.54, 0, 0.14, h * 0.86, 0.14, 0, 0.45, 0.45); part("box", accent, w * 0.3, h * 0.5, 0.07, 0.5, 0.3, 0.05, 0, 0.4, 0.3); return;
    }
    case "roundabout": {
      ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(0, 0, w / 2, d / 2, 0, 0, 7); ctx.fill(); ctx.strokeStyle = "#f4f3ee"; ctx.lineWidth = 0.14; ctx.setLineDash([1, 0.9]); ctx.beginPath(); ctx.ellipse(0, 0, w * 0.37, d * 0.37, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]); ctx.beginPath(); ctx.ellipse(0, 0, w * 0.485, d * 0.485, 0, 0, 7); ctx.stroke();
      part("cylinder", CONCRETE, 0, 0.14, 0, w * 0.5, 0.28, d * 0.5, 0, 0.9, 0); part("cylinder", accent, 0, 0.2, 0, w * 0.45, 0.28, d * 0.45, 0, 0.95, 0); part("trunk", WOOD, 0, 0.9, 0, 0.26, 1.4, 0.26, 0, 0.95, 0); crown(0, 2, 0, small * 0.13, small * 0.12, tone(accent, -0.1)); crown(small * 0.06, 2.5, 0.1, small * 0.09, small * 0.08, tone(accent, 0.14));
      for (let index = 0; index < 8; index++) { const turn = index * Math.PI / 4; crown(Math.cos(turn) * w * 0.17, 0.42, Math.sin(turn) * d * 0.17, 0.34, 0.24, index % 2 ? "#d8527a" : "#f0b93a"); } return;
    }
    case "bump": {
      const table = d > 2, total = amount(w / 0.55, 4, 30), band = w / total; part(table ? "box" : "cylinder", table ? "#5a606d" : DARK, 0, table ? h / 2 : 0.01, 0, table ? w : h * 2, table ? h : w, table ? d : d, table ? 0 : 90, 0.9, 0, undefined, table ? 0 : FLAT);
      for (const [index, x] of along(total, w - band).entries()) if (table) { if (index % 2) part("sharpBox", "#f8fafc", x, h + 0.01, 0, band, 0.02, d * 0.66, 0, 0.8, 0); for (const side of [-1, 1]) part("prism", index % 2 ? "#f2c230" : DARK, x, h * 0.5, side * d * 0.42, band, h * 1.04, d * 0.16, 0, 0.8, 0); } else part("box", index % 2 ? DARK : c, x, h * 0.42, 0, band * 0.96, h * 0.84, d * 0.72, 0, 0.75, 0);
      return;
    }
    case "wall_solid": {
      const deep = Math.max(0.2, d), low = h < 1; part("box", c, 0, h * 0.48, 0, w, h * 0.94, deep * 0.72, 0, 0.9, 0); part("box", tone(accent, low ? 0 : 0.3), 0, h * 0.97, 0, w, Math.min(0.16, h * 0.16), deep, 0, 0.85, 0); if (low) return;
      for (const x of along(amount(w / 2.6, 2, 12), w - 0.4)) { part("box", tone(c, 0.1), x, h * 0.5, 0, 0.4, h, deep, 0, 0.9, 0); part("box", tone(accent, 0.3), x, h + 0.05, 0, 0.5, 0.12, deep + 0.12, 0, 0.85, 0); }
      if (key.includes("brick")) for (const y of along(amount(h / 0.24, 4, 12), h * 0.84)) part("sharpBox", tone(c, 0.4), 0, h * 0.48 + y, 0, w * 0.995, 0.03, deep * 0.74, 0, 0.95, 0); return;
    }
    case "barrier": {
      part("box", c, 0, h * 0.12, 0, w, h * 0.24, d, 0, 0.85, 0); part("prism", c, 0, h * 0.42, 0, w * 1.0, h * 0.5, d * 0.9, 0, 0.85, 0); part("box", c, 0, h * 0.6, 0, w * 0.98, h * 0.8, d * 0.4, 0, 0.85, 0); if (h < 0.35) return;
      for (const x of along(amount(w / 0.9, 2, 6), w * 0.74)) for (const side of [-1, 1]) part("box", x < 0 === side > 0 ? "#fff" : "#f0a020", x, h * 0.72, side * d * 0.205, 0.26, h * 0.16, 0.02, 0, 0.4, 0, "#ffb84d"); return;
    }
    case "wall_fence": {
      const rail = h < 1.3, total = amount(w / (rail ? 1.5 : 2.4), 2, 14); if (!rail) part("box", CONCRETE, 0, 0.16, 0, w, 0.32, Math.max(0.2, d * 0.9), 0, 0.9, 0);
      for (const x of along(total, w - 0.14)) { part("box", c, x, h / 2, 0, 0.12, h, 0.12, 0, 0.45, 0.45); part("sphere", tone(accent, 0.1), x, h + 0.05, 0, 0.09, 0.09, 0.09, 0, 0.4, 0.5); }
      for (const y of rail ? [h * 0.3, h * 0.62, h * 0.95] : [0.46, h * 0.93]) part("box", y > h * 0.9 ? tone(c, 0.15) : c, 0, y, 0, w, 0.08, 0.08, 0, 0.45, 0.45); if (!rail) for (const x of along(amount(w / 0.3, 4, 44), w - 0.3)) part("sharpBox", c, x, h * 0.56 + 0.06, 0, 0.035, h * 0.82, 0.035, 0, 0.45, 0.45); return;
    }
    case "hedge": {
      part("box", tone(c, -0.16), 0, h * 0.42, 0, w * 0.96, h * 0.84, d * 0.72, 0, 0.95, 0); const total = amount(w / 0.75, 2, 18); for (const [index, x] of along(total, w - d * 0.7).entries()) { crown(x, h * 0.62, (index % 2 ? 0.08 : -0.08) * d, Math.max(w / total * 0.74, d * 0.42), h * 0.42, index % 3 ? c : accent); } return;
    }
    case "bollard": {
      const single = w < 1.2, total = single ? 1 : amount(w / 1.1, 2, 10), size = single ? small : 0.24, glows = /light|luminoso|giroflex|refletor/.test(key); for (const x of along(total, w * 0.9)) { part("cylinder", CONCRETE, x, 0.03, 0, size * 1.7, 0.06, size * 1.7, 0, 0.9, 0); part("cylinder", c, x, h * 0.46, 0, size, h * 0.92, size, 0, 0.45, 0.4); part("sphere", glows ? "#fff" : tone(c, 0.15), x, h * 0.92, 0, size / 2, Math.min(size / 2, h * 0.12), size / 2, 0, 0.4, 0.3, glows ? accent : undefined); part("cylinder", glows ? "#fff" : accent, x, h * 0.72, 0, size * 1.06, h * 0.12, size * 1.06, 0, 0.4, 0.05, accent); } return;
    }
    case "cone": for (const x of along(w > d * 2 ? amount(w / 0.85, 2, 6) : 1, w - small)) drawCone(part, c, x, 0, small, h); return;
    case "tree_bloom": case "tree_round": {
      const reach = small / 2, bloom = form === "tree_bloom"; if (h < 2) { for (const [x, z, size] of [[0, 0, 0.78], [0.42, 0.24, 0.52], [-0.4, 0.3, 0.5], [0.06, -0.44, 0.52]]) crown(x * reach, h * 0.5 * size + h * 0.08, z * reach, reach * size, h * 0.56 * size, tone(c, size > 0.7 ? 0.05 : -0.1)); return; }
      if (bloom) { ctx.fillStyle = `${c}88`; for (let index = 0; index < 34; index++) { const turn = index * 2.4, far = reach * (0.2 + (index * 37 % 90) / 90); ctx.beginPath(); ctx.ellipse(Math.cos(turn) * far, Math.sin(turn) * far, 0.09, 0.06, turn, 0, 7); ctx.fill(); } }
      trunk(h * 0.56, 0.2 + small * 0.045); for (const side of [-1, 1]) part("trunk", accent, side * reach * 0.2, h * 0.52, 0, 0.14, h * 0.26, 0.14, side * 90, 0.95, 0, undefined, 0.6);
      const second = tone(c, bloom ? -0.14 : -0.17), third = tone(c, bloom ? 0.3 : 0.16);
      crown(0, h * 0.68, 0, reach * 0.76, h * 0.2, c); crown(reach * 0.48, h * 0.6, reach * 0.22, reach * 0.52, h * 0.14, second); crown(-reach * 0.46, h * 0.62, -reach * 0.28, reach * 0.55, h * 0.145, second); crown(-reach * 0.14, h * 0.6, reach * 0.5, reach * 0.48, h * 0.13, c); crown(reach * 0.2, h * 0.66, -reach * 0.48, reach * 0.48, h * 0.14, second); crown(reach * 0.06, h * 0.85, -reach * 0.04, reach * 0.52, h * 0.145, third); return;
    }
    case "tree_palm": {
      const tall = h * 0.86, leaves = 11, reach = small * 0.56; for (let index = 0; index < 6; index++) part("trunk", tone(accent, index % 2 ? -0.1 : 0.06), 0, tall * (index + 0.5) / 6, 0, 0.44 - index * 0.03, tall / 6 + 0.05, 0.44 - index * 0.03, index * 40, 0.95, 0); part("cylinder", tone(c, 0.2), 0, tall + h * 0.03, 0, 0.26, h * 0.08, 0.26, 0, 0.8, 0);
      for (let index = 0; index < leaves; index++) part("frond", tone(c, index % 2 ? 0.1 : -0.08), 0, tall + h * 0.05, 0, reach * 0.42, reach * (0.55 + (index % 3) * 0.22), reach * (index % 2 ? 1 : 0.88), index * 360 / leaves, 0.85, 0); for (const turn of [0, 2.1, 4.2]) part("sphere", "#8a5a2b", Math.cos(turn) * 0.2, tall, Math.sin(turn) * 0.2, 0.13, 0.15, 0.13, 0, 0.8, 0); return;
    }
    case "tree_cypress": trunk(h * 0.2, 0.26); for (const [y, size, tall] of [[0.3, 0.46, 0.2], [0.52, 0.42, 0.24], [0.74, 0.28, 0.2]]) crown(0, h * y, 0, small * size, h * tall, tone(c, y > 0.7 ? 0.1 : y > 0.5 ? 0 : -0.1)); part("cone", tone(c, 0.12), 0, h * 0.92, 0, small * 0.24, h * 0.16, small * 0.24, 0, 0.9, 0); return;
    case "pine": trunk(h * 0.34, 0.16 + small * 0.04); for (const [index, y] of [0.34, 0.5, 0.65, 0.79, 0.9].entries()) part("cone", tone(c, index * 0.045 - 0.08), 0, h * y, 0, small * (1 - index * 0.18), h * (0.28 - index * 0.025), small * (1 - index * 0.18), index * 31, 0.92, 0); return;
    case "planter_box": {
      if (key.includes("pot") || /vaso/.test(key)) { part("trunk", tone(c, -0.1), 0, h * 0.24, 0, small * 0.9, h * 0.48, small * 0.9, 180, 0.8, 0); part("cylinder", c, 0, h * 0.44, 0, small * 0.94, h * 0.12, small * 0.94, 0, 0.8, 0); for (const [x, z, y] of [[0, 0, 0.78], [0.22, 0.1, 0.64], [-0.2, 0.14, 0.66], [0.02, -0.22, 0.64]]) crown(x * small, h * y, z * small, small * 0.3, h * 0.22, tone(accent, y > 0.7 ? 0.12 : -0.06)); return; }
      if (key.includes("lawn")) { part("box", accent, 0, h / 2, 0, w, h, d, 0, 0.98, 0); for (const [index, x] of along(amount(w / 1.2, 2, 14), w - 1.2).entries()) if (index % 2) part("sharpBox", tone(accent, 0.13), x, h + 0.006, 0, 1.2, 0.02, d * 0.97, 0, 0.98, 0); return; }
      const stones = /pedras/.test(key), flowers = key.includes("flower"), green = flowers ? "#5c9450" : accent, edge = Math.min(0.26, small * 0.12);
      part("box", c, 0, h * 0.42, 0, w, h * 0.84, d, 0, 0.9, 0); part("box", tone(c, 0.2), 0, h * 0.86, 0, w, 0.07, d, 0, 0.88, 0); part("box", stones ? "#b9bdb8" : green, 0, h * 0.9, 0, w - edge * 2, 0.09, d - edge * 2, 0, 0.98, 0);
      const wide = w >= d, total = amount(Math.max(w, d) / 1.05, 2, 16), long = Math.max(w, d) - small * 0.7; for (const [index, at] of along(total, long).entries()) { const side = (index % 2 ? 0.2 : -0.18) * small, size = Math.min(0.5, small * 0.26) * (index % 3 ? 1 : 0.76); crown(wide ? at : side, h * 0.9 + size * 0.55, wide ? side : at, size, size * (stones ? 0.5 : 0.8), stones ? (index % 2 ? "#8f9692" : "#a9aeaa") : flowers && index % 2 ? accent : tone(green, index % 3 ? 0.08 : -0.16)); if (flowers) crown(wide ? at : -side, h * 0.9 + size * 0.4, wide ? -side : at, size * 0.5, size * 0.46, index % 2 ? "#f3c64a" : "#ee6f92"); } return;
    }
    case "fountain": {
      part("cylinder", c, 0, h * 0.25, 0, w, h * 0.5, d, 0, 0.85, 0); part("cylinder", tone(c, 0.3), 0, h * 0.5, 0, w, h * 0.08, d, 0, 0.8, 0); part("cylinder", accent, 0, h * 0.53, 0, w * 0.86, 0.06, d * 0.86, 0, 0.06, 0.3, "#1c6fa8"); part("trunk", c, 0, h * 0.8, 0, w * 0.13, h * 0.7, d * 0.13, 0, 0.8, 0); part("cylinder", tone(c, 0.25), 0, h * 1.12, 0, w * 0.34, h * 0.1, d * 0.34, 0, 0.8, 0); part("cylinder", accent, 0, h * 1.18, 0, w * 0.29, 0.04, d * 0.29, 0, 0.06, 0.3, "#1c6fa8");
      part("cylinder", "#dff3ff", 0, h * 1.45, 0, 0.1, h * 0.6, 0.1, 0, 0.1, 0, "#9fd8ff"); for (let index = 0; index < 8; index++) { const turn = index * Math.PI / 4; part("cylinder", "#dff3ff", Math.cos(turn) * w * 0.26, h * 0.82, Math.sin(turn) * d * 0.26, 0.05, h * 0.56, 0.05, -turn * 180 / Math.PI + 90, 0.1, 0, "#9fd8ff", -0.5); } return;
    }
    case "bench": {
      const back = !/backless|sem-encosto|concrete/.test(key), seat = back ? h * 0.5 : h * 0.9, solid = key.includes("concrete"); if (solid) { part("box", c, 0, seat, 0, w, h * 0.2, d * 0.9, 0, 0.9, 0); for (const side of [-1, 1]) part("box", tone(c, -0.14), side * w * 0.34, seat / 2, 0, w * 0.12, seat, d * 0.7, 0, 0.9, 0); return; }
      for (const z of along(4, d * 0.62)) part("box", tone(c, z > 0 ? 0.08 : 0), 0, seat, z + d * 0.06, w, 0.06, d * 0.17, 0, 0.75, 0); if (back) for (const y of [0.68, 0.84, 0.98]) part("box", c, 0, h * y, -d * 0.36 - (y - 0.68) * 0.2, w, h * 0.12, 0.05, 0, 0.75, 0);
      for (const side of [-1, 1]) { for (const z of [-0.3, 0.34]) part("box", accent, side * w * 0.42, seat / 2, z * d, 0.07, seat, 0.07, 0, 0.4, 0.6); part("box", accent, side * w * 0.42, seat - 0.05, 0, 0.07, 0.05, d * 0.8, 0, 0.4, 0.6); if (back) part("box", accent, side * w * 0.42, h * 0.74, -d * 0.4, 0.07, h * 0.52, 0.06, 0, 0.4, 0.6); } return;
    }
    case "table": {
      const picnic = d > 1; for (const z of along(picnic ? 5 : 3, (picnic ? d * 0.46 : d * 0.8) * 0.8)) part("box", tone(c, z ? 0 : 0.1), 0, h * 0.95, z, w, 0.07, (picnic ? d * 0.46 : d * 0.8) / (picnic ? 5.4 : 3.3), 0, 0.75, 0); if (picnic) for (const side of [-1, 1]) part("box", c, 0, h * 0.55, side * d * 0.41, w, 0.07, d * 0.16, 0, 0.75, 0);
      for (const side of [-1, 1]) { part("box", DARK, side * w * 0.34, h * 0.46, 0, 0.09, h * 0.92, 0.09, 0, 0.5, 0.4); part("box", DARK, side * w * 0.34, h * (picnic ? 0.5 : 0.04), 0, 0.09, 0.08, picnic ? d * 0.9 : d * 0.7, 0, 0.5, 0.4); } return;
    }
    case "lamp_single": case "lamp_double": case "lamp_tower": {
      const pole = tone(c, -0.05), glow = "#fff", light = accent === "#38bdf8" ? LAMP : accent;
      const head = (x: number, y: number, z: number, wide: number, deep: number, tilt = 0) => { part("box", pole, x, y + 0.07, z, wide, 0.12, deep, 0, 0.45, 0.45, undefined, tilt); part("box", glow, x, y - 0.01, z, wide * 0.84, 0.05, deep * 0.78, 0, 0.3, 0, light, tilt); };
      if (key.includes("pathway") || (form === "lamp_double" && h < 3)) { for (const side of [-1, 1]) { part("cylinder", CONCRETE, side * w * 0.44, 0.05, 0, 0.4, 0.1, 0.4, 0, 0.9, 0); part("cylinder", pole, side * w * 0.44, h * 0.42, 0, 0.11, h * 0.84, 0.11, 0, 0.45, 0.45); part("cylinder", glow, side * w * 0.44, h * 0.89, 0, 0.3, h * 0.12, 0.3, 0, 0.3, 0, light); part("cone", pole, side * w * 0.44, h * 0.98, 0, 0.46, h * 0.07, 0.46, 0, 0.45, 0.45); } return; }
      part("cylinder", CONCRETE, 0, 0.1, 0, 0.62, 0.2, 0.62, 0, 0.9, 0); part("trunk", pole, 0, h / 2, 0, form === "lamp_tower" ? 0.4 : 0.24, h, form === "lamp_tower" ? 0.4 : 0.24, 0, 0.45, 0.45);
      if (form === "lamp_tower") { part("box", pole, 0, h - 0.5, 0, Math.max(1.5, w), 0.12, 0.14, 0, 0.45, 0.45); part("box", pole, 0, h - 0.06, 0, Math.max(1.5, w), 0.12, 0.14, 0, 0.45, 0.45); for (const x of along(3, Math.max(1.2, w * 0.84))) for (const y of [0.5, 0.06]) for (const side of [-1, 1]) part("box", glow, x, h - y, side * 0.2, 0.36, 0.28, 0.12, 0, 0.3, 0, light, side * 0.4); return; }
      if (key.includes("colonial") || key === "poste-jardim") { part("box", pole, 0, h * 0.86, 0, 0.42, 0.07, 0.42, 0, 0.5, 0.4); part("trunk", glow, 0, h * 0.91, 0, 0.44, h * 0.1, 0.44, 180, 0.3, 0, light); part("prism", pole, 0, h * 0.985, 0, 0.58, h * 0.07, 0.58, 0, 0.5, 0.4); part("sphere", pole, 0, h * 1.03, 0, 0.06, 0.06, 0.06, 0, 0.5, 0.4); return; }
      if (key.includes("cctv")) { part("box", pole, 0, h * 0.93, 0.34, 0.08, 0.08, 0.7, 0, 0.45, 0.45); part("box", "#f4f6f9", 0, h * 0.93, 0.74, 0.22, 0.22, 0.5, 0, 0.4, 0.1, undefined, 0.3); part("cylinder", "#10131a", 0, h * 0.93 - 0.08, 1, 0.16, 0.06, 0.16, 0, 0.1, 0.5, accent, FLAT + 0.3); part("sphere", "#f4f6f9", 0, h * 0.8, 0.16, 0.17, 0.17, 0.17, 0, 0.3, 0.1); return; }
      const arms = form === "lamp_double" ? [-1, 1] : [1], out = form === "lamp_double" ? Math.max(0.8, w * 0.42) : 0.9; for (const side of arms) { part("box", pole, side * out * 0.5, h * 0.985, 0, out, 0.09, 0.09, 0, 0.45, 0.45); head(side * (out + 0.16), h * 0.97, 0, 0.78, 0.32); }
      if (key.includes("solar")) { part("sharpBox", "#173a6b", 0, h + 0.34, 0, 1.1, 0.05, 0.8, 0, 0.14, 0.55, undefined, 0.45); part("box", METAL, 0, h + 0.16, 0, 0.07, 0.36, 0.07, 0, 0.4, 0.5); } return;
    }
    case "ev_charger": {
      ctx.fillStyle = `${accent}66`; ctx.beginPath(); ctx.roundRect(-w * 0.9, d * 0.5, w * 1.8, 0.14, 0.07); ctx.fill(); for (const x of w > 1.2 ? [-w * 0.24, w * 0.24] : [0]) { const wide = w > 1.2 ? w * 0.42 : w * 0.8; part("box", CONCRETE, x, 0.06, 0, wide * 1.2, 0.12, d, 0, 0.9, 0); part("box", c, x, h * 0.52, 0, wide, h * 0.96, d * 0.58, 0, 0.35, 0.3); part("box", "#0c111b", x, h * 0.76, d * 0.3, wide * 0.72, h * 0.2, 0.03, 0, 0.12, 0.4, "#2c6fb8"); part("box", "#fff", x, h * 0.96, d * 0.3, wide * 0.8, 0.05, 0.04, 0, 0.4, 0, accent); part("ring", "#15181f", x + wide * 0.56, h * 0.46, 0, h * 0.34, h * 0.42, 0.5, 90, 0.7, 0); part("box", DARK, x + wide * 0.54, h * 0.62, d * 0.12, 0.1, 0.24, 0.14, 0, 0.5, 0.2); } return;
    }
    case "station": {
      part("box", DARK, 0, h * 0.03, 0, w, h * 0.06, d, 0, 0.6, 0.3); part("box", c, 0, h * 0.53, 0, w * 0.84, h * 0.94, d * 0.74, 0, 0.45, 0.2); part("box", tone(c, 0.3), 0, h * 0.99, 0, w * 0.88, h * 0.04, d * 0.8, 0, 0.45, 0.2); if (/armario|caixa/.test(key)) { for (const x of [-1, 1]) { part("box", tone(c, 0.14), x * w * 0.2, h * 0.52, d * 0.375, w * 0.37, h * 0.82, 0.03, 0, 0.5, 0.2); part("box", DARK, x * w * 0.05, h * 0.52, d * 0.4, 0.03, h * 0.14, 0.03, 0, 0.4, 0.5); } return; }
      part("box", "#0f1622", 0, h * 0.74, d * 0.375, w * 0.66, h * 0.26, 0.04, 0, 0.12, 0.4, "#3b8fd0"); part("box", "#fff", 0, h * 0.5, d * 0.375, w * 0.5, h * 0.03, 0.04, 0, 0.5, 0, accent); part("box", DARK, 0, h * 0.4, d * 0.375, w * 0.34, h * 0.08, 0.04, 0, 0.5, 0.3); return;
    }
    case "sign_post": case "mirror": {
      const low = key === "sign_speed_10" || key === "placa-limite", ban = key === "sign_no_park" || key === "placa-pare", pole = "#9aa1ac", flat = Math.max(0.05, Math.min(0.1, d * 0.3)), tall = Math.min(1, h * 0.36), y = h - tall / 2; part("cylinder", CONCRETE, 0, 0.04, 0, 0.42, 0.08, 0.42, 0, 0.9, 0);
      if (form === "mirror") { part("cylinder", pole, 0, h / 2, 0, 0.09, h, 0.09, 0, 0.4, 0.6); part("sphere", c, 0, h * 0.88, 0.05, w * 0.48, w * 0.48, 0.1, 0, 0.5, 0.05); part("sphere", "#dbe8f2", 0, h * 0.88, 0.1, w * 0.4, w * 0.4, 0.11, 0, 0.04, 0.9); part("gable", c, 0, h * 0.88 + w * 0.44, 0.14, w * 0.9, w * 0.12, 0.3, 0, 0.6, 0); return; }
      for (const x of w > 1.7 ? [-w * 0.36, w * 0.36] : [0]) part("cylinder", pole, x, h / 2, 0, 0.09, h, 0.09, 0, 0.4, 0.6);
      if (low || ban) { const size = Math.min(w, tall) * 0.98; part("cylinder", low ? "#d32f36" : c, 0, y, 0.05, size, flat, size, 0, 0.5, 0, undefined, FLAT); part("cylinder", "#fff", 0, y, 0.06, size * 0.76, flat, size * 0.76, 0, 0.5, 0, undefined, FLAT); part("box", low ? "#20242f" : c, 0, y, 0.07 + flat / 2, size * (low ? 0.4 : 0.6), size * 0.14, 0.02, 0, 0.5, 0); return; }
      part("box", "#fff", 0, y, 0.05, w, tall, flat, 0, 0.5, 0); part("box", c, 0, y, 0.065, w * 0.95, tall * 0.9, flat, 0, 0.5, 0); const ink = accent === "#dc2626" ? "#fff" : accent, face = 0.075 + flat / 2;
      if (/pcd/.test(key)) { part("sphere", ink, -w * 0.02, y + tall * 0.28, face, tall * 0.08, tall * 0.08, 0.02, 0, 0.5, 0); part("ring", ink, -w * 0.02, y - tall * 0.12, face, tall * 0.46, tall * 0.46, 0.14, 0, 0.5, 0); part("box", ink, 0, y + tall * 0.06, face, tall * 0.08, tall * 0.32, 0.02, 0, 0.5, 0); }
      else { part("box", ink, -w * 0.06, y + tall * 0.14, face, w * 0.6, tall * 0.13, 0.02, 0, 0.5, 0); part("box", ink, -w * 0.16, y - tall * 0.14, face, w * 0.4, tall * 0.1, 0.02, 0, 0.5, 0); part("box", ink, w * 0.3, y - tall * 0.1, face, tall * 0.2, tall * 0.2, 0.02, 0, 0.5, 0); } return;
    }
    case "flag": part("cylinder", CONCRETE, -w * 0.42, 0.06, 0, 0.5, 0.12, 0.5, 0, 0.9, 0); part("cylinder", "#d5d9df", -w * 0.42, h / 2, 0, 0.1, h, 0.1, 0, 0.35, 0.6); part("sphere", "#d8a93a", -w * 0.42, h, 0, 0.1, 0.1, 0.1, 0, 0.3, 0.6); for (let index = 0; index < 6; index++) part("sharpBox", tone(c, index % 2 ? 0.1 : -0.04), -w * 0.42 + w * 0.86 * (index + 0.5) / 6, h * 0.84 - index * 0.015, Math.sin(index * 1.5) * 0.07, w * 0.86 / 6 + 0.02, h * 0.22, 0.03, 0, 0.8, 0); return;
    case "totem": part("box", CONCRETE, 0, 0.08, 0, w * 1.1, 0.16, d * 1.2, 0, 0.9, 0); part("box", c, 0, h * 0.52, 0, w, h * 0.96, d * 0.8, 0, 0.35, 0.3); for (const side of [-1, 1]) { part("box", accent, 0, h * 0.74, side * d * 0.41, w * 0.82, h * 0.34, 0.05, 0, 0.35, 0.05, accent); for (const [index, y] of [0.48, 0.4, 0.32].entries()) part("box", "#e8ebf0", -w * 0.06 * index, h * y, side * d * 0.41, w * (0.68 - index * 0.12), h * 0.03, 0.04, 0, 0.5, 0); } part("box", "#fff", -w * 0.46, h * 0.52, 0, 0.05, h * 0.92, d * 0.84, 0, 0.4, 0, accent); if (w > 1.9) { part("box", "#fff", 0, h * 0.78, d * 0.45, 0.14, h * 0.2, 0.04, 0, 0.4, 0, "#fff"); part("box", "#fff", 0, h * 0.81, d * 0.45, w * 0.34, 0.14, 0.04, 0, 0.4, 0, "#fff"); } return;
    case "bike_rack": {
      for (const side of [-1, 1]) part("box", tone(c, -0.1), 0, 0.05, side * d * 0.3, w, 0.09, 0.1, 0, 0.5, 0.4); const total = amount(w / 0.68, 2, 9); for (const [index, x] of along(total, w - 0.5).entries()) { part("ring", accent, x, h * 0.44, 0, d * 0.56, h * 0.9, 1, 90, 0.35, 0.6); if (index % 3 === 1 && d > 1.4) { const paint = CAR_PAINTS[(index + 2) % 8]; for (const end of [-1, 1]) part("ring", "#1b1d25", x + 0.2, 0.36, end * 0.52, 0.72, 0.72, 0.7, 90, 0.7, 0); part("box", paint, x + 0.2, 0.62, 0, 0.05, 0.06, 0.8, 0, 0.4, 0.3); part("box", paint, x + 0.2, 0.5, 0.2, 0.05, 0.5, 0.05, 0, 0.4, 0.3, undefined, 0.3); part("box", DARK, x + 0.2, 0.92, -0.42, 0.5, 0.05, 0.05, 0, 0.5, 0.3); part("box", DARK, x + 0.2, 0.84, 0.3, 0.14, 0.06, 0.26, 0, 0.7, 0); } } return;
    }
    case "trash_set": {
      const set = w > d * 2.1, colors = set ? ["#2f6fb3", "#3f9a58", "#e0b02c", "#cf3f3f"] : [c]; for (const [index, x] of along(colors.length, set ? w * 0.76 : 0).entries()) { const wide = set ? w * 0.21 : w * 0.86; part("trunk", colors[index], x, h * 0.44, 0, wide * 1.2, h * 0.8, d * 1.12, 225, 0.6, 0.05); part("box", tone(colors[index], -0.2), x, h * 0.87, 0, wide * 1.04, h * 0.12, d * 0.96, 0, 0.55, 0.05); part("box", "#fff", x, h * 0.52, d * 0.43, wide * 0.4, wide * 0.4, 0.03, 0, 0.6, 0); } if (set) part("box", DARK, 0, 0.03, 0, w, 0.06, d * 0.9, 0, 0.6, 0.3); return;
    }
    case "car": drawCatalogCar(part, c, w * 0.95, d * 0.98, h, key === "veh_suv" ? "suv" : key === "veh_pickup" ? "pickup" : "car"); return;
    case "van": drawCatalogCar(part, c, w * 0.95, d * 0.98, h, "van"); for (const side of [-1, 1]) part("box", accent, side * w * 0.472, h * 0.42, d * 0.06, 0.03, h * 0.09, d * 0.76, 0, 0.45, 0.1); if (key === "veh_ambulance") { part("box", "#e5484d", -w * 0.18, h * 1.01, -d * 0.16, w * 0.3, h * 0.05, 0.24, 0, 0.3, 0, "#ff3b3b"); part("box", "#3b82f6", w * 0.18, h * 1.01, -d * 0.16, w * 0.3, h * 0.05, 0.24, 0, 0.3, 0, "#3b82f6"); } return;
    case "bus": drawCatalogCar(part, c, w * 0.97, d * 0.99, h, "bus"); for (const side of [-1, 1]) part("box", accent, side * w * 0.482, h * 0.34, 0, 0.03, h * 0.1, d * 0.93, 0, 0.45, 0.1); for (const z of [-0.22, 0.2]) part("box", tone(c, -0.12), 0, h * 1.01, z * d, w * 0.6, h * 0.06, d * 0.14, 0, 0.7, 0.1); return;
    case "moto": drawMoto(part, c, w, d, h); return;
    case "cart": {
      for (const end of [-1, 1]) for (const side of [-1, 1]) part("wheel", "#17171c", side * w * 0.42, h * 0.13, end * d * 0.33, 0.18, h * 0.26, h * 0.26, 0, 0.8, 0); part("box", c, 0, h * 0.27, 0, w * 0.9, h * 0.18, d * 0.94, 0, 0.4, 0.15); part("box", accent, 0, h * 0.3, -d * 0.475, w * 0.8, h * 0.06, 0.04, 0, 0.4, 0.1, accent); part("wedge", c, 0, h * 0.42, -d * 0.36, w * 0.84, h * 0.16, d * 0.2, 180, 0.4, 0.15);
      for (const z of [0.02, 0.3]) { part("box", "#3a3f4b", 0, h * 0.42, z * d, w * 0.8, h * 0.1, d * 0.17, 0, 0.8, 0); part("box", "#3a3f4b", 0, h * 0.55, z * d + d * 0.09, w * 0.8, h * 0.22, d * 0.04, 0, 0.8, 0); } posts([-w * 0.4, w * 0.4], [-d * 0.28, d * 0.4], h * 0.95, 0.05, "#dfe3e8"); part("box", "#f8fafc", 0, h * 0.97, d * 0.05, w * 0.96, h * 0.05, d * 0.8, 0, 0.5, 0.05); return;
    }
    default: part("box", c, 0, h / 2, 0, w, h, d, 0, 0.8, 0.05);
  }
}
