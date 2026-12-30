import type { AppIconName } from "../components/AppIcon";

const LOOKS: Record<string, [AppIconName, string]> = {
  LOUVOR: ["music", "roxo"], CRIANCAS: ["kid", "ambar"], RECEPCAO: ["door", "verde"], MIDIA: ["cam", "azul"],
  ACAO_SOCIAL: ["hands", "rosa"], INTERCESSAO: ["star", "lilas"], DIACONIA: ["shield", "agua"], ESTACIONAMENTO: ["car", "cinza"],
};

/** Ícone e cor de cada categoria: a pessoa reconhece a equipe antes de ler o nome. */
export function ministryLook(category: string) {
  const [icon, tone] = LOOKS[category] || ["flag", "roxo"];
  return { icon, tone } as { icon: AppIconName; tone: string };
}
