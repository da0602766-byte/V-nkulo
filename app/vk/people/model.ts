import { HIERARCHY_ACCESS, HIERARCHY_KEYS, HIERARCHY_LEVELS, accessForLevel, hierarchyLevel, parseAccessExceptions } from "../../lib/community-hierarchy.mjs";
import { formatOfficialTitle } from "../../lib/official-badge";
import type { Person } from "../../lib/people-look";
import { permissionsForTenantRole } from "../../lib/tenant-policy.mjs";
import { accessFrom } from "../Hier";
import { face, type Face } from "../face";

export type { Person };
export type Me = { id: number; nome: string; email: string; telefone?: string | null; foto_perfil?: string | null; data_nascimento?: string | null; endereco?: string | null; celula_vinculada?: string | null; ministerio?: string | null; na_comunidade_desde?: string | null; papel: string; oficial: number; titulo_oficial: string; owner_verified?: number };
export type Counts = { membros: number; oficiais: number; oficiaisSemTitulo: number; comEscala?: number; semMinisterio?: number; niveis?: number[] };
export type People = {
  me: Me | null; people: Person[]; nextCursor?: string | null; counts?: Counts; canViewPeople: boolean; canManage: boolean;
  canDeleteGlobal?: boolean; canInvite?: boolean; canGrantExceptions?: boolean; canDefineHierarchy?: boolean; canAssignBishop?: boolean;
  hierarchy?: Record<string, number> | null; highestLevel?: number | null; permissionCatalog?: string[]; assignableRoles?: string[];
};

export const personFace = (person: Person): Face => face({ nome: person.nome, foto_perfil: person.foto_perfil, titulo_oficial: person.titulo_oficial, papel: person.papel, usuario_id: person.usuario_id });
export const levelOf = (person: Pick<Person, "titulo_oficial" | "papel">) => hierarchyLevel(person.titulo_oficial, person.papel);
export const isAdmin = (role: string) => role === "ADMIN_COMUNIDADE" || role === "SUPERADMIN";
export const plain = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export const letterOf = (name: string) => { const letter = plain(name.trim()).charAt(0).toUpperCase(); return /[A-Z]/.test(letter) ? letter : "#"; };
export const total = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Funções de serviço: dizem onde a pessoa serve, sem mudar o nível. */
export const SERVICES: { id: string; t: string; titles: string[] }[] = [
  { id: "sec", t: "Secretaria", titles: ["SECRETÁRIO", "SECRETÁRIA"] },
  { id: "coo", t: "Coordenação", titles: ["COORDENADOR DE MINISTÉRIO", "COORDENADORA DE MINISTÉRIO"] },
  { id: "sup", t: "Supervisão", titles: ["SUPERVISOR DE CÉLULAS", "SUPERVISORA DE CÉLULAS"] },
  { id: "mis", t: "Missões", titles: ["MISSIONÁRIO", "MISSIONÁRIA"] },
  { id: "cui", t: "Cuidado", titles: ["GESTOR DE CUIDADO", "GESTORA DE CUIDADO"] },
  { id: "eva", t: "Evangelismo", titles: ["EVANGELISTA"] },
];
const upper = (title?: string | null) => String(title || "").trim().toUpperCase();
/** Função guardada: no Membro é o título; em quem tem nível, vai ao lado dele. */
export const serviceTitle = (person: Person) => { const title = levelOf(person) ? upper(person.funcao) : upper(person.titulo_oficial); return title === "LÍDER" ? "" : title; };
export const leads = (person: Person) => person.papel === "LIDER" || upper(person.titulo_oficial) === "LÍDER";
export const serviceName = (title: string) => SERVICES.find((item) => item.titles.includes(title))?.t || (title ? formatOfficialTitle(title) : "");
export function serviceLine(person: Person) {
  return [leads(person) ? "Líder" : "", serviceName(serviceTitle(person)), person.communityOwner ? "Responsável pelo projeto" : isAdmin(person.papel) ? "Administração" : ""].filter(Boolean).join(" · ");
}
export const titleOf = (person: Pick<Person, "titulo_oficial" | "papel">) => { const level = levelOf(person); return level ? formatOfficialTitle(person.titulo_oficial) || HIERARCHY_LEVELS[level].label : "Membro"; };
/** Título do nível, mantendo o feminino ou o masculino que a pessoa já usava. */
export function titleFor(level: number, current: string, position = 0) {
  const options: readonly string[] = HIERARCHY_LEVELS[level].titles;
  return options.includes(upper(current)) ? upper(current) : options[Math.min(position, options.length - 1)] || "";
}

/** O que a pessoa consegue fazer hoje, pela mesma conta que o servidor faz. */
export function abilities(person: Pick<Person, "titulo_oficial" | "papel" | "permissoes" | "communityOwner">, levels: Record<string, number> | null): string[] {
  if (person.communityOwner) return [...HIERARCHY_KEYS];
  if (levels) {
    const exceptions = parseAccessExceptions(person.permissoes);
    return isAdmin(person.papel) ? HIERARCHY_KEYS.filter((key) => key !== "pas" || exceptions.includes(key)) : accessForLevel(levels, levelOf(person), exceptions);
  }
  const permissions = [...permissionsForTenantRole(person.papel), ...person.permissoes.split(",").map((item) => item.trim()).filter(Boolean)];
  const reports = (HIERARCHY_ACCESS as Record<string, { permissions: readonly string[] }>).rel.permissions.length === 0 && !["ADMIN_COMUNIDADE", "SUPERADMIN", "PASTOR"].includes(person.papel);
  return accessFrom(permissions).filter((key) => key !== "rel" || !reports);
}
/** Liberações dadas só para esta pessoa, além do que o nível já dá. */
export const extras = (person: Pick<Person, "titulo_oficial" | "papel" | "permissoes">, levels: Record<string, number> | null) =>
  levels ? parseAccessExceptions(person.permissoes).filter((key) => levels[key] > levelOf(person)) : [];
