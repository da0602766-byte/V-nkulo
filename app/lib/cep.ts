import { onlyDigits } from "./brazilian-validation";

export type Address = { cep: string; logradouro: string; bairro: string; cidade: string; estado: string };
export type CepResult = { state: "ok"; address: Address } | { state: "missing" | "invalid" | "offline" };
const kept = new Map<string, { result: CepResult; until: number }>();
const text = (value: unknown) => typeof value === "string" ? value.trim().slice(0, 120) : "";

/** Consulta gratuita do ViaCEP. Fora do ar é diferente de CEP que não existe. */
export async function lookupCep(value: unknown): Promise<CepResult> {
  const cep = onlyDigits(value, 9);
  if (cep.length !== 8 || cep === "00000000") return { state: "invalid" };
  const before = kept.get(cep);
  if (before && before.until > Date.now()) return before.result;
  try {
    const response = await fetch(`https://viacep.com.br/ws/${cep}/json/`, { headers: { Accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(5000) });
    if (!response.ok) return { state: "offline" };
    const data = await response.json() as Record<string, unknown>, cidade = text(data.localidade);
    const result: CepResult = data.erro ? { state: "missing" } : cidade ? { state: "ok", address: { cep, logradouro: text(data.logradouro), bairro: text(data.bairro), cidade, estado: text(data.uf).slice(0, 2) } } : { state: "offline" };
    if (result.state !== "offline") { if (kept.size > 500) kept.clear(); kept.set(cep, { result, until: Date.now() + 86400000 }); }
    return result;
  } catch { return { state: "offline" }; }
}
