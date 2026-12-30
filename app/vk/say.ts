import type { AppIconName } from "../components/AppIcon";
import type { Face } from "./face";
import type { SoundName } from "./sound";

/** t: título · s: detalhe · i: ícone · p: pessoa · l: rótulo da ação · f: ação */
export type Say = {
  t: string; s?: string; i?: AppIconName; p?: Face; l?: string; f?: () => void;
  snd?: SoundName | null; up?: boolean; d?: number;
};
export type SayEntry = Say & { id: number; low: boolean; count: number };

let entries: SayEntry[] = [];
let next = 1;
const empty: SayEntry[] = [];
const listeners = new Set<() => void>();
const publish = (value: SayEntry[]) => { entries = value; listeners.forEach((listener) => listener()); };

/** Confirmação curta embaixo, ou notificação em cima quando pede uma ação. */
export function say(message: Say) {
  const low = !message.up && !message.p && (!message.l || message.l === "Desfazer");
  const waiting = low ? 0 : entries.filter((entry) => !entry.low).reduce((total, entry) => total + entry.count, 0);
  const entry: SayEntry = { ...message, id: next++, low, count: waiting + 1 };
  publish([...entries.filter((item) => item.low !== low), entry]);
  return entry.id;
}
/** Falha: mesma faixa de baixo, com o som e o ícone de atenção. */
export const sayError = (error: unknown, fallback = "Não foi possível concluir. Tente novamente.") =>
  say({ i: "alert", snd: "erro", t: (error instanceof Error ? error.message : typeof error === "string" ? error : "") || fallback, d: 5200 });

export const hush = (id: number) => publish(entries.filter((entry) => entry.id !== id));
export const saySubscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const saySnapshot = () => entries;
export const sayServerSnapshot = () => empty;
