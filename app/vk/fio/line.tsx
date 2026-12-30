import { k } from "../k";

/** O fio: linha ondulada das 6h às 23h, com um nó por acontecimento. */
export const threadPoint = (minutes: number) => { const at = Math.max(0, Math.min(1, (minutes - 360) / 1020)); return [14 + at * 572, 34 + Math.sin(at * Math.PI * 3.2) * 11] as const; };
const threadPath = (from: number, to: number) => { let path = ""; for (let at = from; at <= to; at += 10) { const [x, y] = threadPoint(at); path += `${path ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`; } return path; };
export const minutesOf = (date: Date) => date.getHours() * 60 + date.getMinutes();
export type Knot = { id: string; at: number; color?: string; ahead?: boolean };

/** `now` nulo é dia que já passou: o fio inteiro fica aceso. `small` é o do mural. */
export function Line({ knots, now, ready = true, small = false }: { knots: Knot[]; now: number | null; ready?: boolean; small?: boolean }) {
  const until = now === null ? 1380 : Math.max(370, Math.min(1380, now)), [x, y] = threadPoint(until);
  return <div className={k("fiob", small && "w")} aria-hidden="true"><svg viewBox="0 0 600 68">
    <defs><linearGradient id="fg" x1="0" x2="600" y1="0" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#C026F2" /><stop offset=".5" stopColor="#6A1BF2" /><stop offset="1" stopColor="#28A8FF" /></linearGradient></defs>
    <path className={k("f0")} d={threadPath(360, 1380)} />
    {ready && <><path key={now === null ? "passado" : "hoje"} className={k("f1")} pathLength="1" d={threadPath(360, until)} />
      {knots.map((knot, index) => { const [cx, cy] = threadPoint(knot.at); return <circle key={knot.id} className={k("kn", knot.ahead && "fu")} style={{ "--i": Math.min(index, 14), "--kc": knot.color } as React.CSSProperties} cx={cx} cy={cy} r="7" />; })}
      {now !== null && <g className={k("ag")} transform={`translate(${x} ${y})`}><circle r="11" /><circle r="5" /></g>}</>}</svg>
    {!small && <div className={k("fh xs mute")}><span>6h</span><span>12h</span><span>18h</span><span>23h</span></div>}</div>;
}
