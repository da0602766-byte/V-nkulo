import type { AppIconName } from "../../components/AppIcon";

/** Nomes e horários usados pela construção e pela prévia dela. */
export const TEAMS: [string, AppIconName, string?][] = [["Louvor", "music", "LOUVOR"], ["Infantil", "kid", "CRIANCAS"], ["Recepção", "door", "RECEPCAO"], ["Mídia", "cam", "MIDIA"], ["Diaconia", "hands", "DIACONIA"], ["Jovens", "star"], ["Intercessão", "book", "INTERCESSAO"], ["Estacionamento", "car", "ESTACIONAMENTO"]];
export const same = (a: string, b: string) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }) === 0;
export const teamLook = (name: string) => TEAMS.find(([team]) => same(team, name));
export const SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
export const hour = (value: string) => `${Number(value.slice(0, 2))}h${value.endsWith("00") ? "" : value.slice(3)}`;
