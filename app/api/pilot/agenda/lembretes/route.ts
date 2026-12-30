import { getD1 } from "../../../../../db";
import { listReminders, readReminders, REMINDER_LEADS, REMINDER_OPTIONS, reminderItem, saveReminder, saveReminderOption, type ReminderOption } from "../../../../lib/calendar-reminders";
import { requireTenantPermission } from "../../../../lib/tenant";

const headers = { "Cache-Control": "no-store" };
export async function GET() {
  const access = await requireTenantPermission("dashboard.view");
  if ("error" in access) return access.error;
  const { comunidadeId, userId } = access.context, db = getD1();
  const [saved, lista] = await Promise.all([readReminders(db, comunidadeId, userId), listReminders(db, comunidadeId, userId)]);
  return Response.json({ ...saved, lista }, { headers });
}

/** Cada pessoa mexe só nos próprios lembretes: comunidade e usuário vêm da sessão. */
export async function PUT(request: Request) {
  const access = await requireTenantPermission("dashboard.view");
  if ("error" in access) return access.error;
  const body = await request.json().catch(() => null) as { id?: unknown; minutos?: unknown; opcao?: unknown; ligado?: unknown } | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return Response.json({ error: "Envio inválido." }, { status: 400 });
  const { comunidadeId, userId } = access.context, db = getD1();
  if (body.opcao !== undefined) {
    if (!REMINDER_OPTIONS.includes(body.opcao as ReminderOption) || typeof body.ligado !== "boolean") return Response.json({ error: "Opção inválida." }, { status: 400 });
    await saveReminderOption(db, comunidadeId, userId, body.opcao as ReminderOption, body.ligado);
  } else {
    const item = reminderItem(body.id), minutes = Number(body.minutos);
    if (!item || (minutes !== 0 && !REMINDER_LEADS.includes(minutes as 15))) return Response.json({ error: "Lembrete inválido." }, { status: 400 });
    if (!await saveReminder(db, comunidadeId, userId, item, minutes)) return Response.json({ error: "Você chegou ao limite de 200 lembretes. Tire alguns antes de criar outro." }, { status: 409 });
  }
  return Response.json(await readReminders(db, comunidadeId, userId), { headers });
}
