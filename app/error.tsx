"use client";

import StableLink from "./components/StableLink";
import { isModuleLoadError } from "./lib/module-load-error";
import { k } from "./vk/k";
import { Stopped } from "./vk/open/Access";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const stale = isModuleLoadError(error);
  return <div role="alert"><Stopped t={stale ? "O Vínkulo foi atualizado" : "Esta tela não abriu"}
    s={stale ? "Atualize a página para continuar na versão nova. O que ainda não foi salvo pode se perder." : "O que você já salvou continua guardado. Tente de novo ou volte para o início."}>
    <button type="button" className={k("btn w")} onClick={stale ? () => window.location.reload() : reset}>{stale ? "Atualizar página" : "Tentar novamente"}</button>
    <StableLink className={k("btn s w")} href="/painel?view=inicio" style={{ marginTop: 10 }}><span className={k("lbl")}>Voltar ao início</span></StableLink></Stopped></div>;
}
