"use client";
import { useEffect, useState, type ReactNode } from "react";
import SafeImage from "../../components/SafeImage";
import { DEFAULT_COMMUNITY_HIGHLIGHT, topIsLive, type CommunityHighlight } from "../../lib/community-highlight";
import type { CommunityTheme } from "../../lib/community-theme";
import { ask } from "../api";
import { k } from "../k";
import { visit } from "../nav";
import { Ic } from "../ui";
import { Art, communityColors } from "./art";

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

/** O cartão da lateral, igual na Central e na prévia de quem edita. */
export const HighlightCard = ({ value, children }: { value: CommunityHighlight; children?: ReactNode }) => <>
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

/** A mensagem que a liderança deixou no ar, no topo do mural, até o prazo dela. */
export function TopMessage({ communityId, theme, now }: { communityId: number; theme: CommunityTheme; now: number }) {
  const data = useHighlight(communityId), value = data?.highlight, colors = communityColors(theme.paletteId);
  if (!data || !value || !now || !topIsLive(value, now)) return null;
  return <section className={k("dsq topo")} style={{ background: colors[0] }} aria-label="Mensagem da comunidade"><Art c={colors} k={1} /><b className={k("d")}>{value.topText}</b>
    {data.canEdit && <button type="button" aria-label="Editar a mensagem" onClick={() => edit("")}><Ic n="edit" s={18} /></button>}</section>;
}

export function Phrase({ communityId, communityName, slug }: { communityId: number; communityName: string; slug: string }) {
  const data = useHighlight(communityId);
  if (!data) return null;
  return <div className={k("frs")}><a href={`/comunidades/${slug}`} aria-label={`Página pública de ${communityName}`}><span>{data.highlight.signatureText}</span>{data.highlight.signatureIcon !== "none" && <Ic n={data.highlight.signatureIcon === "heart" ? "hands" : "star"} s={18} />}</a>
    {data.canEdit && <button type="button" className={k("link")} onClick={() => edit("mural")}>Editar</button>}</div>;
}
