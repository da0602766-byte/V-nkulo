"use client";

import Link from "./components/StableLink";
import { isModuleLoadError } from "./lib/module-load-error";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const reloadRequired = isModuleLoadError(error);
  return (
    <main className="app-error-page" role="alert">
      <section className="app-error-card">
        <p className="pilot-kicker">NÃO FOI POSSÍVEL ABRIR ESTA TELA</p>
        <h1>A navegação foi interrompida.</h1>
        <p>
          {reloadRequired ? "Não foi possível carregar os arquivos desta tela. Atualize a página para obter a versão atual. Alterações ainda não salvas podem ser perdidas." : "Seus dados salvos continuam preservados. Tente novamente ou volte para a visão geral."}
        </p>
        <div className="app-error-actions">
          <button type="button" onClick={reloadRequired ? () => window.location.reload() : reset}>
            {reloadRequired ? "Atualizar página" : "Tentar novamente"}
          </button>
          <Link href="/painel?view=inicio">Voltar à visão geral</Link>
        </div>
      </section>
    </main>
  );
}
