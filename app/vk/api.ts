/** Pedido ao servidor com a mensagem de erro que ele devolveu. */
export async function ask<T>(address: string, init: { method?: string; body?: unknown; signal?: AbortSignal; fallback?: string } = {}): Promise<T> {
  const response = await fetch(address, {
    method: init.method || (init.body === undefined ? "GET" : "POST"), cache: "no-store", signal: init.signal,
    ...(init.body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(init.body) }),
  });
  const data = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (!response.ok || !data) throw Object.assign(new Error(data?.error || init.fallback || "Não foi possível concluir. Tente novamente."), { status: response.status, data });
  return data;
}
/** O acesso acabou: o que estava na tela não pode continuar visível. */
export const isDenied = (error: unknown) => [401, 403, 423].includes(Number((error as { status?: number })?.status));
export const isAbort = (error: unknown) => (error as Error)?.name === "AbortError";
