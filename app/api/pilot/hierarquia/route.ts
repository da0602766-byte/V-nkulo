import { getD1 } from "../../../../db";
import { rateLimit } from "../../../lib/access-security";
import {
  HIERARCHY_ACCESS, HIERARCHY_KEYS, HIERARCHY_LEVELS, HIERARCHY_MODELS, GOVERNED_PERMISSIONS,
  accessForLevel, hierarchyLevel, parseAccessExceptions, parseHierarchyLevels,
} from "../../../lib/community-hierarchy.mjs";
import { getCommunityHierarchy, hierarchyKey } from "../../../lib/community-hierarchy-storage";
import { createSystemNotification } from "../../../lib/system-notifications";
import { requireTenantPermission, type TenantContext } from "../../../lib/tenant";
import { recordTenantAudit } from "../../../lib/tenant-audit";
import { permissionsForTenantRole } from "../../../lib/tenant-policy.mjs";

type Levels = Record<string, number>;
type Member = { membership_id: number; usuario_id: number; papel: string; titulo: string; permissoes: string };
const headers = { "Cache-Control": "private, no-store" };
// Acima disso o aviso vira ruído; a mudança já vale para todos de qualquer jeito.
const NOTICE_LIMIT = 100;
// Permissões individuais antigas que passam por cima do que o nível define.
const OVERRIDES = new Set<string>([...GOVERNED_PERMISSIONS, "visitors.view"]);

const canEdit = (context: TenantContext) => context.isCommunityOwner || context.isOwner;
const isAdministrator = (role: string) => ["ADMIN_COMUNIDADE", "SUPERADMIN"].includes(role);
const csv = (value: string) => value.split(",").map((item) => item.trim()).filter(Boolean);

async function loadMembers(db: ReturnType<typeof getD1>, communityId: number) {
  // Dono e administradores ficam de fora: a hierarquia não muda o que eles podem.
  const result = await db.prepare(
    `SELECT uc.id AS membership_id, uc.usuario_id, uc.papel, COALESCE(oc.titulo, '') AS titulo, COALESCE(oc.permissoes, '') AS permissoes
     FROM usuario_comunidades uc
     JOIN usuarios u ON u.id = uc.usuario_id AND u.ativo = 1
     JOIN comunidades c ON c.id = uc.comunidade_id
     LEFT JOIN oficiais_comunidade oc ON oc.usuario_comunidade_id = uc.id
     WHERE uc.comunidade_id = ? AND uc.status = 'ATIVO'
       AND uc.usuario_id <> COALESCE(c.proprietario_usuario_id, 0)`,
  ).bind(communityId).all<Member>();
  return result.results;
}

// O que cada pessoa pode antes de existir hierarquia, na mesma régua dos 18
// acessos, para a assinante ver o que a primeira gravação muda.
function legacyAccess(member: Member) {
  const role = new Set<string>(permissionsForTenantRole(member.papel));
  const individual = new Set(csv(member.permissoes));
  const pastor = member.papel === "PASTOR";
  return HIERARCHY_KEYS.filter((key) => {
    if (key === "esc" || key === "min") return pastor;
    if (key === "rel") return false;
    if (key === "fio") return role.has("leadership.panel.view");
    if (key === "ped") return pastor || individual.has("requests.manage");
    const permission: string = HIERARCHY_ACCESS[key as keyof typeof HIERARCHY_ACCESS].permissions[0];
    if (key === "aco") return member.titulo && !pastor ? false : role.has(permission);
    return role.has(permission) || individual.has(permission);
  });
}

