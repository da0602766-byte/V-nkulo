"use client";
import { usePathname } from "next/navigation";
import { lazy, Suspense, useEffect, useState } from "react";
import type { HelpRequest } from "../vk/Help";

const Help = lazy(() => import("../vk/Help"));
type OpenFeedbackDetail = { type?: NonNullable<HelpRequest["type"]>; entityType?: string; entityId?: number };

/**
 * Ajuda de todas as telas. As que já têm o próprio atalho (entrada, painel e
 * páginas abertas) pedem por evento; nas outras fica o botão no canto.
 */
export default function GlobalFeedbackLauncher() {
  const pathname = usePathname();
  const helpLivesInPage = /^\/($|planos|login|painel|comunidades|log1|contratacao|convite|cadastro-membro|vincular-cpf|primeiro-acesso|redefinir-senha|pedir|acesso|escala|confirmar-email|sem-comunidade|acesso-negado|proprietario)(\/|$)/.test(pathname);
  const [request, setRequest] = useState<HelpRequest | null>(null);
  useEffect(() => {
    const help = () => setRequest({ type: null, entityType: "", entityId: null });
    const feedback = (event: Event) => {
      const detail = (event as CustomEvent<OpenFeedbackDetail>).detail || {};
      setRequest({ type: detail.type || "PROBLEMA", entityType: String(detail.entityType || ""), entityId: Number(detail.entityId || 0) || null });
    };
    window.addEventListener("vinkulo:open-help", help);
    window.addEventListener("vinkulo:open-feedback", feedback);
    return () => { window.removeEventListener("vinkulo:open-help", help); window.removeEventListener("vinkulo:open-feedback", feedback); };
  }, []);
  return <>
    {!helpLivesInPage && <aside className="global-feedback-launcher" aria-label="Ajuda e feedback"><button className="global-feedback-trigger" type="button" aria-haspopup="dialog" onClick={() => setRequest({ type: null, entityType: "", entityId: null })} aria-label="Abrir opções para reportar problema, sugestão ou melhoria"><span aria-hidden="true">?</span><strong>Ajuda</strong></button></aside>}
    {request && <Suspense fallback={null}><Help request={request} onClose={() => setRequest(null)} /></Suspense>}
  </>;
}
