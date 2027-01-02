import { getD1 } from "../../db";
import { locateCep, lookupCep, type Point } from "./cep";

/** Onde a comunidade se reúne, a partir do CEP. O CEP nunca sai para o público. */
export type CommunityPlace = { cep: string; bairro: string; cidade: string; estado: string; ponto: Point | null };
export const placeKey = (communityId: number) => `community_place:${communityId}`;

export function readPlace(raw: string | null | undefined): CommunityPlace | null {
  try {
    const value = JSON.parse(raw || "null") as Record<string, unknown> | null;
    if (!value || !/^\d{8}$/.test(String(value.cep || "")) || !value.cidade) return null;
    const point = value.ponto as unknown;
    return { cep: String(value.cep), bairro: String(value.bairro || ""), cidade: String(value.cidade), estado: String(value.estado || ""),
      ponto: Array.isArray(point) && point.length === 2 && point.every((part) => Number.isFinite(part)) ? [Number(point[0]), Number(point[1])] : null };
  } catch { return null; }
}

/** Cerca de 1 km de folga: dá para ordenar por perto sem apontar a casa de ninguém. */
export const publicPoint = (place: CommunityPlace | null): Point | null => place?.ponto ? [Math.round(place.ponto[0] * 100) / 100, Math.round(place.ponto[1] * 100) / 100] : null;
export const cityOf = (place: Pick<CommunityPlace, "cidade" | "estado">) => place.estado ? `${place.cidade}, ${place.estado}` : place.cidade;

const STATES = new Set("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "));
/** "Blumenau, Sc" e "Blumenau - sc" viram "Blumenau, SC", para a mesma cidade não aparecer duas vezes. */
export function tidyCity(value: string) {
  const text = value.replace(/\s+/g, " ").trim(), found = /^(.+?)\s*[,/-]\s*([a-z]{2})$/i.exec(text);
  return found && STATES.has(found[2].toUpperCase()) ? `${found[1].trim()}, ${found[2].toUpperCase()}` : text;
}

/** Consulta o CEP e monta o lugar. A posição pode faltar; a cidade, não. */
export async function placeFromCep(value: unknown): Promise<CommunityPlace | { error: string; status: number }> {
  const found = await lookupCep(value);
  if (found.state !== "ok") return found.state === "offline"
    ? { error: "A consulta de CEP não respondeu agora. Tente de novo em alguns minutos.", status: 503 }
    : { error: "CEP não encontrado. Confira os números.", status: 400 };
  const { cep, bairro, cidade, estado } = found.address;
  return { cep, bairro, cidade, estado, ponto: await locateCep(cep) };
}

export async function getPlace(communityId: number) {
  const row = await getD1().prepare("SELECT valor FROM configuracoes WHERE chave = ?").bind(placeKey(communityId)).first<{ valor: string }>();
  return readPlace(row?.valor);
}

/** Rua, bairro e cidade do CEP cadastrado, sem o CEP. Fora do ar, fica o que já está guardado. */
export async function communityAddress(communityId: number) {
  const place = await getPlace(communityId);
  if (!place) return "";
  const found = await lookupCep(place.cep), street = found.state === "ok" ? found.address.logradouro : "";
  return [street, place.bairro, cityOf(place)].filter(Boolean).join(", ").slice(0, 120);
}

export const savePlace = (communityId: number, place: CommunityPlace | null, userId: number) => place
  ? getD1().prepare(`INSERT INTO configuracoes (chave, valor, atualizado_por, atualizado_em) VALUES (?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_por = excluded.atualizado_por, atualizado_em = CURRENT_TIMESTAMP`).bind(placeKey(communityId), JSON.stringify(place), String(userId))
  : getD1().prepare("DELETE FROM configuracoes WHERE chave = ?").bind(placeKey(communityId));
