"use client";
import { useEffect, useState, type ReactNode } from "react";
import SafeImage from "../../components/SafeImage";
import { DEFAULT_COMMUNITY_HIGHLIGHT, type CommunityHighlight } from "../../lib/community-highlight";
import { ask } from "../api";
import { k } from "../k";
import { visit } from "../nav";
import { Ic } from "../ui";

type Data = { communityId: number; highlight: CommunityHighlight; canEdit: boolean };
/** O destaque da lateral e a frase do mural saem do mesmo cadastro da comunidade. */
function useHighlight(communityId: number) {
  const [data, setData] = useState<Data | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    ask<Data>("/api/pilot/community-highlight", { signal: controller.signal })
      .then((result) => { if (result.communityId === communityId) setData({ ...result, highlight: { ...DEFAULT_COMMUNITY_HIGHLIGHT, ...result.highlight } }); }).catch(() => undefined);
    return () => controller.abort();
  }, [communityId]);
  return data;
}
const edit = (parte: string) => visit({ view: "comunidade", secao: "destaque", parte, aba: null }, "push");

/** Fios de luz que correm atrás do texto. Cada onda se repete a cada 220 px, então o movimento não tem emenda. */
const wave = (line: number, turns: number, tall: number) => Array.from({ length: 111 }, (_, step) => `${step ? "L" : "M"}${step * 4} ${(line + Math.sin(step / 55 * Math.PI * 2 * turns + line * .09) * tall * (.55 + .45 * Math.cos(step / 55 * Math.PI * 2))).toFixed(1)}`).join("");
const BACK = Array.from({ length: 9 }, (_, index) => wave(58 + index * 7, 1, 30 - index * 2)), FRONT = Array.from({ length: 7 }, (_, index) => wave(92 + index * 8, 2, 9 + index * 2));
const Lights = () => <span className={k("dsa")} aria-hidden="true"><i /><i /><i />
  {[BACK, FRONT].map((lines, layer) => <svg key={layer} viewBox="0 0 440 180" preserveAspectRatio="none"><defs><linearGradient id={`vk-dsg${layer}`} gradientUnits="userSpaceOnUse" x1="0" x2="220" y1="0" y2="0" spreadMethod="repeat"><stop stopColor="#FF45F8" /><stop offset=".35" stopColor="#7A2BFF" /><stop offset=".7" stopColor="#19B7FF" /><stop offset="1" stopColor="#FF45F8" /></linearGradient></defs>{lines.map((line, index) => <path key={index} d={line} stroke={`url(#vk-dsg${layer})`} opacity={.4 + index % 3 * .28} />)}{lines.filter((_, index) => index % 3 === 0).map((line, index) => <path key={`p${index}`} className={k("dsp")} d={line} pathLength={440} strokeDasharray=".1 109.9" strokeDashoffset={index * 37} />)}</svg>)}<b /></span>;

/** O cartão da lateral, igual na Central e na prévia de quem edita. */
export const HighlightCard = ({ value, children }: { value: CommunityHighlight; children?: ReactNode }) => <><Lights />
  {value.imageUrl && <SafeImage src={value.imageUrl} alt={value.imageAlt} loading="lazy" />}
  <div>{value.eyebrow && <small>{value.eyebrow}</small>}{value.title && <p className={k("d")}>{value.title}</p>}{value.content && <p>{value.content}</p>}
    {value.verse && <blockquote>{value.verse}</blockquote>}{value.reference && <cite>{value.reference}</cite>}{children}</div></>;

export function SideHighlight({ communityId }: { communityId: number }) {
  const data = useHighlight(communityId), value = data?.highlight;
  if (!data || !value?.enabled) return null;
  return <section className={k("dst", value.imageUrl && "foto")} aria-label="Destaque da comunidade">
    <HighlightCard value={value}>{data.canEdit && <button type="button" onClick={() => edit("menu")}>Editar destaque</button>}</HighlightCard>
  </section>;
}

export function Phrase({ communityId, communityName, slug }: { communityId: number; communityName: string; slug: string }) {
  const data = useHighlight(communityId);
  if (!data) return null;
  return <div className={k("frs")}><a href={`/comunidades/${slug}`} aria-label={`Página pública de ${communityName}`}><span>{data.highlight.signatureText}</span>{data.highlight.signatureIcon !== "none" && <Ic n={data.highlight.signatureIcon === "heart" ? "hands" : "star"} s={18} />}</a>
    {data.canEdit && <button type="button" className={k("link")} onClick={() => edit("mural")}>Editar</button>}</div>;
}
