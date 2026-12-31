import { cookies } from "next/headers";
import { attachVisitorDrive, applyVisitorDriveAccess } from './visitor-drive-runtime';
import { visitorSharePermissions, visitorShareRole } from './visitor-sharing';
import { getD1 } from "../../db";
import { getRuntimeEnv } from "../../db/runtime-env";
import type { AppUser } from "./access";
import {
  normalizeTenantRole,
  effectiveTenantRole,
  normalizeOfficialPermissions,
  permissionsForTenantRole,
} from "./tenant-policy.mjs";
import { getSessionUser } from "./local-auth";
import { getSubscription, filterPlanPermissions } from './commerce';
import { getCommunityHierarchy } from "./community-hierarchy-storage";
import {
  HIERARCHY_ACCESS,
  HIERARCHY_KEYS,
  accessForLevel,
  applyHierarchyPermissions,
  hierarchyLevel,
  parseAccessExceptions,
} from "./community-hierarchy.mjs";
import {
  getTemporaryAccessByToken,
  TEMPORARY_ACCESS_COOKIE,
  temporaryResourcePermissions,
  type TemporaryAccessResource,
} from "./temporary-access";
import {
  COMMUNITY_MODULES,
  filterPermissionsForCommunityModules,
  normalizeCommunityModules,
  type CommunityModuleKey,
} from "./community-modules";

const ACTIVE_COMMUNITY_COOKIE = "__Host-vinkulo_community";
const ACTIVE_COMMUNITY_TTL_SECONDS = 12 * 60 * 60;

export type TenantMembership = {
  membershipId: number;
  comunidadeId: number;
  comunidadeNome: string;
  comunidadeSlug: string;
  papel: string;
  status: string;
  ambienteDemo: boolean;
  oficial: boolean;
  tituloOficial: string;
  customPermissions: string[];
  accessExceptions: string[];
  isCommunityOwner: boolean;
  communityAccess: "OWNER" | "MEMBER" | "FEED_ONLY";
};

export type TenantContext = {
  userId: number;
  membershipId: number;
  comunidadeId: number;
  comunidadeNome: string;
  comunidadeSlug: string;
  papel: string;
  permissions: string[];
  visitorPersonalAccess?: boolean;
  /** Só existe quando a assinante definiu a hierarquia desta comunidade. */
  hierarchy?: { level: number; access: string[] } | null;
  modules: CommunityModuleKey[];
  isSuperadmin: boolean;
  isOwner: boolean;
  isCommunityOwner: boolean;
  communityAccess: "OWNER" | "MEMBER" | "FEED_ONLY";
  ambienteDemo: boolean;
  temporaryAccess?: {
    id: number;
    resource: TemporaryAccessResource;
    startsAt: string;
    endsAt: string;
  } | null;
};

export type TenantPermissionSuccess = {
  user: AppUser;
  context: TenantContext;
  memberships: TenantMembership[];
};

export type TenantPermissionFailure = {
  error: Response;
  user?: never;
  context?: never;
  memberships?: never;
};

export type TenantPermissionResult =
  | TenantPermissionSuccess
  | TenantPermissionFailure;

type MembershipRow = {
  membership_id: number;
  comunidade_id: number;
  comunidade_nome: string;
  comunidade_slug: string;
  papel: string;
  status: string;
  ambiente_demo: number;
  oficial: number;
  titulo_oficial: string;
  permissoes: string;
  proprietario_usuario_id: number | null;
};

type CommunityCookiePayload = {
  membershipId: number;
  expiresAt: number;
};

