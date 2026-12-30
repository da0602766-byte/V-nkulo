import { platformDB } from "./visitor-drive-store";
import { isVisitorManager } from "./visitor-sharing";
import type { TenantContext } from "./tenant";

/** O que a pessoa pode abrir em Visitantes: a lista da comunidade, a dela ou as duas. */
export type VisitorArea = { shared: boolean; personal: boolean; manager: boolean; listName: string };

export async function visitorArea(context: TenantContext): Promise<VisitorArea> {
  const shared = context.permissions.includes("visitors.view"), personal = Boolean(context.visitorPersonalAccess);
  const fallback = `Lista de ${context.comunidadeNome}`;
  if (!shared) return { shared, personal, manager: false, listName: fallback };
  // Só o nome do dono da lista; nenhuma ficha é lida aqui.
  const owner = await platformDB().prepare(`SELECT u.nome FROM comunidades c LEFT JOIN visitante_drive d ON d.comunidade_id=c.id
    LEFT JOIN usuarios u ON u.id=COALESCE(d.usuario_id,c.proprietario_usuario_id) WHERE c.id=?`)
    .bind(context.comunidadeId).first<{ nome: string | null }>().catch(() => null);
  return { shared, personal, manager: isVisitorManager(context), listName: owner?.nome ? `Lista de ${owner.nome}` : fallback };
}

const KEPT = ["lista", "section", "aba", "visitante", "id", "categoria", "anotacao", "novo", "sheetSetup", "google", "googleErro"] as const;
/** Endereço da área dentro do painel. Só os parâmetros conhecidos passam. */
export function visitorPanelPath(read: (name: string) => string | null) {
  const next = new URLSearchParams({ view: "visitantes" });
  for (const name of KEPT) { const value = read(name); if (value) next.set(name === "aba" ? "section" : name === "id" ? "visitante" : name, value.slice(0, 300)); }
  return `/painel?${next}`;
}
