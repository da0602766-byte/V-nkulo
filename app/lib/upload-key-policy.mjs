export const UPLOAD_PURPOSES = new Set([
  "community-logo",
  "community-banner",
  "ministry-banner",
  "cell-cover",
  "login-logo",
  "login-background",
  "visual-editor-image",
  "post-image",
  "profile-photo",
  "member-registration-photo",
  "platform-logo",
  "platform-feed-banner",
]);

/** Ficam no servidor do Vínkulo, sem depender do Google Drive de alguém. */
export const KEPT_PURPOSES = new Set(["community-logo", "community-banner", "ministry-banner", "cell-cover"]);

/** Endereço de imagem que mora no servidor de propósito e não deve ir para o Drive. */
export const isKeptUpload = (value) => /^\/api\/pilot\/uploads\/images\/(community-logo|community-banner|ministry-banner|cell-cover)\//.test(String(value || ""));

const FILE_NAME = /^[0-9a-f-]+\.(jpg|png|webp)$/i;

export function getUploadOwnerSegment(
  purpose,
  { userId, ministryId, cellId, communityId },
) {
  if (purpose === "profile-photo") return `user-${userId}`;
  if (purpose === "ministry-banner") return `ministry-${ministryId}`;
  if (purpose === "cell-cover") return `cell-${cellId}`;
  return String(communityId);
}

export function isSafeUploadKey(key) {
  const parts = String(key || "").split("/");
  if (parts.length !== 4 || parts[0] !== "images") return false;
  const [, purpose, owner, fileName] = parts;
  if (!UPLOAD_PURPOSES.has(purpose) || !FILE_NAME.test(fileName)) return false;
  if (purpose === "profile-photo") return /^user-\d+$/.test(owner);
  if (purpose === "ministry-banner") return /^ministry-\d+$/.test(owner);
  if (purpose === "cell-cover") return /^cell-\d+$/.test(owner);
  return /^\d+$/.test(owner);
}
