"use client";

import { animate } from "motion/mini";
import { useLayoutEffect, type RefObject } from "react";
import { motionPreference, resolveMotion, MOTION_EVENT, SYSTEM_MOTION } from "./motion-preference";

// Motion mini uses the browser's compositor. Restrict the effect to a few visible
// surfaces: never animate an entire tree, a map, a live editor or hidden Activity.
const SURFACES = [
  ".workspace-orientation", ".workspace-heading", ".central-welcome", ".central-page-heading",
  ".central-action-row", ".central-section", ".central-notice-list > article", ".central-quick-grid > a",
  ".central-stat-cards > div",
  ".people-directory-row", ".people-metrics > article", ".leadership-metrics > *",
  ".event-card", ".secretary-card:not(form)", ".secretary-ministry-tile-wrap", ".secretary-schedule-card", ".ministry-card", ".cgestao-card",
  ".request-care-card", ".request-metric", ".request-my-list > button", ".parking-overview > *", ".parking-space-cards > article", ".gestao-card:not(form)", ".network-metrics > article",
  ".worship-post", ".day-thread-head", ".day-thread-stats-v5 > *", ".day-thread-timeline > li",
  ".vp-page-header", ".vp-header", ".vp-stat", ".vp-list-card", ".vp-person-card", ".vp-personal-heading", ".vp-personal-choices > article",
  ".oc-page-head", ".oc-status-rail > *", ".oc-panel", "[data-motion-card]",
  "[data-motion-skeleton]",
].join(",");
const EASE: [number, number, number, number] = [.18, .85, .22, 1];

export function motionAllowed() {
  if (typeof window === "undefined" || typeof document === "undefined" || typeof window.matchMedia !== "function") return false;
  const root = document.documentElement;
  return document.visibilityState !== "hidden" && resolveMotion(
    motionPreference(), window.matchMedia(SYSTEM_MOTION).matches,
    root.dataset.dataSaver === "true", root.dataset.network === "slow",
  );
}

/** A brief, one-shot card reveal. It never delays navigation or fetching. */
export function animateInternalEntrance(root: HTMLElement): () => void {
  if (!motionAllowed() || !root.isConnected || !root.getClientRects().length) return () => {};
  const media = window.matchMedia(SYSTEM_MOTION);
  const restores: Array<() => void> = [];
  const elements: HTMLElement[] = [];
  const desktop = window.innerWidth >= 821;
  // More cards fit above the fold on a PC, but motion is still bounded.
  const limit = desktop ? 8 : 6;
  const candidates = root.querySelectorAll<HTMLElement>(SURFACES);
  // DOM order is the reading order. Don't touch more than a bounded number of
  // candidates even in very large member directories.
  for (let i = 0; i < Math.min(candidates.length, desktop ? 32 : 24) && elements.length < limit; i++) {
    const el = candidates[i];
    if (elements.some(parent => parent.contains(el)) || el.contains(document.activeElement) || el.closest("[hidden], [inert], dialog, [role=dialog], form") || typeof el.animate !== "function") continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 40 || rect.height < 12 || rect.bottom < 0 || rect.top > window.innerHeight) continue;
    // Never overwrite a surface's own transform or opacity state.
    const style = window.getComputedStyle(el);
    if (style.transform !== "none" || style.opacity !== "1" || ["fixed", "sticky"].includes(style.position)) continue;
    elements.push(el);
  }
  if (!elements.length) {
    const heading = root.querySelector<HTMLElement>("h1,h2");
    if (heading && heading.getClientRects().length && !heading.contains(document.activeElement) && typeof heading.animate === "function" && window.getComputedStyle(heading).transform === "none") elements.push(heading);
  }
  for (const [index, el] of elements.entries()) {
    const previous = { transform: el.style.getPropertyValue("transform"), opacity: el.style.getPropertyValue("opacity") };
    const restore = () => {
      for (const key of ["transform", "opacity"] as const) {
        if (previous[key]) el.style.setProperty(key, previous[key]); else el.style.removeProperty(key);
      }
    };
    try {
      const control = animate(el, { opacity: [desktop ? .52 : .66, 1], transform: [desktop ? "translateY(23px) scale(.92)" : "translateY(18px) scale(.94)", "none"] }, { duration: desktop ? .48 : .43, delay: index * (desktop ? .033 : .035), ease: EASE });
      let stopped = false;
      control.then(() => { if (!stopped) { stopped = true; restore(); } });
      restores.push(() => { if (!stopped) { stopped = true; control.cancel(); restore(); } });
    } catch { restore(); /* The UI stays available without animation. */ }
  }
  function cancel() { for (const stop of restores.splice(0)) stop(); }
  const reduce = () => { if (!motionAllowed()) cancel(); };
  media.addEventListener?.("change", reduce);
  window.addEventListener(MOTION_EVENT, reduce);
  window.addEventListener("vinkulo:network-mode", reduce);
  return () => {
    media.removeEventListener?.("change", reduce);
    window.removeEventListener(MOTION_EVENT, reduce);
    window.removeEventListener("vinkulo:network-mode", reduce);
    cancel();
  };
}

export function useInternalEntrance(root: RefObject<HTMLElement | null>, key: string) {
  useLayoutEffect(() => {
    let stop = () => {};
    let readyFrame = 0;
    let deadline = 0;
    let observer: MutationObserver | undefined;
    const disposeObserver = () => {
      observer?.disconnect();
      observer = undefined;
      window.clearTimeout(deadline);
    };
    const start = () => {
      stop();
      disposeObserver();
      const surface = root.current;
      if (!surface || !motionAllowed()) return;
      stop = animateInternalEntrance(surface);
      // Lazy modules and data fetches can outlive the initial tab reveal.
      // Only observe a currently loading surface, once, with a fixed deadline.
      if (!surface.querySelector("[data-motion-skeleton]") || typeof MutationObserver === "undefined") return;
      observer = new MutationObserver(() => {
        if (surface.querySelector("[data-motion-skeleton]")) return;
        disposeObserver();
        readyFrame = requestAnimationFrame(() => {
          stop();
          stop = animateInternalEntrance(surface);
        });
      });
      observer.observe(surface, { childList: true, subtree: true });
      deadline = window.setTimeout(disposeObserver, 8000);
    };
    const frame = requestAnimationFrame(start);
    // Enabling effects from the notice immediately previews them on the current
    // workspace without remounting the module or reloading any data.
    const preferenceChanged = () => {
      cancelAnimationFrame(readyFrame);
      readyFrame = requestAnimationFrame(start);
    };
    window.addEventListener(MOTION_EVENT, preferenceChanged);
    return () => {
      window.removeEventListener(MOTION_EVENT, preferenceChanged);
      cancelAnimationFrame(frame); cancelAnimationFrame(readyFrame); disposeObserver(); stop();
    };
  }, [root, key]);
}
