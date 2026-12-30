"use client";
import { useEffect, useState } from "react";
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
const edit = (anchor: string) => { visit({ view: "configuracoes", aba: null }, "push"); window.setTimeout(() => { window.location.hash = anchor; }, 260); };

export function SideHighlight({ communityId }: { communityId: number }) {
  const data = useHighlight(communityId), value = data?.highlight;
  if (!data || !value?.enabled) return null;
  return <section className={k("dst", value.imageUrl && "foto")} aria-label="Destaque da comunidade">
    {value.imageUrl && <SafeImage src={value.imageUrl} alt={value.imageAlt} loading="lazy" />}
    <div>{value.eyebrow && <small>{value.eyebrow}</small>}{value.title && <p className={k("d")}>{value.title}</p>}{value.content && <p>{value.content}</p>}
      {value.verse && <blockquote>{value.verse}</blockquote>}{value.reference && <cite>{value.reference}</cite>}
      {data.canEdit && <button type="button" onClick={() => edit("destaque-lateral")}>Editar destaque</button>}</div>
  </section>;
}

export function Phrase({ communityId, communityName, slug }: { communityId: number; communityName: string; slug: string }) {
  const data = useHighlight(communityId);
  if (!data) return null;
  return <div className={k("frs")}><a href={`/comunidades/${slug}`} aria-label={`Página pública de ${communityName}`}><span>{data.highlight.signatureText}</span>{data.highlight.signatureIcon !== "none" && <Ic n={data.highlight.signatureIcon === "heart" ? "hands" : "star"} s={18} />}</a>
    {data.canEdit && <button type="button" className={k("link")} onClick={() => edit("mensagem-mural")}>Editar</button>}</div>;
}
