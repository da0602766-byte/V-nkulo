// Atalho entre telas do painel: quem convida (mural, Fio) não precisa conhecer
// quem navega. O painel confere se a área existe e se a pessoa pode abri-la.
export const OPEN_AREA_EVENT = "vinkulo:open-area";
export type OpenAreaDetail = { view: string; event?: string };
export function openArea(view: string, event?: string) {
  window.dispatchEvent(new CustomEvent<OpenAreaDetail>(OPEN_AREA_EVENT, { detail: { view, event } }));
}
