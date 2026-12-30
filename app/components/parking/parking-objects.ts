import { getCatalogItemByKey } from "../../lib/parking-catalog";
import { parkingShopItem, type SceneObject } from "../../lib/parking-scene";
import { drawParkingAccessory, drawParkingMarking } from "./parking-accessory-models";

export type SceneShape = "box" | "sharpBox" | "sphere" | "cylinder" | "cone" | "prism";
/** Peça em coordenadas do terreno. */
export type SceneAdd = (geometry: SceneShape, color: string, x: number, h: number, y: number, w: number, height: number, d: number, r?: number, roughness?: number, metalness?: number, emissive?: string, tiltX?: number) => void;
/** Peça em coordenadas do próprio objeto, já girada com ele. */
export type ScenePart = (geometry: SceneShape, color: string, dx: number, h: number, dz: number, pw: number, ph: number, pd: number, extraRot?: number, roughness?: number, metalness?: number, emissive?: string, tiltX?: number) => void;

/** Carro de catálogo, usado como decoração e no editor. */
export function drawCatalogCar(part: ScenePart, paint: string, w: number, d: number, accent = "#243c53") {
  part("box", "#1e2530", 0, 0.28, 0, w * 0.78, 0.3, d * 0.78, 0, 0.85, 0.1);
  part("box", paint, 0, 0.62, 0, w * 0.82, 0.62, d * 0.8, 0, 0.35, 0.35);
  part("box", accent, 0, 1.04, 0.05, w * 0.66, 0.46, d * 0.42, 0, 0.18, 0.45);
  part("box", paint, 0, 1.28, 0.06, w * 0.6, 0.1, d * 0.28, 0, 0.35, 0.35);
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      part(
        "cylinder",
        "#171b22",
        side * w * 0.4,
        0.28,
        end * d * 0.25,
        0.26,
        0.46,
        0.52,
        0,
        0.9,
        0.05,
      );
    }
    part(
      "box",
      "#fef3c7",
      side * w * 0.24,
      0.66,
      -d * 0.41,
      w * 0.18,
      0.12,
      0.06,
      0,
      0.3,
      0.1,
      "#fef08a",
    );
    part(
      "box",
      "#dc2626",
      side * w * 0.24,
      0.66,
      d * 0.41,
      w * 0.18,
      0.12,
      0.06,
      0,
      0.3,
      0.1,
      "#ef4444",
    );
  }
}

/**
 * Desenha um elemento do cenário que não é vaga: as peças em 3D saem por
 * `add` e `part`; o que é pintura no chão vai direto para `ctx`, já
 * posicionado no centro do objeto.
 */
