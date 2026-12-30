import { isSpaceAvailable } from "../../components/parking/format";
import type { Movement, ParkingData, ParkingEventOption, ParkingSector, Reservation, Space } from "../../components/parking/types";
import { cap, clock, daysBetween, moment } from "../time";
import type { Bay, Plan } from "./plan";

export type { Movement, ParkingData, ParkingEventOption, ParkingReport, ParkingSector, Reservation, Space } from "../../components/parking/types";
export const free = isSpaceAvailable;

export const VEHICLES = [["CARRO", "Carro"], ["MOTO", "Moto"], ["VAN", "Van"], ["ONIBUS", "Ônibus"], ["OUTRO", "Outro"]] as const;
export type VehicleType = (typeof VEHICLES)[number][0];
export type Vehicle = { placa: string; tipo: string; modelo: string; cor: string };
export const vehicleType = (type: string) => VEHICLES.find(([id]) => id === type)?.[1] || "Veículo";
/** "Onix prata": o modelo e a cor como a pessoa fala. */
export const vehicleName = (item: { modelo?: string | null; cor?: string | null; tipo?: string }) =>
  [item.modelo, item.cor?.toLocaleLowerCase("pt-BR")].filter(Boolean).join(" ") || vehicleType(item.tipo || "");
export const plateOf = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);

const TAGS: Record<string, [tag: string, name: string, bay: string]> = {
  PCD: ["PCD", "Pessoa com deficiência", "Vaga PCD"], IDOSO: ["60+", "Pessoa idosa", "Vaga 60+"], RESERVADA: ["Especial", "Vaga especial", "Vaga especial"],
};
export const tagOf = (space: Space) => TAGS[space.tipo]?.[0] || "";
export const bayName = (space: Space) => TAGS[space.tipo]?.[2] || "Vaga comum";

export function sectorsOf(data: ParkingData | null): ParkingSector[] {
  const groups = new Map<number, ParkingSector>();
  for (const space of data?.vagas || []) {
    const sector = groups.get(space.setor_id) || { id: String(space.setor_id), name: space.setor_nome, color: space.setor_cor || "#6420E8", order: Number(space.ordem) || 0, spaces: [] };
    sector.spaces.push(space); groups.set(space.setor_id, sector);
  }
  return [...groups.values()].sort((a, b) => a.order - b.order);
}
/** "Pessoa idosa · cerca de 18 m da entrada"; sem mapa publicado, o setor. */
export function about(space: Space, plan: Plan, bay: Bay | undefined) {
  const far = bay ? plan.meters(bay) : null;
  return [TAGS[space.tipo]?.[1], far === null ? space.setor_nome : `cerca de ${far} m da entrada`].filter(Boolean).join(" · ");
}
export const where = (space: Space, plan: Plan, bay: Bay | undefined) => { const far = bay ? plan.meters(bay) : null; return far === null ? space.setor_nome : `cerca de ${far} m da entrada`; };

/** "Culto da família · 12/01" */
export const eventChip = (event: ParkingEventOption) => { const date = moment(event.inicia_em); return Number.isNaN(date.getTime()) ? event.titulo : `${event.titulo} · ${date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}`; };
/** "Dom, 18h" ou "Hoje, 19h30" */
export function eventWhen(value: string, now: number) {
  const date = moment(value);
  if (Number.isNaN(date.getTime())) return "";
  const days = daysBetween(new Date(now), date);
  return `${days === 0 ? "Hoje" : days === 1 ? "Amanhã" : cap(date.toLocaleDateString("pt-BR", days > 1 && days < 7 ? { weekday: "long" } : { day: "numeric", month: "short" }).replace(/\.|-feira/g, ""))}, ${hour(value)}`;
}
/** "18h" e "19h30" */
export const hour = (value: string) => { const [h, m] = clock(value).split(":"); return h ? `${Number(h)}h${m === "00" ? "" : m}` : ""; };
export const dayHour = (value: string) => { const date = moment(value); return Number.isNaN(date.getTime()) ? "" : `${date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} ${clock(value)}`; };
/** Desde quando está no local: hora de hoje ou o dia, para quem ficou. */
export const since = (value: string, now: number) => daysBetween(moment(value), new Date(now)) > 0 ? dayHour(value) : clock(value);