function impact(members: Member[], before: Levels | null, after: Levels) {
  const gains: Record<string, number> = {}, losses: Record<string, number> = {};
  const people: { usuarioId: number; level: number }[] = [];
  let overrides = 0;
  for (const member of members) {
    if (isAdministrator(member.papel)) continue;
    const level = hierarchyLevel(member.titulo, member.papel);
    const exceptions = parseAccessExceptions(member.permissoes);
    const old = new Set(before ? accessForLevel(before, level, exceptions) : legacyAccess(member));
    const next = new Set(accessForLevel(after, level, exceptions));
    let changed = false;
    for (const key of HIERARCHY_KEYS) {
      if (old.has(key) === next.has(key)) continue;
      changed = true;
      const side = next.has(key) ? gains : losses;
      side[key] = (side[key] || 0) + 1;
    }
    if (changed) people.push({ usuarioId: Number(member.usuario_id), level });
    if (csv(member.permissoes).some((item) => OVERRIDES.has(item))) overrides += 1;
  }
  return { affected: people.length, gains, losses, overrides, people };
}

export async function GET() {
  const access = await requireTenantPermission("dashboard.view");
  if ("error" in access) return access.error;
  const { context } = access;
  if (context.communityAccess === "FEED_ONLY") return Response.json({ error: "Ação não permitida." }, { status: 403 });
  const db = getD1();
  const stored = await getCommunityHierarchy(context.comunidadeId, db);
  const edit = canEdit(context);
  // Qualquer pessoa consulta o próprio nível e o que ele libera. A escada
  // inteira e os números ficam com quem a define ou muda pessoas de nível.
  const own = { active: Boolean(stored), level: context.hierarchy?.level ?? null, access: context.hierarchy?.access ?? [], canEdit: edit };
  if (!edit && !(stored && context.permissions.includes("officials.manage"))) return Response.json(own, { headers });
  const members = edit ? await loadMembers(db, context.comunidadeId) : [];
  const counts = HIERARCHY_LEVELS.map(() => 0);
  for (const member of members) if (!isAdministrator(member.papel)) counts[hierarchyLevel(member.titulo, member.papel)] += 1;
  const history = edit
    ? (await db.prepare(
        `SELECT a.metadados, a.criado_em, u.nome AS autor FROM auditoria_piloto a LEFT JOIN usuarios u ON u.id = a.usuario_id
         WHERE a.comunidade_id = ? AND a.evento = 'HIERARQUIA_ATUALIZADA' ORDER BY a.id DESC LIMIT 10`,
      ).bind(context.comunidadeId).all<{ metadados: string; criado_em: string; autor: string | null }>()).results.map((entry) => {
        let changed = 0;
        try { changed = Object.keys(JSON.parse(entry.metadados)?.alterados || {}).length; } catch { /* registro antigo */ }
        return { changed, at: entry.criado_em, by: entry.autor || "Vínkulo" };
      })
    : [];
  return Response.json({
    ...own,
    version: stored?.version ?? 0,
    levels: stored?.levels ?? { ...HIERARCHY_MODELS.equilibrado.levels },
    modules: context.modules,
    ...(edit ? { counts, administrators: members.filter((member) => isAdministrator(member.papel)).length, history } : {}),
  }, { headers });
}

