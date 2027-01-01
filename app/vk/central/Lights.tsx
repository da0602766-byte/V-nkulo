import { k } from "../k";

/** Fios de luz que correm atrás do texto. Cada onda se repete a cada 220 px, então o movimento não tem emenda. */
const wave = (line: number, turns: number, tall: number) => Array.from({ length: 111 }, (_, step) => `${step ? "L" : "M"}${step * 4} ${(line + Math.sin(step / 55 * Math.PI * 2 * turns + line * .09) * tall * (.55 + .45 * Math.cos(step / 55 * Math.PI * 2))).toFixed(1)}`).join("");
const BACK = Array.from({ length: 9 }, (_, index) => wave(58 + index * 7, 1, 30 - index * 2)), FRONT = Array.from({ length: 7 }, (_, index) => wave(92 + index * 8, 2, 9 + index * 2));
const Lights = () => <span className={k("dsa")} aria-hidden="true"><i /><i /><i />
  {[BACK, FRONT].map((lines, layer) => <svg key={layer} viewBox="0 0 440 180" preserveAspectRatio="none"><defs><linearGradient id={`vk-dsg${layer}`} gradientUnits="userSpaceOnUse" x1="0" x2="220" y1="0" y2="0" spreadMethod="repeat"><stop stopColor="#FF45F8" /><stop offset=".35" stopColor="#7A2BFF" /><stop offset=".7" stopColor="#19B7FF" /><stop offset="1" stopColor="#FF45F8" /></linearGradient></defs>{lines.map((line, index) => <path key={index} d={line} stroke={`url(#vk-dsg${layer})`} opacity={.4 + index % 3 * .28} />)}{lines.filter((_, index) => index % 3 === 0).map((line, index) => <path key={`p${index}`} className={k("dsp")} d={line} pathLength={440} strokeDasharray=".1 109.9" strokeDashoffset={index * 37} />)}</svg>)}<b /></span>;
export default Lights;
