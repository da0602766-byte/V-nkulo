// Hierarquia da comunidade: seis níveis, cinco metais. Cada acesso tem um nível
// em que começa e vale dali para cima; 6 significa "só com a assinante".
// Este arquivo é puro: serve ao servidor, às telas e aos testes. Quem decide
// de verdade é o servidor, em tenant.ts — a tela apenas mostra o resultado.
export const HIERARCHY_LEVELS = Object.freeze([
  Object.freeze({ key: "MEMBRO", label: "Membro", metal: "", titles: Object.freeze([]) }),
  Object.freeze({ key: "ASPIRANTE", label: "Aspirante", metal: "Ferro", titles: Object.freeze(["ASPIRANTE"]) }),
  Object.freeze({ key: "DIACONO", label: "Diácono", metal: "Bronze", titles: Object.freeze(["DIÁCONO", "DIACONISA"]) }),
  Object.freeze({ key: "PRESBITERO", label: "Presbítero", metal: "Prata", titles: Object.freeze(["PRESBÍTERO", "PRESBÍTERA"]) }),
  Object.freeze({ key: "PASTOR", label: "Pastor", metal: "Ouro", titles: Object.freeze(["PASTOR", "PASTORA"]) }),
  Object.freeze({ key: "BISPO", label: "Bispo", metal: "Diamante", titles: Object.freeze(["BISPO", "BISPA"]) }),
]);

export const OWNER_ONLY = 6;

// `sensitive`: expõe dados de outras pessoas ou decide sobre elas. Nunca começa
// em Membro, porque todo mundo entra na comunidade como Membro.
export const HIERARCHY_ACCESS = Object.freeze({
  mur: { label: "Publicar no mural", group: "Comunidade", detail: "", permissions: ["feed.publish"] },
  fio: { label: "Registrar no Fio do dia", group: "Comunidade", detail: "Para a liderança ou os pastores", permissions: ["fio.register"] },
  mod: { label: "Moderar publicações", group: "Comunidade", detail: "Ocultar o que for impróprio", permissions: ["feed.moderate"] },
  eve: { label: "Criar eventos", group: "Agenda e equipes", detail: "", module: "events", permissions: ["events.manage"] },
  esc: { label: "Montar todas as escalas", group: "Agenda e equipes", detail: "Quem lidera uma equipe já monta a dela", module: "ministries", permissions: ["schedules.manage"] },
  min: { label: "Administrar ministérios", group: "Agenda e equipes", detail: "", module: "ministries", permissions: ["ministries.manage"] },
  por: { label: "Cuidar da portaria", group: "Agenda e equipes", detail: "Entradas, saídas e mapa", module: "parking", permissions: ["parking.view", "parking.entry", "parking.exit", "parking.report"] },
  vis: { label: "Cadastrar visitantes", group: "Pessoas", detail: "Cada pessoa vê a própria lista", module: "visitors", permissions: ["visitors.create", "visitors.edit"] },
  cel: { label: "Administrar células", group: "Pessoas", detail: "", module: "cells", permissions: ["cells.manage"] },
  pes: { label: "Ver a lista de pessoas", group: "Pessoas", detail: "Nome, contato e vínculos", module: "people", sensitive: true, consequence: "vai ver nome, contato e vínculos de todos", permissions: ["people.view", "officials.view"] },
  ent: { label: "Aprovar quem entra", group: "Pessoas", detail: "", sensitive: true, consequence: "decide quem entra na comunidade", permissions: ["membership.requests.manage"] },
  con: { label: "Criar convites", group: "Pessoas", detail: "", sensitive: true, consequence: "pode trazer gente nova sem passar por outra pessoa", permissions: ["invites.manage"] },
  aco: { label: "Acompanhar pessoas", group: "Cuidado", detail: "Retornos e próximos contatos", module: "visitors", sensitive: true, consequence: "vai ver os visitantes da comunidade e com quem falar", permissions: ["visitors.view", "followups.view", "followups.manage"] },
  ped: { label: "Atender pedidos", group: "Cuidado", detail: "Oração, visita e apoio", sensitive: true, consequence: "vai ler pedidos de oração, visita e apoio", permissions: ["requests.manage"] },
  pas: { label: "Ler assuntos pastorais", group: "Cuidado", detail: "Aconselhamento e registros reservados", sensitive: true, consequence: "vai ler aconselhamentos e registros reservados", permissions: ["pastoral.panel.view"] },
  rel: { label: "Ver relatórios da comunidade", group: "Gestão", detail: "Quem lidera já vê os da própria equipe", sensitive: true, consequence: "vai ver os relatórios de todas as equipes", permissions: [] },
  apa: { label: "Mudar cores e página pública", group: "Gestão", detail: "", permissions: ["community.theme.manage", "community.feed.settings"] },
  hie: { label: "Mudar a hierarquia das pessoas", group: "Gestão", detail: "Promover, rebaixar e remover quem está abaixo", module: "people", sensitive: true, consequence: "pode promover, rebaixar e remover quem está abaixo", permissions: ["officials.manage", "officials.view", "people.view"] },
});

