import { getD1 } from "../../db";
import { ANDROID_OFFLINE_AVAILABLE } from "./android-offline-availability";

export const ANDROID_OFFLINE_KEY = "android_offline_enabled";

export async function getAndroidOfflinePolicy() {
  if (!ANDROID_OFFLINE_AVAILABLE) return { offlineEnabled: false, minimumVersion: "1.23.0" };

  const row = await getD1().prepare(
    "SELECT enabled FROM feature_flags WHERE flag_key = ? AND scope_type = 'GLOBAL' AND scope_id = 0 LIMIT 1",
  ).bind(ANDROID_OFFLINE_KEY).first<{ enabled: number }>();
  // Preserve the current feature until the owner changes it. No tenant override.
  return { offlineEnabled: row ? row.enabled === 1 : true, minimumVersion: "1.23.0" };
}

// Pending writes keep the same operation ID. Legacy clients already treat
// 503 as retryable and keep the local payload and any server receipt intact.
export function pauseOfflineSync() {
  if (ANDROID_OFFLINE_AVAILABLE) return null;
  return Response.json(
    { error: "A sincronização está temporariamente suspensa.", code: "OFFLINE_PAUSED" },
    { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "3600" } },
  );
}

export async function rejectDisabledOffline() {
  return (await getAndroidOfflinePolicy()).offlineEnabled ? null : Response.json(
    { error: "O modo offline está indisponível. Use o sistema com internet.", code: "OFFLINE_DISABLED" },
    { status: 403, headers: { "Cache-Control": "no-store" } },
  );
}
