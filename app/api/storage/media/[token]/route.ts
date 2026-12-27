import { DriveReconnectRequired, readDriveFile, readStorageReference } from "../../../../lib/google-integration";
import { authorizeDriveMedia } from "../../../../lib/drive-media-access";
import { getSessionUser } from "../../../../lib/local-auth";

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
    const accessToken = await authorizeDriveMedia(reference, token);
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
    return new Response(file.body, { headers });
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
