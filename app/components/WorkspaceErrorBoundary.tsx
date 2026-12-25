"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";
import { isModuleLoadError } from "../lib/module-load-error";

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
    return (
      <section className="workspace-inline-error" role="alert">
        <span aria-hidden="true">↻</span>
        <div>
          <p className="pilot-kicker">MÓDULO PRESERVADO</p>
          <h1>Esta área não conseguiu carregar.</h1>
          {this.state.reloadRequired ? (
            <p>Não foi possível carregar os arquivos desta área. A página pode estar em uma versão anterior. Salve o que estiver editando em outras áreas antes de atualizar.</p>
          ) : (
            <p>O menu e a comunidade ativa continuam disponíveis. Tente novamente sem perder o restante da navegação.</p>
          )}
        </div>
        <button type="button" onClick={() => this.state.reloadRequired ? window.location.reload() : this.setState({ failed: false, reloadRequired: false })}>
          {this.state.reloadRequired ? "Atualizar página" : "Tentar novamente"}
        </button>
      </section>
    );
  }
}
