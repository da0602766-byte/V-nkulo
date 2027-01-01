import { notFound } from "next/navigation";
import { getD1 } from "../../../db";
import { getCommunityTheme } from "../../lib/community-theme-storage";
import { readSchedule } from "../../lib/schedule-reading";
import { getSecretaryScheduleDetail } from "../../lib/secretary-schedule";
import Shared from "../../vk/access/Shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const metadata = { title: "Escala compartilhada | Vínkulo", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

export default async function SharedSchedulePage({ params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token;
  if (!/^[a-f0-9]{32}$/i.test(token)) notFound();
  const db = getD1();
  const row = await db.prepare(
    `SELECT s.id, s.comunidade_id, s.compartilhado_em, c.nome AS comunidade_nome FROM escalas_ministerio s
     JOIN comunidades c ON c.id = s.comunidade_id
     WHERE s.share_token = ? AND s.status = 'PUBLICADA' LIMIT 1`,
  ).bind(token).first<{ id: number; comunidade_id: number; compartilhado_em: string | null; comunidade_nome: string }>();
  if (!row) notFound();
  const access = await db.prepare(
    `SELECT (SELECT valor FROM configuracoes WHERE chave = ? LIMIT 1) AS valor, CAST(strftime('%s', 'now') AS INTEGER) * 1000 AS now_ms`,
  ).bind(`schedule_share_access:${row.comunidade_id}:${row.id}`).first<{ valor: string | null; now_ms: number }>();
  const now = Number(access?.now_ms || 0), { opensAt, closesAt } = parseAccessWindow(access?.valor || undefined, row.compartilhado_em, now), open = now >= opensAt && now < closesAt;
  const theme = await getCommunityTheme(Number(row.comunidade_id));
  // Fora do horário nada da escala sai do servidor, nem o nome dela.
  const schedule = open ? await getSecretaryScheduleDetail(db, Number(row.id), Number(row.comunidade_id)) : null;
  if (open && !schedule) notFound();
  return <Shared house={{ nome: row.comunidade_nome, paleta: theme.paletteId, capa: theme.cover, logo: theme.logoUrl || "" }} opensAt={opensAt} closesAt={closesAt} sharedAt={parseSqliteDate(row.compartilhado_em) || opensAt} serverNow={now} reading={schedule && readSchedule(schedule)} />;
}

function parseAccessWindow(raw: string | undefined, sharedAt: string | null, now: number) {
  try {
    const parsed = JSON.parse(raw || "{}") as { abreEm?: string; fechaEm?: string };
    const opensAt = Date.parse(String(parsed.abreEm || ""));
    const closesAt = Date.parse(String(parsed.fechaEm || ""));
    if (Number.isFinite(opensAt) && Number.isFinite(closesAt) && closesAt > opensAt) {
      return { opensAt, closesAt };
    }
  } catch {
    // Links legados recebem uma janela conservadora abaixo.
  }
  const legacyStart = parseSqliteDate(sharedAt) || now;
  return { opensAt: legacyStart, closesAt: legacyStart + 7 * 24 * 60 * 60 * 1000 };
}

function parseSqliteDate(value: string | null) {
  if (!value) return 0;
  const normalized = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}
