/** O que o início do proprietário mostra. Só números e nomes de comunidades: nenhum conteúdo de igreja. */
export type OwnerArea = "inicio" | "pedidos" | "comunidades" | "pessoas" | "planos" | "avisos" | "saude" | "ajustes";
export type Warning = { id: string; nivel: "alto" | "medio" | "info"; titulo: string; texto: string; ir: OwnerArea; sub?: string };
export type Check = { id: string; nome: string; estado: "ok" | "atencao" | "desligado"; texto: string; sub: string };
export type MonthPoint = { mes: string; pessoas: number; comunidades: number; totalPessoas: number; totalComunidades: number };
export type WeekPoint = { inicio: string; total: number; partes: { nome: string; n: number }[] };
export type Expiring = { id: number; nome: string; plano: string; em: string; dias: number };
export type PlanUse = { id: string; nome: string; n: number; centavos: number };
export type OwnerOverview = {
  em: string;
  numeros: { comunidades: number; comunidadesNovas: number; comunidadesAntes: number; pessoas: number; pessoasNovas: number; pessoasAntes: number; entraram: number; receita: number; assinaturas: number; semPlano: number; suspensas: number };
  pendentes: { comunidades: number; contratacoes: number; planos: number; continuidade: number; mensagens: number; denuncias: number; total: number };
  avisos: Warning[]; meses: MonthPoint[]; semanas: WeekPoint[];
  movimento: { id: number; nome: string; membros: number; n: number }[]; planos: PlanUse[]; vencendo: Expiring[]; saude: Check[];
};
