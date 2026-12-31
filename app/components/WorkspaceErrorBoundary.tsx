"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";
import { isModuleLoadError } from "../lib/module-load-error";
import { k } from "../vk/k";
import { Empty } from "../vk/ui";

export default class WorkspaceErrorBoundary extends Component<
  { children: ReactNode; resetKey: string },
  { failed: boolean; reloadRequired: boolean }
> {
  state = { failed: false, reloadRequired: false };

  static getDerivedStateFromError(error: unknown) {
    return { failed: true, reloadRequired: isModuleLoadError(error) };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Falha isolada no módulo ativo", error, info.componentStack);
  }

  componentDidUpdate(previous: Readonly<{ children: ReactNode; resetKey: string }>) {
    if (previous.resetKey !== this.props.resetKey && this.state.failed) {
      this.setState({ failed: false, reloadRequired: false });
    }
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const stale = this.state.reloadRequired;
    return <section role="alert"><Empty i={stale ? "swap" : "alert"} t={stale ? "O Vínkulo foi atualizado" : "Esta área não abriu"}
      s={stale ? "Atualize a página para abrir esta área. Se deixou algo pela metade em outra, salve antes." : "O resto continua funcionando. Tente de novo."}>
      <button type="button" className={k("btn")} onClick={() => stale ? window.location.reload() : this.setState({ failed: false, reloadRequired: false })}>{stale ? "Atualizar página" : "Tentar novamente"}</button>
    </Empty></section>;
  }
}
