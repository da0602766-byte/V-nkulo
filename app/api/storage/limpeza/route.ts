import { getD1 } from "../../../../db";
import { CleanupError, listCleanup, MAX_CLEANUP, trashCopies, validDriveId } from "../../../lib/drive-cleanup";
import { readDriveSpace } from "../../../lib/drive-space";
import { DriveReconnectRequired, getDriveAccessToken, getGoogleConnection } from "../../../lib/google-integration";
import { getSessionUser } from "../../../lib/local-auth";
import { overLimit } from "../../../lib/send-limits";

const headers = { "Cache-Control": "private, no-store" };
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });
async function open(limit: "drive" | "limpeza") {
  const user = await getSessionUser();
  if (!user?.ativo) return { error: reply({ error: "Entre na sua conta." }, 401) };
  const db = getD1(), blocked = await overLimit(db, limit, user.id);
  if (blocked) return { error: blocked };
  const connection = await getGoogleConnection(user.id);
  if (!connection?.drive_enabled || connection.revoked_at) return { error: reply({ error: "Conecte seu Google Drive primeiro.", conectado: false }, 409) };
  const token = await getDriveAccessToken(user.id);
  // Trocou de conta no meio do caminho: a lista de uma não serve para a outra.
  if ((await getGoogleConnection(user.id))?.google_email !== connection.google_email) throw new DriveReconnectRequired("A conta do Google mudou. Atualize a página.");
  return { db, userId: user.id, account: connection.google_email, token };
}
const failed = (error: unknown) => reply({ error: error instanceof DriveReconnectRequired || error instanceof CleanupError ? error.message : "O Drive não respondeu. Tente de novo em instantes.", reconnect: error instanceof DriveReconnectRequired }, error instanceof DriveReconnectRequired ? 409 : 503);

export async function GET(request: Request) {
  try {
    const drive = await open("drive");
    if ("error" in drive) return drive.error;
    const query = new URL(request.url).searchParams;
    if (query.get("parte") === "espaco") return reply({ espaco: await readDriveSpace(drive.token) });
    const cursor = query.get("cursor") || "";
    if (cursor.length > 2000) return reply({ error: "Abra a lista de novo." }, 400);
    const [espaco, list] = await Promise.all([readDriveSpace(drive.token), listCleanup(drive.db, drive.userId, drive.account, drive.token, cursor)]);
    return reply({ espaco, ...list });
  } catch (error) { return failed(error); }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null) as { ids?: unknown; confirmar?: unknown } | null;
    if (body?.confirmar !== true) return reply({ error: "Confirme antes de mover para a lixeira." }, 400);
    if (!Array.isArray(body.ids) || !body.ids.length || body.ids.length > MAX_CLEANUP || !body.ids.every(validDriveId)) return reply({ error: `Escolha de 1 a ${MAX_CLEANUP} arquivos da lista.` }, 400);
    const drive = await open("limpeza");
    if ("error" in drive) return drive.error;
    return reply(await trashCopies(drive.db, drive.userId, drive.account, drive.token, body.ids));
  } catch (error) { return failed(error); }
}
