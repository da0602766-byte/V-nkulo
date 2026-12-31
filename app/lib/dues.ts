export type Dues = { late: boolean; t: string; s: string };
const DAY = 86_400_000, WARN = 7;
const days = (total: number) => `${total} ${total === 1 ? "dia" : "dias"}`;
/** Recado do plano para quem assina: uma semana antes de vencer e depois que venceu. */
export function duesNotice(plan: { status: string; termina_em: string | null }, now: number): Dues | null {
  if (plan.status === "SUSPENSA") return { late: true, t: "O plano da comunidade está suspenso", s: "Regularize para liberar todas as áreas de novo." };
  if (plan.status === "CANCELADA" || plan.status === "ENCERRADA") return { late: true, t: "O plano da comunidade foi encerrado", s: "Escolha um plano para voltar a usar tudo." };
  const end = plan.termina_em ? Date.parse(plan.termina_em) : NaN;
  if (plan.status !== "ATIVA" || !Number.isFinite(end)) return null;
  if (end <= now) { const gone = Math.floor((now - end) / DAY); return { late: true, t: gone ? `O plano venceu há ${days(gone)}` : "O plano venceu hoje", s: "Renove para liberar todas as áreas de novo." }; }
  const left = Math.ceil((end - now) / DAY);
  return left <= WARN ? { late: false, t: left === 1 ? "O plano vence em menos de um dia" : `O plano vence em ${days(left)}`, s: "Renove antes para ninguém ficar sem acesso." } : null;
}
