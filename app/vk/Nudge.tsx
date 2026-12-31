"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { noteNudge, pickNudge, readNudgeLog, type NudgeOption } from "../lib/nudges";
import { k } from "./k";
import { vkLayer } from "./layer";
import { sheetsOpen } from "./Sheet";
import { useSignalsOn } from "./signals";
import { Ic } from "./ui";

const FIRST = 14_000, CHECK = 4_000, STAY = 8_000;
const today = () => new Date().toLocaleDateString("en-CA");
const seen = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].find((node) => { const box = node.getBoundingClientRect(); return box.width > 0 && box.top >= 0 && box.bottom <= window.innerHeight + 2; });
const typing = () => /^(input|textarea|select)$/i.test(document.activeElement?.tagName || "") || (document.activeElement as HTMLElement | null)?.isContentEditable;

/** Balãozinho que sai de uma aba ou do sininho, fala uma frase e vai embora sozinho. */
export default function Nudge({ storageKey, options, at, go }: { storageKey: string; options: NudgeOption[]; /** Área aberta: ninguém é chamado para onde já está. */ at: string; go: (option: NudgeOption) => void }) {
  const on = useSignalsOn(), latest = useRef(options), here = useRef(at);
  const [shown, setShown] = useState<{ option: NudgeOption; target: HTMLElement } | null>(null);
  useEffect(() => { latest.current = options; here.current = at; });
  const read = () => { let raw = null; try { raw = window.localStorage.getItem(storageKey); } catch { /* Sem memória, sem balão. */ return null; } return readNudgeLog(raw, today()); };
  const write = (value: unknown) => { try { window.localStorage.setItem(storageKey, JSON.stringify(value)); return true; } catch { return false; } };

  useEffect(() => {
    if (!on) return;
    const from = Date.now();
    const timer = window.setInterval(() => {
      if (Date.now() - from < FIRST || document.visibilityState !== "visible" || sheetsOpen() || typing() || document.querySelector("dialog[open],.vk-nud,.vk-toast")) return;
      const log = read();
      if (!log) return;
      const near = latest.current.flatMap((option) => {
        if (option.at === here.current) return [];
        const target = seen(`[data-chama~="${option.at}"]`);
        return target ? [{ option, target }] : [];
      });
      const option = pickNudge(near.map((item) => item.option), log, Date.now());
      const found = option && near.find((item) => item.option === option);
      if (found && write(noteNudge(log, found.option.id, Date.now()))) setShown(found);
    }, CHECK);
    return () => window.clearInterval(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, storageKey]);

  const mute = () => { const log = read(); if (log) write({ ...log, off: true }); };
  if (!shown || !on) return null;
  return <Bubble key={shown.option.id} text={shown.option.text} target={shown.target} onDone={() => setShown(null)} onOpen={() => { setShown(null); go(shown.option); }} onMute={() => { mute(); setShown(null); }} />;
}

function Bubble({ text, target, onDone, onOpen, onMute }: { text: string; target: HTMLElement; onDone: () => void; onOpen: () => void; onMute: () => void }) {
  const root = useRef<HTMLDivElement>(null), done = useRef(onDone), layer = vkLayer();
  useEffect(() => { done.current = onDone; });
  useLayoutEffect(() => {
    const node = root.current; if (!node) return;
    const to = target.getBoundingClientRect(), { offsetWidth: w, offsetHeight: h } = node, wide = window.innerWidth, room = 10;
    const side = to.right + w + 24 < wide && to.left < wide * .35 && to.width < 320 && to.height < 60 && to.top > 60 && window.matchMedia("(min-width:960px)").matches;
    const above = !side && to.top > window.innerHeight / 2;
    const x = side ? to.right + 6 : Math.min(wide - w - room, Math.max(room, to.left + to.width / 2 - w / 2)), y = side ? to.top + to.height / 2 - h / 2 : above ? to.top - h - 12 : to.bottom + 8;
    node.dataset.lado = side ? "direita" : above ? "cima" : "baixo";
    node.style.left = `${x}px`; node.style.top = `${Math.max(room, Math.min(window.innerHeight - h - room, y))}px`;
    node.style.setProperty("--bico", `${Math.min(w - 20, Math.max(20, to.left + to.width / 2 - x))}px`);
    target.classList.add("vk-chama");
    let timer = window.setTimeout(() => done.current(), STAY);
    const hold = () => window.clearTimeout(timer), again = () => { window.clearTimeout(timer); timer = window.setTimeout(() => done.current(), 3000); };
    const away = () => done.current();
    node.addEventListener("pointerenter", hold); node.addEventListener("pointerleave", again); node.addEventListener("focusin", hold); node.addEventListener("focusout", again);
    window.addEventListener("resize", away); window.addEventListener("popstate", away);
    const watch = window.setInterval(() => { if (sheetsOpen() || !target.isConnected || !target.getClientRects().length) done.current(); }, 400);
    return () => { window.clearTimeout(timer); window.clearInterval(watch); target.classList.remove("vk-chama"); window.removeEventListener("resize", away); window.removeEventListener("popstate", away); };
  }, [target]);
  if (!layer) return null;
  return createPortal(<div ref={root} className={k("nud")} role="status"><button type="button" className={k("nudt")} onClick={onOpen}>{text}</button>
    <button type="button" className={k("nudx")} onClick={onMute} aria-label="Fechar e não mostrar mais hoje"><Ic n="x" s={16} /></button></div>, layer);
}
