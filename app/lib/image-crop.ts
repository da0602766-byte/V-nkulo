/** Enquadramento de uma foto: `x` e `y` são o centro (0 a 1) e `zoom` começa em 1. */
export type Frame = { x: number; y: number; zoom: number };
export type Size = { w: number; h: number };
export const CENTER: Frame = { x: .5, y: .5, zoom: 1 };
export const MAX_ZOOM = 4;
const between = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Parte da imagem, em pixels dela, que cabe na moldura de proporção `ratio`. */
export function seen(size: Size, ratio: number, zoom: number): Size {
  const w = Math.min(size.w, size.h * ratio) / between(zoom, 1, MAX_ZOOM);
  return { w, h: w / ratio };
}
/** Mantém a moldura sempre coberta pela foto, sem sobrar borda vazia. */
export function hold(frame: Frame, size: Size, ratio: number): Frame {
  const zoom = between(frame.zoom, 1, MAX_ZOOM), part = seen(size, ratio, zoom), mx = part.w / size.w / 2, my = part.h / size.h / 2;
  return { zoom, x: between(frame.x, mx, 1 - mx), y: between(frame.y, my, 1 - my) };
}
/** Retângulo final, em pixels inteiros e dentro da imagem. */
export function cut(frame: Frame, size: Size, ratio: number) {
  const safe = hold(frame, size, ratio), part = seen(size, ratio, safe.zoom);
  const w = between(Math.round(part.w), 1, size.w), h = between(Math.round(part.h), 1, size.h);
  return { x: between(Math.round(safe.x * size.w - part.w / 2), 0, size.w - w), y: between(Math.round(safe.y * size.h - part.h / 2), 0, size.h - h), w, h };
}
