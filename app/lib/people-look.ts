import { HIERARCHY_LEVELS, hierarchyLevel } from "./community-hierarchy.mjs";

export type Person = {
  communityOwner?: boolean; canEditHierarchy?: boolean; canRemove?: boolean;
  membership_id: number; usuario_id: number; nome: string; email: string; telefone?: string | null; foto_perfil?: string | null;
  papel: string; oficial: number; titulo_oficial: string; permissoes: string; status: string; owner_verified?: number;
  ministerios?: string; proximas_escalas?: number; funcao?: string;
};

export const PERMISSION_LABELS: Record<string, string> = {
  "visitors.view": "Abrir Visitantes (lista pessoal)",
  "visitors.create": "Cadastrar visitantes",
  "visitors.edit": "Editar visitantes",
  "followups.view": "Consultar acompanhamentos",
  "followups.manage": "Gerenciar acompanhamentos",
  "cells.view": "Consultar células",
  "events.view": "Consultar eventos",
  "events.manage": "Gerenciar eventos",
  "ministries.view": "Consultar ministérios",
  "schedules.view": "Consultar escalas",
  "schedules.manage": "Gerenciar escalas",
  "parking.view": "Consultar estacionamento",
  "parking.reserve": "Reservar estacionamento",
  "parking.report": "Registrar ocorrências",
  "visitor.categories.manage": "Organizar categorias de visitantes",
  "diaconia.view": "Consultar diaconia",
  "diaconia.checklist.update": "Atualizar checklist da diaconia",
  "diaconia.manage": "Gerenciar diaconia",
  "diaconia.report": "Registrar relatório da diaconia",
  "feed.publish": "Publicar no feed",
  "requests.manage": "Atender pedidos da comunidade",
};

export function roleLabel(role: string) {
  return ({ MEMBRO: "Membro", LIDER: "Líder", PASTOR: "Pastoral", ADMIN_COMUNIDADE: "Administrador", SUPERADMIN: "Superadministrador" } as Record<string, string>)[role] || role;
}

export const personLevel = (person: Pick<Person, "titulo_oficial" | "papel">) => hierarchyLevel(person.titulo_oficial, person.papel);

/** O papel só aparece quando diz algo que o título ainda não disse. */
export function roleNote(person: Pick<Person, "titulo_oficial" | "papel">) {
  if (person.papel === "MEMBRO") return "";
  if (person.papel === "LIDER" && String(person.titulo_oficial || "").trim().toUpperCase() === "LÍDER") return "";
  if (person.papel === "PASTOR" && (HIERARCHY_LEVELS[4].titles as readonly string[]).includes(String(person.titulo_oficial || "").trim().toUpperCase())) return "";
  return roleLabel(person.papel);
}

/** Letra do índice, sem acento. Nomes que começam com outro sinal ficam em "#". */
export function indexLetter(name: string) {
  const letter = name.trim().normalize("NFD").charAt(0).toUpperCase();
  return /[A-Z]/.test(letter) ? letter : "#";
}

export function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "US";
}