export async function listTenantMemberships(
  user: Pick<AppUser, "id" | "perfil" | "system_owner">,
): Promise<TenantMembership[]> {
  const statement = user.system_owner
    ? getD1().prepare(
        `SELECT COALESCE(uc.id, 900000000 + c.id) AS membership_id,
        c.id AS comunidade_id, c.nome AS comunidade_nome,
        c.slug AS comunidade_slug,
        'SUPERADMIN' AS papel,
        'ATIVO' AS status, c.ambiente_demo,
        c.proprietario_usuario_id,
        CASE WHEN oc.id IS NULL THEN 0 ELSE 1 END AS oficial,
        COALESCE(oc.titulo, '') AS titulo_oficial,
        COALESCE(oc.permissoes, '') AS permissoes
        FROM comunidades c
        LEFT JOIN usuario_comunidades uc
          ON uc.comunidade_id = c.id
         AND uc.usuario_id = ?
         AND uc.status = 'ATIVO'
        LEFT JOIN oficiais_comunidade oc
          ON oc.usuario_comunidade_id = uc.id
        WHERE c.status = 'ATIVA'
        ORDER BY c.nome`,
      )
    : getD1().prepare(
        `SELECT uc.id AS membership_id, uc.comunidade_id, c.nome AS comunidade_nome,
      c.slug AS comunidade_slug, uc.papel, uc.status, c.ambiente_demo,
      c.proprietario_usuario_id,
      CASE WHEN oc.id IS NULL THEN 0 ELSE 1 END AS oficial,
      COALESCE(oc.titulo, '') AS titulo_oficial,
      COALESCE(oc.permissoes, '') AS permissoes
      FROM usuario_comunidades uc
      JOIN comunidades c ON c.id = uc.comunidade_id
      LEFT JOIN oficiais_comunidade oc
        ON oc.usuario_comunidade_id = uc.id
      WHERE uc.usuario_id = ? AND uc.status = 'ATIVO' AND c.status = 'ATIVA'
      ORDER BY c.nome`,
      );
  const result = user.system_owner
    ? await statement.bind(user.id).all<MembershipRow>()
    : await statement.bind(user.id).all<MembershipRow>();

  return result.results.map((row) => ({
    membershipId: Number(row.membership_id),
    comunidadeId: Number(row.comunidade_id),
    comunidadeNome: row.comunidade_nome,
    comunidadeSlug: row.comunidade_slug,
    papel: effectiveTenantRole(row.papel, Boolean(user.system_owner)),
    status: row.status,
    ambienteDemo: Boolean(row.ambiente_demo),
    oficial: Boolean(row.oficial),
    tituloOficial: row.titulo_oficial || "",
    customPermissions: Boolean(row.oficial)
      ? normalizeOfficialPermissions(row.permissoes)
      : [],
    accessExceptions: Boolean(row.oficial)
      ? parseAccessExceptions(row.permissoes)
      : [],
    isCommunityOwner:
      Number(row.proprietario_usuario_id) === Number(user.id),
    communityAccess: user.system_owner ? "OWNER" : "MEMBER",
  }));
}

/** A comunidade em que a pessoa vai entrar: a última escolhida neste aparelho ou a primeira dela. */
export async function memberCommunity(user: Pick<AppUser, "id" | "perfil" | "system_owner">) {
  const memberships = await listTenantMemberships(user);
  if (memberships.length < 2) return memberships[0] ?? null;
  const selected = await readCommunityCookie((await cookies()).get(ACTIVE_COMMUNITY_COOKIE)?.value);
  return memberships.find((item) => item.membershipId === selected?.membershipId) ?? memberships[0];
}

