import { getD1 } from "../../db";
import { getActiveTenantContext } from "./tenant";
import { getSessionUser } from "./local-auth";
import { getDriveAccessToken } from "./google-integration";
import { auditAccess } from "./access-security";

type Reference = { scope: string; ownerId: number; fileId: string };
const branding = new Set(["login-logo", "login-background", "visual-editor-image", "platform-logo",
  "platform-feed-banner", "platform-config-migration", "platform-content-migration"]);

// References issued before tenant binding used "public" for both branding and
// private media. Resolve them from app-only metadata, never from URL parameters.
async function resolveLegacy(ref: Reference, accessToken: string) {
  const response = await fetch("https://www.googleapis.com/drive/v3/files/" +
    encodeURIComponent(ref.fileId) + "?fields=appProperties,trashed", {
    headers: { Authorization: "Bearer " + accessToken }, signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) return "";
  const { appProperties: props, trashed } = await response.json() as {
    appProperties?: Record<string, string>; trashed?: boolean;
  };
  if (trashed || props?.vinkuloManaged !== "true") return "";
  if (ref.scope === "public" && branding.has(props.purpose)) return "platform";
  if (!/^[1-9]\d*$/.test(props.communityId)) return "";
  if (props.purpose === "member-registration-photo") return `registration-${props.communityId}-${props.uploadedBy || 0}`;
  if (props.purpose === "legacy-migration") return `legacy-${props.communityId}`;
  if (!["community-logo","community-banner","ministry-banner","cell-cover","community-theme-migration",
        "community-layout-migration","community-layout-history"].includes(props.purpose)) return "";
  return "community-" + props.communityId;
}

export async function authorizeDriveMedia(ref: Reference, token: string) {
  let scope = ref.scope;
  let accessToken: string | undefined;
  if (scope === "public" || scope === "community") {
    accessToken = await getDriveAccessToken(ref.ownerId);
    scope = await resolveLegacy(ref, accessToken);
  }
  if (!scope) return null;
  if (scope === "platform") return accessToken ?? getDriveAccessToken(ref.ownerId);
  const user = await getSessionUser();
  if (!user?.ativo) return null;
  if (scope === "profile" && user.id === ref.ownerId) return getDriveAccessToken(ref.ownerId);
  const { context } = await getActiveTenantContext(user, { attachDrive: false });
  if (!context || context.communityAccess === "FEED_ONLY") return null;
  const id = context.comunidadeId;
  const url = "/api/storage/media/" + token;
  const db = getD1();
  let allowed = false;
  if (scope === "profile") {
    allowed = !!await db.prepare(`SELECT 1 FROM usuario_comunidades uc JOIN usuarios u ON u.id = uc.usuario_id
      WHERE uc.comunidade_id = ? AND uc.usuario_id = ? AND uc.status = 'ATIVO' AND u.ativo = 1 AND u.foto_perfil = ?`)
      .bind(id, ref.ownerId, url).first();
  } else {
    const match = /^(community|registration|legacy)-(\d+)(?:-(\d+))?$/.exec(scope);
    if (match && Number(match[2]) === id) {
      allowed = !!await db.prepare("SELECT 1 FROM community_drive_storage WHERE comunidade_id = ? AND proprietario_usuario_id = ?")
        .bind(id, ref.ownerId).first();
      const registration = match[1] === "registration" || (match[1] === "legacy" &&
        !!await db.prepare("SELECT 1 FROM cadastros_membros_temporarios WHERE comunidade_id = ? AND foto_url = ?")
          .bind(id, url).first());
      if (registration && Number(match[3]) !== user.id && !context.permissions.includes("people.view")) allowed = false;
    }
  }
  if (!allowed) {
    await auditAccess("DRIVE_MEDIA_DENIED", user.id, {}, id, "NEGADO").catch(() => {});
    return null;
  }
  return accessToken ?? getDriveAccessToken(ref.ownerId);
}
