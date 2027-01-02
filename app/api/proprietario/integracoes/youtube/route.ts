import { getD1 } from "../../../../../db";
import { requireGlobalOwner } from "../../../../lib/access-security";
import { overLimit } from "../../../../lib/send-limits";
import { findVideo } from "../../../../lib/song-search";
import { recordTenantAudit } from "../../../../lib/tenant-audit";
import { removeYouTubeKey, saveYouTubeKey, validYouTubeKey, youTubeKeyStatus } from "../../../../lib/youtube-key";

const reply = (value: unknown, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
async function owner(request?: Request) {
  const access = await requireGlobalOwner();
  if ("error" in access) return access;
  if (request && (request.headers.get("origin") !== new URL(request.url).origin || request.headers.get("sec-fetch-site") === "cross-site")) return { error: reply({ error: "Origem da solicitação não autorizada." }, 403) };
  return access;
}
export async function GET() {
  const access = await owner(); if ("error" in access) return access.error;
  return reply(await youTubeKeyStatus());
}
/** Confere a chave com o Google antes de guardar. A chave nunca volta na resposta nem vai para o registro. */
export async function PUT(request: Request) {
  const access = await owner(request); if ("error" in access) return access.error;
  const raw = await request.text();
  let key: unknown = ""; try { key = raw.length < 2000 ? (JSON.parse(raw) as { chave?: unknown }).chave : ""; } catch { /* vira chave inválida */ }
  if (typeof key === "string") key = key.trim();
  if (!validYouTubeKey(key)) return reply({ error: "Essa chave não parece ser do Google. Ela começa com AIza e tem 39 letras e números." }, 400);
  const blocked = await overLimit(getD1(), "musica", access.user.id); if (blocked) return blocked;
  const test = await findVideo(`louvor ${Date.now() % 1000}`, key);
  if (!test.ok) return reply({ error: "O Google recusou a chave. Confira se a YouTube Data API v3 está ativada no projeto e se a chave aceita este servidor." }, 400);
  await saveYouTubeKey(key, access.user.id);
  await recordTenantAudit(getD1(), { comunidadeId: null }, access.user.id, "INTEGRACAO_YOUTUBE_SALVA", "SUCESSO");
  return reply(await youTubeKeyStatus());
}
export async function DELETE(request: Request) {
  const access = await owner(request); if ("error" in access) return access.error;
  await removeYouTubeKey();
  await recordTenantAudit(getD1(), { comunidadeId: null }, access.user.id, "INTEGRACAO_YOUTUBE_REMOVIDA", "SUCESSO");
  return reply(await youTubeKeyStatus());
}