export async function getActiveTenantContext(
  user: Pick<AppUser, "id" | "perfil" | "system_owner">,
  options: {communityId?:number; attachDrive?:boolean} = {},
): Promise<{ context: TenantContext | null; memberships: TenantMembership[] }> {
  const memberships = await listTenantMemberships(user);
  if (!memberships.length) return { context: null, memberships };

  const jar = await cookies();
  const selected = await readCommunityCookie(
    jar.get(ACTIVE_COMMUNITY_COOKIE)?.value,
  );
  const membership = options.communityId !== undefined
    ? memberships.find(item => item.comunidadeId === options.communityId)
    : memberships.find((item) => item.membershipId === selected?.membershipId) ?? memberships[0];
  if (!membership) return {context:null,memberships};
  const papel = effectiveTenantRole(membership.papel, Boolean(user.system_owner));
  let permissions = permissionsForTenantRole(papel);
  const isCommunityOwner = membership.isCommunityOwner;
  const continuityPermissions = new Set([
    "community.lifecycle.request",
    "community.lifecycle.review",
  ]);
  permissions = permissions.filter(
    (permission) => !continuityPermissions.has(permission),
  );
  let temporaryAccess: TenantContext["temporaryAccess"] = null;
  // Todas estas leituras dependem apenas da comunidade e do usuário atuais.
  // Aguarde o mesmo lote antes de aplicar permissões, revogação e limites do plano.
  // Não reutilize o resultado entre requisições: mudanças de acesso são imediatas.
  const fullAccess = membership.communityAccess !== "FEED_ONLY";
  const [diaconiaPermissions, networkPermissions, parkingAssignment, parkingLeaderPermissions,
    subscription, configuredModules, visitorSharing, storedHierarchy] = await Promise.all([
    fullAccess ? getDiaconiaPermissions(user.id, membership.comunidadeId) : Promise.resolve([]),
    fullAccess ? getNetworkPermissions(user.id, membership.comunidadeId) : Promise.resolve([]),
    fullAccess ? getActiveParkingAssignment(user.id, membership.comunidadeId) : Promise.resolve(null),
    fullAccess ? getParkingLeaderPermissions(user.id, membership.comunidadeId) : Promise.resolve([]),
    getSubscription(membership.comunidadeId),
    getCommunityModules(membership.comunidadeId),
    fullAccess ? visitorShareRole(membership.comunidadeId, user.id) : Promise.resolve(null),
    fullAccess ? getCommunityHierarchy(membership.comunidadeId) : Promise.resolve(null),
  ]);
  // A hierarquia da assinante substitui a parte do papel que ela governa, antes
  // de qualquer extensão. Sem hierarquia salva nada muda. Quem administra
  // mantém o que já podia; só a assinante e a plataforma leem o que é pastoral.
  let hierarchy: { level: number; access: string[] } | null = null;
  if (storedHierarchy) {
    const level = hierarchyLevel(membership.tituloOficial, papel);
    const everything = isCommunityOwner || Boolean(user.system_owner);
    const administrator = papel === "ADMIN_COMUNIDADE";
    const access = everything
      ? [...HIERARCHY_KEYS]
      : administrator
        ? HIERARCHY_KEYS.filter((key) => key !== "pas" || membership.accessExceptions.includes("pas"))
        : accessForLevel(storedHierarchy.levels, level, membership.accessExceptions);
    if (!everything && !administrator) permissions = applyHierarchyPermissions(permissions, access);
    hierarchy = { level, access };
  }
  if (membership.communityAccess !== "FEED_ONLY") {
    for (const permission of visitorSharePermissions(visitorSharing)) {
      if (!permissions.includes(permission)) permissions.push(permission);
    }
    for (const permission of membership.customPermissions) {
      if (!permissions.includes(permission)) permissions.push(permission);
    }
    for (const permission of diaconiaPermissions) {
      if (!permissions.includes(permission)) permissions.push(permission);
    }
    for (const permission of networkPermissions) {
      if (!permissions.includes(permission)) permissions.push(permission);
    }
    if (parkingAssignment) {
      for (const permission of [
        "parking.view",
        "parking.entry",
        "parking.exit",
        "parking.edit",
        "parking.helpers.manage",
      ]) {
        if (!permissions.includes(permission)) permissions.push(permission);
      }
    }
    // O líder do ministério de estacionamento (responsável do ministério ou
    // voluntário com papel LIDER) tem acesso permanente à Gestão, sem
    // depender de uma escala ativa. Auxiliares comuns continuam dependendo
    // da escala confirmada acima.
    for (const permission of parkingLeaderPermissions) {
      if (!permissions.includes(permission)) permissions.push(permission);
    }
    // Esta consulta também pode persistir expiração/cancelamento; preserve sua ordem.
    const temporaryToken = jar.get(TEMPORARY_ACCESS_COOKIE)?.value;
    const cookieGrant = temporaryToken
      ? await getTemporaryAccessByToken(getD1(), temporaryToken)
      : null;
    const temporaryGrant =
      cookieGrant?.status === "ATIVO" &&
      Number(cookieGrant.beneficiario_usuario_id) === Number(user.id) &&
      Number(cookieGrant.comunidade_id) === Number(membership.comunidadeId)
        ? cookieGrant
        : null;
    if (temporaryGrant) {
      const grantedPermissions = temporaryResourcePermissions(
        temporaryGrant.recurso,
      );
      const grantsAdditionalAccess = grantedPermissions.some(
        (permission) => !permissions.includes(permission),
      );
      for (const permission of grantedPermissions) {
        if (!permissions.includes(permission)) permissions.push(permission);
      }
      // A contagem regressiva só controla sessões que realmente dependem da
      // autorização temporária. Um gestor que já possui a permissão normal não
      // deve ser expulso do Compartilhar quando um cookie antigo expirar.
      if (grantsAdditionalAccess) {
        temporaryAccess = {
          id: temporaryGrant.id,
          resource: temporaryGrant.recurso,
          startsAt: temporaryGrant.inicia_em,
          endsAt: temporaryGrant.termina_em,
        };
      }
    } else if (
      cookieGrant &&
      Number(cookieGrant.beneficiario_usuario_id) === Number(user.id) &&
      Number(cookieGrant.comunidade_id) === Number(membership.comunidadeId) &&
      cookieGrant.ativado_em &&
      normalizeTenantRole(papel) === "MEMBRO"
    ) {
      // Se a autorização usada por um membro foi cancelada ou expirou, ela
      // prevalece sobre a liberação operacional derivada da própria escala.
      // Assim uma aba já aberta deixa de operar na próxima requisição.
      const revoked = new Set(temporaryResourcePermissions(cookieGrant.recurso));
      permissions = permissions.filter((permission) => !revoked.has(permission));
    }
  }

  // Privilégios da plataforma exigem a sessão exclusiva do proprietário,
  // inclusive quando um vínculo legado carrega um papel global.
  if (!user.system_owner) {
    permissions = permissions.filter((permission) =>
      !permission.startsWith("platform.") && !permission.startsWith("feature_flags."),
    );
  }

  // Permissões personalizadas, ministeriais ou temporárias nunca podem
  // transformar um cargo em dono da comunidade. Reaplicamos a política após
  // todas as extensões de escopo para que a autorização dependa somente do
  // proprietário cadastrado ou da supervisão global protegida.
  permissions = permissions.filter(
    (permission) => !continuityPermissions.has(permission),
  );
  if (isCommunityOwner || user.system_owner) {
    permissions.push("community.lifecycle.request");
    if (!permissions.includes("community.theme.manage")) {
      permissions.push("community.theme.manage");
    }
  }
  if (fullAccess && isCommunityOwner && !permissions.includes("pastoral.panel.view")) {
    permissions.push("pastoral.panel.view");
  }
  if (fullAccess && permissions.includes("dashboard.view")) permissions.push("reports.view");
  // Registrar no Fio deixou de depender do painel da liderança: liberar o
  // registro para um nível não pode abrir o painel junto.
  permissions = permissions.filter((permission) => permission !== "fio.register");
  if (fullAccess && (hierarchy ? hierarchy.access.includes("fio") : permissions.includes("leadership.panel.view"))) {
    permissions.push("fio.register");
  }
  if (user.system_owner) {
    permissions.push("community.lifecycle.review");
  }

  const modules = subscription ? configuredModules.filter(key => subscription.active && subscription.plan.modulos.includes(key)) : configuredModules;
  permissions = filterPermissionsForCommunityModules(permissions, modules);
  permissions = filterPlanPermissions(permissions, subscription?.plan || null, subscription?.active ?? true);

  // Opening an official's own workspace does not grant access to the existing
  // community/owner list. Keep this capability before the Drive list ACL filter.
  const visitorPersonalAccess = (membership.oficial &&
    membership.customPermissions.some(p => ['visitors.view', 'visitors.create', 'visitors.edit'].includes(p) && permissions.includes(p))) ||
    Boolean(hierarchy?.access.includes('vis') && permissions.includes('visitors.create'));
  if (hierarchy && !isCommunityOwner && !user.system_owner && papel !== 'ADMIN_COMUNIDADE') {
    // Cadastrar visitantes abre só a lista da própria pessoa. A lista da
    // comunidade exige o acesso de acompanhamento ou o compartilhamento.
    const shared = new Set(visitorSharePermissions(visitorSharing));
    const follows = hierarchy.access.includes('aco');
    const manager = follows && papel === 'PASTOR';
    permissions = permissions.filter(p => !/^(visitors\.|visitor\.categories\.|followups\.)/.test(p) || manager || shared.has(p) ||
      (follows && ['visitors.view', 'followups.view', 'followups.manage'].includes(p)) ||
      (p === 'visitor.categories.manage' && visitorSharing === 'EDIT'));
  } else if (membership.oficial && !isCommunityOwner && !user.system_owner && !['PASTOR','ADMIN_COMUNIDADE'].includes(papel)) {
    const shared = new Set(visitorSharePermissions(visitorSharing));
    // Editing contacts alone does not grant category administration. Preserve
    // that separate permission only while this list is explicitly shared EDIT.
    const manageCategories = visitorSharing === 'EDIT' && permissions.includes('visitor.categories.manage');
    permissions = permissions.filter(p => !/^(visitors\.|visitor\.categories\.|followups\.)/.test(p) || shared.has(p) || (p === 'visitor.categories.manage' && manageCategories));
  }

  if (hierarchy) {
    const enabledModules = new Set<string>(modules);
    hierarchy.access = hierarchy.access.filter((key) => {
      const required = (HIERARCHY_ACCESS as Record<string, { module?: string }>)[key]?.module;
      return !required || enabledModules.has(required);
    });
  }

  const context: TenantContext = {
      userId: user.id,
      membershipId: membership.membershipId,
      comunidadeId: membership.comunidadeId,
      comunidadeNome: membership.comunidadeNome,
      comunidadeSlug: membership.comunidadeSlug,
      papel,
      permissions,
      visitorPersonalAccess,
      hierarchy,
      modules,
      isSuperadmin:
        Boolean(user.system_owner),
      isOwner: Boolean(user.system_owner),
      isCommunityOwner,
      communityAccess: membership.communityAccess,
      ambienteDemo: membership.ambienteDemo,
      temporaryAccess,
    };
  if(options.attachDrive === false) await applyVisitorDriveAccess(context);
  else await attachVisitorDrive(context);
  return { memberships, context };
}

