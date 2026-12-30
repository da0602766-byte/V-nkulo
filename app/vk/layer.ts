"use client";
import { listenForSound, snd } from "./sound";
import { motionAllowed } from "../lib/internal-motion";

/**
 * Camada das folhas e dos avisos, fora da página: assim nada que esteja sendo
 * animado embaixo prende uma folha aberta. Também liga o toque dos botões.
 */
let layer: HTMLElement | null = null;
export function vkLayer() {
  if (typeof document === "undefined") return null;
  if (!layer?.isConnected) {
    layer = document.createElement("div");
    layer.className = "vk vk-layer";
    document.body.append(layer);
    installTouch();
  }
  return layer;
}

let installed = false;
function installTouch() {
  if (installed) return;
  installed = true;
  listenForSound();
  // Onda que nasce onde o dedo tocou.
  document.addEventListener("pointerdown", (event) => {
    const button = (event.target as Element | null)?.closest?.(".vk-btn");
    if (!button || !motionAllowed()) return;
    const box = button.getBoundingClientRect(), wave = document.createElement("i");
    wave.className = "vk-rip";
    wave.style.cssText = `left:${event.clientX - box.left}px;top:${event.clientY - box.top}px;width:${box.width * 2.2}px;height:${box.width * 2.2}px`;
    button.append(wave);
    window.setTimeout(() => wave.remove(), 620);
  }, { passive: true });
  document.addEventListener("click", (event) => {
    if ((event.target as Element | null)?.closest?.(".vk-btn,.vk-t,.vk-plus,.vk-n,.vk-chip,.vk-opt")) snd("toque");
  });
}
