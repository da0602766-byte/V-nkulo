/** Latitude e longitude. */
export type LatLng = [number, number];
const rad = (value: number) => value * Math.PI / 180;
/** Distância em linha reta, em quilômetros. */
export function kmBetween([a, b]: LatLng, [c, d]: LatLng) {
  const half = Math.sin(rad(c - a) / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(rad(d - b) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(half)));
}
/** A posição pública tem 1 km de folga, então nunca promete mais precisão que isso. */
export const kmLabel = (km: number) => km < 2 ? "Pertinho" : km < 1000 ? `A ${Math.round(km)} km` : `A ${Math.round(km / 100) * 100} km`;