export const HIERARCHY_KEYS = Object.freeze(Object.keys(HIERARCHY_ACCESS));

export const HIERARCHY_MODELS = Object.freeze({
  cuidadoso: Object.freeze({
    label: "Cuidadoso", detail: "Quase tudo fica com pastores e bispos",
    levels: Object.freeze({ mur: 4, fio: 1, mod: 4, eve: 4, esc: 4, min: 5, por: 2, vis: 3, cel: 4, pes: 4, ent: 4, con: 5, aco: 4, ped: 4, pas: 4, rel: 4, apa: 5, hie: 5 }),
  }),
  equilibrado: Object.freeze({
    label: "Equilibrado", detail: "Parecido com o que o Vínkulo usa hoje",
    levels: Object.freeze({ mur: 3, fio: 0, mod: 4, eve: 3, esc: 3, min: 4, por: 2, vis: 1, cel: 4, pes: 4, ent: 4, con: 4, aco: 3, ped: 3, pas: 4, rel: 4, apa: 5, hie: 5 }),
  }),
  participativo: Object.freeze({
    label: "Participativo", detail: "Mais gente ajuda a publicar e a receber",
    levels: Object.freeze({ mur: 1, fio: 0, mod: 3, eve: 2, esc: 2, min: 3, por: 1, vis: 0, cel: 3, pes: 3, ent: 3, con: 3, aco: 3, ped: 3, pas: 4, rel: 3, apa: 4, hie: 4 }),
  }),
});

// Permissões que a hierarquia passa a decidir. Todas saem do papel antigo antes
// de o nível ser aplicado; as demais (perfil, consulta, painéis) não mudam.
export const GOVERNED_PERMISSIONS = Object.freeze([
  ...new Set(HIERARCHY_KEYS.flatMap((key) => HIERARCHY_ACCESS[key].permissions)),
]);

const EXCEPTION_PREFIX = "hq:";

const LOCKED = Object.freeze(Object.fromEntries(HIERARCHY_KEYS.map((key) => [key, OWNER_ONLY])));

/** @param {unknown} value @returns {Record<string, number> | null} */
export function parseHierarchyLevels(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const source = /** @type {Record<string, unknown>} */ (value);
  if (Object.keys(source).length !== HIERARCHY_KEYS.length) return null;
  /** @type {Record<string, number>} */
  const levels = {};
  for (const key of HIERARCHY_KEYS) {
    if (!Object.hasOwn(source, key)) return null;
    const level = source[key];
    if (typeof level !== "number" || !Number.isInteger(level) || level < 0 || level > OWNER_ONLY) return null;
    if (HIERARCHY_ACCESS[key].sensitive && level < 1) return null;
    levels[key] = level;
  }
  return levels;
}

/**
 * Lê o que está guardado. Ausente: a comunidade segue as regras de sempre.
 * Presente e ilegível: fecha tudo na assinante, em vez de abrir por engano.
 * @param {string | null | undefined} raw
 * @returns {{ version: number, levels: Record<string, number> } | null}
 */
export function readStoredHierarchy(raw) {
  if (raw === null || raw === undefined) return null;
  try {
    const stored = JSON.parse(raw);
    const levels = parseHierarchyLevels(stored?.levels);
    const version = Number(stored?.version);
    if (levels && Number.isSafeInteger(version) && version > 0) return { version, levels };
    return { version: Number.isSafeInteger(version) && version > 0 ? version : 1, levels: { ...LOCKED } };
  } catch {
    return { version: 1, levels: { ...LOCKED } };
  }
}

