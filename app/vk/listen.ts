"use client";
import { useEffect, useSyncExternalStore } from "react";
import { say, sayError } from "./say";

/**
 * Um tocador só para a tela inteira: ao tocar uma música, a anterior para. O
 * trecho vem direto da Apple; a música inteira, do vídeo do YouTube.
 */
export type Source = { /** Vídeo do YouTube. */ video?: string; /** Trecho de 30 segundos. */ trecho?: string; /** Página da música na Apple, para dar o crédito. */ apple?: string; titulo: string };
export type Playing = { id: string; state: "abre" | "toca" | "pausa" | "fim"; at: number; total: number; source: Source | null };
const NONE: Playing = { id: "", state: "pausa", at: 0, total: 0, source: null };
const REST = 2600;
let now = NONE, audio: HTMLAudioElement | null = null, frame: HTMLIFrameElement | null = null, rest = 0, turn = 0, other: (() => Promise<Source | null>) | null = null;
const heard = new Set<() => void>();
const put = (next: Playing) => { now = next; heard.forEach((run) => run()); };
const change = (part: Partial<Playing>) => { if (now.id) put({ ...now, ...part }); };

export function stopListening(id?: string) {
  if (id && now.id !== id) return;
  turn++; window.clearTimeout(rest); other = null;
  if (audio && !audio.paused) audio.pause();
  if (now.id) put(NONE);
}
/** Acabou: a animação do fim aparece por um instante e a linha volta ao normal. */
function finish() {
  const mine = now.id;
  change({ state: "fim", at: now.total });
  window.clearTimeout(rest);
  rest = window.setTimeout(() => stopListening(mine), REST);
}
function player() {
  if (audio) return audio;
  const made = audio = new Audio();
  made.preload = "none";
  const mine = () => Boolean(now.source?.trecho) && !now.source?.video;
  made.addEventListener("timeupdate", () => { if (mine() && now.state !== "fim") change({ at: made.currentTime, total: Number.isFinite(made.duration) ? made.duration : 30 }); });
  made.addEventListener("playing", () => { if (mine()) change({ state: "toca" }); });
  made.addEventListener("pause", () => { if (mine() && now.state === "toca" && !made.ended) change({ state: "pausa" }); });
  made.addEventListener("ended", () => { if (mine()) finish(); });
  made.addEventListener("error", () => { if (mine() && made.getAttribute("src")) { stopListening(); say({ i: "music", snd: "cuidado", t: "O trecho não tocou agora", s: "Confira a internet ou abra pelo link" }); } });
  return made;
}
function start(source: Source) {
  change({ source, at: 0, total: source.video ? 0 : 30, state: "abre" });
  if (source.video || !source.trecho) return;
  const at = player();
  at.src = source.trecho;
  // Alguns celulares só tocam com mais um toque: a música fica pronta, em pausa.
  at.play().catch((error: Error) => { if (error.name === "NotAllowedError") change({ state: "pausa" }); });
}
const tell = (func: string) => frame?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args: [] }), "https://www.youtube-nocookie.com");

/** Toca, pausa ou continua. `find` traz a origem só quando a pessoa pede para ouvir. */
export async function listen(id: string, find: () => Source | null | Promise<Source | null>, spare?: () => Promise<Source | null>) {
  if (now.id === id && now.source && now.state !== "fim") {
    if (now.source.video) { tell(now.state === "toca" ? "pauseVideo" : "playVideo"); return; }
    if (now.state === "toca") player().pause(); else await player().play().catch(() => undefined);
    return;
  }
  stopListening();
  const mine = ++turn;
  put({ id, state: "abre", at: 0, total: 0, source: null });
  other = spare || null;
  // Pedir ao tocador dentro do toque libera o som mesmo que a busca demore.
  player().removeAttribute("src"); player().load();
  try {
    const source = await find();
    if (mine !== turn) return;
    if (!source) { stopListening(id); say({ i: "music", snd: "cuidado", t: "Não achamos o som desta música", s: "Abra pelo link ou troque a versão" }); return; }
    start(source);
  } catch (error) { if (mine === turn) { stopListening(id); sayError(error); } }
}

/** Conversa com o vídeo pelo canal oficial do YouTube, sem carregar programa de fora. */
export function bindVideo(node: HTMLIFrameElement) {
  frame = node;
  const mine = turn;
  const hello = () => node.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "https://www.youtube-nocookie.com");
  const hear = (event: MessageEvent) => {
    if (event.origin !== "https://www.youtube-nocookie.com" || event.source !== node.contentWindow || mine !== turn) return;
    let data: { event?: string; info?: unknown };
    try { data = JSON.parse(String(event.data)) as typeof data; } catch { return; }
    if (data.event === "onError") {
      // Há vídeos que o dono não deixa tocar fora do YouTube: fica o trecho.
      const spare = other; other = null;
      if (spare) void spare().then((source) => { if (mine === turn) { if (source) start(source); else stopListening(); } }).catch(() => { if (mine === turn) stopListening(); });
      else { stopListening(); say({ i: "play", snd: "cuidado", t: "Este vídeo só abre no YouTube", s: "Use o link da música" }); }
      return;
    }
    const info = data.info as { currentTime?: unknown; duration?: unknown; playerState?: unknown } | undefined;
    if (!info || typeof info !== "object") return;
    const at = Number(info.currentTime), total = Number(info.duration), state = info.playerState;
    change({ ...(Number.isFinite(at) ? { at } : {}), ...(total > 0 ? { total } : {}), ...(state === 1 ? { state: "toca" as const } : state === 2 ? { state: "pausa" as const } : {}) });
    if (state === 0 && now.state !== "fim") finish();
  };
  node.addEventListener("load", hello); window.addEventListener("message", hear);
  const again = window.setInterval(() => { if (now.state === "abre") hello(); else window.clearInterval(again); }, 700);
  return () => { node.removeEventListener("load", hello); window.removeEventListener("message", hear); window.clearInterval(again); if (frame === node) frame = null; };
}

const subscribe = (run: () => void) => { heard.add(run); return () => { heard.delete(run); }; };
/** O que esta música está fazendo. Ao sair da tela, ela para. */
export function useListening(id: string) {
  const mine = useSyncExternalStore(subscribe, () => now.id === id ? now : NONE, () => NONE);
  useEffect(() => () => stopListening(id), [id]);
  return mine;
}
