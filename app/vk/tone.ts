/** Conversão entre o código da cor e os três controles que a pessoa mexe. */
export type Hsl = { h: number; s: number; l: number };
export function toHsl(hex: string): Hsl {
  const value = /^#[0-9a-f]{6}$/i.test(hex) ? hex : "#808080", [r, g, b] = [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), gap = max - min, l = (max + min) / 2;
  const h = !gap ? 0 : max === r ? ((g - b) / gap + 6) % 6 : max === g ? (b - r) / gap + 2 : (r - g) / gap + 4;
  return { h: Math.round(h * 60) % 360, s: Math.round((gap ? gap / (1 - Math.abs(2 * l - 1)) : 0) * 100), l: Math.round(l * 100) };
}
export function toHex({ h, s, l }: Hsl) {
  const light = l / 100, chroma = s / 100 * Math.min(light, 1 - light);
  return `#${[0, 8, 4].map((step) => { const at = (step + h / 30) % 12; return Math.round((light - chroma * Math.max(-1, Math.min(at - 3, 9 - at, 1))) * 255).toString(16).padStart(2, "0"); }).join("")}`;
}
