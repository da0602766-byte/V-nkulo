import { DriveReconnectRequired, readDriveFile, readStorageReference } from "../../../../lib/google-integration";
import { authorizeDriveMedia } from "../../../../lib/drive-media-access";
import { getSessionUser } from "../../../../lib/local-auth";
import { bringFromDrive, imageType } from "../../../../lib/identity-images";

const MAX_KEPT_BYTES = 8 * 1024 * 1024;

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const reference = await readStorageReference(token);
  if (!reference) {
    return new Response("Referência inválida.", { status: 400 });
  }
  try {
    const found: { community?: number } = {}, accessToken = await authorizeDriveMedia(reference, token, found);
    if (!accessToken) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
    const file = await readDriveFile(accessToken, reference.fileId);
    const rawType = (file.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const safeType = ["image/jpeg", "image/png", "image/webp"].includes(rawType) ? rawType : "application/octet-stream";
    const headers = new Headers();
    headers.set("Content-Type", safeType);
    headers.set("Cache-Control", "private, no-store");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "no-referrer");
    if (safeType === "application/octet-stream" || new URL(request.url).searchParams.get("download") === "1") {
      headers.set("Content-Disposition", "attachment");
    }
    const size = Number(file.headers.get("content-length") || 0);
    if (!found.community || safeType === "application/octet-stream" || size > MAX_KEPT_BYTES) return new Response(file.body, { headers });
    // Logo e capas antigas passam para o servidor na primeira vez que abrem.
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (imageType(bytes)) await bringFromDrive(`/api/storage/media/${token}`, found.community, reference.ownerId, bytes).catch(() => false);
    return new Response(bytes, { headers });
  } catch (error) {
    if (error instanceof DriveReconnectRequired) {
      const user = await getSessionUser();
      return new Response(error.message, { status: 409, headers: {
        "Cache-Control": "no-store",
        "X-Vinkulo-Media-Error": Number(user?.id) === reference.ownerId ? "DRIVE_RECONNECT" : "DRIVE_OWNER_RECONNECT",
      } });
    }
    return new Response("Arquivo indisponível.", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
}

/** Diagnose authorization without downloading the file a second time. */
export async function HEAD(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const reference = await readStorageReference(token);
  if (!reference) return new Response(null, { status: 400 });
  const headers = new Headers({ "Cache-Control": "no-store" });
  try {
    if (!await authorizeDriveMedia(reference, token)) return new Response(null, { status: 404, headers });
    return new Response(null, { headers });
  } catch (error) {
    if (!(error instanceof DriveReconnectRequired)) return new Response(null, { status: 503, headers });
    const user = await getSessionUser();
    headers.set("X-Vinkulo-Media-Error", Number(user?.id) === reference.ownerId ? "DRIVE_RECONNECT" : "DRIVE_OWNER_RECONNECT");
    return new Response(null, { status: 409, headers });
  }
}
