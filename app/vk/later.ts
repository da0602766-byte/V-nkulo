import { sayError } from "./say";

/**
 * Exclusão com volta: some da tela na hora e só vai ao servidor quando o tempo
 * de desfazer termina. Sair da página antes disso conclui o que foi pedido.
 */
export function deleteLater(address: string, body: unknown, { wait = 5200, done, failed }: { wait?: number; done?: () => void; failed?: () => void } = {}) {
  let open = true;
  const send = (keepalive: boolean) => fetch(address, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store", keepalive });
  const close = () => { open = false; window.clearTimeout(timer); window.removeEventListener("pagehide", leave); };
  const leave = () => { if (!open) return; close(); void send(true).catch(() => undefined); };
  const timer = window.setTimeout(async () => {
    if (!open) return;
    close();
    try {
      const response = await send(false);
      if (!response.ok) throw new Error((await response.json().catch(() => null) as { error?: string } | null)?.error || "Não foi possível excluir.");
      done?.();
    } catch (error) { sayError(error); failed?.(); }
  }, wait);
  window.addEventListener("pagehide", leave);
  return () => { if (open) close(); };
}