export async function PATCH(request: Request) {
  const access = await requireTenantPermission("dashboard.view");
  if ("error" in access) return access.error;
  const { context } = access;
  // Definir a hierarquia é da assinante. Nenhum nível ou liberação dá isto.
  if (!canEdit(context) || context.communityAccess === "FEED_ONLY") {
    return Response.json({ error: "Só a assinante da comunidade define a hierarquia." }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const levels = parseHierarchyLevels(body?.levels);
  if (!body || !levels) return Response.json({ error: "Revise os níveis: acessos com dados de pessoas começam em Aspirante." }, { status: 400 });
  const db = getD1();
  const [stored, members] = await Promise.all([
    getCommunityHierarchy(context.comunidadeId, db), loadMembers(db, context.comunidadeId),
  ]);
  const change = impact(members, stored?.levels ?? null, levels);
  const summary = { affected: change.affected, gains: change.gains, losses: change.losses, overrides: change.overrides };
  if (body.preview === true) return Response.json({ preview: true, ...summary }, { headers });
  if (!["MANTER", "SEGUIR"].includes(String(body.excecoes))) {
    return Response.json({ error: "Escolha o que fazer com as permissões individuais antigas." }, { status: 400 });
  }
  if (!await rateLimit(request, "hierarquia", String(access.user.id), 30)) {
    return Response.json({ error: "Muitas mudanças seguidas. Aguarde alguns minutos." }, { status: 429, headers: { "Retry-After": "900" } });
  }
  const expected = Number(body.version);
  const version = stored?.version ?? 0;
  const conflict = () => Response.json({ error: "A hierarquia mudou em outra aba. Atualize a página e revise." }, { status: 409 });
  if (!Number.isSafeInteger(expected) || expected !== version) return conflict();
  const key = hierarchyKey(context.comunidadeId);
  const saved = await db.prepare(
    `INSERT INTO configuracoes (chave, valor, atualizado_por, atualizado_em)
     SELECT ?, ?, ?, CURRENT_TIMESTAMP WHERE ? = 0 OR EXISTS (SELECT 1 FROM configuracoes WHERE chave = ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_por = excluded.atualizado_por, atualizado_em = CURRENT_TIMESTAMP
     WHERE ? > 0
       AND COALESCE(CASE WHEN json_valid(configuracoes.valor) THEN json_extract(configuracoes.valor, '$.version') END, 1) = ?`,
  ).bind(key, JSON.stringify({ version: version + 1, levels }), String(access.user.id), version, key, version, version).run();
  if (!saved.meta.changes) return conflict();

  let cleared = 0;
  if (body.excecoes === "SEGUIR") {
    // As listas antigas foram feitas antes dos níveis. O valor anterior fica na
    // auditoria, para a assinante poder conferir o que foi retirado.
    const removals = members.filter((member) => !isAdministrator(member.papel) && csv(member.permissoes).some((item) => OVERRIDES.has(item)));
    for (let index = 0; index < removals.length; index += 50) {
      await db.batch(removals.slice(index, index + 50).map((member) => db.prepare(
        `UPDATE oficiais_comunidade SET permissoes = ?, atualizado_por = ?, atualizado_em = CURRENT_TIMESTAMP
         WHERE usuario_comunidade_id = ? AND permissoes = ?`,
      ).bind(csv(member.permissoes).filter((item) => !OVERRIDES.has(item)).join(","), access.user.id, member.membership_id, member.permissoes)));
    }
    cleared = removals.length;
    if (cleared) {
      await recordTenantAudit(db, context, access.user.id, "HIERARQUIA_PERMISSOES_INDIVIDUAIS_RETIRADAS", "SUCESSO", {
        total: cleared, anteriores: removals.slice(0, 300).map((member) => ({ membershipId: member.membership_id, permissoes: member.permissoes })),
      });
    }
  }
  const changed = Object.fromEntries(HIERARCHY_KEYS.filter((item) => stored?.levels[item] !== levels[item]).map((item) => [item, [stored?.levels[item] ?? null, levels[item]]]));
  await recordTenantAudit(db, context, access.user.id, "HIERARQUIA_ATUALIZADA", "SUCESSO", { versao: version + 1, alterados: changed, excecoes: body.excecoes, retiradas: cleared });
  const notify = change.people.filter((person) => person.level > 0 && person.usuarioId !== access.user.id).slice(0, NOTICE_LIMIT);
  await Promise.all(notify.map((person) => createSystemNotification(db, {
    tipo: "IMPORTANTE", titulo: "Seus acessos mudaram", mensagem: "Abra o Vínkulo para ver o que você pode fazer agora.",
    area: "USUARIOS", usuarioId: person.usuarioId, comunidadeId: context.comunidadeId, destinoRota: "/painel?view=conta", criadoPor: "VÍNKULO",
  })));
  return Response.json({ ok: true, version: version + 1, levels, cleared, notified: notify.length, ...summary }, { headers });
}
