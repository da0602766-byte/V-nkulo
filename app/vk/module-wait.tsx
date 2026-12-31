import { Wait } from "./ui";

/** Espera de uma área carregada sob demanda. O carregador entrega aqui também as falhas:
 * sem devolvê-las, a tela ficaria "carregando" para sempre; assim quem está em volta oferece a saída. */
export const moduleWait = (label: string) => function ModuleWait({ error }: { error?: Error | null }) {
  if (error) throw error;
  return <Wait label={label} />;
};
