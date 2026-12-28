export const ANDROID_HOMOLOGATION_VERSION = "1.24.3";
export const ANDROID_HOMOLOGATION_APK = `/downloads/VINKULO_ANDROID_${ANDROID_HOMOLOGATION_VERSION}_HOMOLOGACAO.apk`;

export function needsAndroidPolicyUpdate(version?: string) {
  if (!version || !/^\d+\.\d+\.\d+$/.test(version)) return true;
  const [major, minor] = version.split(".").map(Number);
  return major < 1 || (major === 1 && minor < 23);
}

/** Icon-only update: does not revoke the offline policy of older compatible apps. */
export function needsAndroidIconUpdate(version?: string) {
  if (!version || !/^\d+\.\d+\.\d+$/.test(version)) return true;
  const [major, minor] = version.split(".").map(Number);
  return major < 1 || (major === 1 && minor < 24);
}

/** Older APKs still open the previous Site origin. */
export function needsAndroidUrlUpdate(version?: string) {
  return needsAndroid124Patch(version, 2);
}

export function needsAndroidOfflinePauseUpdate(version?: string) {
  return needsAndroid124Patch(version, 3);
}

function needsAndroid124Patch(version: string | undefined, minimumPatch: number) {
  if (!version || !/^\d+\.\d+\.\d+$/.test(version)) return true;
  const [major, minor, patch] = version.split(".").map(Number);
  return major < 1 || (major === 1 && (minor < 24 || (minor === 24 && patch < minimumPatch)));
}