/** Nível de uma pessoa: o título decide; o papel Pastor garante ao menos Ouro. */
export function hierarchyLevel(title, role) {
  const normalized = String(title || "").trim().toUpperCase();
  const byTitle = HIERARCHY_LEVELS.findIndex((level) => level.titles.includes(normalized));
  return Math.max(byTitle < 0 ? 0 : byTitle, role === "PASTOR" ? 4 : 0);
}

/** Liberações individuais, guardadas junto das permissões do oficial. */
export function parseAccessExceptions(value) {
  const items = Array.isArray(value)
    ? value.map(String)
    : String(value || "").split(",").map((item) => item.trim())
        .filter((item) => item.startsWith(EXCEPTION_PREFIX))
        .map((item) => item.slice(EXCEPTION_PREFIX.length));
  return HIERARCHY_KEYS.filter((key) => items.includes(key));
}

export function serializeAccessExceptions(keys) {
  return parseAccessExceptions(keys).map((key) => EXCEPTION_PREFIX + key);
}

export function accessForLevel(levels, level, exceptions = []) {
  return HIERARCHY_KEYS.filter((key) => levels[key] <= level || exceptions.includes(key));
}

export function permissionsForAccess(keys) {
  return [...new Set(keys.flatMap((key) => HIERARCHY_ACCESS[key]?.permissions || []))];
}

/** Troca só o que a hierarquia governa e preserva o restante do papel. */
export function applyHierarchyPermissions(permissions, access) {
  const governed = new Set(GOVERNED_PERMISSIONS);
  return [...new Set([
    ...permissions.filter((permission) => !governed.has(permission)),
    ...permissionsForAccess(access),
  ])];
}

export function hierarchyModel(levels) {
  return Object.keys(HIERARCHY_MODELS).find((name) =>
    HIERARCHY_KEYS.every((key) => HIERARCHY_MODELS[name].levels[key] === levels[key])) || "";
}

// Trecho SQL do nível, para consultas que procuram quem pode atender algo.
// Só entram constantes deste arquivo; `uc` é o vínculo da pessoa na comunidade.
const TITLE_SQL = "(SELECT hq_o.titulo FROM oficiais_comunidade hq_o WHERE hq_o.usuario_comunidade_id = uc.id)";
const EXCEPTIONS_SQL = "(SELECT hq_e.permissoes FROM oficiais_comunidade hq_e WHERE hq_e.usuario_comunidade_id = uc.id)";
/** Nível em SQL, igual a `hierarchyLevel`. Precisa do vínculo com o apelido `uc`. */
export const LEVEL_SQL = `MAX(CASE ${TITLE_SQL} ${HIERARCHY_LEVELS.flatMap((level, index) =>
  level.titles.map((title) => `WHEN '${title}' THEN ${index}`)).join(" ")} ELSE 0 END,
  CASE WHEN uc.papel = 'PASTOR' THEN 4 ELSE 0 END)`;

/**
 * Condição SQL para "pode fazer `key`". Sem hierarquia salva, devolve a regra
 * antiga recebida em `legacySql`, intacta.
 */
export function accessHolderSql(levels, key, legacySql) {
  if (!levels) return legacySql;
  const level = levels[key];
  if (!HIERARCHY_KEYS.includes(key) || !Number.isInteger(level)) throw new Error("Acesso desconhecido.");
  return `(uc.usuario_id = (SELECT hq_c.proprietario_usuario_id FROM comunidades hq_c WHERE hq_c.id = uc.comunidade_id)
    ${key === "pas" ? "" : "OR uc.papel IN ('ADMIN_COMUNIDADE', 'SUPERADMIN')"}
    OR (uc.papel NOT IN ('ADMIN_COMUNIDADE', 'SUPERADMIN') AND ${level < OWNER_ONLY ? `${LEVEL_SQL} >= ${level}` : "0"})
    OR instr(',' || COALESCE(${EXCEPTIONS_SQL}, '') || ',', ',${EXCEPTION_PREFIX}${key},') > 0)`;
}
