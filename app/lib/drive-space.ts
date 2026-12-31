/** Quanto do Drive está em uso. Uma resposta incompleta do Google nunca vira "cheio". */
export type SpaceStatus = "OK" | "QUASE" | "CHEIO" | "DESCONHECIDO";
export type DriveSpace = { status: SpaceStatus; usado: number; limite: number | null; livre: number | null; parte: number };
/** Google só aceita até este ponto com folga; dali em diante a pessoa já é avisada. */
export const ALMOST_FULL = 0.9;
const UNKNOWN: DriveSpace = { status: "DESCONHECIDO", usado: 0, limite: null, livre: null, parte: 0 };
const bytes = (value: unknown) => (typeof value === "string" && /^\d{1,15}$/.test(value) ? Number(value) : null);

export function spaceOf(value: unknown): DriveSpace {
  if (!value || typeof value !== "object") return UNKNOWN;
  const quota = value as { usage?: unknown; limit?: unknown }, usado = bytes(quota.usage);
  if (usado === null) return UNKNOWN;
  // Sem limite informado, a conta tem espaço ilimitado.
  if (quota.limit === undefined) return { status: "OK", usado, limite: null, livre: null, parte: 0 };
  const limite = bytes(quota.limit);
  if (limite === null) return UNKNOWN;
  const parte = limite ? Math.min(1, usado / limite) : 1;
  return { status: usado >= limite ? "CHEIO" : parte >= ALMOST_FULL ? "QUASE" : "OK", usado, limite, livre: Math.max(0, limite - usado), parte };
}
export async function readDriveSpace(token: string): Promise<DriveSpace> {
  try {
    const response = await fetch("https://www.googleapis.com/drive/v3/about?fields=storageQuota(limit,usage)", { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
    return response.ok ? spaceOf((await response.json() as { storageQuota?: unknown }).storageQuota) : UNKNOWN;
  } catch { return UNKNOWN; }
}
/** Tamanho em palavras curtas, do KB ao TB. */
export function sizeText(size: number) {
  const units = ["KB", "MB", "GB", "TB"]; let value = size / 1024, at = 0;
  while (value >= 1000 && at < units.length - 1) { value /= 1024; at += 1; }
  return `${value < 10 && at ? value.toFixed(1).replace(".", ",") : Math.max(1, Math.round(value))} ${units[at]}`;
}
