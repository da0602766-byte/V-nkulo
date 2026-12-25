// Device-local preference; an explicit choice only changes internal interface effects.
export type MotionPreference = "auto" | "full" | "reduced";
export const MOTION_KEY = "vinkulo:motion-preference";
export const MOTION_EVENT = "vinkulo:motion-preference";
export const SYSTEM_MOTION = "(prefers-reduced-motion: reduce)";

export function normalizeMotion(value: unknown): MotionPreference {
  return value === "full" || value === "reduced" ? value : "auto";
}

export function motionPreference() {
  return normalizeMotion(document.documentElement.dataset.vinkuloMotion);
}

export function resolveMotion(preference: MotionPreference, systemReduced: boolean, saver: boolean, slow: boolean) {
  return preference === "full" || (preference === "auto" && !systemReduced && !saver && !slow);
}

export function setMotionPreference(value: MotionPreference) {
  document.documentElement.dataset.vinkuloMotion = value;
  try { window.localStorage.setItem(MOTION_KEY, value); } catch { /* Session choice still works. */ }
  window.dispatchEvent(new Event(MOTION_EVENT));
}

export function getMotionSnapshot() {
  const root = document.documentElement;
  const preference = motionPreference();
  const source = window.matchMedia(SYSTEM_MOTION).matches ? "system"
    : root.dataset.dataSaver === "true" || root.dataset.network === "slow" ? "economy" : "normal";
  return `${preference}:${source}`;
}

export function subscribeMotion(onChange: () => void) {
  const media = window.matchMedia(SYSTEM_MOTION);
  const syncStorage = (event: StorageEvent) => {
    if (event.key !== MOTION_KEY && event.key !== null) return;
    try { document.documentElement.dataset.vinkuloMotion = normalizeMotion(window.localStorage.getItem(MOTION_KEY)); } catch { return; }
    window.dispatchEvent(new Event(MOTION_EVENT));
  };
  window.addEventListener(MOTION_EVENT, onChange);
  window.addEventListener("vinkulo:network-mode", onChange);
  window.addEventListener("storage", syncStorage);
  media.addEventListener?.("change", onChange);
  return () => {
    window.removeEventListener(MOTION_EVENT, onChange);
    window.removeEventListener("vinkulo:network-mode", onChange);
    window.removeEventListener("storage", syncStorage);
    media.removeEventListener?.("change", onChange);
  };
}

// Apply before first paint, without overriding any public-page media queries.
export const MOTION_BOOTSTRAP_SCRIPT = `(()=>{let m='auto';try{const v=localStorage.getItem('${MOTION_KEY}');if(v==='full'||v==='reduced')m=v}catch{}document.documentElement.dataset.vinkuloMotion=m})();`;
