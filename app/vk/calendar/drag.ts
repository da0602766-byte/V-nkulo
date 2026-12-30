import { vkLayer } from "../layer";
import { buzz } from "../nav";
import { dateOf, DAYS, hx, KINDS, type Entry } from "./model";

let quietUntil = 0;
/** O toque que terminou um arraste não pode abrir o que estava embaixo. */
export const wasDragging = () => performance.now() < quietUntil;
export const markDrag = () => { quietUntil = performance.now() + 90; };

/** Arrasta um compromisso ou tarefa até outro dia ou horário da semana ou do mês. */
export function dragEntry(event: React.PointerEvent<HTMLElement>, item: Entry, loose: boolean, onDrop: (day: string, minute: number) => void) {
  if (event.button || (loose && event.pointerType !== "mouse")) return;
  const node = event.currentTarget, fromX = event.clientX, fromY = event.clientY, box = node.getBoundingClientRect(), length = item.d ? item.e - item.s : 60;
  let ghost: HTMLElement | null = null, target: HTMLElement | null = null, minute = 0;
  const move = (next: PointerEvent) => {
    if (!ghost) {
      if (Math.hypot(next.clientX - fromX, next.clientY - fromY) < 7) return;
      ghost = document.createElement("div"); ghost.className = "vk-voo"; ghost.style.setProperty("--c", KINDS[item.c].ink);
      ghost.append(document.createElement("b"), document.createElement("span")); ghost.firstElementChild!.textContent = item.t;
      vkLayer()?.append(ghost); node.classList.add("vk-ido"); buzz(12);
    }
    const over = document.elementsFromPoint(next.clientX, next.clientY).find((part) => part.matches(".vk-smt,.vk-mes>button")) as HTMLElement | undefined;
    target?.classList.remove("vk-alvo"); target = over || null; target?.classList.add("vk-alvo");
    if (target?.matches(".vk-smt")) {
      const line = target.getBoundingClientRect();
      minute = Math.round((360 + (next.clientX - (loose ? 0 : fromX - box.left) - line.left) / line.width * 1080) / 30) * 30;
      minute = Math.max(360, Math.min(1440 - length, minute));
    } else minute = item.d ? item.s : 540;
    const day = target?.dataset.d || "";
    ghost.lastElementChild!.textContent = day ? `${DAYS[dateOf(day).getDay()]} ${Number(day.slice(8))}, ${hx(minute)}` : "Solte sobre um dia";
    ghost.style.left = `${Math.max(8, Math.min(window.innerWidth - 190, next.clientX - 80))}px`; ghost.style.top = `${next.clientY - 66}px`;
  };
  const end = (up: PointerEvent) => {
    window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", end); window.removeEventListener("pointercancel", end);
    if (!ghost) return;
    markDrag(); ghost.remove(); node.classList.remove("vk-ido"); target?.classList.remove("vk-alvo");
    const day = target?.dataset.d;
    if (day && up.type === "pointerup") onDrop(day, minute);
  };
  window.addEventListener("pointermove", move); window.addEventListener("pointerup", end); window.addEventListener("pointercancel", end);
}

/** Passar o dedo para o lado troca o período; linhas, blocos e o anel têm o próprio gesto. */
export function flick(event: React.PointerEvent<HTMLElement>, skip: string, go: (direction: 1 | -1) => void) {
  if ((event.target as Element).closest(skip) || event.pointerType === "mouse" && event.button) return;
  const fromX = event.clientX, fromY = event.clientY;
  const end = (up: PointerEvent) => {
    window.removeEventListener("pointerup", end); window.removeEventListener("pointercancel", end);
    const moved = up.clientX - fromX;
    if (up.type === "pointerup" && Math.abs(moved) > 56 && Math.abs(up.clientY - fromY) < 50) { markDrag(); go(moved < 0 ? 1 : -1); }
  };
  window.addEventListener("pointerup", end); window.addEventListener("pointercancel", end);
}
