import type { ParkingEventOption, Space } from "./types";

export function toLocalDateTimeInput(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function isSpaceAvailable(space: Space) {
  return space.status === "LIVRE" && !Boolean(space.reservada);
}

export function getEventParkingWindow(event: ParkingEventOption) {
  const eventStart = new Date(event.inicia_em);
  const rawEnd = event.termina_em ? new Date(event.termina_em) : null;
  const eventEnd = rawEnd && Number.isFinite(rawEnd.getTime())
    ? rawEnd
    : new Date(eventStart.getTime() + 2 * 60 * 60 * 1000);
  return {
    start: toLocalDateTimeInput(new Date(eventStart.getTime() - 45 * 60 * 1000)),
    end: toLocalDateTimeInput(new Date(eventEnd.getTime() + 30 * 60 * 1000)),
  };
}

/** Situação da vaga no mapa: nome para ler e classe de cor. */
export function spaceState(space: Space) {
  if (space.status === "OCUPADA") return { label: "Ocupada", className: "occupied" };
  if (space.status !== "LIVRE") return { label: "Indisponível", className: "blocked" };
  return space.reservada ? { label: "Reservada", className: "reserved" } : { label: "Disponível", className: "available" };
}
