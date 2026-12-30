"use client";
import { useEffect, useState } from "react";
import { navigateDocument } from "../../lib/document-navigation";
import type { CommunityPageData, DirectoryData } from "../../lib/public-directory";
import { ask, isAbort } from "../api";
import { Failed, Loading } from "../manage/parts";
import { leave, useParam, visit } from "../nav";
import Page from "../page";
import Community from "./Community";
import Directory from "./Directory";

/** Comunidades dentro do painel: mesma lista e mesma página, sem sair do menu. */
export default function Explore({ activeId, canChat, onSwitch }: { activeId: number; canChat: boolean; onSwitch: (communityId: number, path: string) => Promise<void> }) {
  const slug = useParam("igreja"), [data, setData] = useState<DirectoryData | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0);
  // Ao voltar de uma página, a lista confere de novo os pedidos enviados.
  useEffect(() => {
    if (slug) return;
    const controller = new AbortController();
    ask<DirectoryData>("/api/public/comunidades", { signal: controller.signal, fallback: "As comunidades não abriram agora." }).then((next) => { setData(next); setError(""); }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, [slug, turn]);
  if (slug) return <Place key={slug} slug={slug} activeId={activeId} canChat={canChat} onSwitch={onSwitch} />;
  return <Page title="Comunidades">{data ? <Directory data={data} out={false} onOpen={(next) => visit({ igreja: next }, "push")} /> : error ? <Failed error={error} retry={() => setTurn(turn + 1)} /> : <Loading label="Procurando comunidades" rows={5} />}</Page>;
}

function Place({ slug, activeId, canChat, onSwitch }: { slug: string; activeId: number; canChat: boolean; onSwitch: (communityId: number, path: string) => Promise<void> }) {
  const [data, setData] = useState<CommunityPageData | null>(null), [error, setError] = useState(""), [turn, setTurn] = useState(0), back = () => leave({ igreja: null });
  useEffect(() => {
    const controller = new AbortController();
    ask<CommunityPageData>(`/api/public/comunidades/${encodeURIComponent(slug)}`, { signal: controller.signal, fallback: "Esta comunidade não abriu agora." }).then((next) => { setData(next); setError(""); }).catch((cause) => { if (!isAbort(cause)) setError((cause as Error).message); });
    return () => controller.abort();
  }, [slug, turn]);
  if (!data) return <Page title="Comunidade" back={back}>{error ? <Failed error={error} retry={() => setTurn(turn + 1)} /> : <Loading label="Abrindo a comunidade" rows={5} />}</Page>;
  return <Community data={data} out={!data.pessoa} back={back} canChat={canChat} enter={async (path) => {
    if (data.comunidade.id !== activeId) { await onSwitch(data.comunidade.id, path); return; }
    const target = new URL(path, window.location.origin), view = target.searchParams.get("view");
    if (target.pathname !== "/painel" || !view) { navigateDocument(path); return; }
    visit({ igreja: null, ...Object.fromEntries(target.searchParams) }, "push");
  }} />;
}
