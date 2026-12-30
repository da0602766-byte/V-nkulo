/** Classes do visual novo: k("btn s") vira "vk-btn vk-s". Aceita partes vazias. */
export const k = (...names: (string | false | null | undefined)[]) =>
  names.filter(Boolean).join(" ").split(/\s+/).filter(Boolean).map((name) => `vk-${name}`).join(" ");
