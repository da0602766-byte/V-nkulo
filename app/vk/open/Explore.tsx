"use client";
import { useEffect, useState } from "react";
import { navigateDocument } from "../../lib/document-navigation";
import type { CommunityPageData, DirectoryData } from "../../lib/public-directory";
import { ask, isAbort } from "../api";
import { Failed, Loading } from "../manage/parts";
import { k } from "../k";
import { leave, useParam, visit } from "../nav";
import Page from "../page";
import { Ic } from "../ui";
import Community from "./Community";
import Directory from "./Directory";

/** Comunidades dentro do painel: mesma lista e mesma página, sem sair do menu. */
export default function Explore({ activeId, home, onHome, canChat, onSwitch }: { activeId: number; home: string; onHome: () => void; canChat: boolean; onSwitch: (communityId: number, path: string) => Promise<void> }) {
  const slug = useParam("igreja"), [data, setData] = useState<DirectoryData | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0);
  // Ao voltar de uma página, a lista confere de novo os pedidos enviados.
  useEffect(() => {
    if (slug) return;
    const controller = new AbortController();
    ask<DirectoryData>("/api/public/comunidades", { signal: controller.signal, fallback: "As comunidades não abriram agora." }).then((next) => { setData(next); setError(""); }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, [slug, turn]);
  if (slug) return <Place key={slug} slug={slug} home={home} onHome={onHome} activeId={activeId} canChat={canChat} onSwitch={onSwitch} />;
  return <Page title="Comunidades" back={onHome}><Way>{[[`Voltar para ${home}`, onHome]]}</Way>{data ? <Directory data={data} out={false} onOpen={(next) => visit({ igreja: next }, "push")} /> : error ? <Failed error={error} retry={() => setTurn(turn + 1)} /> : <Loading label="Procurando comunidades" rows={5} />}</Page>;
}

/** No computador não há barra do polegar: o caminho de volta fica no alto da página. */
function Way({ children }: { children: [string, () => void][] }) {
  return <nav className={k("deskact way")} aria-label="Voltar">{children.map(([label, go], index) => <button key={label} type="button" className={k("btn s sml")} onClick={go}><span className={k("lbl")}><Ic n={index ? "home" : "back"} s={18} />{label}</span></button>)}</nav>;
}

function Place({ slug, activeId, home, onHome, canChat, onSwitch }: { slug: string; activeId: number; home: string; onHome: () => void; canChat: boolean; onSwitch: (communityId: number, path: string) => Promise<void> }) {
  const [data, setData] = useState<CommunityPageData | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0), back = () => leave({ igreja: null });
  useEffect(() => {
    const controller = new AbortController();
    ask<CommunityPageData>(`/api/public/comunidades/${encodeURIComponent(slug)}`, { signal: controller.signal, fallback: "Esta comunidade não abriu agora." }).then((next) => { setData(next); setError(""); }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, [slug, turn]);
  const way = <Way>{[["Comunidades", back], [`Voltar para ${home}`, onHome]]}</Way>;
  if (!data) return <Page title="Comunidade" back={back}>{way}{error ? <Failed error={error} retry={() => setTurn(turn + 1)} /> : <Loading label="Abrindo a comunidade" rows={5} />}</Page>;
  return <Community data={data} out={!data.pessoa} back={back} head={way} canChat={canChat} enter={async (path) => {
    if (data.comunidade.id !== activeId) { await onSwitch(data.comunidade.id, path); return; }
    const target = new URL(path, window.location.origin), view = target.searchParams.get("view");
    if (target.pathname !== "/painel" || !view) { navigateDocument(path); return; }
    visit({ igreja: null, ...Object.fromEntries(target.searchParams) }, "push");
  }} />;
}