export function drawSceneObject(ctx: CanvasRenderingContext2D, o: SceneObject, add: SceneAdd, part: ScenePart) {
  const w = o.width;
  const d = o.depth;
  const catalog = getCatalogItemByKey(o.catalogId);
  const legacy = parkingShopItem(o.catalogId)?.model;
  const shapeType = catalog?.shapeType;
  const accent = catalog?.accentColor || "#7c3aed";
  if (legacy && (drawParkingAccessory(legacy, o.color, (shape, color, x, y, z, width, height, depth) => {
    part(shape === "roof" ? "prism" : shape === "ramp" ? "sharpBox" : shape, color, x*w, z*o.height, y*d, width*w, height*o.height, depth*d);
  }) || drawParkingMarking(ctx, legacy, w, d))) {
    // Existing community models keep their original geometry.
  } else if (shapeType === "ramp") {
    // Sloped vehicular / PCD ramp with side safety curbs
    const h = Math.max(0.4, o.height);
    const slopeAngle = Math.atan2(h, d);
    const slopeLen = Math.hypot(d, h);
    part("sharpBox", o.color, 0, h * 0.5, 0, w * 0.9, 0.24, slopeLen, 0, 0.82, 0.08, undefined, -slopeAngle);
    part("sharpBox", "#525b68", 0, h * 0.25, -d * 0.25, w * 0.88, h * 0.5, d * 0.48, 0, 0.88, 0.05);
    for (const side of [-1, 1]) {
      part("box", accent, side * (w * 0.47), h * 0.55 + 0.15, 0, 0.24, 0.35, slopeLen, 0, 0.65, 0.15, undefined, -slopeAngle);
    }
  } else if (shapeType === "church" || shapeType === "chapel") {
    const h = o.height;
    const wallH = h * 0.62;
    const roofH = h * 0.26;
    // Stepped plinth
    part("box", "#94a3b8", 0, 0.2, 0, w + 0.8, 0.4, d + 0.8, 0, 0.85, 0.05);
    // Main nave body
    part("box", o.color, 0, 0.4 + wallH / 2, 0, w, wallH, d * 0.88, 0, 0.78, 0.05);
    // Front glass atrium / entrance doors
    part("box", "#1e3a5f", 0, 0.4 + wallH * 0.36, d * 0.45, w * 0.34, wallH * 0.68, 0.35, 0, 0.22, 0.4);
    // Roof deck + pitched upper ridge
    part("box", "#475569", 0, 0.4 + wallH + roofH * 0.28, 0, w + 0.6, roofH * 0.5, d * 0.92, 0, 0.68, 0.18);
    part("box", "#334155", 0, 0.4 + wallH + roofH * 0.72, 0, w * 0.62, roofH * 0.5, d * 0.86, 0, 0.65, 0.2);
    // Bell / facade tower + cross
    const towerW = Math.min(w * 0.28, 3.6);
    const towerH = h * 0.96;
    part("box", o.color, 0, 0.4 + towerH / 2, d * 0.34, towerW, towerH, towerW, 0, 0.75, 0.08);
    part("box", accent, 0, 0.4 + towerH + 1.25, d * 0.34, 0.28, 2.5, 0.28, 0, 0.35, 0.45, accent);
    part("box", accent, 0, 0.4 + towerH + 1.65, d * 0.34, 1.45, 0.26, 0.26, 0, 0.35, 0.45, accent);
  } else if (shapeType === "canopy" || shapeType === "solar_canopy") {
    const h = o.height;
    const postX = w * 0.43;
    const postZ = d * 0.4;
    for (const sxSign of [-1, 1]) {
      for (const szSign of [-1, 1]) {
        part("cylinder", "#334155", sxSign * postX, h / 2, szSign * postZ, 0.28, h, 0.28, 0, 0.45, 0.55);
      }
    }
    part("box", o.color, 0, h, 0, w, 0.24, d, 0, 0.42, 0.35, undefined, 0.08);
    if (shapeType === "solar_canopy") {
      const panels = Math.max(2, Math.min(6, Math.round(w / 2.2)));
      const pw = (w - 0.6) / panels;
      for (let i = 0; i < panels; i++) {
        const px = -w / 2 + 0.3 + pw * (i + 0.5);
        part("sharpBox", accent, px, h + 0.16, 0, pw * 0.9, 0.08, d * 0.92, 0, 0.2, 0.55, undefined, 0.08);
      }
    }
  } else if (shapeType === "pergola") {
    const h = o.height;
    for (const sxSign of [-1, 1]) {
      for (const szSign of [-1, 1]) {
        part("box", o.color, sxSign * w * 0.44, h / 2, szSign * d * 0.44, 0.28, h, 0.28, 0, 0.85, 0.04);
      }
    }
    const beams = Math.max(4, Math.min(10, Math.round(d / 0.8)));
    for (let i = 0; i < beams; i++) {
      const bz = -d * 0.45 + (d * 0.9 * i) / (beams - 1);
      part("box", o.color, 0, h, bz, w, 0.18, 0.18, 0, 0.85, 0.04);
    }
  } else if (shapeType === "tent") {
    const h = o.height;
    for (const sxSign of [-1, 1]) {
      for (const szSign of [-1, 1]) {
        part("cylinder", "#94a3b8", sxSign * w * 0.45, h * 0.35, szSign * d * 0.45, 0.16, h * 0.7, 0.16, 0, 0.45, 0.5);
      }
    }
    part("box", accent, 0, h * 0.68, 0, w, 0.32, d, 0, 0.65, 0.05);
    part("prism", o.color, 0, h * 0.88, 0, w * 1.02, h * 0.42, d * 1.02, 45, 0.72, 0.04);
  } else if (shapeType === "portal") {
    const h = o.height;
    for (const side of [-1, 1]) {
      part("box", o.color, side * (w * 0.44), h / 2, 0, 0.7, h, d, 0, 0.55, 0.3);
    }
    part("box", o.color, 0, h - 0.5, 0, w, 1.0, d * 1.08, 0, 0.5, 0.3);
    part("box", accent, 0, h - 0.5, d * 0.56, w * 0.72, 0.55, 0.14, 0, 0.35, 0.2, accent);
  } else if (shapeType === "gate_arm" || o.kind === "gate") {
    const h = Math.max(1.2, o.height);
    part("box", o.color, -w * 0.42, h * 0.5, 0, 0.7, h, 0.7, 0, 0.45, 0.35);
    part("box", "#f8fafc", 0.15, h * 0.75, 0, w * 0.86, 0.14, 0.14, 0, 0.4, 0.25);
    part("box", accent, 0.15, h * 0.75, 0, w * 0.45, 0.16, 0.16, 0, 0.4, 0.25);
  } else if (shapeType === "gate_slide") {
    const h = o.height;
    part("box", o.color, 0, h / 2, 0, w, h, Math.max(0.2, d), 0, 0.5, 0.5);
    part("box", accent, 0, h * 0.85, 0, w, 0.22, Math.max(0.24, d + 0.05), 0, 0.4, 0.5);
  } else if (shapeType === "roundabout") {
    ctx.fillStyle = o.color;
    ctx.beginPath();
    ctx.arc(0, 0, Math.min(w, d) / 2, 0, Math.PI * 2);
    ctx.fill();
    add("cylinder", "#cbd5e1", o.x, 0.16, o.y, w * 0.48, 0.32, d * 0.48, 0, 0.85, 0.05);
    add("cylinder", accent, o.x, 0.28, o.y, w * 0.4, 0.2, d * 0.4, 0, 0.9, 0.02);
  } else if (shapeType === "bump") {
    part("box", o.color, 0, o.height * 0.5, 0, w, o.height, d, 0, 0.7, 0.1);
    part("box", accent, 0, o.height * 0.55, 0, w * 0.5, o.height * 0.95, d * 1.02, 0, 0.65, 0.1);
  } else if (
    o.kind === "road" ||
    o.kind === "crosswalk" ||
    o.kind === "arrow"
  ) {
    ctx.fillStyle = o.color;
    if (o.kind === "crosswalk") {
      for (let cx = -w / 2; cx < w / 2; cx += 0.7) {
        ctx.fillRect(cx, -d / 2, 0.36, d);
      }
    } else if (o.kind === "arrow") {
      ctx.beginPath();
      ctx.moveTo(0, -d / 2);
      ctx.lineTo(w / 2, 0);
      ctx.lineTo(w / 5, 0);
      ctx.lineTo(w / 5, d / 2);
      ctx.lineTo(-w / 5, d / 2);
      ctx.lineTo(-w / 5, 0);
      ctx.lineTo(-w / 2, 0);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillRect(-w / 2, -d / 2, w, d);
      if (w >= 12) {
        ctx.strokeStyle = "#f8fafc55";
        ctx.lineWidth = 0.14;
        ctx.setLineDash([1.2, 1.2]);
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 0.5, 0);
        ctx.lineTo(w / 2 - 0.5, 0);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  } else if (shapeType === "tree_palm") {
    ctx.fillStyle = "#00000024";
    ctx.beginPath();
    ctx.ellipse(0.4, 0.5, w * 0.55, d * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    add("cylinder", accent, o.x, o.height * 0.44, o.y, 0.36, o.height * 0.88, 0.36, 0, 0.88, 0.02);
    for (let a = 0; a < 6; a++) {
      part("box", o.color, 0, o.height * 0.88, 0, w * 0.95, 0.25, 0.55, a * 30, 0.82, 0.02);
    }
  } else if (shapeType === "tree_cypress") {
    add("cylinder", accent, o.x, o.height * 0.14, o.y, 0.28, o.height * 0.28, 0.28, 0, 0.9, 0.02);
    add("cone", o.color, o.x, o.height * 0.58, o.y, w * 0.72, o.height * 0.8, d * 0.72, 0, 0.86, 0.02);
  } else if (o.kind === "tree") {
    ctx.fillStyle = "#00000028";
    ctx.beginPath();
    ctx.ellipse(0.45, 0.55, w * 0.65, d * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();
    add("cylinder", "#7c5c3e", o.x, o.height * 0.26, o.y, 0.34, o.height * 0.52, 0.34, 0, 0.9, 0.02);
    add("sphere", o.color, o.x, o.height * 0.68, o.y, w * 0.52, o.height * 0.36, d * 0.52, 0, 0.84, 0.02);
    add("sphere", o.color, o.x + w * 0.16, o.height * 0.86, o.y - d * 0.08, w * 0.34, o.height * 0.24, d * 0.34, 0, 0.82, 0.02);
  } else if (shapeType === "lamp_double" || shapeType === "lamp_tower") {
    add("cylinder", o.color, o.x, o.height / 2, o.y, 0.24, o.height, 0.24, 0, 0.45, 0.6);
    part("box", o.color, 0, o.height - 0.15, 0, Math.max(1.4, w), 0.14, 0.2, 0, 0.45, 0.6);
    part("box", accent, -Math.max(0.55, w * 0.4), o.height - 0.24, 0, 0.55, 0.14, 0.35, 0, 0.2, 0.1, accent);
    part("box", accent, Math.max(0.55, w * 0.4), o.height - 0.24, 0, 0.55, 0.14, 0.35, 0, 0.2, 0.1, accent);
  } else if (shapeType === "ev_charger") {
    part("box", o.color, 0, o.height / 2, 0, w, o.height, d, 0, 0.38, 0.4);
    part("box", accent, 0, o.height * 0.68, d * 0.52, w * 0.65, o.height * 0.35, 0.08, 0, 0.25, 0.1, accent);
  } else if (o.kind === "lamp") {
    add("cylinder", o.color, o.x, o.height / 2, o.y, Math.min(0.35, w), o.height, Math.min(0.35, d), 0, 0.45, 0.6);
    part("box", accent, 0.35, o.height, 0, 0.95, 0.18, 0.45, 0, 0.2, 0.1, accent);
  } else if (shapeType === "cone") {
    add("box", "#1e293b", o.x, 0.06, o.y, w * 0.85, 0.12, d * 0.85, o.rotation, 0.8, 0.05);
    add("cone", o.color, o.x, o.height * 0.5, o.y, Math.min(w, d) * 0.72, o.height, Math.min(w, d) * 0.72, 0, 0.55, 0.05);
  } else if (shapeType === "totem") {
    part("box", o.color, 0, o.height / 2, 0, w, o.height, d, 0, 0.42, 0.35);
    part("box", accent, 0, o.height * 0.72, d * 0.52, w * 0.78, o.height * 0.28, 0.08, 0, 0.25, 0.2, accent);
  } else if (o.kind === "sign") {
    add("cylinder", "#8c95a5", o.x, o.height / 2, o.y, 0.14, o.height, 0.14, 0, 0.45, 0.6);
    part("box", o.color, 0, o.height * 0.86, 0, w, 0.85, Math.max(0.16, d), 0, 0.45, 0.2);
  } else if (shapeType === "wall_fence") {
    part("box", "#94a3b8", 0, 0.28, 0, w, 0.55, d * 1.15, 0, 0.85, 0.05);
    const posts = Math.max(2, Math.min(12, Math.round(w / 1.5)));
    for (let i = 0; i < posts; i++) {
      const px = -w * 0.48 + (w * 0.96 * i) / (posts - 1);
      part("box", o.color, px, o.height / 2, 0, 0.12, o.height, 0.12, 0, 0.45, 0.55);
    }
    part("box", o.color, 0, o.height * 0.92, 0, w, 0.12, 0.14, 0, 0.45, 0.55);
  } else if (shapeType === "bollard") {
    const count = Math.max(1, Math.min(8, Math.round(w / 1.1)));
    for (let i = 0; i < count; i++) {
      const px = count === 1 ? 0 : -w * 0.44 + (w * 0.88 * i) / (count - 1);
      part("cylinder", o.color, px, o.height / 2, 0, 0.24, o.height, 0.24, 0, 0.4, 0.6);
      part("cylinder", accent, px, o.height * 0.82, 0, 0.26, 0.16, 0.26, 0, 0.3, 0.2, accent);
    }
  } else if (shapeType === "fountain") {
    add("cylinder", o.color, o.x, o.height * 0.42, o.y, w, o.height * 0.72, d, 0, 0.78, 0.08);
    add("cylinder", accent, o.x, o.height * 0.72, o.y, w * 0.84, 0.14, d * 0.84, 0, 0.12, 0.25);
    add("cylinder", o.color, o.x, o.height * 0.85, o.y, w * 0.24, o.height * 0.7, d * 0.24, 0, 0.75, 0.1);
  } else if (shapeType === "bench") {
    part("box", o.color, 0, o.height * 0.55, 0, w, 0.14, d * 0.7, 0, 0.8, 0.05);
    part("box", o.color, 0, o.height * 0.88, -d * 0.3, w, 0.32, 0.12, 0, 0.8, 0.05);
    for (const side of [-1, 1]) {
      part("box", accent, side * w * 0.4, o.height * 0.28, 0, 0.18, o.height * 0.56, d * 0.65, 0, 0.5, 0.5);
    }
  } else if (shapeType === "bike_rack" || shapeType === "trash_set") {
    part("box", o.color, 0, 0.12, 0, w, 0.2, d, 0, 0.75, 0.2);
    const slots = 4;
    for (let i = 0; i < slots; i++) {
      const px = -w * 0.38 + (w * 0.76 * i) / (slots - 1);
      part("box", accent, px, o.height * 0.55, 0, w / 6, o.height * 0.85, d * 0.7, 0, 0.5, 0.35);
    }
  } else if (shapeType === "car" || shapeType === "van" || shapeType === "bus" || shapeType === "moto") {
    drawCatalogCar(part, o.color, w, d, "#1e293b");
  } else if (shapeType === "booth" || shapeType === "kiosk" || shapeType === "hall") {
    part("box", o.color, 0, o.height / 2, 0, w, o.height, d, 0, 0.75, 0.08);
    part("box", accent, 0, o.height + 0.15, 0, w + 0.45, 0.3, d + 0.45, 0, 0.55, 0.25);
    part("box", "#1e3a5f", 0, o.height * 0.52, d * 0.51, w * 0.55, o.height * 0.42, 0.08, 0, 0.2, 0.4);
  } else {
    add("box", o.color, o.x, o.height / 2, o.y, w, o.height, d, o.rotation, 0.8, 0.08);
    if (o.kind === "planter") {
      add(
        "box",
        shapeType === "hedge" ? o.color : accent || "#558b4e",
        o.x,
        o.height + 0.1,
        o.y,
        w * 0.9,
        0.22,
        d * 0.84,
        o.rotation,
        0.9,
        0.02,
      );
    }
  }
}
