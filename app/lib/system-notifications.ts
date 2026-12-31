import { scheduleWebPushDelivery } from "./push-delivery-queue";

type NotificationInput = {
  tipo?: "INFO" | "NOVO" | "IMPORTANTE";
  titulo: string;
  mensagem: string;
  area: "MENU" | "VISITANTES" | "CULTOS" | "USUARIOS" | "MODULOS" | "DIACONIA" | "CHAT" | "SOLICITACOES" | "CHECKLISTS" | "ESCALAS" | "EVENTOS";
  entidadeId?: number | null;
  usuarioId?: number | null;
  comunidadeId?: number | null;
  remetenteUsuarioId?: number | null;
  destinoRota?: string;
  hierarquia?: string;
  ministerio?: string;
  criadoPor: string;
};

export async function createSystemNotification(
  db: D1Database,
  input: NotificationInput,
) {
  const created = await db
    .prepare(
      `INSERT INTO notificacoes_sistema
       (tipo, titulo, mensagem, area, entidade_id, usuario_id, comunidade_id,
        remetente_usuario_id, destino_rota, hierarquia, ministerio, criado_por)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      input.tipo || "INFO",
      input.titulo.trim().slice(0, 120),
      input.mensagem.trim().slice(0, 500),
      input.area,
      input.entidadeId || null,
      input.usuarioId || null,
      input.comunidadeId || null,
      input.remetenteUsuarioId || null,
      normalizeInternalDestination(input.destinoRota),
      (input.hierarquia || "").trim().slice(0, 80),
      (input.ministerio || "").trim().slice(0, 160),
      input.criadoPor,
    )
    .run();

  const notificationId = Number(created.meta.last_row_id || 0);
  if (input.usuarioId && notificationId > 0) {
    // O trigger já persistiu a fila junto com a notificação. Apenas desperta o consumidor.
    scheduleWebPushDelivery(db);
  }
}

/** O mesmo aviso para todos os membros ativos, em uma gravação só. */
export async function notifyCommunityMembers(db: D1Database, communityId: number, input: Pick<NotificationInput, "titulo" | "mensagem" | "area" | "destinoRota" | "criadoPor">) {
  const result = await db.prepare(`INSERT INTO notificacoes_sistema (tipo,titulo,mensagem,area,usuario_id,comunidade_id,destino_rota,hierarquia,ministerio,criado_por)
      SELECT 'IMPORTANTE',?,?,?,u.id,co.id,?,'','',? FROM comunidades co JOIN usuarios u ON u.ativo=1
        AND (u.id=co.proprietario_usuario_id OR EXISTS(SELECT 1 FROM usuario_comunidades uc WHERE uc.usuario_id=u.id AND uc.comunidade_id=co.id AND uc.status='ATIVO'))
      WHERE co.id=? AND co.status='ATIVA'`)
    .bind(input.titulo.trim().slice(0, 120), input.mensagem.trim().slice(0, 500), input.area, normalizeInternalDestination(input.destinoRota), input.criadoPor, communityId).run();
  if (Number(result.meta.changes || 0)) scheduleWebPushDelivery(db);
}

function normalizeInternalDestination(value?: string) {
  const destination = String(value || "").trim();
  return isSafeInternalDestination(destination) ? destination.slice(0, 300) : "";
}

function isSafeInternalDestination(value: string) {
  return (
    value.startsWith("/painel?") ||
    value.startsWith("/painel/visitantes?") ||
    value.startsWith("/comunidades") ||
    value.startsWith("/proprietario")
  );
}
