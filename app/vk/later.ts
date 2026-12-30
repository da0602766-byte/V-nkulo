import { sayError } from "./say";

type Options = { wait?: number; done?: () => void; failed?: () => void };
/**
 * Ação com volta: muda na tela na hora e só vai ao servidor quando o tempo de
 * desfazer termina. Sair da página antes disso conclui o que foi pedido.
 */
export function sendLater(address: string, method: "PATCH" | "DELETE", body: unknown, { wait = 5200, done, failed }: Options = {}) {
  let open = true;
  const send = (keepalive: boolean) => fetch(address, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store", keepalive });
  const close = () => { open = false; window.clearTimeout(timer); window.removeEventListener("pagehide", leave); };
  const leave = () => { if (!open) return; close(); void send(true).catch(() => undefined); };
  const finish = async () => {
    if (!open) return;
    close();
    try {
      const response = await send(false);
      if (!response.ok) throw new Error((await response.json().catch(() => null) as { error?: string } | null)?.error || (method === "DELETE" ? "Não foi possível excluir." : "Não foi possível concluir."));
      done?.();
    } catch (error) { sayError(error); failed?.(); }
  };
  const timer = window.setTimeout(() => void finish(), wait);
  window.addEventListener("pagehide", leave);
  /** Chamar cancela; `now` conclui na hora, sem esperar o tempo de desfazer. */
  return Object.assign(() => { if (open) close(); }, { now: finish });
}
export const deleteLater = (address: string, body: unknown, options?: Options) => sendLater(address, "DELETE", body, options);
