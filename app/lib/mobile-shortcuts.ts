/** Os três atalhos da barra do polegar, enquanto a pessoa não escolhe os dela. */
export const USUAL_SHORTCUTS = ["inicio", "solicitacoes", "mensagens"];

/** Sempre três atalhos, sem repetir: os salvos que ainda estão liberados, depois
 * os de costume e, por fim, as outras áreas da pessoa. */
export function pickShortcuts<T extends string>(saved: unknown, allowed: T[]): T[] {
  const wanted: unknown[] = [...(Array.isArray(saved) ? saved : []), ...USUAL_SHORTCUTS, ...allowed];
  const next = [...new Set(wanted)].filter((item): item is T => allowed.includes(item as T)).slice(0, 3);
  // Quem tem menos de três áreas vê os de costume; a tela explica o que está fechado.
  return [...new Set([...next, ...(USUAL_SHORTCUTS as T[])])].slice(0, 3);
}
