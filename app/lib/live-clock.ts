import { getSubscription } from "./commerce";
import { LIVE_NOTICE_PREFIX, LIVE_PREFIX, noticeDue, occurrence, readLiveConfig, type LiveConfig } from "./live-services";
import { notifyCommunityMembers } from "./system-notifications";

export async function getLiveConfig(db: D1Database, communityId: number) {
  const row = await db.prepare("SELECT valor FROM configuracoes WHERE chave=?").bind(LIVE_PREFIX + communityId).first<{ valor: string }>();
  return readLiveConfig(row?.valor);
}
export async function saveLiveConfig(db: D1Database, communityId: number, userId: number, config: LiveConfig) {
  await db.prepare("INSERT INTO configuracoes(chave,valor,atualizado_por) VALUES(?,?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor,atualizado_por=excluded.atualizado_por,atualizado_em=CURRENT_TIMESTAMP").bind(LIVE_PREFIX + communityId, JSON.stringify(config), String(userId)).run();
}

/** Avisa a comunidade quando o culto começa. Cada horário avisa uma vez só, mesmo que o relógio repita a volta. */
export async function deliverLiveNotices(db: D1Database, now = new Date()) {
  const rows = await db.prepare(`SELECT co.id,cfg.valor FROM configuracoes cfg JOIN comunidades co ON co.id=CAST(substr(cfg.chave,${LIVE_PREFIX.length + 1}) AS INTEGER) AND co.status='ATIVA'
    WHERE cfg.chave>='${LIVE_PREFIX}' AND cfg.chave<'cultos_vivo;'`).all<{ id: number; valor: string }>();
  let delivered = 0;
  for (const row of rows.results) {
    for (const service of readLiveConfig(row.valor).itens) {
      if (!service.ativo || !service.avisar) continue;
      // Olhar um pouco adiante alcança o culto que começa antes da próxima volta.
      const moment = occurrence(service, now.getTime());
      if (!moment || !noticeDue(moment, now.getTime())) continue;
      const subscription = await getSubscription(row.id);
      if (subscription && !subscription.active) break;
      const claimed = await db.prepare(`INSERT INTO configuracoes(chave,valor,atualizado_por) VALUES(?,?,'culto-ao-vivo')
        ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor,atualizado_em=CURRENT_TIMESTAMP WHERE configuracoes.valor<>excluded.valor`)
        .bind(`${LIVE_NOTICE_PREFIX}${row.id}:${service.id}`, new Date(moment.start).toISOString()).run();
      if (!Number(claimed.meta.changes || 0)) continue;
      await notifyCommunityMembers(db, row.id, { titulo: `Ao vivo: ${service.titulo}`, mensagem: "O culto está começando. Toque para assistir com a comunidade.", area: "EVENTOS", destinoRota: "/painel?view=inicio", criadoPor: "culto-ao-vivo" });
      delivered += 1;
    }
  }
  return delivered;
}