async function getCommunityModules(
  comunidadeId: number,
): Promise<CommunityModuleKey[]> {
  const row = await getD1()
    .prepare(
      "SELECT valor FROM configuracoes WHERE chave = ? LIMIT 1",
    )
    .bind(`community_modules:${comunidadeId}`)
    .first<{ valor: string }>();
  if (!row?.valor) {
    return COMMUNITY_MODULES.map((module) => module.key);
  }
  try {
    return normalizeCommunityModules(JSON.parse(row.valor), []);
  } catch {
    return COMMUNITY_MODULES.map((module) => module.key);
  }
}

async function getDiaconiaPermissions(
  userId: number,
  comunidadeId: number,
): Promise<string[]> {
  const assignment = await getD1()
    .prepare(
      `SELECT
        MAX(CASE WHEN mv.papel = 'LIDER' THEN 1 ELSE 0 END) AS lider,
        COUNT(*) AS total
      FROM ministerio_voluntarios mv
      JOIN ministerios_comunidade m
        ON m.id = mv.ministerio_id
       AND m.comunidade_id = mv.comunidade_id
      WHERE mv.usuario_id = ? AND mv.comunidade_id = ?
        AND mv.ativo = 1 AND m.status = 'ATIVO'`,
    )
    .bind(userId, comunidadeId)
    .first<{ lider: number; total: number }>();
  if (!assignment || Number(assignment.total) <= 0) return [];
  const permissions = ["diaconia.view", "diaconia.checklist.update"];
  if (Number(assignment.lider) === 1) {
    permissions.push("diaconia.manage", "diaconia.report");
  }
  return permissions;
}

