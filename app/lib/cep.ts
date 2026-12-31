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

export type Point = [number, number];
const spots = new Map<string, { point: Point | null; until: number }>();
/** Só aceita posição dentro do Brasil: resposta estranha não vira distância errada. */
const inBrazil = (lat: unknown, lng: unknown): Point | null => {
  const a = Number.parseFloat(String(lat)), b = Number.parseFloat(String(lng));
  return a > -34 && a < 6 && b > -74 && b < -28 ? [a, b] : null;
};
const SOURCES: [(cep: string) => string, (data: Record<string, unknown>) => Point | null][] = [
  // A rua; se não houver, o centro da cidade.
  [(cep) => `https://cep.awesomeapi.com.br/json/${cep}`, (data) => inBrazil(data.lat, data.lng)],
  [(cep) => `https://brasilapi.com.br/api/cep/v2/${cep}`, (data) => { const at = (data.location as { coordinates?: { latitude?: unknown; longitude?: unknown } } | undefined)?.coordinates; return inBrazil(at?.latitude, at?.longitude); }],
];
/** Posição aproximada de um CEP. Só o CEP sai daqui, sem dizer quem perguntou. */
export async function locateCep(value: unknown): Promise<Point | null> {
  const cep = onlyDigits(value, 9);
  if (cep.length !== 8) return null;
  const before = spots.get(cep);
  if (before && before.until > Date.now()) return before.point;
  let point: Point | null = null;
  for (const [address, read] of SOURCES) {
    try {
      const response = await fetch(address(cep), { headers: { Accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(4000) });
      if (response.ok) point = read(await response.json() as Record<string, unknown>);
    } catch { /* tenta a próxima */ }
    if (point) break;
  }
  if (spots.size > 500) spots.clear();
  spots.set(cep, { point, until: Date.now() + (point ? 86400000 : 60000) });
  return point;
}
