/** O que a pessoa faz depois de ler um recado do Vínkulo. Uma regra só para o sino, o celular e a limpeza. */
export const NOTICE_STEPS = ["LER", "ASSINATURA", "RESPOSTA"] as const;
export type NoticeStep = (typeof NOTICE_STEPS)[number];
export type OfficialNotice = { step: NoticeStep; /** Fica em "Precisa de você" até a pessoa resolver. */ pending: boolean; /** Comunidades dela em que a assinatura pode ser aberta. */ communities: number[] };
export type NoticeRow = { tipo: string; area: string; titulo: string; mensagem: string; destino_rota: string; criado_por?: string | null; comunidade_id?: number | null };

const AUTHOR = /^VÍNKULO [0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, ROUTE = "/painel?view=avisos&passo=";
export const OWNER_ANSWER = "Resposta do Proprietário";
export const stepRoute = (step: NoticeStep) => `${ROUTE}${step.toLowerCase()}`;
/** Endereço que abre o sino já na mensagem. */
export const noticeRoute = (id: number) => `/painel?view=avisos&aviso=${id}`;
export const noticeFromRoute = (params: URLSearchParams) => { const id = Number(params.get("aviso")); return Number.isSafeInteger(id) && id > 0 ? id : 0; };

/** `owned`: comunidades ativas pelas quais esta pessoa responde. Só quem responde pelo plano é levado a ele. */
export function officialNotice(row: NoticeRow, owned: number[]): OfficialNotice | null {
  if (row.area !== "MENU") return null;
  if (row.titulo === OWNER_ANSWER) return { step: "LER", pending: false, communities: [] };
  if (!AUTHOR.test(String(row.criado_por || ""))) return null;
  const saved = row.destino_rota.startsWith(ROUTE) ? row.destino_rota.slice(ROUTE.length).toUpperCase() : "";
  // Recados enviados antes desta regra não dizem o passo: o de renovação se reconhece pelo texto.
  let step: NoticeStep = NOTICE_STEPS.find((item) => item === saved) || (!saved && /renova|assinatura|plano.*venc|venc.*plano/i.test(`${row.titulo} ${row.mensagem}`) ? "ASSINATURA" : "LER");
  const target = Number(row.comunidade_id || 0), communities = step === "ASSINATURA" ? owned.filter((id) => !target || id === target) : [];
  if (step === "ASSINATURA" && !communities.length) step = "LER";
  return { step, pending: step !== "LER" || row.tipo === "IMPORTANTE", communities };
}
/** Endereço que leva a algum lugar. Vazio = a própria mensagem é o que há para ver. */
export function usefulDestination(value: string) {
  const route = String(value || "");
  if (!["/painel?", "/painel/visitantes?", "/comunidades", "/proprietario"].some((start) => route.startsWith(start))) return "";
  return /^\/painel\?view=(inicio$|avisos(&|$))/.test(route) ? "" : route;
}