async function getParkingLeaderPermissions(
  userId: number,
  comunidadeId: number,
): Promise<string[]> {
  const leadership = await getD1()
    .prepare(
      `SELECT
        MAX(CASE WHEN m.responsavel_usuario_id = ? THEN 1 ELSE 0 END) AS responsavel,
        MAX(CASE WHEN mv.papel = 'LIDER' AND mv.ativo = 1 THEN 1 ELSE 0 END) AS voluntarioLider
      FROM ministerios_comunidade m
      LEFT JOIN ministerio_voluntarios mv
        ON mv.ministerio_id = m.id
       AND mv.comunidade_id = m.comunidade_id
       AND mv.usuario_id = ?
      WHERE m.comunidade_id = ? AND m.status = 'ATIVO'
        AND (m.categoria = 'ESTACIONAMENTO' OR lower(m.nome) LIKE '%estacionamento%')`,
    )
    .bind(userId, userId, comunidadeId)
    .first<{ responsavel: number; voluntarioLider: number }>();
  const isLeader =
    Number(leadership?.responsavel || 0) === 1 ||
    Number(leadership?.voluntarioLider || 0) === 1;
  if (!isLeader) return [];
  return [
    "parking.view",
    "parking.reserve",
    "parking.entry",
    "parking.exit",
    "parking.edit",
    "parking.configure",
    "parking.helpers.manage",
    "parking.report",
  ];
}

