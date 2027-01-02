import type { CSSProperties } from "react";
import type { TopTone } from "../../lib/community-highlight";

/** Fundo e três luzes de cada assunto do cartão. O texto é sempre branco. */
export type Tone = readonly [string, string, string, string];
export const MOODS = {
  fio: ["#4A12B8", "#C026F2", "#1F6BFF", "#28A8FF"], cuidado: ["#0A3A7C", "#1F6BFF", "#6A1BF2", "#1292C9"], palavra: ["#4B1A3A", "#A6421F", "#7A2463", "#B8651B"],
  dica: ["#5A1267", "#A31FA8", "#5B21C9", "#C03B7C"], plano: ["#6B3300", "#A3520C", "#8A2F1F", "#B36A12"], atraso: ["#6A1023", "#A81F3A", "#8A2F1F", "#C2263F"], evento: ["#07463F", "#0B7A53", "#0B6F9E", "#1C8F77"],
  dia: ["#123A8C", "#2457D6", "#5B21C9", "#1485C4"], foto: ["#17131F", "#3A2A5C", "#2B3A66", "#4A2A55"], culto: ["#7A1230", "#B3223F", "#6A1BF2", "#A8401F"], equipes: ["#3A2178", "#6A3BD6", "#0B6F9E", "#8A2F8F"], recusa: ["#4A2A2F", "#7C3A3F", "#5A3A66", "#8A4A3A"],
} as const satisfies Record<string, Tone>;
export const TONES: Record<TopTone, string> = { COMUNIDADE: "Da comunidade", VIOLETA: "Violeta", AZUL: "Azul", VERDE: "Verde", DOURADO: "Dourado", VINHO: "Vinho" };
const NOTICE: Record<Exclude<TopTone, "COMUNIDADE">, Tone> = { VIOLETA: MOODS.fio, AZUL: MOODS.cuidado, VERDE: MOODS.evento, DOURADO: ["#5E3A00", "#9A6200", "#7C4A08", "#B07A12"], VINHO: MOODS.atraso };
export const noticeTone = (tone: TopTone, [deep, mid]: readonly [string, string, string]): Tone => tone === "COMUNIDADE" ? [deep, mid, deep, mid] : NOTICE[tone] || NOTICE.VIOLETA;
export const paint = ([base, a, b, c]: Tone) => ({ "--t0": base, "--t1": a, "--t2": b, "--t3": c }) as CSSProperties;
export const toneStyle = (tone: TopTone, colors: readonly [string, string, string]) => paint(noticeTone(tone, colors));
