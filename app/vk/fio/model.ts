import type { AppIconName } from "../../components/AppIcon";

export type Layer = "CULTOS" | "PESSOAS" | "OPERACAO" | "CUIDADO";
export type Audience = "COMUNIDADE" | "LIDERANCA" | "PASTORAL";
export type ThreadItem = {
  id: string; camada: Layer; titulo: string; detalhe: string; ocorreEm: string; origem: string; origemId: number; manual: boolean;
  autor?: string; pessoa?: { id: number; nome: string; foto?: string | null; titulo?: string | null; papel?: string | null }; visibilidade?: Audience; podeRetirar?: boolean;
};
export type ThreadSummary = { visitantes: number | null; pedidos: number; registros: number; escalas: { total: number; confirmadas: number }; visitantesPorCategoria: { nome: string; total: number }[] };

export const LAYERS: { id: Layer; t: string; i: AppIconName; c: string }[] = [
  { id: "CULTOS", t: "Cultos", i: "music", c: "#6420E8" }, { id: "PESSOAS", t: "Pessoas", i: "people", c: "#0B8FD6" },
  { id: "OPERACAO", t: "Operação", i: "gear", c: "#C27A12" }, { id: "CUIDADO", t: "Cuidado", i: "hands", c: "#C9347A" },
];
export const layerOf = (id: Layer) => LAYERS.find((layer) => layer.id === id) || LAYERS[1];
export const AUDIENCES: Record<Audience, { t: string; who: string; i: AppIconName; rings: number; send: string; sent: string }> = {
  COMUNIDADE: { t: "Toda a comunidade", who: "Todos os membros aprovados", i: "people", rings: 3, send: "Deslize para compartilhar", sent: "Enviado à comunidade" },
  LIDERANCA: { t: "Liderança", who: "Líderes, pastores e administração", i: "flag", rings: 2, send: "Compartilhar com a liderança", sent: "Enviado à liderança" },
  PASTORAL: { t: "Só pastores", who: "Quem cuida dos assuntos pastorais", i: "lock", rings: 1, send: "Enviar aos pastores", sent: "Enviado aos pastores" },
};
/** Área que abre o que virou acontecimento sozinho. */
export const ORIGINS: Record<string, { view: string; t: string }> = {
  Evento: { view: "eventos", t: "Calendário" }, Escala: { view: "ministerios", t: "Ministérios" }, Visitantes: { view: "visitantes", t: "Visitantes" }, Pedidos: { view: "solicitacoes", t: "Pedidos" }, Mural: { view: "inicio", t: "Central" },
};
export const dayKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
export const addDays = (key: string, days: number) => { const date = new Date(`${key}T12:00:00`); date.setDate(date.getDate() + days); return dayKey(date); };