export async function requireTenantPermission(
  permission: string,
  resource?: 'requests' | 'feed' | 'reports',
): Promise<TenantPermissionResult> {
  const user = await getSessionUser();
  if (!user) {
    return {
      error: Response.json(
        { error: "Faça login para continuar." },
        { status: 401 },
      ),
    } as const;
  }
  if (!user.ativo) {
    return {
      error: Response.json({ error: "Usuário inativo." }, { status: 403 }),
    } as const;
  }
  const tenant = await getActiveTenantContext(user);
  if (!tenant.context) {
    return {
      error: Response.json(
        { error: "Nenhum vínculo ativo com comunidade foi encontrado." },
        { status: 403 },
      ),
    } as const;
  }
  if (!tenant.context.permissions.includes(permission)) {
    return {
      error: Response.json(
        { error: "Você não possui permissão para esta ação." },
        { status: 403 },
      ),
    } as const;
  }
  if (resource) {
    const subscription=await getSubscription(tenant.context.comunidadeId);
    if(subscription && (!subscription.active || !subscription.plan.recursos.includes(resource))) return {error:Response.json({error:'Este recurso não está disponível no plano da comunidade.'},{status:403})};
  }
  return {
    user,
    context: tenant.context,
    memberships: tenant.memberships,
  };
}

