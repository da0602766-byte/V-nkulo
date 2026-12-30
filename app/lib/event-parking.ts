// Evento sem reserva de vagas: a abertura fica gravada para um minuto antes do
// início, quando já não serve. Sem data, a reserva está aberta desde já.
const CLOSED_MS = 60_000;
type EventParking = { inicia_em: string; reservas_abrem_em?: string | null };

export const parkingClosedMark = (start: string) => new Date(Date.parse(start) - CLOSED_MS).toISOString();
export const parkingOff = (event: EventParking) => Boolean(event.reservas_abrem_em) && Date.parse(event.inicia_em) - Date.parse(event.reservas_abrem_em!) <= CLOSED_MS;
/** A pessoa já pode reservar vaga para este evento? */
export const parkingOpen = (event: EventParking, now: number) => !parkingOff(event) && (!event.reservas_abrem_em || Date.parse(event.reservas_abrem_em) <= now);
export const PARKING_ON_SQL = "(reservas_abrem_em IS NULL OR (julianday(inicia_em)-julianday(reservas_abrem_em))*1440>1.5)";
