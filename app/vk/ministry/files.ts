import { addCalendarEventForDevice } from "../../lib/androidNativeBridge";
import { longDay } from "../Trip";
import { moment } from "../time";
import { crew, hourText, type Schedule } from "./model";

export const pdfUrl = (schedule: Schedule) => `/api/pilot/escalas/${schedule.id}/pdf?download=1`;
export const pdfName = (schedule: Schedule) => `escala-${schedule.titulo}.pdf`;
export function toCalendar(schedule: Schedule) {
  addCalendarEventForDevice({ title: schedule.titulo, startsAt: schedule.inicia_em, endsAt: schedule.termina_em, location: schedule.local,
    description: [`Ministério: ${schedule.ministerio_nome}`, `Responsável: ${schedule.responsavel_nome || "Não definido"}`, schedule.observacoes].filter(Boolean).join("\n") });
}

/** Imagem da escala para mandar no grupo: feita no aparelho, sem passar por fora. */
export function scheduleImage(schedule: Schedule): Promise<File> {
  const people = crew(schedule), songs = schedule.repertorio.slice(0, 10), height = Math.max(1080, 560 + people.length * 62 + (songs.length ? 120 + songs.length * 50 : 0));
  const canvas = document.createElement("canvas");
  canvas.width = 1080; canvas.height = height;
  const draw = canvas.getContext("2d");
  if (!draw) return Promise.reject(new Error("Este aparelho não conseguiu montar a imagem."));
  const fit = (text: string, width: number) => { let value = text; while (value.length > 3 && draw.measureText(value).width > width) value = value.slice(0, -2); return value === text ? text : `${value.trimEnd()}…`; };
  const start = moment(schedule.inicia_em), arrive = schedule.equipes.map((team) => team.horario_encontro).find(Boolean) || schedule.modelo_snapshot?.chegada;
  draw.fillStyle = "#FFFFFF"; draw.fillRect(0, 0, 1080, height);
  draw.fillStyle = "#15111F"; draw.fillRect(0, 0, 1080, 420);
  draw.fillStyle = "#C9B0FF"; draw.font = "600 32px sans-serif"; draw.fillText(fit(schedule.ministerio_nome, 930), 72, 104);
  draw.fillStyle = "#FFFFFF"; draw.font = "700 72px sans-serif"; draw.fillText(fit(schedule.titulo, 930), 72, 204);
  draw.fillStyle = "#D8D4E3"; draw.font = "400 36px sans-serif";
  draw.fillText(fit(`${longDay(start)}, ${start.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`, 930), 72, 278);
  draw.fillText(fit([schedule.local, arrive && `chegar às ${hourText(arrive)}`].filter(Boolean).join(" · "), 930), 72, 332);
  let y = 500;
  const title = (text: string) => { draw.fillStyle = "#15111F"; draw.font = "700 40px sans-serif"; draw.fillText(text, 72, y); y += 62; };
  title("Equipe");
  for (const person of people) {
    draw.fillStyle = "#15111F"; draw.font = "600 33px sans-serif"; draw.fillText(fit(person.nome, 560), 72, y);
    draw.fillStyle = "#6B6579"; draw.font = "400 31px sans-serif"; draw.fillText(fit(person.funcao, 340), 670, y); y += 62;
  }
  if (songs.length) { y += 40; title("Repertório"); draw.fillStyle = "#3C3749"; draw.font = "400 33px sans-serif"; for (const song of songs) { draw.fillText(fit(song, 930), 72, y); y += 50; } }
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(new File([blob], `escala-${schedule.id}.png`, { type: "image/png" })) : reject(new Error("Este aparelho não conseguiu montar a imagem.")), "image/png"));
}