export async function getActiveParkingAssignment(
  userId: number,
  comunidadeId: number,
) {
  const assignment = await getD1()
    .prepare(
      `SELECT d.id, d.escala_id, s.ministerio_id, s.titulo,
        s.inicia_em, s.termina_em, d.funcao
      FROM escala_designacoes d
      JOIN escalas_ministerio s
        ON s.id = d.escala_id
       AND s.comunidade_id = d.comunidade_id
      JOIN ministerios_comunidade m
        ON m.id = s.ministerio_id
       AND m.comunidade_id = s.comunidade_id
      WHERE d.usuario_id = ?
        AND d.comunidade_id = ?
        AND d.ativo = 1
        AND d.status = 'CONFIRMADA'
        AND s.status = 'PUBLICADA'
        AND m.status = 'ATIVO'
        AND (
          m.categoria = 'ESTACIONAMENTO'
          OR lower(m.nome) LIKE '%estacionamento%'
        )
        AND datetime('now') BETWEEN datetime(s.inicia_em, '-2 hours')
          AND datetime(s.termina_em, '+2 hours')
      LIMIT 1`,
    )
    .bind(userId, comunidadeId)
    .first<{
      id: number;
      escala_id: number;
      ministerio_id: number;
      titulo: string;
      inicia_em: string;
      termina_em: string;
      funcao: string;
    }>();
  return assignment || null;
}

async function getNetworkPermissions(userId: number, comunidadeId: number) {
  const manager = await getD1()
    .prepare(
      `SELECT ra.papel
       FROM rede_administradores ra
       JOIN rede_unidades ru ON ru.rede_id = ra.rede_id
       WHERE ra.usuario_id = ? AND ra.ativo = 1
         AND ru.comunidade_id = ?
         AND (ra.inicia_em IS NULL OR datetime(ra.inicia_em) <= datetime('now'))
         AND (ra.termina_em IS NULL OR datetime(ra.termina_em) > datetime('now'))
       LIMIT 1`,
    )
    .bind(userId, comunidadeId)
    .first<{ papel: string }>();
  if (!manager) return [];
  const permissions = ["networks.view"];
  if (
    [
      "NETWORK_OWNER",
      "NETWORK_PRESIDENT",
      "NETWORK_ADMIN",
      "REGIONAL_SUPERVISOR",
    ].includes(manager.papel)
  ) {
    permissions.push("networks.manage");
  }
  return permissions;
}

export async function attachActiveCommunityCookie(
  response: Response,
  membershipId: number,
) {
  const payload: CommunityCookiePayload = {
    membershipId,
    expiresAt: Date.now() + ACTIVE_COMMUNITY_TTL_SECONDS * 1000,
  };
  const encoded = base64UrlEncode(JSON.stringify(payload));
  const signature = await sign(encoded);
  response.headers.append(
    "Set-Cookie",
    `${ACTIVE_COMMUNITY_COOKIE}=${encoded}.${signature}; Path=/; Max-Age=${ACTIVE_COMMUNITY_TTL_SECONDS}; HttpOnly; Secure; SameSite=Strict`,
  );
  return response;
}

async function readCommunityCookie(
  value: string | undefined,
): Promise<CommunityCookiePayload | null> {
  if (!value) return null;
  const [encoded, signature] = value.split(".");
  if (
    !encoded ||
    !signature ||
    !(await signaturesMatch(signature, await sign(encoded)))
  ) {
    return null;
  }
  try {
    const payload = JSON.parse(
      base64UrlDecode(encoded),
    ) as CommunityCookiePayload;
    if (
      !Number.isInteger(payload.membershipId) ||
      payload.membershipId <= 0 ||
      payload.expiresAt <= Date.now()
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

async function sign(value: string) {
  const secret = getRuntimeEnv().AUTH_SECRET;
  if (!secret) throw new Error("A chave de segurança não está configurada.");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return bytesToHex(
    new Uint8Array(
      await crypto.subtle.sign(
        "HMAC",
        key,
        new TextEncoder().encode(`community:${value}`),
      ),
    ),
  );
}

function signaturesMatch(left: string, right: string) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

function base64UrlEncode(value: string) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlDecode(value: string) {
  const normalized =
    value.replace(/-/g, "+").replace(/_/g, "/") +
    "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(normalized);
  return new TextDecoder().decode(
    Uint8Array.from(binary, (character) => character.charCodeAt(0)),
  );
}

function bytesToHex(bytes: Uint8Array) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