const pad = (value: number) => String(value).padStart(2, "0");
const local = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
export const toField = (value: string) => { const date = new Date(value); return Number.isNaN(date.getTime()) ? "" : local(date); };
export const fromField = (value: string) => { const date = new Date(value); return Number.isNaN(date.getTime()) ? "" : date.toISOString(); };

export const isOpen = (item: Reservation) => ["PENDENTE", "CONFIRMADA"].includes(item.status) || (item.status === "CHECKIN" && !item.saida_em);
const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
export const finds = (term: string, ...fields: (string | null | undefined)[]) => plain(fields.join(" ")).includes(plain(term.trim()));
export const carOf = (item: Movement) => vehicleType(item.tipo_veiculo);

export const STATUS: Record<string, { t: string; c: string }> = {
  PENDENTE: { t: "Aguardando", c: "warn" }, CONFIRMADA: { t: "Aprovada", c: "ok" }, CHECKIN: { t: "No local", c: "v" },
  ENCERRADA: { t: "Encerrada", c: "" }, CANCELADA: { t: "Cancelada", c: "" }, RECUSADA: { t: "Recusada", c: "bad" },
};
export const statusOf = (item: Reservation) => STATUS[item.status === "CHECKIN" && item.saida_em ? "ENCERRADA" : item.status] || { t: item.status, c: "" };

/** Veículos guardados neste aparelho; os dados de contato nunca entram aqui. */
export type Saved = Vehicle & { id: string; apelido: string };
const GARAGE = (owner: string) => `vinkulo:gestao:garagem:${owner}`;
export function readGarage(owner: string): Saved[] {
  try { const list = JSON.parse(window.localStorage.getItem(GARAGE(owner)) || "[]") as unknown; return Array.isArray(list) ? list.filter((item) => item && typeof item.placa === "string") : []; } catch { return []; }
}
export function saveGarage(owner: string, list: Saved[]) {
  try { window.localStorage.setItem(GARAGE(owner), JSON.stringify(list.slice(0, 8))); } catch { /* A garagem é só um atalho; a reserva funciona sem ela. */ }
}

/** Código do comprovante, lido pela câmera ou digitado. */
export const normalizeCode = (value: string) => value.trim().toUpperCase().match(/VK-[A-F0-9]{8,32}/)?.[0] || "";
export const LINKS = [["VISITANTE", "Visitante"], ["MEMBRO", "Membro"], ["VOLUNTARIO", "Voluntário"], ["EQUIPE", "Equipe"]] as const;
export const OCCURRENCES = [["SEGURANCA", "Segurança", "shield"], ["DANO", "Dano", "car"], ["BLOQUEIO", "Bloqueio", "lock"], ["ORIENTACAO", "Orientação", "info"]] as const;
export const SEVERITY = [["BAIXA", "Baixa"], ["MEDIA", "Média"], ["ALTA", "Alta"]] as const;
export const named = (list: readonly (readonly [string, string, ...unknown[]])[], id: string, other = "Outro") => list.find(([key]) => key === id)?.[1] || other;
/** Vagas livres da mais perto para a mais longe. */
export const nearest = (sectors: ParkingSector[], plan: Plan) => {
  const at = new Map(plan.bays.map((bay) => [bay.id, plan.rank(bay)]));
  return sectors.flatMap((sector) => sector.spaces).filter(free).sort((a, b) => Number(Boolean(tagOf(a))) - Number(Boolean(tagOf(b))) || (at.get(a.id) ?? 1e6) - (at.get(b.id) ?? 1e6));
};
export const clockRange = (from: string, to: string) => `${dayHour(from)} até ${daysBetween(moment(from), moment(to)) ? dayHour(to) : clock(to)}`;
