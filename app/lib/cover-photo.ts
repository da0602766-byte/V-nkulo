/** Onde está o assunto da foto quando a capa é bem larga: cruz no alto, multidão embaixo. */
export const COVER_FOCUS: Record<number, [align: string, top: number]> = { 14: ["xMidYMin", 24], 16: ["xMidYMax", 0], 21: ["xMidYMin", 12] };
/** Da 13 em diante as capas são fotos de louvor. */
export const isPhotoCover = (kind: number) => kind > 12;
/** Foto que aparece atrás da porta: a da comunidade ou, sem foto própria, uma de louvor. */
export function doorPhoto(place?: { foto?: string; capa?: number } | null) {
  const kind = isPhotoCover(Number(place?.capa)) ? Number(place?.capa) : 14;
  return { own: place?.foto || "", spare: `/capas/${kind}.webp` };
}
