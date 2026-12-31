import { getD1 } from "../../../../db";
import { getRuntimeEnv } from "../../../../db/runtime-env";
import { getSessionUser } from "../../../lib/local-auth";
import { canManageMinistry } from "../../../lib/ministry-access";
import { canManageCell } from "../../../lib/cell-membership";
import { getActiveTenantContext } from "../../../lib/tenant";
import { UPLOAD_PURPOSES } from "../../../lib/upload-key-policy.mjs";
import {
  ensurePersonalDriveStorage,
  getDriveAccessToken,
  makeStorageReference,
  uploadDriveFile,
} from "../../../lib/google-integration";
import { overLimit } from "../../../lib/send-limits";
import { clearUnusedImages, imageType, isKeptPurpose, keepImage, tooManyRecentImages } from "../../../lib/identity-images";

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const IMAGE_TYPES = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);
export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return Response.json({ error: "Faça login para enviar imagens." }, { status: 401 });
  }
  if (!user.ativo) {
    return Response.json({ error: "Usuário inativo." }, { status: 403 });
  }
  const tenant = await getActiveTenantContext(user);

  const form = await request.formData();
  const purpose = String(form.get("purpose") || "");
  const resourceId = Number(form.get("resourceId") || 0);
  const file = form.get("file");
  if (!UPLOAD_PURPOSES.has(purpose)) {
    return Response.json({ error: "Destino do arquivo inválido." }, { status: 400 });
  }
  const context = tenant.context;
  const canEditCommunity = Boolean(
    context &&
      (user.system_owner === true ||
        context.communityAccess === "OWNER" ||
        context.papel === "ADMIN_COMUNIDADE"),
  );
  const canEditPlatform = user.system_owner === true;
  const canPublish = Boolean(context?.permissions.includes("feed.publish"));
  const isCommunityAsset =
    purpose === "community-logo" || purpose === "community-banner";
  const isMinistryAsset = purpose === "ministry-banner";
  const isCellAsset = purpose === "cell-cover";
  const isPlatformAsset = [
    "login-logo",
    "login-background",
    "visual-editor-image",
    "platform-logo",
    "platform-feed-banner",
  ].includes(purpose);
  if (
    (isCommunityAsset && !canEditCommunity) ||
    (isMinistryAsset &&
      (!context ||
        !Number.isInteger(resourceId) ||
        resourceId <= 0 ||
        !(await canManageMinistry(
          getD1(),
          context,
          user.id,
          resourceId,
        )))) ||
    (isCellAsset &&
      (!context ||
        !Number.isInteger(resourceId) ||
        resourceId <= 0 ||
        !(await canManageCell(
          getD1(),
          context,
          user.id,
          resourceId,
          user.email,
        )))) ||
    (purpose === "post-image" && !canPublish) ||
    (isPlatformAsset && !canEditPlatform)
  ) {
    return Response.json({ error: "Você não pode enviar imagens para esta área." }, { status: 403 });
  }
  if (!(file instanceof File)) {
    return Response.json({ error: "Selecione uma imagem." }, { status: 400 });
  }
  const extension = IMAGE_TYPES.get(file.type);
  if (!extension) {
    return Response.json(
      { error: "Formato não permitido. Use JPG, PNG ou WebP." },
      { status: 415 },
    );
  }
  if (file.size < 1 || file.size > MAX_IMAGE_BYTES) {
    return Response.json(
      {
        error:
          "A imagem convertida deve ter no máximo 8 MB. Fotos originais de até 50 MB são convertidas automaticamente antes do envio.",
      },
      { status: 413 },
    );
  }
  const fileBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(fileBuffer);
  if (imageType(bytes) !== file.type) {
    return Response.json(
      { error: "O conteúdo do arquivo não corresponde a uma imagem válida." },
      { status: 415 },
    );
  }
  const blocked = await overLimit(getD1(), "imagem", user.id);
  if (blocked) return blocked;
  if (purpose === "post-image") {
    if (!context) {
      return Response.json(
        { error: "Selecione uma comunidade para anexar esta imagem." },
        { status: 409 },
      );
    }
    const bucket = getRuntimeEnv().BUCKET;
    if (!bucket) {
      return Response.json(
        { error: "O armazenamento de publicações está indisponível." },
        { status: 503 },
      );
    }
    const key = `images/post-image/${context.comunidadeId}/${crypto.randomUUID()}.${extension}`;
    await bucket.put(key, fileBuffer, {
      httpMetadata: {
        contentType: file.type,
        cacheControl: "public, max-age=31536000, immutable",
      },
      customMetadata: {
        purpose,
        uploadedBy: String(user.id),
        communityId: String(context.comunidadeId),
        originalName: file.name.slice(0, 160),
      },
    });
    return Response.json({
      url: `/api/pilot/uploads/${key}`,
      name: file.name.slice(0, 160),
      size: file.size,
      type: file.type,
      storage: "PUBLICATION",
    });
  }
  if (isKeptPurpose(purpose)) {
    // O dono do sistema cuida da imagem de qualquer comunidade pela Central de
    // Aparência; só para ele `resourceId` escolhe a comunidade.
    const communityId = isCommunityAsset && user.system_owner === true && Number.isInteger(resourceId) && resourceId > 0 ? resourceId : context?.comunidadeId;
    if (!communityId || !await getD1().prepare("SELECT 1 FROM comunidades WHERE id = ?").bind(communityId).first()) {
      return Response.json({ error: "Selecione uma comunidade para guardar esta imagem." }, { status: 409 });
    }
    await clearUnusedImages(communityId).catch(() => 0);
    if (await tooManyRecentImages(communityId)) {
      return Response.json({ error: "Muitas imagens trocadas hoje. Tente de novo amanhã." }, { status: 429 });
    }
    try {
      const url = await keepImage(bytes, { purpose, communityId, resourceId, userId: user.id });
      return Response.json({ url, name: file.name.slice(0, 160), size: file.size, type: file.type, storage: "SERVER" });
    } catch {
      return Response.json({ error: "Não foi possível guardar a imagem agora. Tente de novo." }, { status: 503 });
    }
  }
  const preference = await getD1().prepare(
    "SELECT provider FROM storage_preferences WHERE usuario_id = ? LIMIT 1",
  ).bind(user.id).first<{ provider: string }>();
  if (preference?.provider !== "GOOGLE_DRIVE") {
    return Response.json(
      {
        error:
          "Esta imagem está configurada para ficar somente neste aparelho. Para compartilhá-la nesta área, conecte o Google Drive em Minha conta.",
      },
      { status: 409 },
    );
  }
  const personal = purpose === "profile-photo" || isPlatformAsset;
  let driveOwnerId = user.id;
  let folderId = "";
  const targetCommunityId = context?.comunidadeId;
  if (!personal) {
    if (!targetCommunityId) {
      return Response.json({ error: "Selecione uma comunidade para guardar esta imagem." }, { status: 409 });
    }
    const storage = await getD1().prepare(
      `SELECT proprietario_usuario_id, pasta_midias_id
       FROM community_drive_storage WHERE comunidade_id = ? LIMIT 1`,
    ).bind(targetCommunityId).first<{ proprietario_usuario_id: number; pasta_midias_id: string }>();
    if (!storage) {
      return Response.json(
        { error: "A administração ainda precisa ativar a pasta Google Drive desta comunidade." },
        { status: 409 },
      );
    }
    driveOwnerId = storage.proprietario_usuario_id;
    folderId = storage.pasta_midias_id;
  }
  try {
    const accessToken = await getDriveAccessToken(driveOwnerId);
    if (personal) folderId = (await ensurePersonalDriveStorage(user.id, accessToken)).mediaFolderId;
    const stored = await uploadDriveFile(accessToken, {
      name: `${purpose}-${crypto.randomUUID()}.${extension}`,
      type: file.type,
      bytes,
      parentId: folderId,
      properties: {
        purpose,
        uploadedBy: String(user.id),
        communityId: String(targetCommunityId || 0),
      },
    });
    const scope = isPlatformAsset ? "platform" : personal ? "profile"
      : purpose === "member-registration-photo" ? `registration-${targetCommunityId}-${user.id}`
      : `community-${targetCommunityId}`;
    const reference = await makeStorageReference(scope, driveOwnerId, stored.id);
    return Response.json({
      url: `/api/storage/media/${reference}`,
      name: file.name.slice(0, 160),
      size: file.size,
      type: file.type,
      storage: "GOOGLE_DRIVE",
    });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 409 });
  }
}
